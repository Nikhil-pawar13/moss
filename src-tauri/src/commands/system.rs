use std::collections::BTreeMap;
use std::sync::atomic::Ordering;

use serde::Serialize;
use tauri::State;

use crate::audio::AudioFormat;
use crate::db::{LibraryRoot, SettingEntry};
use crate::error::AppResult;
use crate::AppState;

pub const DEFAULT_MPRIS_BUS_NAME: &str = "org.mpris.MediaPlayer2.moss";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: String,
    pub data_dir: String,
    pub cache_dir: String,
    pub config_dir: String,
    pub db_path: String,
    pub schema_version: i64,
    pub supported_formats: Vec<String>,
    pub mpris_bus_name: String,
    pub mpris_active: bool,
}

#[tauri::command]
pub fn get_app_info(state: State<'_, AppState>) -> AppResult<AppInfo> {
    let schema_version = state.db.schema_version()?;

    Ok(AppInfo {
        name: "Moss".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        platform: std::env::consts::OS.into(),
        data_dir: state.paths.data_dir.to_string_lossy().into_owned(),
        cache_dir: state.paths.cache_dir.to_string_lossy().into_owned(),
        config_dir: state.paths.config_dir.to_string_lossy().into_owned(),
        db_path: state.paths.db_path.to_string_lossy().into_owned(),
        schema_version,
        supported_formats: AudioFormat::supported_extensions()
            .iter()
            .map(|ext| (*ext).to_string())
            .collect(),
        mpris_bus_name: DEFAULT_MPRIS_BUS_NAME.into(),
        mpris_active: state.mpris_active.load(Ordering::Acquire),
    })
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> AppResult<BTreeMap<String, String>> {
    state.db.get_settings()
}

#[tauri::command]
pub fn set_setting(
    state: State<'_, AppState>,
    key: String,
    value: String,
) -> AppResult<SettingEntry> {
    state.db.set_setting(&key, &value)
}

#[tauri::command]
pub fn get_library_roots(state: State<'_, AppState>) -> AppResult<Vec<LibraryRoot>> {
    state.db.get_library_roots()
}
