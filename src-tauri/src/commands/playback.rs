use tauri::ipc::Channel;
use tauri::State;

use crate::audio::fft::VisualizerFrame;
use crate::db::repo::playback::RepeatMode;
use crate::error::AppResult;
use crate::playback::service::PlaybackSnapshot;
use crate::AppState;

#[tauri::command]
pub fn start_visualizer(state: State<'_, AppState>, on_frame: Channel<VisualizerFrame>) {
    state.visualizer.start(on_frame);
}

#[tauri::command]
pub fn stop_visualizer(state: State<'_, AppState>) {
    state.visualizer.stop();
}

#[tauri::command]
pub fn get_playback_snapshot(state: State<'_, AppState>) -> PlaybackSnapshot {
    state.playback.snapshot()
}

#[tauri::command]
pub fn play_track(state: State<'_, AppState>, track_id: i64) -> AppResult<PlaybackSnapshot> {
    state.playback.play_track(track_id)
}

#[tauri::command]
pub fn play_context(
    state: State<'_, AppState>,
    track_ids: Vec<i64>,
    start_index: usize,
    source_context: Option<String>,
) -> AppResult<PlaybackSnapshot> {
    state
        .playback
        .play_context(track_ids, start_index, source_context)
}

#[tauri::command]
pub fn toggle_playback(state: State<'_, AppState>) -> AppResult<PlaybackSnapshot> {
    state.playback.toggle_playback()
}

#[tauri::command]
pub fn pause_playback(state: State<'_, AppState>) -> AppResult<PlaybackSnapshot> {
    state.playback.pause()
}

#[tauri::command]
pub fn resume_playback(state: State<'_, AppState>) -> AppResult<PlaybackSnapshot> {
    state.playback.resume()
}

#[tauri::command]
pub fn next_track(state: State<'_, AppState>) -> AppResult<PlaybackSnapshot> {
    state.playback.next()
}

#[tauri::command]
pub fn previous_track(state: State<'_, AppState>) -> AppResult<PlaybackSnapshot> {
    state.playback.previous()
}

#[tauri::command]
pub fn seek_playback(state: State<'_, AppState>, position_ms: u64) -> AppResult<PlaybackSnapshot> {
    state.playback.seek(position_ms)
}

#[tauri::command]
pub fn set_volume(state: State<'_, AppState>, volume: f32) -> AppResult<PlaybackSnapshot> {
    state.playback.set_volume(volume)
}

#[tauri::command]
pub fn toggle_mute(state: State<'_, AppState>) -> AppResult<PlaybackSnapshot> {
    state.playback.toggle_mute()
}

#[tauri::command]
pub fn set_shuffle(state: State<'_, AppState>, enabled: bool) -> AppResult<PlaybackSnapshot> {
    state.playback.set_shuffle(enabled)
}

#[tauri::command]
pub fn set_repeat(state: State<'_, AppState>, mode: RepeatMode) -> AppResult<PlaybackSnapshot> {
    state.playback.set_repeat(mode)
}

#[tauri::command]
pub fn enqueue_next(state: State<'_, AppState>, track_id: i64) -> AppResult<PlaybackSnapshot> {
    state.playback.enqueue_next(track_id)
}

#[tauri::command]
pub fn enqueue_end(state: State<'_, AppState>, track_id: i64) -> AppResult<PlaybackSnapshot> {
    state.playback.enqueue_end(track_id)
}

#[tauri::command]
pub fn remove_queue_item(state: State<'_, AppState>, index: usize) -> AppResult<PlaybackSnapshot> {
    state.playback.remove_queue_item(index)
}

#[tauri::command]
pub fn reorder_queue(
    state: State<'_, AppState>,
    from_index: usize,
    to_index: usize,
) -> AppResult<PlaybackSnapshot> {
    state.playback.reorder_queue(from_index, to_index)
}

#[tauri::command]
pub fn clear_queue(state: State<'_, AppState>) -> AppResult<PlaybackSnapshot> {
    state.playback.clear_queue()
}
