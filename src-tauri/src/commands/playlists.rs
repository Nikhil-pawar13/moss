use tauri::State;

use crate::db::repo::playlists::{self, PlaylistSummary, PlaylistTrackItem};
use crate::error::AppResult;
use crate::AppState;

#[tauri::command]
pub fn list_playlists(state: State<'_, AppState>) -> AppResult<Vec<PlaylistSummary>> {
    playlists::list_playlists(&state.db)
}

#[tauri::command]
pub fn get_playlist_tracks(
    state: State<'_, AppState>,
    playlist_id: i64,
) -> AppResult<Vec<PlaylistTrackItem>> {
    playlists::get_playlist_tracks(&state.db, playlist_id)
}

#[tauri::command]
pub fn create_playlist(
    state: State<'_, AppState>,
    name: String,
    description: Option<String>,
) -> AppResult<PlaylistSummary> {
    playlists::create_playlist(&state.db, &name, description)
}

#[tauri::command]
pub fn rename_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    name: String,
    description: Option<String>,
) -> AppResult<PlaylistSummary> {
    playlists::rename_playlist(&state.db, playlist_id, &name, description)
}

#[tauri::command]
pub fn delete_playlist(state: State<'_, AppState>, playlist_id: i64) -> AppResult<()> {
    playlists::delete_playlist(&state.db, playlist_id)
}

#[tauri::command]
pub fn add_tracks_to_playlist(
    state: State<'_, AppState>,
    playlist_id: i64,
    track_ids: Vec<i64>,
) -> AppResult<usize> {
    playlists::add_tracks_to_playlist(&state.db, playlist_id, &track_ids)
}

#[tauri::command]
pub fn remove_playlist_item(
    state: State<'_, AppState>,
    playlist_id: i64,
    position: i64,
) -> AppResult<()> {
    playlists::remove_playlist_item(&state.db, playlist_id, position)
}

#[tauri::command]
pub fn reorder_playlist_item(
    state: State<'_, AppState>,
    playlist_id: i64,
    from_index: usize,
    to_index: usize,
) -> AppResult<()> {
    playlists::reorder_playlist_item(&state.db, playlist_id, from_index, to_index)
}
