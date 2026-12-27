use tauri::State;

use crate::db::repo::favourites;
use crate::db::repo::history::{self, MostPlayedTrack};
use crate::db::repo::library::TrackRow;
use crate::error::AppResult;
use crate::AppState;

#[tauri::command]
pub fn toggle_favourite_track(state: State<'_, AppState>, track_id: i64) -> AppResult<bool> {
    favourites::toggle_favourite_track(&state.db, track_id)
}

#[tauri::command]
pub fn get_favourite_track_ids(state: State<'_, AppState>) -> AppResult<Vec<i64>> {
    favourites::get_favourite_track_ids(&state.db)
}

#[tauri::command]
pub fn get_favourite_tracks(state: State<'_, AppState>) -> AppResult<Vec<TrackRow>> {
    favourites::get_favourite_tracks(&state.db)
}

#[tauri::command]
pub fn get_recently_played(
    state: State<'_, AppState>,
    limit: Option<usize>,
) -> AppResult<Vec<TrackRow>> {
    history::get_recently_played(&state.db, limit.unwrap_or(20))
}

#[tauri::command]
pub fn get_most_played(
    state: State<'_, AppState>,
    limit: Option<usize>,
) -> AppResult<Vec<MostPlayedTrack>> {
    history::get_most_played(&state.db, limit.unwrap_or(20))
}

#[tauri::command]
pub fn clear_play_history(state: State<'_, AppState>) -> AppResult<usize> {
    history::clear_play_history(&state.db)
}

#[tauri::command]
pub fn get_home_recommendations(
    state: State<'_, AppState>,
    limit: Option<usize>,
) -> AppResult<Vec<TrackRow>> {
    history::get_home_recommendations(&state.db, limit.unwrap_or(8))
}
