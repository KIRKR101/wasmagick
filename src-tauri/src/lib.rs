#[cfg(target_os = "macos")]
mod macos_menu;
mod native;

use base64::{Engine, engine::general_purpose::STANDARD};
use native::NativeWorker;
use serde_json::{Value, json};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

struct DesktopState {
    worker: Arc<NativeWorker>,
    pending: Mutex<PendingOpen>,
    last_saved: Mutex<Option<PathBuf>>,
    dirty: Mutex<bool>,
}

#[derive(Default)]
struct PendingOpen {
    ready: bool,
    files: Vec<PathBuf>,
    open_dialog: bool,
}

impl PendingOpen {
    fn queue_file(&mut self, path: PathBuf) -> Option<PathBuf> {
        if self.ready {
            Some(path)
        } else {
            self.files.push(path);
            None
        }
    }

    fn mark_ready(&mut self) -> Vec<PathBuf> {
        self.ready = true;
        std::mem::take(&mut self.files)
    }

    fn queue_dialog(&mut self) -> bool {
        if self.ready {
            true
        } else {
            self.open_dialog = true;
            false
        }
    }
}

#[cfg(target_os = "macos")]
fn install_finder_action(
    app: &tauri::AppHandle,
    root: &Path,
) -> Result<(), Box<dyn std::error::Error>> {
    if cfg!(debug_assertions) || app.config().identifier != "com.wasmagick.app" {
        return Ok(());
    }
    let source = root.join("WASMagick.workflow/Contents");
    if !source.exists() {
        return Ok(());
    }
    let destination = app
        .path()
        .home_dir()?
        .join("Library/Services/Edit with WASMagick.workflow/Contents");
    std::fs::create_dir_all(&destination)?;
    for file in ["Info.plist", "document.wflow"] {
        std::fs::copy(source.join(file), destination.join(file))?;
    }
    let _ = std::process::Command::new("/System/Library/CoreServices/pbs")
        .arg("-update")
        .spawn();
    Ok(())
}

#[tauri::command]
fn take_open_dialog(state: tauri::State<'_, DesktopState>) -> bool {
    std::mem::take(&mut state.pending.lock().unwrap().open_dialog)
}

#[tauri::command]
async fn native_call(
    state: tauri::State<'_, DesktopState>,
    method: String,
    payload: Value,
) -> Result<Value, String> {
    let worker = Arc::clone(&state.worker);
    tauri::async_runtime::spawn_blocking(move || worker.call(method, payload))
        .await
        .map_err(|e| e.to_string())?
}

fn file_payload(path: &Path) -> Result<Value, String> {
    let bytes = std::fs::read(path).map_err(|e| e.to_string())?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Invalid file name")?;
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "avif" => "image/avif",
        "bmp" => "image/bmp",
        "tif" | "tiff" => "image/tiff",
        "heic" => "image/heic",
        "heif" => "image/heif",
        _ => "application/octet-stream",
    };
    Ok(json!({"name": name, "type": mime, "data": {"__wasmagickBytes": STANDARD.encode(bytes)}}))
}

fn queue_file(app: &tauri::AppHandle, path: PathBuf) {
    if !path.is_file() {
        return;
    }
    let Some(state) = app.try_state::<DesktopState>() else {
        return;
    };
    let path = state.pending.lock().unwrap().queue_file(path);
    if let Some(path) = path {
        if let Ok(payload) = file_payload(&path) {
            let _ = app.emit("wasmagick-open-file", payload);
        }
    }
}

#[tauri::command]
async fn mark_ready(state: tauri::State<'_, DesktopState>) -> Result<Vec<Value>, String> {
    let files = state.pending.lock().unwrap().mark_ready();
    files.iter().map(|p| file_payload(p)).collect()
}

#[tauri::command]
async fn open_image(app: tauri::AppHandle) -> Result<Option<Value>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let selected = app
            .dialog()
            .file()
            .set_title("Open Image")
            .add_filter(
                "Images",
                &[
                    "png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "avif", "svg",
                    "ico", "heic", "heif", "3fr", "arw", "cr2", "cr3", "crw", "dcr", "dng", "erf",
                    "fff", "iiq", "k25", "kdc", "mef", "mos", "mrw", "nef", "nrw", "orf", "pef",
                    "raf", "raw", "rmf", "rw2", "rwl", "sr2", "srf", "srw", "x3f",
                ],
            )
            .blocking_pick_file();
        selected
            .map(|p| {
                p.into_path()
                    .map_err(|e| e.to_string())
                    .and_then(|p| file_payload(&p))
            })
            .transpose()
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_file(
    app: tauri::AppHandle,
    name: String,
    data: String,
) -> Result<&'static str, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let name = Path::new(&name)
            .file_name()
            .and_then(|v| v.to_str())
            .filter(|v| !v.is_empty())
            .unwrap_or("image.png");
        let last_dir = app
            .state::<DesktopState>()
            .last_saved
            .lock()
            .unwrap()
            .as_ref()
            .and_then(|p| p.parent())
            .map(Path::to_path_buf);
        let mut dialog = app
            .dialog()
            .file()
            .set_title("Save Image")
            .set_file_name(name);
        if let Some(dir) = last_dir {
            dialog = dialog.set_directory(dir);
        }
        let Some(path) = dialog.blocking_save_file() else {
            return Ok("cancelled");
        };
        let path = path.into_path().map_err(|e| e.to_string())?;
        let bytes = STANDARD.decode(data).map_err(|e| e.to_string())?;
        std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
        *app.state::<DesktopState>().last_saved.lock().unwrap() = Some(path);
        Ok("saved")
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn reveal_saved(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(path) = app
        .state::<DesktopState>()
        .last_saved
        .lock()
        .unwrap()
        .as_ref()
    {
        app.opener()
            .reveal_item_in_dir(path)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[derive(Default, serde::Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct MenuUpdate {
    has_image: bool,
    has_processed_image: bool,
    has_unsaved_edits: bool,
    can_undo: bool,
    can_redo: bool,
    has_adjustments: bool,
    is_loading: bool,
    text_editing: bool,
    modal_open: bool,
    file_name: String,
}

#[tauri::command]
fn editor_state(app: tauri::AppHandle, state: MenuUpdate) {
    *app.state::<DesktopState>().dirty.lock().unwrap() = state.has_unsaved_edits;
    #[cfg(target_os = "macos")]
    if let Some(menu) = app.try_state::<macos_menu::EditorMenu>() {
        let has_export = app
            .state::<DesktopState>()
            .last_saved
            .lock()
            .unwrap()
            .is_some();
        menu.update(
            macos_menu::EditorMenuState {
                has_image: state.has_image,
                has_processed_image: state.has_processed_image,
                can_undo: state.can_undo,
                can_redo: state.can_redo,
                has_adjustments: state.has_adjustments,
                is_loading: state.is_loading,
                text_editing: state.text_editing,
                modal_open: state.modal_open,
            },
            has_export,
        );
    }
    if let Some(window) = app.get_webview_window("main") {
        let suffix = if state.file_name.is_empty() {
            String::new()
        } else {
            format!(" - {}", state.file_name)
        };
        let _ = window.set_title(&format!(
            "WASMagick{suffix}{}",
            if state.has_unsaved_edits { " •" } else { "" }
        ));
    }
}

#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Unsupported URL".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            for arg in args.into_iter().skip(1) {
                if arg == "--open-dialog" {
                    if let Some(state) = app.try_state::<DesktopState>() {
                        if state.pending.lock().unwrap().queue_dialog() {
                            let _ = app.emit("wasmagick-open-dialog", ());
                        }
                    }
                } else {
                    let path = PathBuf::from(arg);
                    queue_file(app, if path.is_absolute() { path } else { PathBuf::from(&cwd).join(path) });
                }
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .on_menu_event(|app, event| {
            #[cfg(target_os = "macos")]
            macos_menu::handle_event(app, event.id().as_ref());
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        })
        .plugin(tauri::plugin::Builder::<tauri::Wry>::new("navigation-guard")
            .on_navigation(|_, url| {
                let host = url.host_str().unwrap_or("");
                (url.scheme() == "tauri" && host == "localhost")
                    || (matches!(url.scheme(), "http" | "https") && host == "tauri.localhost")
                    || (cfg!(debug_assertions) && host == "localhost" && url.port() == Some(5173))
            }).build())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if *window.state::<DesktopState>().dirty.lock().unwrap() {
                    api.prevent_close();
                    let window = window.clone();
                    std::thread::spawn(move || {
                        let discard = window.dialog().message("You have unsaved edits. Closing now will discard changes that have not been saved.")
                            .title("Unsaved changes")
                            .kind(tauri_plugin_dialog::MessageDialogKind::Warning)
                            .buttons(tauri_plugin_dialog::MessageDialogButtons::OkCancelCustom("Discard Changes".into(), "Cancel".into()))
                            .blocking_show();
                        if discard {
                            *window.state::<DesktopState>().dirty.lock().unwrap() = false;
                            let _ = window.close();
                        }
                    });
                }
            }
        })
        .setup(|app| {
            #[cfg(target_os = "macos")]
            macos_menu::EditorMenu::install(app)?;
            let resource = app.path().resource_dir()?.join("desktop-runtime");
            let development =
                PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/desktop-runtime");
            let root = if resource.exists() {
                resource
            } else {
                development
            };
            #[cfg(target_os = "macos")]
            if let Err(error) = install_finder_action(app.handle(), &root) {
                eprintln!("Could not install Finder action: {error}");
            }
            let worker = NativeWorker::start(&root).map_err(std::io::Error::other)?;
            app.manage(DesktopState {
                worker: Arc::new(worker),
                pending: Mutex::new(PendingOpen {
                    files: std::env::args_os()
                        .skip(1)
                        .map(PathBuf::from)
                        .filter(|p| p.is_file())
                        .collect(),
                    ready: false,
                    open_dialog: std::env::args().any(|arg| arg == "--open-dialog"),
                }),
                last_saved: Mutex::new(None),
                dirty: Mutex::new(false),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            native_call,
            mark_ready,
            open_image,
            save_file,
            reveal_saved,
            editor_state,
            open_external
            ,take_open_dialog
        ])
        .build(tauri::generate_context!())
        .expect("error while building webview application");
    app.run(|app, event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = event {
            for url in urls {
                if let Ok(path) = url.to_file_path() {
                    queue_file(app, path);
                }
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app, event);
    });
}

#[cfg(test)]
mod pending_open_tests {
    use super::*;
    use std::sync::Barrier;

    #[test]
    fn concurrent_file_and_readiness_are_delivered_once() {
        for _ in 0..1000 {
            let pending = Arc::new(Mutex::new(PendingOpen::default()));
            let barrier = Arc::new(Barrier::new(2));
            let other_pending = Arc::clone(&pending);
            let other_barrier = Arc::clone(&barrier);
            let path = PathBuf::from("image.png");
            let queued_path = path.clone();
            let queue = std::thread::spawn(move || {
                other_barrier.wait();
                other_pending.lock().unwrap().queue_file(queued_path)
            });
            barrier.wait();
            let mut delivered = pending.lock().unwrap().mark_ready();
            delivered.extend(queue.join().unwrap());
            assert_eq!(delivered, vec![path]);
            assert!(pending.lock().unwrap().files.is_empty());
        }
    }

    #[test]
    fn dialog_requests_are_delivered_before_and_after_readiness() {
        let mut pending = PendingOpen::default();
        assert!(!pending.queue_dialog());
        pending.mark_ready();
        assert!(std::mem::take(&mut pending.open_dialog));
        assert!(pending.queue_dialog());
        assert!(!pending.open_dialog);
    }
}
