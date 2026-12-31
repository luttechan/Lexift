//! Keep a tray launch independent of WebView2. The IPC reader never waits for
//! a window. Overlays consume the host's latest cached revision when they mount.
use super::{memory_mode, Engine};
use serde_json::Value;
use std::{
    collections::HashSet,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindowBuilder};

#[derive(Default, Debug)]
struct Pending {
    show: bool,
    page: Option<Value>,
    quit: bool,
}

#[derive(Default)]
struct Main {
    ready: bool,
    pending: Pending,
}

impl Main {
    fn request(&mut self, page: Option<Value>, quit: bool) -> Option<Pending> {
        self.pending.show = true;
        if page.is_some() {
            self.pending.page = page;
        }
        self.pending.quit |= quit;
        if self.ready {
            Some(std::mem::take(&mut self.pending))
        } else {
            None
        }
    }
    fn mounted(&mut self) -> Pending {
        self.ready = true;
        std::mem::take(&mut self.pending)
    }
}

#[derive(Default)]
pub(super) struct Windows {
    opening: Mutex<HashSet<&'static str>>,
    main: Mutex<Main>,
    checked: AtomicBool,
    release: Mutex<Option<(Instant, Value)>>,
}

pub(super) fn background() -> bool {
    static IS_BACKGROUND: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *IS_BACKGROUND.get_or_init(|| std::env::args_os().any(|arg| arg == "--background"))
}

fn build(app: &AppHandle, label: &str) -> tauri::Result<()> {
    if app.get_webview_window(label).is_some() {
        return Ok(());
    }
    if let Some(config) = app.config().app.windows.iter().find(|c| c.label == label) {
        WebviewWindowBuilder::from_config(app, config)?.build()?;
    }
    Ok(())
}

pub(super) fn ensure(app: &AppHandle, label: &'static str) {
    if app.get_webview_window(label).is_some() {
        return;
    }
    let state = app.state::<Arc<Engine>>();
    if state.quitting.load(Ordering::SeqCst) || !state.windows.opening.lock().unwrap().insert(label)
    {
        return;
    }
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let engine = handle.state::<Arc<Engine>>();
        if label == "main" && background() {
            let _ = build(&handle, "splash");
        }
        // Retry once if WebView2 was still shutting down its last controller.
        let result = build(&handle, label).or_else(|_| {
            std::thread::sleep(Duration::from_millis(100));
            build(&handle, label)
        });
        engine.windows.opening.lock().unwrap().remove(label);
        if let Err(error) = result {
            eprintln!("Could not initialize {label}: {error}");
            if label == "main" {
                if let Some(window) = handle.get_webview_window("splash") {
                    let _ = window.close();
                }
            }
        } else if label != "main" {
            if let Some(window) = handle.get_webview_window(label) {
                // A first frame may already be waiting for its renderer.
                let active = if label == "selector" {
                    engine.selector.lock().unwrap()["visible"] == true
                } else {
                    engine
                        .popups
                        .lock()
                        .unwrap()
                        .get(label)
                        .is_some_and(|f| f["visible"] == true)
                };
                memory_mode(&window, !active);
            }
        }
    });
}

fn show(app: &AppHandle, requested: Pending) {
    if let Some(window) = app.get_webview_window("main") {
        memory_mode(&window, false);
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        if let Some(page) = requested.page {
            let _ = app.emit_to("main", "engine-navigate", page);
        }
        if requested.quit {
            let _ = app.emit_to("main", "engine-confirm-quit", serde_json::json!({}));
        }
    }
}

pub(super) fn request_main(app: &AppHandle, page: Option<Value>, quit: bool) {
    let state = app.state::<Arc<Engine>>();
    let request = state.windows.main.lock().unwrap().request(page, quit);
    if let Some(pending) = request {
        show(app, pending)
    } else {
        ensure(app, "main")
    }
}

pub(super) fn mounted(app: &AppHandle, foreground: bool) {
    let state = app.state::<Arc<Engine>>();
    let pending = state.windows.main.lock().unwrap().mounted();
    if foreground || pending.show {
        show(app, pending)
    } else if let Some(window) = app.get_webview_window("main") {
        memory_mode(&window, true);
    }
    // Once the user opens the desktop, keep all three instant-access surfaces warm.
    for label in ["selector", "candidate", "notice-popup"] {
        ensure(app, label);
    }
}

// A startup toast alone should not keep an entire browser process tree alive.
// Keep the WebViews resident once the user has begun converting or switching.
pub(super) fn retire_toast(app: &AppHandle, revision: Value, generation: u64) {
    if !background() || app.get_webview_window("main").is_some() {
        return;
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(12)).await;
        let app = handle.clone();
        let _ = handle.run_on_main_thread(move || {
            let engine = app.state::<Arc<Engine>>();
            if ["main", "selector", "candidate"]
                .iter()
                .any(|l| app.get_webview_window(l).is_some())
            {
                return;
            }
            let idle = engine
                .popups
                .lock()
                .unwrap()
                .get("notice-popup")
                .is_some_and(|f| {
                    f["visible"] == false
                        && f["revision"] == revision
                        && f["generation"] == generation
                });
            if idle {
                if let Some(window) = app.get_webview_window("notice-popup") {
                    if !window.is_visible().unwrap_or(true) {
                        let _ = window.destroy();
                    }
                }
            }
        });
    });
}

pub(super) fn auto_check(app: &AppHandle, data: &Value) {
    if !background()
        || data["diagnostic"] == true
        || data["options"]["autoCheck"] != true
        || data["connected"] != true
        || app.get_webview_window("main").is_some()
    {
        return;
    }
    let engine = Arc::clone(app.state::<Arc<Engine>>().inner());
    if engine.windows.checked.swap(true, Ordering::SeqCst) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        if let Ok(release) = engine.request("check_update", serde_json::json!({})).await {
            *engine.windows.release.lock().unwrap() = Some((Instant::now(), release));
        }
    });
}

pub(super) fn take_cached_release(engine: &Engine) -> Option<Value> {
    engine
        .windows
        .release
        .lock()
        .unwrap()
        .take()
        .filter(|(stamp, _)| stamp.elapsed() < Duration::from_secs(900))
        .map(|(_, value)| value)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn first_tray_request_survives_browser_startup() {
        let mut main = Main::default();
        assert!(main.request(Some(json!({"page":2})), false).is_none());
        assert!(main
            .request(Some(json!({"page":3,"update":true})), false)
            .is_none());
        assert!(main.request(None, true).is_none());
        let first = main.mounted();
        assert!(first.show && first.quit);
        assert_eq!(first.page.unwrap()["update"], true);
        let next = main.request(None, false).unwrap();
        assert!(next.show && !next.quit && next.page.is_none());
    }
    #[test]
    fn silent_launch_and_explicit_second_launch_are_distinct() {
        let mut main = Main::default();
        assert!(!main.mounted().show);
        assert!(main.request(None, false).unwrap().show);
    }
    #[test]
    fn background_update_is_reused_once_and_expires() {
        let engine = Engine::default();
        *engine.windows.release.lock().unwrap() =
            Some((Instant::now(), json!({"version":"1.5.0"})));
        assert_eq!(take_cached_release(&engine).unwrap()["version"], "1.5.0");
        assert!(take_cached_release(&engine).is_none());
        *engine.windows.release.lock().unwrap() =
            Some((Instant::now() - Duration::from_secs(901), json!({})));
        assert!(take_cached_release(&engine).is_none());
    }
}
