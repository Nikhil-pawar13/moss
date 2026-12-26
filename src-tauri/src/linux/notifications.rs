use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;

use notify_rust::Notification;
use tauri::{AppHandle, Manager};

use crate::audio::PlaybackState;
use crate::db::Database;
use crate::playback::service::PlaybackStatePayload;

pub fn format_notification_body(artist: Option<&str>, album: Option<&str>) -> String {
    let artist = artist.map(str::trim).filter(|s| !s.is_empty());
    let album = album.map(str::trim).filter(|s| !s.is_empty());
    match (artist, album) {
        (Some(a), Some(b)) => format!("{a} — {b}"),
        (Some(a), None) => a.to_string(),
        (None, Some(b)) => b.to_string(),
        (None, None) => "Moss".to_string(),
    }
}

pub struct NotificationDispatcher {
    app: AppHandle,
    db: Arc<Database>,
    last_track_id: Mutex<Option<i64>>,
    last_notification_id: Arc<Mutex<u32>>,
}

impl NotificationDispatcher {
    pub fn new(app: AppHandle, db: Arc<Database>) -> Self {
        Self {
            app,
            db,
            last_track_id: Mutex::new(None),
            last_notification_id: Arc::new(Mutex::new(0)),
        }
    }

    /// Fires a non-blocking Freedesktop notification strictly when enabled,
    /// when a new track starts playing, and when Moss is unfocused or hidden.
    pub fn on_state_changed(&self, payload: &PlaybackStatePayload) {
        let Some(ref track) = payload.current_track else {
            if let Ok(mut slot) = self.last_track_id.lock() {
                *slot = None;
            }
            return;
        };

        if payload.status != PlaybackState::Playing {
            return;
        }

        let is_new_track = match self.last_track_id.lock() {
            Ok(mut slot) => {
                if *slot == Some(track.id) {
                    false
                } else {
                    *slot = Some(track.id);
                    true
                }
            }
            Err(_) => false,
        };

        if !is_new_track {
            return;
        }

        if !self.db.get_bool_setting("notifications_enabled") {
            return;
        }

        let should_notify = match self.app.get_webview_window("main") {
            Some(win) => !win.is_visible().unwrap_or(true) || !win.is_focused().unwrap_or(true),
            None => true,
        };
        if !should_notify {
            return;
        }

        let title = track.title.clone();
        let body = format_notification_body(track.artist_name.as_deref(), track.album_title.as_deref());
        let art_path = track
            .artwork_large_path
            .as_deref()
            .or(track.artwork_thumb_path.as_deref())
            .filter(|p| !p.trim().is_empty() && Path::new(p).exists())
            .map(str::to_string);

        let id_slot = Arc::clone(&self.last_notification_id);
        thread::Builder::new()
            .name("moss-notify".into())
            .spawn(move || {
                let prev_id = id_slot.lock().map(|v| *v).unwrap_or(0);
                let mut notif = Notification::new();
                notif.appname("Moss").summary(&title).body(&body);
                if prev_id > 0 {
                    notif.id(prev_id);
                }
                if let Some(ref path) = art_path {
                    notif.image_path(path);
                }
                if let Ok(handle) = notif.show() {
                    if let Ok(mut slot) = id_slot.lock() {
                        *slot = handle.id();
                    }
                }
            })
            .ok();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_notification_body_cleanly() {
        assert_eq!(
            format_notification_body(Some("Burial"), Some("Untrue")),
            "Burial — Untrue"
        );
        assert_eq!(format_notification_body(Some("Burial"), None), "Burial");
        assert_eq!(format_notification_body(None, Some("Untrue")), "Untrue");
        assert_eq!(format_notification_body(Some("  "), None), "Moss");
    }
}
