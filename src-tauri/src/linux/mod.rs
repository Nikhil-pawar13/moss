pub mod mpris;
pub mod notifications;
pub mod tray;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager};

use crate::db::Database;
use crate::playback::service::{
    PlaybackErrorPayload, PlaybackEventEmitter, PlaybackPositionPayload, PlaybackQueuePayload,
    PlaybackService, PlaybackStatePayload,
};
use crate::AppState;

use self::mpris::MprisHandle;
use self::notifications::NotificationDispatcher;
use self::tray::TrayHandle;

/// Shows, unminimizes, and focuses the main Moss window.
pub fn focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Hides the main window to the tray while halting FFT work and persisting state.
pub fn hide_main_window_to_tray(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        state.visualizer.stop();
        state.playback.persist_on_exit();
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    let _ = app.emit("window:hidden-to-tray", ());
}

/// Toggles the main window: shows/focuses if hidden or unfocused, hides if visible & focused.
pub fn toggle_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or(false);
        let focused = window.is_focused().unwrap_or(false);
        if visible && focused {
            hide_main_window_to_tray(app);
        } else {
            focus_main_window(app);
        }
    }
}

/// Cleanly exits Moss even when `close_to_tray` is enabled.
pub fn quit_app(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        state.is_quitting.store(true, Ordering::Release);
        state.visualizer.stop();
        state.playback.persist_on_exit();
    }
    app.exit(0);
}

/// Bridges `PlaybackService` events to MPRIS2, the system tray, and optional notifications.
pub struct DesktopIntegrationEmitter {
    playback: Arc<PlaybackService>,
    mpris: MprisHandle,
    tray: Option<TrayHandle>,
    notifications: NotificationDispatcher,
}

impl DesktopIntegrationEmitter {
    pub fn new(
        app: AppHandle,
        db: Arc<Database>,
        playback: Arc<PlaybackService>,
        mpris_active: Arc<AtomicBool>,
    ) -> (Self, Option<TrayHandle>) {
        let mpris = mpris::spawn_mpris_server(
            app.clone(),
            Arc::clone(&playback),
            Arc::clone(&mpris_active),
        );
        let tray = match tray::setup_system_tray(app.clone(), Arc::clone(&playback)) {
            Ok(handle) => Some(handle),
            Err(err) => {
                eprintln!("[moss-tray] failed to initialize system tray: {err}");
                None
            }
        };
        let notifications = NotificationDispatcher::new(app, db);
        let emitter = Self {
            playback,
            mpris,
            tray: tray.clone(),
            notifications,
        };
        (emitter, tray)
    }
}

impl PlaybackEventEmitter for DesktopIntegrationEmitter {
    fn emit_state(&self, payload: &PlaybackStatePayload) {
        let can_next = self.playback.can_go_next();
        let can_prev = self.playback.can_go_previous();
        self.mpris.notify_state(payload, can_next, can_prev);
        if let Some(ref tray) = self.tray {
            tray.update_track(payload.current_track.as_ref());
        }
        self.notifications.on_state_changed(payload);
    }

    fn emit_position(&self, _payload: &PlaybackPositionPayload) {
        // Position is polled directly by MPRIS2; never spam D-Bus Signals at 4 Hz.
    }

    fn emit_queue(&self, _payload: &PlaybackQueuePayload) {
        let can_next = self.playback.can_go_next();
        let can_prev = self.playback.can_go_previous();
        self.mpris.notify_queue_caps(can_next, can_prev);
    }

    fn emit_error(&self, _payload: &PlaybackErrorPayload) {}

    fn emit_seeked(&self, position_ms: u64) {
        self.mpris.notify_seeked(position_ms);
    }
}
