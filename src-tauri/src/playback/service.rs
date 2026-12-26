use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use crossbeam_channel::Receiver;
use rand::seq::SliceRandom;
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::audio::{AudioEngine, AudioEvent, PlaybackState};
use crate::db::repo::library::TrackRow;
use crate::db::repo::playback::{
    self, PersistedQueueState, RepeatMode,
};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::providers::{MusicProvider, ProviderTrackRef, StreamSource};

const PREVIOUS_RESTART_THRESHOLD_MS: u64 = 3000;
const POSITION_POLL_INTERVAL_MS: u64 = 250;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackStatePayload {
    pub current_track: Option<TrackRow>,
    pub status: PlaybackState,
    pub volume: f32,
    pub muted: bool,
    pub shuffle_enabled: bool,
    pub repeat_mode: RepeatMode,
    pub current_index: Option<usize>,
    pub source_context: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackPositionPayload {
    pub position_ms: u64,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackQueuePayload {
    pub items: Vec<TrackRow>,
    pub current_index: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackErrorPayload {
    pub code: String,
    pub message: String,
    pub track_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackSnapshot {
    pub state: PlaybackStatePayload,
    pub position: PlaybackPositionPayload,
    pub queue: PlaybackQueuePayload,
}

pub trait PlaybackEventEmitter: Send + Sync {
    fn emit_state(&self, payload: &PlaybackStatePayload);
    fn emit_position(&self, payload: &PlaybackPositionPayload);
    fn emit_queue(&self, payload: &PlaybackQueuePayload);
    fn emit_error(&self, payload: &PlaybackErrorPayload);
    fn emit_seeked(&self, _position_ms: u64) {}
}

pub struct TauriPlaybackEmitter {
    handle: AppHandle,
}

impl TauriPlaybackEmitter {
    pub fn new(handle: AppHandle) -> Self {
        Self { handle }
    }
}

impl PlaybackEventEmitter for TauriPlaybackEmitter {
    fn emit_state(&self, payload: &PlaybackStatePayload) {
        let _ = self.handle.emit("playback:state-changed", payload);
    }

    fn emit_position(&self, payload: &PlaybackPositionPayload) {
        let _ = self.handle.emit("playback:position", payload);
    }

    fn emit_queue(&self, payload: &PlaybackQueuePayload) {
        let _ = self.handle.emit("playback:queue-changed", payload);
    }

    fn emit_error(&self, payload: &PlaybackErrorPayload) {
        let _ = self.handle.emit("playback:error", payload);
    }
}

#[derive(Default)]
pub struct NoopPlaybackEmitter;

impl PlaybackEventEmitter for NoopPlaybackEmitter {
    fn emit_state(&self, _payload: &PlaybackStatePayload) {}
    fn emit_position(&self, _payload: &PlaybackPositionPayload) {}
    fn emit_queue(&self, _payload: &PlaybackQueuePayload) {}
    fn emit_error(&self, _payload: &PlaybackErrorPayload) {}
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PrevAction {
    Restart,
    Jump(usize),
    None,
}

/// Pure, hardware-free queue state machine supporting repeat (`off`/`all`/`one`) and shuffle.
#[derive(Debug, Clone, Default)]
pub struct QueueManager {
    pub items: Vec<TrackRow>,
    pub current_index: Option<usize>,
    pub shuffle_enabled: bool,
    pub shuffle_order: Vec<usize>,
    pub repeat_mode: RepeatMode,
    pub source_context: Option<String>,
}

impl QueueManager {
    pub fn set_queue(
        &mut self,
        items: Vec<TrackRow>,
        start_index: usize,
        source_context: Option<String>,
    ) {
        self.items = items;
        self.source_context = source_context;
        self.current_index = if self.items.is_empty() {
            None
        } else {
            Some(start_index.min(self.items.len() - 1))
        };
        self.rebuild_shuffle_order();
    }

    pub fn current_track(&self) -> Option<&TrackRow> {
        self.current_index.and_then(|i| self.items.get(i))
    }

    pub fn enqueue_next(&mut self, track: TrackRow) {
        let insert_at = match self.current_index {
            Some(curr) => (curr + 1).min(self.items.len()),
            None => 0,
        };
        self.items.insert(insert_at, track);
        if self.current_index.is_none() {
            self.current_index = Some(0);
        }
        self.rebuild_shuffle_order();
    }

    pub fn enqueue_end(&mut self, track: TrackRow) {
        self.items.push(track);
        if self.current_index.is_none() {
            self.current_index = Some(0);
        }
        self.rebuild_shuffle_order();
    }

    /// Removes an item at `index`, returning `true` if the active track was removed.
    pub fn remove_item(&mut self, index: usize) -> bool {
        if index >= self.items.len() {
            return false;
        }
        self.items.remove(index);
        let removed_current = self.current_index == Some(index);

        self.current_index = match self.current_index {
            _ if self.items.is_empty() => None,
            Some(curr) if index < curr => Some(curr - 1),
            Some(curr) if curr >= self.items.len() => Some(self.items.len() - 1),
            other => other,
        };
        self.rebuild_shuffle_order();
        removed_current
    }

    pub fn reorder_item(&mut self, from_index: usize, to_index: usize) -> bool {
        let len = self.items.len();
        if from_index >= len || to_index >= len || from_index == to_index {
            return false;
        }
        let item = self.items.remove(from_index);
        self.items.insert(to_index, item);

        self.current_index = self.current_index.map(|curr| {
            if curr == from_index {
                to_index
            } else if from_index < curr && curr <= to_index {
                curr - 1
            } else if to_index <= curr && curr < from_index {
                curr + 1
            } else {
                curr
            }
        });
        self.rebuild_shuffle_order();
        true
    }

    pub fn clear(&mut self) {
        self.items.clear();
        self.shuffle_order.clear();
        self.current_index = None;
        self.source_context = None;
    }

    pub fn set_shuffle(&mut self, enabled: bool) {
        if self.shuffle_enabled != enabled {
            self.shuffle_enabled = enabled;
            self.rebuild_shuffle_order();
        }
    }

    pub fn set_repeat(&mut self, mode: RepeatMode) {
        self.repeat_mode = mode;
    }

    pub fn rebuild_shuffle_order(&mut self) {
        let len = self.items.len();
        if !self.shuffle_enabled || len == 0 {
            self.shuffle_order.clear();
            return;
        }

        let mut rest: Vec<usize> = (0..len)
            .filter(|&i| Some(i) != self.current_index)
            .collect();
        let mut rng = rand::thread_rng();
        rest.shuffle(&mut rng);

        self.shuffle_order.clear();
        if let Some(curr) = self.current_index {
            self.shuffle_order.push(curr);
        }
        self.shuffle_order.extend(rest);
    }

    pub fn next_index(&self, auto_advance: bool) -> Option<usize> {
        let len = self.items.len();
        if len == 0 {
            return None;
        }
        let curr = self.current_index.unwrap_or(0);

        if auto_advance && self.repeat_mode == RepeatMode::One {
            return Some(curr);
        }

        if self.shuffle_enabled && self.shuffle_order.len() == len {
            let pos = self.shuffle_order.iter().position(|&i| i == curr).unwrap_or(0);
            if pos + 1 < len {
                return Some(self.shuffle_order[pos + 1]);
            }
            return if self.repeat_mode == RepeatMode::All {
                Some(self.shuffle_order[0])
            } else {
                None
            };
        }

        if curr + 1 < len {
            Some(curr + 1)
        } else if self.repeat_mode == RepeatMode::All {
            Some(0)
        } else {
            None
        }
    }

    pub fn prev_action(&self, position_ms: u64) -> PrevAction {
        let len = self.items.len();
        if len == 0 {
            return PrevAction::None;
        }
        if position_ms > PREVIOUS_RESTART_THRESHOLD_MS {
            return PrevAction::Restart;
        }
        let curr = self.current_index.unwrap_or(0);

        if self.shuffle_enabled && self.shuffle_order.len() == len {
            let pos = self.shuffle_order.iter().position(|&i| i == curr).unwrap_or(0);
            if pos > 0 {
                return PrevAction::Jump(self.shuffle_order[pos - 1]);
            }
            return if self.repeat_mode == RepeatMode::All {
                PrevAction::Jump(self.shuffle_order[len - 1])
            } else {
                PrevAction::Restart
            };
        }

        if curr > 0 {
            PrevAction::Jump(curr - 1)
        } else if self.repeat_mode == RepeatMode::All {
            PrevAction::Jump(len - 1)
        } else {
            PrevAction::Restart
        }
    }

    pub fn track_ids(&self) -> Vec<i64> {
        self.items.iter().map(|t| t.id).collect()
    }
}

#[derive(Default)]
struct PlaySessionTracker {
    track_id: Option<i64>,
    duration_ms: u64,
    accumulated_ms: u64,
    last_tick: Option<Instant>,
    recorded: bool,
}

impl PlaySessionTracker {
    fn reset_for(&mut self, track_id: i64, duration_ms: u64, playing: bool) {
        self.track_id = Some(track_id);
        self.duration_ms = duration_ms;
        self.accumulated_ms = 0;
        self.last_tick = if playing { Some(Instant::now()) } else { None };
        self.recorded = false;
    }

    fn set_playing(&mut self, playing: bool) {
        if playing {
            if self.last_tick.is_none() {
                self.last_tick = Some(Instant::now());
            }
        } else if let Some(since) = self.last_tick.take() {
            self.accumulated_ms = self
                .accumulated_ms
                .saturating_add(since.elapsed().as_millis() as u64);
        }
    }

    fn tick_and_should_record(&mut self) -> Option<(i64, u64)> {
        if let Some(since) = self.last_tick.replace(Instant::now()) {
            self.accumulated_ms = self
                .accumulated_ms
                .saturating_add(since.elapsed().as_millis() as u64);
        }
        if self.recorded {
            return None;
        }
        let track_id = self.track_id?;
        if playback::should_record_play_history(self.accumulated_ms, self.duration_ms, false) {
            self.recorded = true;
            Some((track_id, self.accumulated_ms))
        } else {
            None
        }
    }

    fn mark_completed(&mut self) -> Option<(i64, u64)> {
        self.set_playing(false);
        let track_id = self.track_id?;
        if self.recorded {
            return None;
        }
        self.recorded = true;
        Some((track_id, self.accumulated_ms.max(self.duration_ms)))
    }
}

pub struct PlaybackService {
    db: Arc<Database>,
    engine: Mutex<Box<dyn AudioEngine + Send>>,
    queue: Mutex<QueueManager>,
    providers: Vec<Box<dyn MusicProvider + Send + Sync>>,
    emitter: Mutex<Arc<dyn PlaybackEventEmitter>>,
    extra_emitters: Mutex<Vec<Arc<dyn PlaybackEventEmitter>>>,
    session: Mutex<PlaySessionTracker>,
    cached_position_ms: Mutex<u64>,
    cached_duration_ms: Mutex<u64>,
    cached_status: Mutex<PlaybackState>,
    volume: Mutex<f32>,
    muted: Mutex<bool>,
    monitor_running: Arc<AtomicBool>,
    monitor_handle: Mutex<Option<JoinHandle<()>>>,
}

impl PlaybackService {
    pub fn new(
        db: Arc<Database>,
        engine: Box<dyn AudioEngine + Send>,
        providers: Vec<Box<dyn MusicProvider + Send + Sync>>,
    ) -> Self {
        Self {
            db,
            engine: Mutex::new(engine),
            queue: Mutex::new(QueueManager::default()),
            providers,
            emitter: Mutex::new(Arc::new(NoopPlaybackEmitter)),
            extra_emitters: Mutex::new(Vec::new()),
            session: Mutex::new(PlaySessionTracker::default()),
            cached_position_ms: Mutex::new(0),
            cached_duration_ms: Mutex::new(0),
            cached_status: Mutex::new(PlaybackState::Stopped),
            volume: Mutex::new(1.0),
            muted: Mutex::new(false),
            monitor_running: Arc::new(AtomicBool::new(false)),
            monitor_handle: Mutex::new(None),
        }
    }

    pub fn set_emitter(&self, emitter: Arc<dyn PlaybackEventEmitter>) {
        if let Ok(mut slot) = self.emitter.lock() {
            *slot = emitter;
        }
    }

    pub fn add_emitter(&self, emitter: Arc<dyn PlaybackEventEmitter>) {
        if let Ok(mut list) = self.extra_emitters.lock() {
            list.push(emitter);
        }
    }

    fn all_emitters(&self) -> Vec<Arc<dyn PlaybackEventEmitter>> {
        let mut out = Vec::with_capacity(2);
        if let Ok(primary) = self.emitter.lock() {
            out.push(Arc::clone(&primary));
        }
        if let Ok(extras) = self.extra_emitters.lock() {
            for e in extras.iter() {
                out.push(Arc::clone(e));
            }
        }
        out
    }

    fn notify_state(&self, payload: &PlaybackStatePayload) {
        for e in self.all_emitters() {
            e.emit_state(payload);
        }
    }

    fn notify_position(&self, payload: &PlaybackPositionPayload) {
        for e in self.all_emitters() {
            e.emit_position(payload);
        }
    }

    fn notify_queue(&self, payload: &PlaybackQueuePayload) {
        for e in self.all_emitters() {
            e.emit_queue(payload);
        }
    }

    fn notify_error(&self, payload: &PlaybackErrorPayload) {
        for e in self.all_emitters() {
            e.emit_error(payload);
        }
    }

    fn notify_seeked(&self, position_ms: u64) {
        for e in self.all_emitters() {
            e.emit_seeked(position_ms);
        }
    }

    pub fn can_go_next(&self) -> bool {
        self.queue
            .lock()
            .map(|q| q.next_index(false).is_some())
            .unwrap_or(false)
    }

    pub fn can_go_previous(&self) -> bool {
        self.queue
            .lock()
            .map(|q| !q.items.is_empty())
            .unwrap_or(false)
    }

    fn resolve_stream_source(&self, track: &TrackRow) -> AppResult<StreamSource> {
        let provider = self
            .providers
            .iter()
            .find(|p| p.id() == track.provider_id)
            .ok_or_else(|| {
                AppError::NotFound(format!(
                    "No music provider registered for '{}'",
                    track.provider_id
                ))
            })?;

        provider.resolve_stream(&ProviderTrackRef {
            provider_id: track.provider_id.clone(),
            external_id: track.external_id.clone(),
            uri: track.path.clone(),
        })
    }

    fn persist_full(&self) {
        let (ids, persisted) = {
            let Ok(q) = self.queue.lock() else { return };
            let pos = self.current_position_ms();
            let vol = self.volume.lock().map(|v| *v).unwrap_or(1.0);
            let muted = self.muted.lock().map(|m| *m).unwrap_or(false);
            (
                q.track_ids(),
                PersistedQueueState {
                    current_index: q.current_index,
                    position_ms: pos,
                    repeat_mode: q.repeat_mode,
                    shuffle_enabled: q.shuffle_enabled,
                    volume: vol,
                    muted,
                },
            )
        };
        if let Err(err) = playback::save_queue_and_state(&self.db, &ids, &persisted) {
            eprintln!("[moss-playback] failed to persist queue state: {err}");
        }
    }

    pub fn persist_on_exit(&self) {
        self.persist_full();
    }

    fn current_position_ms(&self) -> u64 {
        let status = self
            .cached_status
            .lock()
            .map(|s| *s)
            .unwrap_or(PlaybackState::Stopped);
        if status == PlaybackState::Playing {
            if let Ok(eng) = self.engine.lock() {
                let p = eng.position_ms();
                if let Ok(mut cached) = self.cached_position_ms.lock() {
                    *cached = p;
                }
                return p;
            }
        }
        self.cached_position_ms.lock().map(|p| *p).unwrap_or(0)
    }

    fn current_duration_ms(&self) -> u64 {
        self.cached_duration_ms.lock().map(|d| *d).unwrap_or(0)
    }

    fn build_state_payload(&self) -> PlaybackStatePayload {
        let q = self.queue.lock().unwrap();
        let status = *self.cached_status.lock().unwrap();
        let volume = *self.volume.lock().unwrap();
        let muted = *self.muted.lock().unwrap();
        PlaybackStatePayload {
            current_track: q.current_track().cloned(),
            status,
            volume,
            muted,
            shuffle_enabled: q.shuffle_enabled,
            repeat_mode: q.repeat_mode,
            current_index: q.current_index,
            source_context: q.source_context.clone(),
        }
    }

    fn build_queue_payload(&self) -> PlaybackQueuePayload {
        let q = self.queue.lock().unwrap();
        PlaybackQueuePayload {
            items: q.items.clone(),
            current_index: q.current_index,
        }
    }

    fn emit_state_and_position(&self) {
        let state = self.build_state_payload();
        let pos = PlaybackPositionPayload {
            position_ms: self.current_position_ms(),
            duration_ms: self.current_duration_ms(),
        };
        self.notify_state(&state);
        self.notify_position(&pos);
    }

    fn emit_queue(&self) {
        let queue = self.build_queue_payload();
        self.notify_queue(&queue);
    }

    pub fn snapshot(&self) -> PlaybackSnapshot {
        PlaybackSnapshot {
            state: self.build_state_payload(),
            position: PlaybackPositionPayload {
                position_ms: self.current_position_ms(),
                duration_ms: self.current_duration_ms(),
            },
            queue: self.build_queue_payload(),
        }
    }

    /// Loads persisted queue, volume, shuffle/repeat, and exact paused track position from SQLite.
    pub fn hydrate_from_db(&self) -> AppResult<()> {
        let (tracks, state) = playback::load_queue_and_state(&self.db)?;
        {
            let mut q = self.queue.lock().map_err(|_| AppError::State("queue lock".into()))?;
            q.items = tracks;
            q.current_index = state.current_index;
            q.repeat_mode = state.repeat_mode;
            q.shuffle_enabled = state.shuffle_enabled;
            q.rebuild_shuffle_order();
        }
        *self.volume.lock().unwrap() = state.volume;
        *self.muted.lock().unwrap() = state.muted;
        *self.cached_position_ms.lock().unwrap() = state.position_ms;

        if let Ok(mut eng) = self.engine.lock() {
            let _ = eng.set_volume(state.volume);
            eng.set_muted(state.muted);
        }

        let current_track = self.queue.lock().unwrap().current_track().cloned();
        if let Some(track) = current_track {
            let duration_fallback = track.duration_ms.max(0) as u64;
            *self.cached_duration_ms.lock().unwrap() = duration_fallback;
            *self.cached_status.lock().unwrap() = PlaybackState::Paused;

            if let Ok(source) = self.resolve_stream_source(&track) {
                if let Ok(mut eng) = self.engine.lock() {
                    if eng.load_source(source, state.position_ms, false).is_ok() {
                        let actual_dur = eng.duration_ms();
                        if actual_dur > 0 {
                            *self.cached_duration_ms.lock().unwrap() = actual_dur;
                        }
                    }
                }
            }
            self.session.lock().unwrap().reset_for(
                track.id,
                *self.cached_duration_ms.lock().unwrap(),
                false,
            );
        } else {
            *self.cached_duration_ms.lock().unwrap() = 0;
            *self.cached_status.lock().unwrap() = PlaybackState::Stopped;
        }

        Ok(())
    }

    /// Starts the background position emitter (~4 Hz) and engine event listener thread.
    pub fn start_monitor(self: &Arc<Self>) {
        if self
            .monitor_running
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return;
        }

        let event_rx: Option<Receiver<AudioEvent>> = self
            .engine
            .lock()
            .ok()
            .and_then(|mut eng| eng.take_event_receiver());

        let service = Arc::clone(self);
        let running = Arc::clone(&self.monitor_running);
        let handle = thread::Builder::new()
            .name("moss-playback-monitor".into())
            .spawn(move || {
                while running.load(Ordering::Acquire) {
                    if let Some(ref rx) = event_rx {
                        while let Ok(event) = rx.try_recv() {
                            match event {
                                AudioEvent::Ended => {
                                    if let Some((track_id, played_ms)) =
                                        service.session.lock().unwrap().mark_completed()
                                    {
                                        let _ = playback::record_play_history(
                                            &service.db,
                                            track_id,
                                            played_ms,
                                            true,
                                        );
                                    }
                                    service.advance_after_end();
                                }
                                AudioEvent::DeviceError(msg) => {
                                    *service.cached_status.lock().unwrap() = PlaybackState::Paused;
                                    service.session.lock().unwrap().set_playing(false);
                                    service.notify_error(&PlaybackErrorPayload {
                                        code: "AUDIO_DEVICE_ERROR".into(),
                                        message: msg,
                                        track_id: service
                                            .queue
                                            .lock()
                                            .unwrap()
                                            .current_track()
                                            .map(|t| t.id),
                                    });
                                    service.emit_state_and_position();
                                }
                                AudioEvent::DecodeError(msg) => {
                                    service.notify_error(&PlaybackErrorPayload {
                                        code: "AUDIO_DECODE_ERROR".into(),
                                        message: msg,
                                        track_id: service
                                            .queue
                                            .lock()
                                            .unwrap()
                                            .current_track()
                                            .map(|t| t.id),
                                    });
                                }
                            }
                        }
                    }

                    let is_playing =
                        *service.cached_status.lock().unwrap() == PlaybackState::Playing;
                    if is_playing {
                        let pos = if let Ok(eng) = service.engine.lock() {
                            eng.position_ms()
                        } else {
                            *service.cached_position_ms.lock().unwrap()
                        };
                        let dur = *service.cached_duration_ms.lock().unwrap();
                        *service.cached_position_ms.lock().unwrap() = pos;

                        if let Some((track_id, played_ms)) =
                            service.session.lock().unwrap().tick_and_should_record()
                        {
                            let _ = playback::record_play_history(
                                &service.db,
                                track_id,
                                played_ms,
                                false,
                            );
                        }

                        service.notify_position(&PlaybackPositionPayload {
                            position_ms: pos,
                            duration_ms: dur,
                        });
                    }

                    thread::sleep(Duration::from_millis(POSITION_POLL_INTERVAL_MS));
                }
            })
            .expect("failed to spawn playback monitor thread");

        if let Ok(mut slot) = self.monitor_handle.lock() {
            *slot = Some(handle);
        }
    }

    /// Loads & plays starting at `start_index`, auto-advancing on missing/corrupt files
    /// up to `queue.len()` consecutive failures so it never enters an infinite loop.
    pub fn play_from_index(&self, start_index: usize, auto_advance_mode: bool) -> AppResult<()> {
        let len = self.queue.lock().unwrap().items.len();
        if len == 0 {
            return Err(AppError::Validation("Queue is empty".into()));
        }

        let mut candidate = start_index.min(len - 1);
        let mut last_error: Option<AppError> = None;

        for attempts in 0..len {
            let track = {
                let mut q = self.queue.lock().unwrap();
                q.current_index = Some(candidate);
                q.items.get(candidate).cloned()
            };

            let Some(track) = track else { break };

            let load_result = self
                .resolve_stream_source(&track)
                .and_then(|source| self.engine.lock().unwrap().load_source(source, 0, true));

            match load_result {
                Ok(()) => {
                    let dur = {
                        let eng = self.engine.lock().unwrap();
                        let d = eng.duration_ms();
                        if d > 0 {
                            d
                        } else {
                            track.duration_ms.max(0) as u64
                        }
                    };
                    *self.cached_position_ms.lock().unwrap() = 0;
                    *self.cached_duration_ms.lock().unwrap() = dur;
                    *self.cached_status.lock().unwrap() = PlaybackState::Playing;
                    self.session
                        .lock()
                        .unwrap()
                        .reset_for(track.id, dur, true);

                    self.persist_full();
                    self.emit_queue();
                    self.emit_state_and_position();
                    return Ok(());
                }
                Err(err) => {
                    self.notify_error(&PlaybackErrorPayload {
                        code: err.code().into(),
                        message: err.to_string(),
                        track_id: Some(track.id),
                    });
                    last_error = Some(err);

                    // Stop if we've tried every track in the queue.
                    if attempts + 1 >= len {
                        break;
                    }
                    let next_idx = if auto_advance_mode {
                        self.queue.lock().unwrap().next_index(false)
                    } else {
                        let next = (candidate + 1) % len;
                        Some(next)
                    };
                    match next_idx {
                        Some(idx) => candidate = idx,
                        None => break,
                    }
                }
            }
        }

        // All attempted tracks failed: stop cleanly without infinite skipping.
        let _ = self.engine.lock().unwrap().stop();
        *self.cached_status.lock().unwrap() = PlaybackState::Stopped;
        *self.cached_position_ms.lock().unwrap() = 0;
        self.session.lock().unwrap().set_playing(false);
        self.persist_full();
        self.emit_state_and_position();

        Err(last_error.unwrap_or_else(|| AppError::Audio("No playable tracks in queue".into())))
    }

    fn advance_after_end(&self) {
        let next = self.queue.lock().unwrap().next_index(true);
        match next {
            Some(idx) => {
                let _ = self.play_from_index(idx, true);
            }
            None => {
                let _ = self.engine.lock().unwrap().stop();
                *self.cached_status.lock().unwrap() = PlaybackState::Stopped;
                *self.cached_position_ms.lock().unwrap() = 0;
                self.persist_full();
                self.emit_state_and_position();
            }
        }
    }

    pub fn play_track(&self, track_id: i64) -> AppResult<PlaybackSnapshot> {
        let track = playback::get_track_by_id(&self.db, track_id)?
            .ok_or_else(|| AppError::NotFound(format!("Track {track_id} not found")))?;
        {
            let mut q = self.queue.lock().unwrap();
            q.set_queue(vec![track], 0, Some("single".into()));
        }
        self.play_from_index(0, false)?;
        Ok(self.snapshot())
    }

    pub fn play_context(
        &self,
        track_ids: Vec<i64>,
        start_index: usize,
        source_context: Option<String>,
    ) -> AppResult<PlaybackSnapshot> {
        let tracks = playback::get_tracks_by_ids(&self.db, &track_ids)?;
        if tracks.is_empty() {
            return Err(AppError::Validation("No valid tracks found for playback".into()));
        }
        {
            let mut q = self.queue.lock().unwrap();
            q.set_queue(tracks, start_index, source_context);
        }
        self.play_from_index(start_index, false)?;
        Ok(self.snapshot())
    }

    pub fn pause(&self) -> AppResult<PlaybackSnapshot> {
        let pos = self.current_position_ms();
        let _ = self.engine.lock().unwrap().pause();
        *self.cached_position_ms.lock().unwrap() = pos;
        *self.cached_status.lock().unwrap() = PlaybackState::Paused;
        self.session.lock().unwrap().set_playing(false);
        self.persist_full();
        self.emit_state_and_position();
        Ok(self.snapshot())
    }

    /// Stops playback and resets position to 0 while keeping the queue loaded.
    pub fn stop(&self) -> AppResult<PlaybackSnapshot> {
        let _ = self.engine.lock().unwrap().stop();
        *self.cached_position_ms.lock().unwrap() = 0;
        *self.cached_status.lock().unwrap() = PlaybackState::Stopped;
        self.session.lock().unwrap().set_playing(false);
        self.persist_full();
        self.emit_state_and_position();
        self.notify_seeked(0);
        Ok(self.snapshot())
    }

    pub fn resume(&self) -> AppResult<PlaybackSnapshot> {
        let has_track = self.queue.lock().unwrap().current_track().is_some();
        if !has_track {
            return Err(AppError::Validation("No active track to resume".into()));
        }

        let resume_res = {
            let mut eng = self.engine.lock().unwrap();
            eng.play()
        };

        if let Err(err) = resume_res {
            // Re-open current track at cached position if engine didn't have it loaded yet.
            let curr_idx = self.queue.lock().unwrap().current_index.unwrap_or(0);
            let track = self.queue.lock().unwrap().current_track().cloned();
            let pos = *self.cached_position_ms.lock().unwrap();
            if let Some(track) = track {
                if let Ok(source) = self.resolve_stream_source(&track) {
                    if self
                        .engine
                        .lock()
                        .unwrap()
                        .load_source(source, pos, true)
                        .is_ok()
                    {
                        *self.cached_status.lock().unwrap() = PlaybackState::Playing;
                        self.session.lock().unwrap().set_playing(true);
                        self.emit_state_and_position();
                        return Ok(self.snapshot());
                    }
                }
            }
            let _ = curr_idx;
            return Err(err);
        }

        *self.cached_status.lock().unwrap() = PlaybackState::Playing;
        self.session.lock().unwrap().set_playing(true);
        self.emit_state_and_position();
        Ok(self.snapshot())
    }

    pub fn toggle_playback(&self) -> AppResult<PlaybackSnapshot> {
        let status = *self.cached_status.lock().unwrap();
        if status == PlaybackState::Playing {
            self.pause()
        } else if self.queue.lock().unwrap().current_track().is_some() {
            self.resume()
        } else {
            Ok(self.snapshot())
        }
    }

    pub fn next(&self) -> AppResult<PlaybackSnapshot> {
        let next = self.queue.lock().unwrap().next_index(false);
        if let Some(idx) = next {
            self.play_from_index(idx, false)?;
        }
        Ok(self.snapshot())
    }

    pub fn previous(&self) -> AppResult<PlaybackSnapshot> {
        let pos = self.current_position_ms();
        let action = self.queue.lock().unwrap().prev_action(pos);
        match action {
            PrevAction::Restart => {
                self.seek(0)?;
            }
            PrevAction::Jump(idx) => {
                self.play_from_index(idx, false)?;
            }
            PrevAction::None => {}
        }
        Ok(self.snapshot())
    }

    pub fn seek(&self, position_ms: u64) -> AppResult<PlaybackSnapshot> {
        let dur = self.current_duration_ms();
        let clamped = if dur > 0 {
            position_ms.min(dur)
        } else {
            position_ms
        };
        let _ = self.engine.lock().unwrap().seek_ms(clamped);
        *self.cached_position_ms.lock().unwrap() = clamped;
        self.persist_full();
        self.notify_position(&PlaybackPositionPayload {
            position_ms: clamped,
            duration_ms: dur,
        });
        self.notify_seeked(clamped);
        Ok(self.snapshot())
    }

    pub fn set_volume(&self, volume: f32) -> AppResult<PlaybackSnapshot> {
        let clamped = volume.clamp(0.0, 1.0);
        self.engine.lock().unwrap().set_volume(clamped)?;
        *self.volume.lock().unwrap() = clamped;
        self.persist_full();
        self.notify_state(&self.build_state_payload());
        Ok(self.snapshot())
    }

    pub fn toggle_mute(&self) -> AppResult<PlaybackSnapshot> {
        let next_muted = {
            let mut muted = self.muted.lock().unwrap();
            *muted = !*muted;
            *muted
        };
        self.engine.lock().unwrap().set_muted(next_muted);
        self.persist_full();
        self.notify_state(&self.build_state_payload());
        Ok(self.snapshot())
    }

    pub fn set_shuffle(&self, enabled: bool) -> AppResult<PlaybackSnapshot> {
        self.queue.lock().unwrap().set_shuffle(enabled);
        self.persist_full();
        self.notify_state(&self.build_state_payload());
        Ok(self.snapshot())
    }

    pub fn set_repeat(&self, mode: RepeatMode) -> AppResult<PlaybackSnapshot> {
        self.queue.lock().unwrap().set_repeat(mode);
        self.persist_full();
        self.notify_state(&self.build_state_payload());
        Ok(self.snapshot())
    }

    pub fn enqueue_next(&self, track_id: i64) -> AppResult<PlaybackSnapshot> {
        let track = playback::get_track_by_id(&self.db, track_id)?
            .ok_or_else(|| AppError::NotFound(format!("Track {track_id} not found")))?;
        self.queue.lock().unwrap().enqueue_next(track);
        self.persist_full();
        self.emit_queue();
        self.notify_state(&self.build_state_payload());
        Ok(self.snapshot())
    }

    pub fn enqueue_end(&self, track_id: i64) -> AppResult<PlaybackSnapshot> {
        let track = playback::get_track_by_id(&self.db, track_id)?
            .ok_or_else(|| AppError::NotFound(format!("Track {track_id} not found")))?;
        self.queue.lock().unwrap().enqueue_end(track);
        self.persist_full();
        self.emit_queue();
        self.notify_state(&self.build_state_payload());
        Ok(self.snapshot())
    }

    pub fn remove_queue_item(&self, index: usize) -> AppResult<PlaybackSnapshot> {
        let removed_current = self.queue.lock().unwrap().remove_item(index);
        if removed_current {
            let next_idx = self.queue.lock().unwrap().current_index;
            if let Some(idx) = next_idx {
                let was_playing = *self.cached_status.lock().unwrap() == PlaybackState::Playing;
                if was_playing {
                    let _ = self.play_from_index(idx, true);
                }
            } else {
                let _ = self.engine.lock().unwrap().stop();
                *self.cached_status.lock().unwrap() = PlaybackState::Stopped;
                *self.cached_position_ms.lock().unwrap() = 0;
                *self.cached_duration_ms.lock().unwrap() = 0;
            }
        }
        self.persist_full();
        self.emit_queue();
        self.emit_state_and_position();
        Ok(self.snapshot())
    }

    pub fn reorder_queue(&self, from_index: usize, to_index: usize) -> AppResult<PlaybackSnapshot> {
        self.queue.lock().unwrap().reorder_item(from_index, to_index);
        self.persist_full();
        self.emit_queue();
        self.notify_state(&self.build_state_payload());
        Ok(self.snapshot())
    }

    pub fn clear_queue(&self) -> AppResult<PlaybackSnapshot> {
        self.queue.lock().unwrap().clear();
        let _ = self.engine.lock().unwrap().stop();
        *self.cached_status.lock().unwrap() = PlaybackState::Stopped;
        *self.cached_position_ms.lock().unwrap() = 0;
        *self.cached_duration_ms.lock().unwrap() = 0;
        self.session.lock().unwrap().set_playing(false);
        self.persist_full();
        self.emit_queue();
        self.emit_state_and_position();
        Ok(self.snapshot())
    }
}

impl Drop for PlaybackService {
    fn drop(&mut self) {
        self.monitor_running.store(false, Ordering::Release);
        if let Ok(mut slot) = self.monitor_handle.lock() {
            if let Some(handle) = slot.take() {
                let _ = handle.join();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audio::StubAudioEngine;
    use crate::db::repo::library::{add_library_root, upsert_track_in_tx, UpsertTrackInput};
    use crate::providers::local::LocalProvider;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_track(id: i64, title: &str, path: &str, duration_ms: i64) -> TrackRow {
        TrackRow {
            id,
            library_root_id: Some(1),
            provider_id: "local".into(),
            external_id: None,
            path: path.into(),
            title: title.into(),
            artist_id: None,
            artist_name: None,
            album_id: None,
            album_title: None,
            track_number: None,
            disc_number: None,
            year: None,
            genre: None,
            duration_ms,
            sample_rate: Some(44100),
            bitrate_kbps: Some(900),
            format: Some("wav".into()),
            artwork_thumb_path: None,
            artwork_large_path: None,
            dominant_hex: None,
            accent_hex: None,
            replaygain_track_db: None,
            lyrics_path: None,
            created_at: 0,
        }
    }

    fn seed_tracks(db: &Database, dir: &std::path::Path) -> Vec<i64> {
        let root = add_library_root(db, dir.to_str().unwrap()).unwrap();
        let mut ids = Vec::new();
        db.with_conn_mut(|conn| {
            let tx = conn.transaction()?;
            for (idx, name) in ["One", "Two", "Three"].iter().enumerate() {
                upsert_track_in_tx(
                    &tx,
                    &UpsertTrackInput {
                        library_root_id: root.id,
                        path: dir.join(format!("missing_{idx}.wav")).to_string_lossy().into_owned(),
                        title: (*name).into(),
                        artist: Some("Artist".into()),
                        album: Some("Album".into()),
                        album_artist: None,
                        track_number: Some((idx + 1) as i64),
                        disc_number: Some(1),
                        year: Some(2024),
                        genre: None,
                        duration_ms: 180_000,
                        sample_rate: Some(44_100),
                        bitrate_kbps: Some(1411),
                        channels: Some(2),
                        format: "wav".into(),
                        file_size_bytes: 1000,
                        mtime_ms: 1000,
                        artwork_id: None,
                    },
                )?;
                let id: i64 = tx.last_insert_rowid();
                ids.push(id);
            }
            tx.commit()?;
            Ok(())
        })
        .unwrap();
        ids
    }

    #[test]
    fn queue_transitions_repeat_shuffle_remove_and_reorder() {
        let mut q = QueueManager::default();
        q.set_queue(
            vec![
                make_track(1, "A", "/a.wav", 60_000),
                make_track(2, "B", "/b.wav", 60_000),
                make_track(3, "C", "/c.wav", 60_000),
            ],
            0,
            None,
        );

        // Repeat::Off advances 0 -> 1 -> 2 -> None
        assert_eq!(q.next_index(true), Some(1));
        q.current_index = Some(2);
        assert_eq!(q.next_index(true), None);

        // Repeat::All wraps 2 -> 0
        q.set_repeat(RepeatMode::All);
        assert_eq!(q.next_index(true), Some(0));

        // Repeat::One replays current on auto-advance, advances on manual next
        q.set_repeat(RepeatMode::One);
        assert_eq!(q.next_index(true), Some(2));
        assert_eq!(q.next_index(false), None);

        // Previous restarts if position > 3000ms, jumps otherwise
        assert_eq!(q.prev_action(3500), PrevAction::Restart);
        assert_eq!(q.prev_action(1500), PrevAction::Jump(1));

        // Reorder & remove keep current_index tracking the active item
        assert!(q.reorder_item(2, 0));
        assert_eq!(q.current_index, Some(0));
        assert_eq!(q.current_track().unwrap().id, 3);

        q.set_shuffle(true);
        assert_eq!(q.shuffle_order.len(), 3);
        assert_eq!(q.shuffle_order[0], 0);

        assert!(q.remove_item(0));
        assert_eq!(q.items.len(), 2);
        assert_eq!(q.current_index, Some(0));
    }

    #[test]
    fn play_history_threshold_matches_spec() {
        // Long track (180s): threshold = 30s
        assert!(!playback::should_record_play_history(29_999, 180_000, false));
        assert!(playback::should_record_play_history(30_000, 180_000, false));
        // Short track (20s): threshold = half = 10s
        assert!(!playback::should_record_play_history(9_999, 20_000, false));
        assert!(playback::should_record_play_history(10_000, 20_000, false));
        // Natural completion always records
        assert!(playback::should_record_play_history(1_000, 180_000, true));
    }

    #[test]
    fn queue_and_position_persist_and_hydrate_across_restart() {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_persist_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();

        let db = Arc::new(Database::open_in_memory().unwrap());
        let ids = seed_tracks(&db, &dir);

        let state = PersistedQueueState {
            current_index: Some(1),
            position_ms: 42_500,
            repeat_mode: RepeatMode::All,
            shuffle_enabled: true,
            volume: 0.65,
            muted: true,
        };
        playback::save_queue_and_state(&db, &ids, &state).unwrap();

        // Simulate app restart with a fresh PlaybackService instance.
        let restarted = PlaybackService::new(
            Arc::clone(&db),
            Box::new(StubAudioEngine::default()),
            vec![Box::new(LocalProvider::new())],
        );
        restarted.hydrate_from_db().unwrap();
        let snap = restarted.snapshot();

        assert_eq!(snap.queue.items.len(), 3);
        assert_eq!(snap.state.current_index, Some(1));
        assert_eq!(snap.state.current_track.as_ref().unwrap().title, "Two");
        assert_eq!(snap.state.status, PlaybackState::Paused);
        assert_eq!(snap.position.position_ms, 42_500);
        assert_eq!(snap.state.repeat_mode, RepeatMode::All);
        assert!(snap.state.shuffle_enabled);
        assert!((snap.state.volume - 0.65).abs() < 1e-4);
        assert!(snap.state.muted);

        let _ = fs::remove_dir_all(&dir);
    }

    #[derive(Default)]
    struct CountingEmitter {
        errors: Mutex<Vec<PlaybackErrorPayload>>,
    }

    impl PlaybackEventEmitter for CountingEmitter {
        fn emit_state(&self, _payload: &PlaybackStatePayload) {}
        fn emit_position(&self, _payload: &PlaybackPositionPayload) {}
        fn emit_queue(&self, _payload: &PlaybackQueuePayload) {}
        fn emit_error(&self, payload: &PlaybackErrorPayload) {
            self.errors.lock().unwrap().push(payload.clone());
        }
    }

    #[test]
    fn consecutive_failure_skip_cap_prevents_infinite_loop() {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("moss_skip_{}_{}", std::process::id(), nanos));
        fs::create_dir_all(&dir).unwrap();

        let db = Arc::new(Database::open_in_memory().unwrap());
        let ids = seed_tracks(&db, &dir);

        let emitter = Arc::new(CountingEmitter::default());
        let service = PlaybackService::new(
            Arc::clone(&db),
            Box::new(StubAudioEngine::default()),
            vec![Box::new(LocalProvider::new())],
        );
        service.set_emitter(emitter.clone());

        let result = service.play_context(ids, 0, Some("test".into()));
        assert!(result.is_err(), "all missing files should fail cleanly");
        assert_eq!(
            emitter.errors.lock().unwrap().len(),
            3,
            "should attempt each track at most once (capped at queue.len())"
        );
        assert_eq!(service.snapshot().state.status, PlaybackState::Stopped);

        let _ = fs::remove_dir_all(&dir);
    }
}
