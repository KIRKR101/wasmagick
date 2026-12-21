use std::collections::HashMap;
use tauri::{
    App, AppHandle, Manager, Wry,
    menu::{MenuBuilder, MenuItem, MenuItemBuilder, SubmenuBuilder},
};

#[derive(Default, Clone, Copy)]
pub struct EditorMenuState {
    pub has_image: bool,
    pub has_processed_image: bool,
    pub can_undo: bool,
    pub can_redo: bool,
    pub has_adjustments: bool,
    pub is_loading: bool,
    pub text_editing: bool,
    pub modal_open: bool,
}

pub struct EditorMenu {
    items: HashMap<&'static str, MenuItem<Wry>>,
}

impl EditorMenu {
    pub fn install(app: &mut App) -> tauri::Result<()> {
        let mut items = HashMap::new();
        let mut item = |id: &'static str,
                        text: &str,
                        key: Option<&str>,
                        enabled: bool|
         -> tauri::Result<MenuItem<Wry>> {
            let mut builder = MenuItemBuilder::with_id(id, text).enabled(enabled);
            if let Some(key) = key {
                builder = builder.accelerator(key);
            }
            let entry = builder.build(app)?;
            items.insert(id, entry.clone());
            Ok(entry)
        };
        let settings = item("settings", "Settings…", Some("CmdOrCtrl+,"), true)?;
        let quit = item("quit", "Quit WASMagick", Some("CmdOrCtrl+Q"), true)?;
        let open = item("open", "Open Image…", Some("CmdOrCtrl+O"), true)?;
        let close = item("close-image", "Close Image", Some("CmdOrCtrl+W"), false)?;
        let process = item("process", "Process Image", Some("CmdOrCtrl+Enter"), false)?;
        let cancel = item("cancel", "Cancel Processing", None, false)?;
        let save = item("save", "Export Result…", Some("CmdOrCtrl+S"), false)?;
        let reveal = item("reveal", "Show Last Export in Finder", None, false)?;
        let undo = item("undo", "Undo", Some("CmdOrCtrl+Z"), false)?;
        let redo = item("redo", "Redo", Some("CmdOrCtrl+Shift+Z"), false)?;
        let reset = item("reset", "Reset All Adjustments", None, false)?;
        let zoom_in = item("zoom-in", "Zoom In", Some("CmdOrCtrl+="), false)?;
        let zoom_out = item("zoom-out", "Zoom Out", Some("CmdOrCtrl+-"), false)?;
        let fit = item("fit", "Fit to Window", Some("CmdOrCtrl+0"), false)?;
        let split = item("split", "Toggle Split Comparison", None, false)?;
        let shortcuts = item("shortcuts", "Keyboard Shortcuts", None, true)?;
        let github = item("github", "WASMagick on GitHub", None, true)?;
        let app_menu = SubmenuBuilder::new(app, "WASMagick")
            .about(None)
            .separator()
            .item(&settings)
            .separator()
            .services()
            .separator()
            .hide()
            .hide_others()
            .show_all()
            .separator()
            .item(&quit)
            .build()?;
        let file_menu = SubmenuBuilder::new(app, "File")
            .item(&open)
            .item(&close)
            .separator()
            .item(&process)
            .item(&cancel)
            .separator()
            .item(&save)
            .item(&reveal)
            .build()?;
        let edit_menu = SubmenuBuilder::new(app, "Edit")
            .item(&undo)
            .item(&redo)
            .separator()
            .cut()
            .copy()
            .paste()
            .select_all()
            .separator()
            .item(&reset)
            .build()?;
        let view_menu = SubmenuBuilder::new(app, "View")
            .item(&zoom_in)
            .item(&zoom_out)
            .item(&fit)
            .separator()
            .item(&split)
            .separator()
            .fullscreen()
            .build()?;
        let window_menu = SubmenuBuilder::new(app, "Window").minimize().build()?;
        let help_menu = SubmenuBuilder::new(app, "Help")
            .item(&shortcuts)
            .separator()
            .item(&github)
            .build()?;
        let menu = MenuBuilder::new(app)
            .items(&[
                &app_menu,
                &file_menu,
                &edit_menu,
                &view_menu,
                &window_menu,
                &help_menu,
            ])
            .build()?;
        app.set_menu(menu)?;
        app.manage(Self { items });
        Ok(())
    }

    pub fn update(&self, state: EditorMenuState, has_export: bool) {
        for (id, enabled) in availability(state, has_export) {
            if let Some(item) = self.items.get(id) {
                let _ = item.set_enabled(enabled);
            }
        }
    }
}

fn availability(state: EditorMenuState, has_export: bool) -> [(&'static str, bool); 15] {
    let available = !state.modal_open;
    [
        ("open", available),
        ("close-image", available && state.has_image),
        ("process", available && state.has_image && !state.is_loading),
        ("cancel", available && state.is_loading),
        (
            "save",
            available && state.has_processed_image && !state.is_loading,
        ),
        ("reveal", available && has_export),
        ("undo", state.text_editing || (available && state.can_undo)),
        ("redo", state.text_editing || (available && state.can_redo)),
        (
            "reset",
            available && state.has_adjustments && !state.is_loading,
        ),
        ("zoom-in", available && state.has_image),
        ("zoom-out", available && state.has_image),
        ("fit", available && state.has_image),
        ("split", available && state.has_processed_image),
        ("settings", available),
        ("shortcuts", available),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enabled(state: EditorMenuState, id: &str) -> bool {
        availability(state, false)
            .into_iter()
            .find(|(key, _)| *key == id)
            .unwrap()
            .1
    }

    #[test]
    fn reflects_editor_and_text_focus_state() {
        let empty = EditorMenuState::default();
        assert!(enabled(empty, "open"));
        assert!(!enabled(empty, "process"));
        assert!(!enabled(empty, "undo"));
        assert!(!enabled(empty, "reset"));
        assert!(enabled(
            EditorMenuState {
                text_editing: true,
                ..empty
            },
            "undo"
        ));
        let image = EditorMenuState {
            has_image: true,
            has_processed_image: true,
            can_undo: true,
            ..empty
        };
        assert!(enabled(image, "process"));
        assert!(enabled(image, "save"));
        assert!(enabled(image, "undo"));
        assert!(enabled(
            EditorMenuState {
                has_adjustments: true,
                ..image
            },
            "reset"
        ));
        assert!(!enabled(
            EditorMenuState {
                is_loading: true,
                ..image
            },
            "save"
        ));
        assert!(enabled(
            EditorMenuState {
                is_loading: true,
                ..image
            },
            "cancel"
        ));
        assert!(!enabled(
            EditorMenuState {
                modal_open: true,
                ..image
            },
            "process"
        ));
        assert!(enabled(
            EditorMenuState {
                modal_open: true,
                text_editing: true,
                ..empty
            },
            "undo"
        ));
    }
}

pub fn handle_event(app: &AppHandle, id: &str) {
    match id {
        // Close goes through the unsaved-changes guard before the app exits.
        "quit" => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.close();
            } else {
                app.exit(0);
            }
        }
        "github" => {
            use tauri_plugin_opener::OpenerExt;
            let _ = app
                .opener()
                .open_url("https://github.com/KIRKR101/wasmagick", None::<&str>);
        }
        "reveal" => {
            let _ = crate::reveal_saved(app.clone());
        }
        "open" | "close-image" | "process" | "cancel" | "save" | "undo" | "redo" | "reset"
        | "zoom-in" | "zoom-out" | "fit" | "split" | "settings" | "shortcuts" => {
            use tauri::Emitter;
            let _ = app.emit("wasmagick-menu-action", id);
        }
        _ => {}
    }
}
