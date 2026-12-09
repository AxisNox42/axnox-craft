mod ui_custom;
mod commands;
mod datadir;

use axnox_craft::model::{Catalog, Settings};
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

pub struct AppState {
    pub dir: PathBuf,
    pub settings: Mutex<Settings>,
    /// Last catalog read, so install/launch know urls and exe names without fetching again.
    pub catalog: Mutex<Catalog>,
    /// Ids with an install/uninstall running.
    pub busy: Mutex<HashSet<String>>,
    /// AxNox Hub connection (`hub.json`): server and tester token.
    pub hub: Mutex<axnox_craft::hub::HubConfig>,
}

/// Where installers are downloaded to.
pub fn temp_dir() -> PathBuf {
    std::env::temp_dir().join("AxNox Craft")
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = datadir::resolve(app.handle(), "AxNox Craft")?;
            let settings = axnox_craft::settings::load(&dir);
            let hub = axnox_craft::hub::load(&dir);
            // A self-update leaves its setup file behind (it was running when Craft quit).
            std::thread::spawn(|| axnox_craft::ops::clean_temp(&temp_dir()));
            app.manage(AppState {
                dir,
                settings: Mutex::new(settings),
                catalog: Mutex::new(Catalog::default()),
                busy: Mutex::new(HashSet::new()),
                hub: Mutex::new(hub),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_apps,
            commands::install_app,
            commands::uninstall_app,
            commands::launch_app,
            commands::get_settings,
            commands::save_settings,
            commands::open_url,
            commands::hub_status,
            commands::hub_connect,
            commands::hub_disconnect,
            commands::hub_feedback,
            commands::hub_apply,
            commands::hub_cancel_apply,
            commands::hub_admin,
            commands::ui_local,
            commands::ui_reset,
            commands::ui_open_folder,
            commands::ui_packs,
            commands::ui_install,
            commands::ui_upload,
            commands::ui_delete_pack,
        ])
        .run({ let mut ctx = tauri::generate_context!(); ui_custom::apply(&mut ctx, "craft"); ctx })
        .expect("error while running AxNox Craft");
}
