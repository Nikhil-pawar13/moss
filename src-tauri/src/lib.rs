pub mod audio;
pub mod commands;
pub mod db;
pub mod error;
pub mod library;
pub mod paths;
pub mod providers;

use std::sync::{Arc, Mutex};

use audio::{AudioEngine, StubAudioEngine};
use db::Database;
use library::scanner::ScanCoordinator;
use library::watcher::LibraryWatcher;
use paths::AppPaths;
use providers::{local::LocalProvider, MusicProvider};
use tauri::Manager;

pub struct AppState {
    pub paths: AppPaths,
    pub db: Arc<Database>,
    pub audio: Mutex<Box<dyn AudioEngine + Send>>,
    pub providers: Vec<Box<dyn MusicProvider + Send + Sync>>,
    pub scan_coordinator: Arc<ScanCoordinator>,
    pub watcher: Mutex<Option<LibraryWatcher>>,
}

impl AppState {
    pub fn initialize() -> error::AppResult<Self> {
        let paths = AppPaths::resolve()?;
        paths.ensure_dirs()?;
        let db = Arc::new(Database::open(&paths.db_path)?);

        Ok(Self {
            paths,
            db,
            audio: Mutex::new(Box::new(StubAudioEngine::default())),
            providers: vec![Box::new(LocalProvider::new())],
            scan_coordinator: Arc::new(ScanCoordinator::new()),
            watcher: Mutex::new(None),
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState::initialize().expect("failed to initialize Moss backend state");

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .setup(|app| {
            let state = app.state::<AppState>();
            match LibraryWatcher::new(
                app.handle().clone(),
                Arc::clone(&state.db),
                state.paths.artwork_dir.clone(),
                Arc::clone(&state.scan_coordinator),
            ) {
                Ok(watcher) => {
                    if let Ok(roots) = db::repo::library::get_library_roots(&state.db) {
                        if let Err(err) = watcher.sync_roots(&roots) {
                            eprintln!("[moss-watcher] initial sync failed: {err}");
                        }
                    }
                    if let Ok(mut slot) = state.watcher.lock() {
                        *slot = Some(watcher);
                    }
                }
                Err(err) => {
                    eprintln!("[moss-watcher] failed to start watcher: {err}");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::get_app_info,
            commands::system::get_settings,
            commands::system::set_setting,
            commands::system::get_library_roots,
            commands::library::add_library_root,
            commands::library::remove_library_root,
            commands::library::scan_library,
            commands::library::get_tracks,
            commands::library::get_albums,
            commands::library::get_album_tracks,
            commands::library::get_artists,
            commands::library::get_artist_tracks,
            commands::library::search_library,
            commands::library::get_library_stats,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Moss desktop application");
}
