pub mod audio;
pub mod commands;
pub mod db;
pub mod error;
pub mod paths;
pub mod providers;

use std::sync::Mutex;

use audio::{AudioEngine, StubAudioEngine};
use db::Database;
use paths::AppPaths;
use providers::{local::LocalProvider, MusicProvider};

pub struct AppState {
    pub paths: AppPaths,
    pub db: Database,
    pub audio: Mutex<Box<dyn AudioEngine + Send>>,
    pub providers: Vec<Box<dyn MusicProvider + Send + Sync>>,
}

impl AppState {
    pub fn initialize() -> error::AppResult<Self> {
        let paths = AppPaths::resolve()?;
        paths.ensure_dirs()?;
        let db = Database::open(&paths.db_path)?;

        Ok(Self {
            paths,
            db,
            audio: Mutex::new(Box::new(StubAudioEngine::default())),
            providers: vec![Box::new(LocalProvider::new())],
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState::initialize().expect("failed to initialize Moss backend state");

    tauri::Builder::default()
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::system::get_app_info,
            commands::system::get_settings,
            commands::system::set_setting,
            commands::system::get_library_roots,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Moss desktop application");
}
