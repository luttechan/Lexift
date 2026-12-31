//! Debug-only smoke probe for a first input event before any WebView exists.
//! Triggered only by tests/cold_surfaces.py with an isolated diagnostic engine.
use super::{desktop_windows, Engine};
use serde_json::{json, Value};
use std::sync::{atomic::Ordering, Arc};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tokio::time::sleep;

#[link(name = "user32")]
extern "system" {
    fn IsWindowVisible(hwnd: isize) -> i32;
}

async fn wait_for(
    app: &AppHandle,
    label: &str,
    visible: bool,
    retire: bool,
) -> Result<u128, String> {
    let start = Instant::now();
    let timeout = if retire { 16000 } else { 5000 };
    loop {
        if app.get_webview_window("main").is_some() || app.get_webview_window("splash").is_some() {
            return Err("Main window created during tray operation".into());
        }
        let window = app.get_webview_window(label);
        let shown = window
            .as_ref()
            .and_then(|w| w.hwnd().ok())
            .is_some_and(|hwnd| unsafe { IsWindowVisible(hwnd.0 as isize) != 0 });
        if shown == visible && (!retire || window.is_none()) {
            return Ok(start.elapsed().as_millis());
        }
        if start.elapsed().as_millis() > timeout {
            return Err(format!(
                "Timeout waiting for {label}, visible={visible}, retire={retire}"
            ));
        }
        sleep(Duration::from_millis(10)).await;
    }
}

async fn run(app: &AppHandle, engine: &Arc<Engine>, label: &str) -> Result<Value, String> {
    let state = engine.request("get_state", json!({})).await?;
    if state["diagnostic"] != true {
        return Err("Not in diagnostic mode".into());
    }
    if !app.webview_windows().is_empty() {
        return Err("Expected no initial windows".into());
    }
    let mut timings = Vec::new();
    for n in 0..2 {
        let start = Instant::now();
        if label == "selector" {
            engine
                .request("diagnostic_selector", json!({"open":true}))
                .await?;
        } else {
            engine
                .request("diagnostic_popup", json!({"surface":label,"visible":true}))
                .await?;
        }
        wait_for(app, label, true, false).await?;
        timings.push(start.elapsed().as_millis());
        if label == "selector" {
            engine
                .request("diagnostic_selector", json!({"key":27}))
                .await?;
        } else if label == "candidate" {
            engine
                .request("diagnostic_popup", json!({"surface":label,"visible":false}))
                .await?;
        }
        wait_for(app, label, false, false).await?;
        if n == 0 && label == "notice-popup" {
            wait_for(app, label, false, true).await?;
        }
    }
    Ok(json!({"label":label,"visibleMs":timings,"passed":true}))
}

pub(super) fn start(app: &AppHandle) {
    if !desktop_windows::background() || !std::env::args_os().any(|arg| arg == "--diagnostic") {
        return;
    }
    let Ok(label) = std::env::var("LEXIFT_TEST_COLD_SURFACE") else {
        return;
    };
    if !matches!(label.as_str(), "notice-popup" | "selector" | "candidate") {
        return;
    }
    let app = app.clone();
    let engine = Arc::clone(app.state::<Arc<Engine>>().inner());
    tauri::async_runtime::spawn(async move {
        let result = run(&app, &engine, &label).await;
        let ok = result.is_ok();
        eprintln!(
            "LEXIFT_TEST {}",
            result.unwrap_or_else(|error| json!({"passed":false,"error":error,"label":label}))
        );
        engine.quitting.store(true, Ordering::SeqCst);
        engine.stop();
        app.exit(if ok { 0 } else { 1 });
    });
}
