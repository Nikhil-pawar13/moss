use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::db::repo::library::{
    self, AlbumSummary, ArtistSummary, LibraryStats, TrackQuery, TrackRow,
};
use crate::db::{Database, LibraryRoot};
use crate::error::AppResult;
use crate::library::scanner::{scan_roots_sync, ScanCoordinator};
use crate::AppState;

fn spawn_library_scan(
    app_handle: AppHandle,
    db: Arc<Database>,
    artwork_dir: std::path::PathBuf,
    coordinator: Arc<ScanCoordinator>,
    roots: Vec<LibraryRoot>,
) -> AppResult<()> {
    let guard = coordinator.try_acquire()?;

    std::thread::spawn(move || {
        let _guard = guard;
        let result = scan_roots_sync(&db, &artwork_dir, &roots, |progress| {
            let _ = app_handle.emit("library:scan-progress", progress);
        });

        match result {
            Ok(summary) => {
                let _ = app_handle.emit("library:scan-complete", &summary);
                let _ = app_handle.emit("library:updated", &summary);
            }
            Err(err) => {
                eprintln!("[moss-scanner] scan failed: {err}");
            }
        }
    });

    Ok(())
}

fn sync_watcher(state: &AppState) {
    if let Ok(roots) = library::get_library_roots(&state.db) {
        if let Ok(guard) = state.watcher.lock() {
            if let Some(watcher) = guard.as_ref() {
                if let Err(err) = watcher.sync_roots(&roots) {
                    eprintln!("[moss-watcher] failed to sync roots: {err}");
                }
            }
        }
    }
}

#[tauri::command]
pub fn add_library_root(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> AppResult<LibraryRoot> {
    let root = library::add_library_root(&state.db, &path)?;
    sync_watcher(&state);

    let _ = spawn_library_scan(
        app_handle,
        Arc::clone(&state.db),
        state.paths.artwork_dir.clone(),
        Arc::clone(&state.scan_coordinator),
        vec![root.clone()],
    );

    Ok(root)
}

#[tauri::command]
pub fn remove_library_root(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> AppResult<()> {
    library::remove_library_root(&state.db, id)?;
    sync_watcher(&state);
    let _ = app_handle.emit("library:updated", id);
    Ok(())
}

#[tauri::command]
pub fn scan_library(app_handle: AppHandle, state: State<'_, AppState>) -> AppResult<()> {
    let roots = library::get_library_roots(&state.db)?;
    spawn_library_scan(
        app_handle,
        Arc::clone(&state.db),
        state.paths.artwork_dir.clone(),
        Arc::clone(&state.scan_coordinator),
        roots,
    )
}

#[tauri::command]
pub fn get_tracks(state: State<'_, AppState>, query: Option<TrackQuery>) -> AppResult<Vec<TrackRow>> {
    library::get_tracks(&state.db, query)
}

#[tauri::command]
pub fn get_albums(state: State<'_, AppState>) -> AppResult<Vec<AlbumSummary>> {
    library::get_albums(&state.db)
}

#[tauri::command]
pub fn get_album_tracks(state: State<'_, AppState>, album_id: i64) -> AppResult<Vec<TrackRow>> {
    library::get_album_tracks(&state.db, album_id)
}

#[tauri::command]
pub fn get_artists(state: State<'_, AppState>) -> AppResult<Vec<ArtistSummary>> {
    library::get_artists(&state.db)
}

#[tauri::command]
pub fn get_artist_tracks(state: State<'_, AppState>, artist_id: i64) -> AppResult<Vec<TrackRow>> {
    library::get_artist_tracks(&state.db, artist_id)
}

#[tauri::command]
pub fn search_library(state: State<'_, AppState>, query: String) -> AppResult<Vec<TrackRow>> {
    library::search_library(&state.db, &query)
}

#[tauri::command]
pub fn get_library_stats(state: State<'_, AppState>) -> AppResult<LibraryStats> {
    library::get_library_stats(&state.db)
}
