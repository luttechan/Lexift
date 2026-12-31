#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::{collections::HashMap, io::{BufRead, BufReader, Write}, path::PathBuf, process::{Child, ChildStdin, Command, Stdio}, sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU64, Ordering}}, time::Duration};
use std::os::windows::process::CommandExt;
use tauri::{Emitter, Manager};
use tokio::sync::oneshot;

mod install_data;
mod desktop_windows;
#[cfg(debug_assertions)]
#[path="../../tests/cold_surfaces.rs"]
mod cold_surfaces;

const MAX_FRAME: usize = 16 * 1024 * 1024;
type Reply = oneshot::Sender<Result<Value, String>>;

fn memory_mode(window:&tauri::WebviewWindow,low:bool) {
    // This is a WebView2 cache policy, not process suspension: IPC and scripts
    // keep running, so a hidden candidate can still receive its next frame.
    let _=window.with_webview(move |webview| unsafe {
        use windows_core::Interface;
        use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19,COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL};
        let Ok(core)=webview.controller().CoreWebView2() else {return;};
        let Ok(core)=core.cast::<ICoreWebView2_19>() else {return;};
        let requested=COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL(if low {1} else {0});
        let mut current=COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL(0);
        if core.MemoryUsageTargetLevel(&mut current).is_ok() && current==requested {return;}
        let _=core.SetMemoryUsageTargetLevel(requested);
    });
}

#[tauri::command]
async fn memory_snapshot(window:tauri::WebviewWindow) -> Result<Value,String> {
    if !std::env::args().any(|arg|arg=="--diagnostic") {return Err("Diagnostic mode required".into());}
    let (send,receive)=oneshot::channel();
    window.with_webview(move |webview| unsafe {
        use windows_core::Interface;
        use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19,COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL};
        let level=webview.controller().CoreWebView2().ok()
            .and_then(|core|core.cast::<ICoreWebView2_19>().ok())
            .and_then(|core|{let mut level=COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL(0);core.MemoryUsageTargetLevel(&mut level).ok().map(|_|level.0)});
        let _=send.send(json!({"supported":level.is_some(),"level":level}));
    }).map_err(|error|error.to_string())?;
    receive.await.map_err(|error|error.to_string())
}

#[derive(Default)]
struct Engine {
    child: Mutex<Option<Child>>,
    input: Mutex<Option<ChildStdin>>,
    pending: Mutex<HashMap<u64, Reply>>,
    sequence: AtomicU64,
    generation: AtomicU64,
    quitting: AtomicBool,
    startup_finished: AtomicBool,
    updating: AtomicBool,
    startup_changed: tokio::sync::Notify,
    intro_done: tokio::sync::Notify,
    windows: desktop_windows::Windows,
    error: Mutex<Option<String>>,
    selector: Mutex<Value>,
    popups: Mutex<HashMap<&'static str, Value>>,
}

fn read_frame(reader: &mut impl BufRead) -> Result<Option<Vec<u8>>, String> {
    let mut line = Vec::new();
    loop {
        let buffer = reader.fill_buf().map_err(|e| e.to_string())?;
        if buffer.is_empty() { return if line.is_empty() { Ok(None) } else { Err("Incomplete engine response".into()) }; }
        let end = buffer.iter().position(|&b| b == b'\n');
        let count = end.map_or(buffer.len(), |n| n + 1);
        if line.len() + count > MAX_FRAME { return Err("Engine response exceeds frame limit".into()); }
        line.extend_from_slice(&buffer[..count]);
        reader.consume(count);
        if end.is_some() { return Ok(Some(line)); }
    }
}

fn hide_selector(app: &tauri::AppHandle) {
    hide_surface(app, "selector");
}

fn hide_surface(app: &tauri::AppHandle, label: &'static str) {
    let handle=app.clone();
    let _=app.run_on_main_thread(move || {
        // A delayed hide from an older frame must not hide a reopened menu.
        let engine=handle.state::<Arc<Engine>>();
        let visible = if label=="selector" {
            engine.selector.lock().unwrap()["visible"]==true
        } else {
            engine.popups.lock().unwrap().get(label).is_some_and(|frame|frame["visible"]==true)
        };
        if visible { return; }
        if let Some(window)=handle.get_webview_window(label) {
            memory_mode(&window,true);
            if let Ok(hwnd)=window.hwnd() {
                #[link(name="user32")]
                extern "system" { fn ShowWindow(hwnd:isize,command:i32)->i32; }
                // The selector is shown through SetWindowPos(NOACTIVATE).
                // Use the matching Win32 path instead of Tao's visibility cache.
                unsafe { ShowWindow(hwnd.0 as isize,0); }
            }
        }
    });
}

fn clear_selector(app:&tauri::AppHandle,engine:&Engine) {
    let generation=engine.generation.load(Ordering::SeqCst);
    let hidden={
        let mut old=engine.selector.lock().unwrap();
        let revision=if old["generation"].as_u64()==Some(generation) {
            old["revision"].as_u64().unwrap_or(0).saturating_add(1)
        } else { 0 };
        let frame=json!({"visible":false,"revision":revision,"generation":generation});
        *old=frame.clone();
        frame
    };
    hide_selector(app);
    let _=app.emit_to("selector","engine-selector",hidden);
}

fn clear_popups(app:&tauri::AppHandle, engine:&Engine) {
    let generation=engine.generation.load(Ordering::SeqCst);
    for label in ["candidate","notice-popup"] {
        let hidden={
            let mut frames=engine.popups.lock().unwrap();
            let revision=frames.get(label).filter(|frame|frame["generation"].as_u64()==Some(generation))
                .and_then(|frame|frame["revision"].as_u64()).unwrap_or(0)+1;
            let hidden=json!({"visible":false,"revision":revision,"generation":generation});
            frames.insert(label,hidden.clone());hidden
        };
        hide_surface(app,label);
        let _=app.emit_to(label,&format!("engine-{label}"),hidden);
    }
}

impl Engine {
    fn stop(&self) {
        self.input.lock().unwrap().take();
        if let Some(mut child) = self.child.lock().unwrap().take() { let _ = child.kill(); let _ = child.wait(); }
    }

    fn fail(&self, app: &tauri::AppHandle, generation: u64, message: String) {
        if self.generation.load(Ordering::SeqCst) != generation || self.quitting.load(Ordering::SeqCst) { return; }
        *self.error.lock().unwrap() = Some(message.clone());
        self.stop();
        clear_selector(app,self);
        clear_popups(app,self);
        for (_, reply) in self.pending.lock().unwrap().drain() { let _ = reply.send(Err(message.clone())); }
        let _ = app.emit("engine-error", &message);
    }

    fn start(self: &Arc<Self>, app: tauri::AppHandle) -> Result<(), String> {
        self.startup_finished.store(false, Ordering::Release);
        let result = self.start_process(app);
        if let Err(error) = &result {
            *self.error.lock().unwrap() = Some(error.clone());
        }
        self.startup_finished.store(true, Ordering::Release);
        self.startup_changed.notify_waiters();
        result
    }

    fn start_process(self: &Arc<Self>, app: tauri::AppHandle) -> Result<(), String> {
        let generation = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.stop();
        clear_selector(&app,self);
        clear_popups(&app,self);
        for (_, reply) in self.pending.lock().unwrap().drain() { let _ = reply.send(Err("Engine restarted".into())); }
        *self.error.lock().unwrap() = None;
        let mut path = app.path().resource_dir().map_err(|e| e.to_string())?.join("engine/LexiftEngine.exe");
        if cfg!(debug_assertions) && !path.is_file() { path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../engine-dist/LexiftEngine.exe"); }
        if !path.is_file() { return Err("입력 엔진 파일을 찾을 수 없습니다. 배포 폴더를 확인하세요.".into()); }
        let host = std::env::current_exe().map_err(|e| e.to_string())?;
        let mut command = Command::new(&path);
        command.arg("--host-exe").arg(host).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).creation_flags(0x08000000);
        if std::env::args().any(|arg| arg == "--diagnostic") { command.arg("--diagnostic"); }
        command.env("PYINSTALLER_RESET_ENVIRONMENT", "1");
        command.env("LEXIFT_DESKTOP_PID",std::process::id().to_string());
        for key in ["PYTHONPATH", "PYTHONHOME", "QT_PLUGIN_PATH", "QT_QPA_PLATFORM_PLUGIN_PATH", "QML_IMPORT_PATH", "QML2_IMPORT_PATH"] { command.env_remove(key); }
        let mut child = command.spawn().map_err(|e| format!("입력 엔진 실행 실패: {e}"))?;
        let stdout = child.stdout.take().ok_or("Engine stdout missing")?;
        *self.input.lock().unwrap() = child.stdin.take();
        *self.child.lock().unwrap() = Some(child);
        let engine = Arc::clone(self);
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            loop {
                let frame = match read_frame(&mut reader) {
                    Ok(Some(frame)) => frame,
                    Ok(None) => { engine.fail(&app, generation, "입력 엔진 연결이 종료되었습니다.".into()); break; }
                    Err(error) => { engine.fail(&app, generation, error); break; }
                };
                if engine.generation.load(Ordering::SeqCst) != generation { break; }
                let message: Value = match serde_json::from_slice(&frame) { Ok(value) => value, Err(_) => { engine.fail(&app, generation, "잘못된 엔진 응답입니다.".into()); break; } };
                if let Some(id) = message.get("id").and_then(Value::as_u64) {
                    if let Some(reply) = engine.pending.lock().unwrap().remove(&id) {
                        let result = if message["ok"] == true { Ok(message["data"].clone()) } else { Err(message["error"].as_str().unwrap_or("Engine command failed").to_string()) };
                        let _ = reply.send(result);
                    }
                } else if let Some(event) = message.get("event").and_then(Value::as_str) {
                    if event == "startup-error" {
                        let reason=message["data"]["message"].as_str()
                            .filter(|reason|!reason.trim().is_empty())
                            .unwrap_or("입력 엔진 연결이 종료되었습니다.");
                        engine.fail(&app,generation,reason.to_owned());
                        break;
                    }
                    if event == "selector" {
                        let mut frame = message["data"].clone();
                        frame["generation"]=json!(generation);
                        if frame["visible"]==true {if let Some(window)=app.get_webview_window("selector"){memory_mode(&window,false);}}
                        {
                            let mut cached=engine.selector.lock().unwrap();
                            if engine.generation.load(Ordering::SeqCst)!=generation {break;}
                            *cached=frame.clone();
                        }
                        if frame["visible"] != true { hide_selector(&app); }
                        else { desktop_windows::ensure(&app,"selector"); }
                        let _ = app.emit_to("selector","engine-selector", frame);
                    }
                    let popup_label=match event { "candidate"=>Some("candidate"), "notice-popup"=>Some("notice-popup"), _=>None };
                    if let Some(label)=popup_label {
                        let mut frame=message["data"].clone();
                        frame["generation"]=json!(generation);
                        {
                            let mut frames=engine.popups.lock().unwrap();
                            if engine.generation.load(Ordering::SeqCst)!=generation {break;}
                            frames.insert(label,frame.clone());
                        }
                        if frame["visible"]!=true {
                            hide_surface(&app,label);
                            if label=="notice-popup" { desktop_windows::retire_toast(&app,frame["revision"].clone(),generation); }
                        } else if let Some(window)=app.get_webview_window(label) {memory_mode(&window,false);}
                        else { desktop_windows::ensure(&app,label); }
                        let _=app.emit_to(label,&format!("engine-{label}"),frame.clone());
                        if label=="notice-popup" && frame["visible"]==true {
                            // Expire natively even if the engine or WebView is busy.
                            // Compare the complete frame so a replaced notice survives
                            // an older timer, including an engine generation restart.
                            let handle=app.clone();
                            let shared=Arc::clone(&engine);
                            let generation=engine.generation.load(Ordering::SeqCst);
                            let duration=frame["duration"].as_u64().unwrap_or(4000).clamp(500,10000);
                            tauri::async_runtime::spawn(async move {
                                tokio::time::sleep(Duration::from_millis(duration+3500)).await;
                                let expired={
                                    let mut frames=shared.popups.lock().unwrap();
                                    if shared.generation.load(Ordering::SeqCst)!=generation || frames.get(label)!=Some(&frame) {None}
                                    else {
                                        let mut hidden=frame.clone();
                                        hidden["visible"]=json!(false);
                                        frames.insert(label,hidden.clone());
                                        Some(hidden)
                                    }
                                };
                                if let Some(hidden)=expired {
                                    hide_surface(&handle,label);
                                    let _=handle.emit_to(label,&format!("engine-{label}"),hidden);
                                }
                            });
                        }
                    }
                    if event=="tray" { update_tray(&app,message["data"].clone()); }
                    if event=="update-progress" && engine.updating.load(Ordering::SeqCst) {
                        let _=app.emit_to("main","engine-update-progress",message["data"].clone());
                    }
                    if event=="hide-main" { if let Some(window)=app.get_webview_window("main"){let _=window.hide();memory_mode(&window,true);} }
                    if event=="navigate" {desktop_windows::request_main(&app,Some(message["data"].clone()),false);}
                    if event=="confirm-quit" {desktop_windows::request_main(&app,None,true);}
                    if event=="state" {desktop_windows::auto_check(&app,&message["data"]);}
                    if event=="mode" && message["data"]["language"].as_str().is_some_and(|s|!s.is_empty()) {
                        desktop_windows::ensure(&app,"candidate");
                    }
                    if ["status", "state", "notice", "mode"].contains(&event) { let _ = app.emit_to("main",&format!("engine-{event}"), message.get("data").unwrap_or(&Value::Null)); }
                }
            }
        });
        Ok(())
    }

    async fn request(self: &Arc<Self>, action: &str, payload: Value) -> Result<Value, String> {
        // A WebView can ask for state while the native setup is still
        // opening the sidecar's pipes. Wait for that launch to finish.
        tokio::time::timeout(Duration::from_secs(25), self.wait_for_start())
            .await.map_err(|_| "입력 엔진의 응답이 지연되고 있습니다.".to_owned())?;
        if let Some(error) = self.error.lock().unwrap().clone() { return Err(error); }
        let generation=self.generation.load(Ordering::SeqCst);
        if matches!(action,"selector_pick"|"candidate_pick"|"selector_dismiss"|"selector_present"|"candidate_ack"|"notice_ack")
            && payload.get("generation").is_some_and(|v|v.as_u64()!=Some(generation)) {
            return Err("Engine restarted".into());
        }
        let id = self.sequence.fetch_add(1, Ordering::Relaxed) + 1;
        let mut frame = serde_json::to_vec(&json!({"id": id, "action": action, "payload": payload})).map_err(|e| e.to_string())?;
        frame.push(b'\n');
        if frame.len() > MAX_FRAME { return Err("설정 데이터가 너무 큽니다.".into()); }
        let (send, receive) = oneshot::channel();
        { let mut pending = self.pending.lock().unwrap(); if pending.len() >= 64 { return Err("요청이 많습니다. 잠시 후 다시 시도하세요.".into()); } pending.insert(id, send); }
        let engine = Arc::clone(self);
        let written = tauri::async_runtime::spawn_blocking(move || {
            let mut input = engine.input.lock().unwrap();
            // Do not deliver work queued against a previous process to its replacement.
            if engine.generation.load(Ordering::SeqCst)!=generation {return Err("Engine restarted".to_owned());}
            let pipe = input.as_mut().ok_or("입력 엔진에 연결되지 않았습니다.")?;
            pipe.write_all(&frame).and_then(|_| pipe.flush()).map_err(|e| e.to_string())
        }).await.unwrap_or_else(|e|Err(e.to_string()));
        if let Err(error) = written {
            self.pending.lock().unwrap().remove(&id);
            return Err(self.error.lock().unwrap().clone().unwrap_or(error));
        }
        match tokio::time::timeout(Duration::from_secs(if action=="prepare_update" {600} else {25}), receive).await {
            Ok(Ok(result)) => result,
            _ => { self.pending.lock().unwrap().remove(&id); Err("입력 엔진의 응답이 지연되고 있습니다.".into()) }
        }
    }

    async fn wait_for_start(&self) {
        loop {
            let changed = self.startup_changed.notified();
            tokio::pin!(changed);
            changed.as_mut().enable();
            if self.startup_finished.load(Ordering::Acquire) { return; }
            changed.await;
        }
    }
}

#[tauri::command]
async fn engine_command(engine: tauri::State<'_, Arc<Engine>>, action: String, payload: Option<Value>) -> Result<Value, String> {
    if !["get_state", "set_options", "save_shortcuts", "sample_notice", "sample_sound", "clear_cache", "text_tool", "convert_russian", "set_enabled", "set_feature", "set_shortcut", "save_slots", "save_dictionary", "set_general", "reset_defaults", "check_update", "selector_present", "selector_pick", "selector_dismiss", "diagnostic_selector", "candidate_pick", "tray_action", "diagnostic_popup"].contains(&action.as_str()) { return Err("지원하지 않는 요청입니다.".into()); }
    if action.starts_with("diagnostic_") && !std::env::args().any(|arg| arg=="--diagnostic") { return Err("Diagnostic mode required".into()); }
    if action=="check_update" && payload.as_ref().is_some_and(|p|p["startup"]==true) {
        if let Some(release)=desktop_windows::take_cached_release(&engine) {return Ok(release)}
        return engine.inner().request(&action,json!({})).await;
    }
    engine.inner().request(&action, payload.unwrap_or(json!({}))).await
}

#[tauri::command]
fn selector_snapshot(app: tauri::AppHandle, engine: tauri::State<'_, Arc<Engine>>) -> Value {
    let mut frame=engine.selector.lock().unwrap().clone();
    #[link(name="user32")]
    extern "system" { fn GetForegroundWindow() -> isize; fn IsWindowVisible(hwnd:isize) -> i32; }
    if let Some(window)=app.get_webview_window("selector") {
        if let Ok(hwnd)=window.hwnd() { unsafe {
            frame["nativeFocused"]=json!(GetForegroundWindow()==hwnd.0 as isize);
            frame["nativeVisible"]=json!(IsWindowVisible(hwnd.0 as isize)!=0);
        } }
    }
    frame
}

#[tauri::command]
async fn selector_present(app: tauri::AppHandle, engine: tauri::State<'_, Arc<Engine>>, revision: u64, generation: u64) -> Result<(),String> {
    let frame = engine.selector.lock().unwrap().clone();
    if engine.generation.load(Ordering::SeqCst)!=generation || frame["generation"].as_u64()!=Some(generation) || frame["visible"]!=true || frame["revision"].as_u64()!=Some(revision) { return Ok(()); }
    let window=app.get_webview_window("selector").ok_or("Selector missing")?;
    let monitors=window.available_monitors().map_err(|e|e.to_string())?;
    let cursor=window.cursor_position().map_err(|e|e.to_string())?;
    let monitor=monitors.iter().find(|m| {let p=m.position();let s=m.size();cursor.x>=p.x as f64&&cursor.x<(p.x as f64+s.width as f64)&&cursor.y>=p.y as f64&&cursor.y<(p.y as f64+s.height as f64)}).or_else(||monitors.first()).ok_or("Monitor missing")?;
    let scale=monitor.scale_factor();
    let count=frame["items"].as_array().map_or(0,|a|a.len());
    let columns=frame["columns"].as_u64().unwrap_or(3).max(1) as usize;
    let area=monitor.work_area();
    let width=(match columns {1=>440.0_f64,2=>540.0,3=>680.0,4=>824.0,_=>960.0}).min((area.size.width as f64/scale-32.0).max(1.0));
    let height=(154.0+((count+columns-1)/columns) as f64*102.0).min((area.size.height as f64/scale-32.0).max(1.0));
    // A non-focusable window leaves the text caret in the user's application.
    // Keyboard navigation stays in the existing low-level native hook.
    #[link(name="user32")]
    extern "system" {
        fn GetWindowLongPtrW(hwnd:isize,index:i32)->isize;
        fn SetWindowLongPtrW(hwnd:isize,index:i32,value:isize)->isize;
        fn SetWindowPos(hwnd:isize,after:isize,x:i32,y:i32,width:i32,height:i32,flags:u32)->i32;
    }
    let hwnd=window.hwnd().map_err(|e|e.to_string())?.0 as isize;
    let x=area.position.x+((area.size.width as f64-width*scale)/2.0) as i32;
    let y=area.position.y+((area.size.height as f64-height*scale)/2.0) as i32;
    let (done,shown)=oneshot::channel();
    let shared=Arc::clone(engine.inner());
    app.run_on_main_thread(move || { unsafe {
        let applicable={let current=shared.selector.lock().unwrap();shared.generation.load(Ordering::SeqCst)==generation && current["visible"]==true && current["revision"].as_u64()==Some(revision)};
        if !applicable { let _=done.send(true);return; }
        let extended=GetWindowLongPtrW(hwnd,-20);
        SetWindowLongPtrW(hwnd,-20,extended|0x08000000|0x00000080); // NOACTIVATE | TOOLWINDOW
        let result=SetWindowPos(hwnd,-1,x,y,(width*scale).round() as i32,(height*scale).round() as i32,0x0010|0x0020|0x0040); // NOACTIVATE | FRAMECHANGED | SHOWWINDOW
        let _=done.send(result!=0);
    } }).map_err(|e|e.to_string())?;
    if !shown.await.unwrap_or(false) { return Err("Selector display failed".into()); }
    if engine.generation.load(Ordering::SeqCst)!=generation {return Ok(());}
    engine.inner().request("selector_present",json!({"revision":revision,"generation":generation})).await?;
    Ok(())
}

#[tauri::command]
fn popup_snapshot(window:tauri::WebviewWindow,engine:tauri::State<'_,Arc<Engine>>) -> Value {
    let mut frame=engine.popups.lock().unwrap().get(window.label()).cloned().unwrap_or(json!({"visible":false}));
    #[link(name="user32")]
    extern "system" { fn IsWindowVisible(hwnd:isize)->i32; fn GetForegroundWindow()->isize; }
    if let Ok(hwnd)=window.hwnd() {
        frame["nativeVisible"]=json!(unsafe { IsWindowVisible(hwnd.0 as isize) }!=0);
        frame["nativeFocused"]=json!(unsafe { GetForegroundWindow() }==hwnd.0 as isize);
    }
    frame
}

fn candidate_size(frame:&Value)->(usize,usize) {
    let settings=&frame["options"];
    let rows=settings["candidateRows"].as_u64().unwrap_or(6).clamp(3,10) as usize;
    let count=frame["values"].as_array().map_or(0,|values|values.len()).min(rows);
    let width=settings["candidateWidth"].as_u64().unwrap_or(350).clamp(300,520) as usize;
    let font=settings["candidateSize"].as_u64().unwrap_or(16).clamp(14,22) as usize;
    let top=if settings["showReading"]==false {0} else {43};
    let bottom=if settings["showHint"]==false {0} else {33};
    (width,24+top+bottom+count*(22+font))
}

fn candidate_y(y:i32, caret:i32, height:i32, top:i32, bottom:i32, preference:&str)->i32 {
    let above=y-caret-height-4;
    let below=y+4;
    if (preference=="above" && above>=top) || below+height>bottom && above>=top {return above;}
    if below+height<=bottom {return below;}
    if y-caret-top>bottom-y {top} else {bottom-height}
}

#[tauri::command]
async fn popup_present(window:tauri::WebviewWindow,app:tauri::AppHandle,engine:tauri::State<'_,Arc<Engine>>,revision:u64,generation:u64) -> Result<(),String> {
    let label=match window.label() {
        "candidate"=>"candidate",
        "notice-popup"=>"notice-popup",
        _=>return Err("Invalid popup window".into()),
    };
    let Some(frame)=engine.popups.lock().unwrap().get(label).cloned() else {return Ok(());};
    if frame["visible"]!=true || frame["revision"].as_u64()!=Some(revision) || frame["generation"].as_u64()!=Some(generation) {return Ok(());}
    let cursor=window.cursor_position().map_err(|e|e.to_string())?;
    let point_x=frame["x"].as_i64().and_then(|v|i32::try_from(v).ok()).unwrap_or(cursor.x as i32);
    let point_y=frame["y"].as_i64().and_then(|v|i32::try_from(v).ok()).unwrap_or(cursor.y as i32);
    let monitors=window.available_monitors().map_err(|e|e.to_string())?;
    let monitor=monitors.iter().find(|monitor|{
        let position=monitor.position();
        let size=monitor.size();
        point_x>=position.x && point_x<position.x+size.width as i32 &&
            point_y>=position.y && point_y<position.y+size.height as i32
    }).or_else(||monitors.first()).ok_or("Monitor missing")?;
    let area=monitor.work_area();
    let scale=monitor.scale_factor();
    let settings=&frame["options"];
    let (logical_width,logical_height)=if label=="candidate" {candidate_size(&frame)}
        else if frame["kind"]=="notification" {(372,118)} else {(300,60)};
    let scale_ratio=scale/window.scale_factor().unwrap_or(scale);
    let (frame_width,frame_height)=match (window.outer_size(),window.inner_size()) {
        (Ok(outer),Ok(inner))=>(outer.width.saturating_sub(inner.width),outer.height.saturating_sub(inner.height)),
        _=>(0,0),
    };
    let width=((logical_width as f64*scale+frame_width as f64*scale_ratio).round() as i32).min(area.size.width as i32);
    let height=((logical_height as f64*scale+frame_height as f64*scale_ratio).round() as i32).min(area.size.height as i32);
    let (left,top)=(area.position.x,area.position.y);
    let (right,bottom)=(left+area.size.width as i32,top+area.size.height as i32);
    let (x,y)=if label=="candidate" {
        let above=frame["caretHeight"].as_i64().unwrap_or(20).clamp(0,200) as i32;
        let position=settings["candidatePosition"].as_str().unwrap_or("auto");
        (point_x,candidate_y(point_y,above,height,top,bottom,position))
    } else {
        match frame["placement"].as_str() {
            Some("cursor")=>(point_x+18,point_y+24),
            Some("corner")=>(right-width-16,bottom-height-16),
            Some("bottom")=>(left+(right-left-width)/2,bottom-height-80),
            _=>(left+(right-left-width)/2,top+(bottom-top-height)/2),
        }
    };
    let (x,y)=(x.clamp(left,right-width),y.clamp(top,bottom-height));
    let hwnd=window.hwnd().map_err(|e|e.to_string())?.0 as isize;
    let shared=Arc::clone(engine.inner());
    let (done,shown)=oneshot::channel();
    app.run_on_main_thread(move || {
        // Win32 window operations can dispatch messages synchronously. Release
        // the frame mutex before them so re-entrant popup IPC cannot deadlock.
        let frame={shared.popups.lock().unwrap().get(label).cloned()};
        let Some(frame)=frame else {let _=done.send(false);return;};
        if frame["visible"]!=true || frame["revision"].as_u64()!=Some(revision) || frame["generation"].as_u64()!=Some(generation) {let _=done.send(false);return;}
        #[link(name="user32")]
        extern "system" {
            fn GetForegroundWindow()->isize;
            fn GetWindowLongPtrW(hwnd:isize,index:i32)->isize;
            fn SetWindowLongPtrW(hwnd:isize,index:i32,value:isize)->isize;
            fn ShowWindow(hwnd:isize,command:i32)->i32;
            fn SetWindowPos(hwnd:isize,after:isize,x:i32,y:i32,width:i32,height:i32,flags:u32)->i32;
        }
        unsafe {
            if let Some(target)=frame["hwnd"].as_u64() {
                if target!=GetForegroundWindow() as u64 {
                    ShowWindow(hwnd,0);let _=done.send(false);return;
                }
            }
            let click_through=label=="notice-popup" && frame["kind"]!="notification";
            let style=GetWindowLongPtrW(hwnd,-20)|0x08000080;
            SetWindowLongPtrW(hwnd,-20,if click_through {style|0x20} else {style&!0x20});
            let _=done.send(SetWindowPos(hwnd,-1,x,y,width,height,0x0010|0x0020|0x0040)!=0);
        }
    }).map_err(|e|e.to_string())?;
    let shown=shown.await.unwrap_or(false);
    if !shown {return Err("Popup display deferred".into());}
    if label=="candidate" && engine.generation.load(Ordering::SeqCst)==generation {
        engine.inner().request("candidate_ack",json!({"revision":revision,"generation":generation})).await?;
    }
    if label=="notice-popup" && engine.generation.load(Ordering::SeqCst)==generation {
        engine.inner().request("notice_ack",json!({"revision":revision,"generation":generation})).await?;
    }
    Ok(())
}

fn tray_command(app:&tauri::AppHandle,name:String) {
    let engine=Arc::clone(app.state::<Arc<Engine>>().inner());
    let handle=app.clone();
    tauri::async_runtime::spawn(async move {
        if engine.request("tray_action",json!({"name":name})).await.is_err() {
            if name=="quit" {handle.exit(0);}
            else {desktop_windows::request_main(&handle,None,false);}
        }
    });
}

fn update_tray(app:&tauri::AppHandle,frame:Value) {
    let handle=app.clone();
    let _=app.run_on_main_thread(move || {
        use tauri::menu::{CheckMenuItem,Menu,MenuItem,PredefinedMenuItem};
        let Some(tray)=handle.tray_by_id("lexift") else {return;};
        let result=(|| -> tauri::Result<()> {
            let menu=Menu::new(&handle)?;
            let label=|key:&str|frame["items"][key].as_str().unwrap_or(key).to_owned();
            menu.append(&CheckMenuItem::with_id(&handle,"toggle",label("toggle"),true,frame["enabled"]==true,None::<&str>)?)?;
            for key in ["selector","main","settings","about","update","quit"] {
                if ["selector","settings","quit"].contains(&key) {menu.append(&PredefinedMenuItem::separator(&handle)?)?;}
                menu.append(&MenuItem::with_id(&handle,key,label(key),key!="selector" || frame["selector"]==true,None::<&str>)?)?;
            }
            tray.set_menu(Some(menu))?;
            tray.set_tooltip(frame["tooltip"].as_str())?;
            Ok(())
        })();
        if let Err(error)=result {eprintln!("Tray update failed: {error}");}
    });
}

#[tauri::command]
fn intro_complete(window: tauri::WebviewWindow, engine: tauri::State<'_, Arc<Engine>>) {
    if window.label() == "splash" { engine.intro_done.notify_one(); }
}

#[tauri::command]
async fn ui_ready(app: tauri::AppHandle, show: Option<bool>) {
    let foreground = show.unwrap_or(true);
    if let Some(splash) = app.get_webview_window("splash") {
        // Intro and engine initialization run concurrently. A late signal cannot
        // hold the main window hostage if WebView animation callbacks stop.
        if (foreground || desktop_windows::background()) && show.is_some() {
            let engine = app.state::<Arc<Engine>>();
            let _ = tokio::time::timeout(Duration::from_millis(820), engine.intro_done.notified()).await;
        }
        let _ = splash.close();
    }
    desktop_windows::mounted(&app, foreground);
}

#[tauri::command]
fn window_maximized(app:tauri::AppHandle)->bool {
    app.get_webview_window("main").and_then(|w|w.is_maximized().ok()).unwrap_or(false)
}

#[tauri::command]
fn window_action(app: tauri::AppHandle, action: String) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("Window missing")?;
    match action.as_str() {
        "minimize" => window.minimize(),
        "maximize" => if window.is_maximized().unwrap_or(false) { window.unmaximize() } else { window.maximize() },
        "close" => {memory_mode(&window,true);window.hide()},
        _ => return Err("Unknown window action".into()),
    }.map_err(|e| e.to_string())
}

#[tauri::command]
fn restart_engine(app: tauri::AppHandle, engine: tauri::State<'_, Arc<Engine>>) -> Result<(), String> { engine.inner().start(app) }

#[tauri::command]
async fn install_update(app:tauri::AppHandle,engine:tauri::State<'_,Arc<Engine>>) -> Result<Value,String> {
    if std::env::args().any(|arg|arg=="--diagnostic") {return Err("Diagnostic installation is disabled".into());}
    if engine.updating.compare_exchange(false,true,Ordering::SeqCst,Ordering::SeqCst).is_err() {return Err("Update already running".into());}
    let outcome=async {
        let result=engine.inner().request("prepare_update",json!({})).await?;
        if result["available"]==false {return Ok(result);}
        let version=result["version"].as_str().ok_or("Installer version missing")?;
        let path=PathBuf::from(result["path"].as_str().ok_or("Installer missing")?);
        let cache=PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("Cache missing")?).join("Lexift/updates").canonicalize().map_err(|e|e.to_string())?;
        let installer=path.canonicalize().map_err(|e|e.to_string())?;
        let name=format!("Lexift-{version}-Setup-x64.exe");
        let folder=installer.parent().ok_or("Invalid installer path")?;
        if folder.parent()!=Some(cache.as_path())
            || !folder.file_name().and_then(|value|value.to_str()).is_some_and(|value|value.starts_with("installer-"))
            || installer.file_name().and_then(|value|value.to_str())!=Some(name.as_str()) {
            return Err("Invalid installer path".into());
        }

        let executable=std::env::current_exe().map_err(|e|e.to_string())?;
        let installed=executable.file_name().and_then(|value|value.to_str())
            .is_some_and(|value|value.eq_ignore_ascii_case("lexift-desktop.exe"))
            && executable.with_file_name("uninstall.exe").is_file();
        let mut setup=Command::new(installer);
        if installed {setup.args(["/P","/R","/UPDATE"]);}
        setup.arg(format!("/LEXIFTPID={}",std::process::id()));
        setup.spawn().map_err(|e|e.to_string())?;
        engine.quitting.store(true,Ordering::SeqCst);
        engine.stop();
        app.exit(0);
        Ok(result)
    }.await;
    engine.updating.store(false,Ordering::SeqCst);
    outcome
}

#[tauri::command]
fn open_external(destination: String) -> Result<(), String> {
    let url = match destination.as_str() {
        "github" => "https://github.com/luttechan/Lexift", "manual" => "https://lutein-studio.org/lexift/guide/1.5.0/ko.html",
        "manual-en" => "https://lutein-studio.org/lexift/guide/1.5.0/en.html",
        "manual-ja" => "https://lutein-studio.org/lexift/guide/1.5.0/ja.html",
        "manual-zh_CN" => "https://lutein-studio.org/lexift/guide/1.5.0/zh_CN.html",
        "manual-zh_TW" => "https://lutein-studio.org/lexift/guide/1.5.0/zh_TW.html",
        "website" => "https://lutein-studio.org/lexift/", "releases" => "https://github.com/luttechan/Lexift/releases/latest",
        "paypal" => "https://www.paypal.com/ncp/payment/XKVWYK7U2EAB4", _ => return Err("허용되지 않은 주소입니다.".into()) };
    #[link(name="shell32")]
    extern "system" { fn ShellExecuteW(hwnd: isize, operation: *const u16, file: *const u16, parameters: *const u16, directory: *const u16, show: i32) -> isize; }
    let wide: Vec<u16> = url.encode_utf16().chain(Some(0)).collect();
    let result = unsafe { ShellExecuteW(0, std::ptr::null(), wide.as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
    if result <= 32 { return Err("브라우저를 열지 못했습니다.".into()); } Ok(())
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle, engine: tauri::State<'_, Arc<Engine>>) { engine.quitting.store(true, Ordering::SeqCst); engine.stop(); app.exit(0); }

fn main() {
    if std::env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("--installer-reset-data")) {
        std::process::exit(if install_data::reset().is_ok() {0} else {1});
    }
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    for window in &mut context.config_mut().app.windows {
        // A tray launch keeps just the controller until an actual request.
        // On a normal launch show the intro and settings before tool windows.
        window.create = !desktop_windows::background() && matches!(window.label.as_str(),"main"|"splash");
    }
    // Keep diagnostics isolated from the user's running application.
    if std::env::args().any(|arg| arg == "--diagnostic") {
        context.config_mut().identifier.push_str(".diagnostic");
    }
    // Test-only CDP access is compiled out of optimized delivery builds.
    #[cfg(debug_assertions)]
    if std::env::args().any(|arg| arg == "--diagnostic") {
        if let Ok(port) = std::env::var("LEXIFT_TEST_CDP_PORT").unwrap_or_default().parse::<u16>() {
            if port > 0 { for window in &mut context.config_mut().app.windows {
                window.additional_browser_args = Some(format!("--remote-debugging-port={port} --remote-debugging-address=127.0.0.1"));
            } }
        }
    }
    let engine = Arc::new(Engine::default());
    let runtime_engine = Arc::clone(&engine);
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|arg|arg=="--background") { desktop_windows::request_main(app,None,false); }
        }))
        .manage(engine)
        .invoke_handler(tauri::generate_handler![engine_command, install_update, intro_complete, ui_ready, window_maximized, window_action, restart_engine, open_external, quit_app, selector_snapshot, selector_present, popup_snapshot, popup_present, memory_snapshot])
        .setup(move |app| {
            use tauri::tray::{MouseButton,TrayIconBuilder,TrayIconEvent};
            let mut tray=TrayIconBuilder::with_id("lexift").tooltip("Lexift").show_menu_on_left_click(false)
                .on_menu_event(|app,event|tray_command(app,event.id().as_ref().to_owned()))
                .on_tray_icon_event(|tray,event|{
                    if let TrayIconEvent::DoubleClick {button:MouseButton::Left,..}=event {
                        tray_command(tray.app_handle(),"main".into());
                    }
                });
            if let Some(icon)=app.default_window_icon() {tray=tray.icon(icon.clone());}
            tray.build(app)?;
            update_tray(app.handle(),json!({"items":{"main":"Lexift","quit":"종료"}}));
            if let Err(error) = runtime_engine.start(app.handle().clone()) { *runtime_engine.error.lock().unwrap() = Some(error.clone()); let _ = app.emit("engine-error", error); }
            #[cfg(debug_assertions)]
            cold_surfaces::start(app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
        if window.label()=="notice-popup" && matches!(event,tauri::WindowEvent::Destroyed) {
            let app=window.app_handle().clone();
            // A notice arriving during idle teardown is still a live request.
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(Duration::from_millis(35)).await;
                let engine=app.state::<Arc<Engine>>();
                let reopen=engine.popups.lock().unwrap().get("notice-popup").is_some_and(|f| f["visible"]==true);
                if reopen { desktop_windows::ensure(&app,"notice-popup"); }
            });
        }
        if window.label() == "main" {
            if let Some(webview)=window.app_handle().get_webview_window("main") {
                match event {
                    tauri::WindowEvent::Focused(focused)=>memory_mode(&webview,!focused),
                    tauri::WindowEvent::CloseRequested { api, .. }=>{api.prevent_close();memory_mode(&webview,true);let _=window.hide();},
                    _=>{},
                }
            }
        } })
        .build(context).expect("Could not initialize Lexift desktop")
        .run(|app,event| {
            match event {
                tauri::RunEvent::ExitRequested {code:None,api,..} if desktop_windows::background() => {
                    if !app.state::<Arc<Engine>>().quitting.load(Ordering::SeqCst) {api.prevent_exit();}
                }
                tauri::RunEvent::Exit => {
                    let engine=app.state::<Arc<Engine>>();
                    engine.quitting.store(true,Ordering::SeqCst);
                    engine.stop();
                }
                _=>{}
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn candidate_area_respects_the_caret_and_monitor() {
        assert_eq!(candidate_y(140,16,180,0,768,"auto"),144);
        assert_eq!(candidate_y(650,16,180,0,768,"auto"),450);
        assert_eq!(candidate_y(-360,16,120,-900,0,"above"),-500);
        assert_eq!(candidate_y(10,16,180,0,768,"above"),14);
        assert_eq!(candidate_y(500,20,400,200,750,"auto"),200);
    }

    #[test]
    fn candidate_area_matches_row_and_label_metrics() {
        let mut frame=json!({"values":["1","2","3","4","5","6","7"]});
        assert_eq!(candidate_size(&frame),(350,328));
        frame["options"]=json!({"candidateSize":22,"candidateRows":3,"showHint":false,"showReading":false,"candidateWidth":520});
        assert_eq!(candidate_size(&frame),(520,156));
    }

    #[test]
    fn clicks_from_stopped_engines_are_never_forwarded() {
        tauri::async_runtime::block_on(async {
            let engine=Arc::new(Engine::default());
            engine.generation.store(2,Ordering::SeqCst);
            engine.startup_finished.store(true,Ordering::Release);
            for action in ["selector_pick","candidate_pick","selector_present","selector_dismiss","candidate_ack","notice_ack"] {
                let result=engine.request(action,json!({"generation":1,"revision":1})).await;
                assert_eq!(result.unwrap_err(),"Engine restarted");
            }
            assert_eq!(engine.sequence.load(Ordering::Relaxed),0);
        });
    }

    #[test]
    fn early_state_request_waits_for_startup_outcome() {
        tauri::async_runtime::block_on(async {
            let engine=Arc::new(Engine::default());
            let request=engine.request("get_state",json!({}));
            tokio::pin!(request);
            assert!(tokio::time::timeout(Duration::from_millis(30),request.as_mut()).await.is_err());
            *engine.error.lock().unwrap()=Some("startup failure".into());
            engine.startup_finished.store(true,Ordering::Release);
            engine.startup_changed.notify_waiters();
            assert_eq!(request.await.unwrap_err(),"startup failure");
        });
    }
    #[test] fn bounded_frames_reject_overflow_and_partial_json() {
        let mut long = std::io::Cursor::new(vec![b'x'; MAX_FRAME + 1]); assert!(read_frame(&mut long).is_err());
        let mut partial = std::io::Cursor::new(b"{unfinished".to_vec()); assert!(read_frame(&mut partial).is_err());
        let mut valid = std::io::Cursor::new(b"{}\n{}\n".to_vec()); assert_eq!(read_frame(&mut valid).unwrap().unwrap(), b"{}\n"); assert_eq!(read_frame(&mut valid).unwrap().unwrap(), b"{}\n");
    }
}
