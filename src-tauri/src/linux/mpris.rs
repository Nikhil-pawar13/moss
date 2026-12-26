use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use mpris_server::zbus::{fdo, Result as ZbusResult};
use mpris_server::{
    LoopStatus, Metadata, PlaybackStatus, PlayerInterface, Property, RootInterface, Server, Signal,
    Time, TrackId,
};
use tauri::AppHandle;

use crate::audio::PlaybackState;
use crate::db::repo::library::TrackRow;
use crate::db::repo::playback::RepeatMode;
use crate::linux::{focus_main_window, quit_app};
use crate::playback::service::{PlaybackService, PlaybackStatePayload};

pub const MPRIS_BUS_SUFFIX: &str = "moss";
pub const MPRIS_BUS_NAME: &str = "org.mpris.MediaPlayer2.moss";
pub const MPRIS_IDENTITY: &str = "Moss";
pub const MPRIS_DESKTOP_ENTRY: &str = "Moss";

const SUPPORTED_URI_SCHEMES: &[&str] = &["file"];
const SUPPORTED_MIME_TYPES: &[&str] = &["audio/mpeg", "audio/flac", "audio/wav", "audio/x-wav"];

#[derive(Debug)]
enum MprisUpdate {
    StateChanged {
        state: Box<PlaybackStatePayload>,
        can_next: bool,
        can_prev: bool,
    },
    QueueCaps {
        can_next: bool,
        can_prev: bool,
    },
    Seeked(u64),
}

#[derive(Clone)]
pub struct MprisHandle {
    tx: tokio::sync::mpsc::UnboundedSender<MprisUpdate>,
}

impl MprisHandle {
    pub fn notify_state(&self, state: &PlaybackStatePayload, can_next: bool, can_prev: bool) {
        let _ = self.tx.send(MprisUpdate::StateChanged {
            state: Box::new(state.clone()),
            can_next,
            can_prev,
        });
    }

    pub fn notify_queue_caps(&self, can_next: bool, can_prev: bool) {
        let _ = self.tx.send(MprisUpdate::QueueCaps { can_next, can_prev });
    }

    pub fn notify_seeked(&self, position_ms: u64) {
        let _ = self.tx.send(MprisUpdate::Seeked(position_ms));
    }
}

pub fn repeat_to_loop_status(mode: RepeatMode) -> LoopStatus {
    match mode {
        RepeatMode::Off => LoopStatus::None,
        RepeatMode::All => LoopStatus::Playlist,
        RepeatMode::One => LoopStatus::Track,
    }
}

pub fn loop_status_to_repeat(status: LoopStatus) -> RepeatMode {
    match status {
        LoopStatus::None => RepeatMode::Off,
        LoopStatus::Playlist => RepeatMode::All,
        LoopStatus::Track => RepeatMode::One,
    }
}

pub fn playback_state_to_mpris(state: PlaybackState) -> PlaybackStatus {
    match state {
        PlaybackState::Playing => PlaybackStatus::Playing,
        PlaybackState::Paused | PlaybackState::Loading => PlaybackStatus::Paused,
        PlaybackState::Stopped => PlaybackStatus::Stopped,
    }
}

pub fn ms_to_micros(ms: u64) -> i64 {
    ms.saturating_mul(1000).min(i64::MAX as u64) as i64
}

pub fn micros_to_ms(us: i64) -> u64 {
    if us <= 0 {
        0
    } else {
        (us as u64) / 1000
    }
}

/// Formats a valid D-Bus object path for a Moss track ID.
pub fn format_track_object_path(track_id: i64) -> String {
    let safe_id = track_id.max(0);
    format!("/io/moss/track/{safe_id}")
}

/// Converts a local filesystem path into a properly percent-encoded `file://` URL.
pub fn path_to_file_url(path: &str) -> String {
    let mut encoded = String::with_capacity(path.len() + 16);
    encoded.push_str("file://");
    for byte in path.bytes() {
        let keep = byte.is_ascii_alphanumeric()
            || matches!(byte, b'/' | b'-' | b'_' | b'.' | b'~' | b':');
        if keep {
            encoded.push(byte as char);
        } else {
            encoded.push('%');
            encoded.push_str(&format!("{byte:02X}"));
        }
    }
    encoded
}

/// Computes a clamped absolute seek target in milliseconds from a relative microsecond offset.
pub fn clamp_seek_target_ms(current_ms: u64, duration_ms: u64, offset_us: i64) -> u64 {
    let current_us = ms_to_micros(current_ms) as i128;
    let target_us = (current_us + offset_us as i128).max(0);
    let target_ms = (target_us / 1000).min(u64::MAX as i128) as u64;
    if duration_ms > 0 {
        target_ms.min(duration_ms)
    } else {
        target_ms
    }
}

pub fn build_mpris_metadata(track: Option<&TrackRow>) -> Metadata {
    let Some(track) = track else {
        return Metadata::builder().trackid(TrackId::NO_TRACK).build();
    };

    let track_id = TrackId::try_from(format_track_object_path(track.id))
        .unwrap_or(TrackId::NO_TRACK);
    let mut builder = Metadata::builder()
        .trackid(track_id)
        .length(Time::from_micros(ms_to_micros(track.duration_ms.max(0) as u64)))
        .title(track.title.clone());

    if let Some(ref artist) = track.artist_name {
        if !artist.trim().is_empty() {
            builder = builder.artist([artist.clone()]);
        }
    }
    if let Some(ref album) = track.album_title {
        if !album.trim().is_empty() {
            builder = builder.album(album.clone());
        }
    }
    if let Some(art_path) = track
        .artwork_large_path
        .as_deref()
        .or(track.artwork_thumb_path.as_deref())
    {
        if !art_path.trim().is_empty() {
            builder = builder.art_url(path_to_file_url(art_path));
        }
    }
    builder.build()
}

struct MossMprisPlayer {
    app: AppHandle,
    playback: Arc<PlaybackService>,
}

impl RootInterface for MossMprisPlayer {
    async fn raise(&self) -> fdo::Result<()> {
        focus_main_window(&self.app);
        Ok(())
    }

    async fn quit(&self) -> fdo::Result<()> {
        quit_app(&self.app);
        Ok(())
    }

    async fn can_quit(&self) -> fdo::Result<bool> {
        Ok(true)
    }

    async fn fullscreen(&self) -> fdo::Result<bool> {
        Ok(false)
    }

    async fn set_fullscreen(&self, _fullscreen: bool) -> ZbusResult<()> {
        Ok(())
    }

    async fn can_set_fullscreen(&self) -> fdo::Result<bool> {
        Ok(false)
    }

    async fn can_raise(&self) -> fdo::Result<bool> {
        Ok(true)
    }

    async fn has_track_list(&self) -> fdo::Result<bool> {
        Ok(false)
    }

    async fn identity(&self) -> fdo::Result<String> {
        Ok(MPRIS_IDENTITY.into())
    }

    async fn desktop_entry(&self) -> fdo::Result<String> {
        Ok(MPRIS_DESKTOP_ENTRY.into())
    }

    async fn supported_uri_schemes(&self) -> fdo::Result<Vec<String>> {
        Ok(SUPPORTED_URI_SCHEMES
            .iter()
            .map(|s| (*s).to_string())
            .collect())
    }

    async fn supported_mime_types(&self) -> fdo::Result<Vec<String>> {
        Ok(SUPPORTED_MIME_TYPES
            .iter()
            .map(|s| (*s).to_string())
            .collect())
    }
}

impl PlayerInterface for MossMprisPlayer {
    async fn next(&self) -> fdo::Result<()> {
        let _ = self.playback.next();
        Ok(())
    }

    async fn previous(&self) -> fdo::Result<()> {
        let _ = self.playback.previous();
        Ok(())
    }

    async fn pause(&self) -> fdo::Result<()> {
        let _ = self.playback.pause();
        Ok(())
    }

    async fn play_pause(&self) -> fdo::Result<()> {
        let _ = self.playback.toggle_playback();
        Ok(())
    }

    async fn stop(&self) -> fdo::Result<()> {
        let _ = self.playback.stop();
        Ok(())
    }

    async fn play(&self) -> fdo::Result<()> {
        if self.playback.snapshot().state.current_track.is_some() {
            let _ = self.playback.resume();
        }
        Ok(())
    }

    async fn seek(&self, offset: Time) -> fdo::Result<()> {
        let snap = self.playback.snapshot();
        if snap.state.current_track.is_some() {
            let target_ms = clamp_seek_target_ms(
                snap.position.position_ms,
                snap.position.duration_ms,
                offset.as_micros(),
            );
            let _ = self.playback.seek(target_ms);
        }
        Ok(())
    }

    async fn set_position(&self, track_id: TrackId, position: Time) -> fdo::Result<()> {
        let snap = self.playback.snapshot();
        if let Some(track) = snap.state.current_track {
            let expected = format_track_object_path(track.id);
            if track_id.as_str() == expected {
                let target_ms = micros_to_ms(position.as_micros());
                let _ = self.playback.seek(target_ms);
            }
        }
        Ok(())
    }

    async fn open_uri(&self, _uri: String) -> fdo::Result<()> {
        Err(fdo::Error::NotSupported(
            "OpenUri is not supported by Moss".into(),
        ))
    }

    async fn playback_status(&self) -> fdo::Result<PlaybackStatus> {
        Ok(playback_state_to_mpris(self.playback.snapshot().state.status))
    }

    async fn loop_status(&self) -> fdo::Result<LoopStatus> {
        Ok(repeat_to_loop_status(
            self.playback.snapshot().state.repeat_mode,
        ))
    }

    async fn set_loop_status(&self, loop_status: LoopStatus) -> ZbusResult<()> {
        let _ = self
            .playback
            .set_repeat(loop_status_to_repeat(loop_status));
        Ok(())
    }

    async fn rate(&self) -> fdo::Result<f64> {
        Ok(1.0)
    }

    async fn set_rate(&self, _rate: f64) -> ZbusResult<()> {
        Ok(())
    }

    async fn shuffle(&self) -> fdo::Result<bool> {
        Ok(self.playback.snapshot().state.shuffle_enabled)
    }

    async fn set_shuffle(&self, shuffle: bool) -> ZbusResult<()> {
        let _ = self.playback.set_shuffle(shuffle);
        Ok(())
    }

    async fn metadata(&self) -> fdo::Result<Metadata> {
        Ok(build_mpris_metadata(
            self.playback.snapshot().state.current_track.as_ref(),
        ))
    }

    async fn volume(&self) -> fdo::Result<f64> {
        Ok(self.playback.snapshot().state.volume.clamp(0.0, 1.0) as f64)
    }

    async fn set_volume(&self, volume: f64) -> ZbusResult<()> {
        let clamped = volume.clamp(0.0, 1.0) as f32;
        let _ = self.playback.set_volume(clamped);
        Ok(())
    }

    async fn position(&self) -> fdo::Result<Time> {
        Ok(Time::from_micros(ms_to_micros(
            self.playback.snapshot().position.position_ms,
        )))
    }

    async fn minimum_rate(&self) -> fdo::Result<f64> {
        Ok(1.0)
    }

    async fn maximum_rate(&self) -> fdo::Result<f64> {
        Ok(1.0)
    }

    async fn can_go_next(&self) -> fdo::Result<bool> {
        Ok(self.playback.can_go_next())
    }

    async fn can_go_previous(&self) -> fdo::Result<bool> {
        Ok(self.playback.can_go_previous())
    }

    async fn can_play(&self) -> fdo::Result<bool> {
        Ok(self.playback.snapshot().state.current_track.is_some())
    }

    async fn can_pause(&self) -> fdo::Result<bool> {
        Ok(self.playback.snapshot().state.current_track.is_some())
    }

    async fn can_seek(&self) -> fdo::Result<bool> {
        Ok(self.playback.snapshot().state.current_track.is_some())
    }

    async fn can_control(&self) -> fdo::Result<bool> {
        Ok(true)
    }
}

/// Spawns the MPRIS2 D-Bus server on Tauri's async runtime.
/// Fails gracefully with a logged warning when the session bus is unavailable.
pub fn spawn_mpris_server(
    app: AppHandle,
    playback: Arc<PlaybackService>,
    mpris_active: Arc<AtomicBool>,
) -> MprisHandle {
    let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<MprisUpdate>();

    tauri::async_runtime::spawn(async move {
        let player = MossMprisPlayer {
            app,
            playback: Arc::clone(&playback),
        };
        let server = match Server::new(MPRIS_BUS_SUFFIX, player).await {
            Ok(srv) => srv,
            Err(err) => {
                mpris_active.store(false, Ordering::Release);
                eprintln!(
                    "[moss-mpris] failed to register {MPRIS_BUS_NAME} on session D-Bus: {err}"
                );
                return;
            }
        };

        mpris_active.store(true, Ordering::Release);

        // Emit initial hydrated state so connected media applets see accurate metadata immediately.
        let initial = playback.snapshot();
        let has_track = initial.state.current_track.is_some();
        let _ = server
            .properties_changed([
                Property::PlaybackStatus(playback_state_to_mpris(initial.state.status)),
                Property::LoopStatus(repeat_to_loop_status(initial.state.repeat_mode)),
                Property::Shuffle(initial.state.shuffle_enabled),
                Property::Volume(initial.state.volume.clamp(0.0, 1.0) as f64),
                Property::Metadata(build_mpris_metadata(initial.state.current_track.as_ref())),
                Property::CanGoNext(playback.can_go_next()),
                Property::CanGoPrevious(playback.can_go_previous()),
                Property::CanPlay(has_track),
                Property::CanPause(has_track),
                Property::CanSeek(has_track),
            ])
            .await;

        while let Some(update) = rx.recv().await {
            match update {
                MprisUpdate::StateChanged {
                    state,
                    can_next,
                    can_prev,
                } => {
                    let has_track = state.current_track.is_some();
                    if let Err(err) = server
                        .properties_changed([
                            Property::PlaybackStatus(playback_state_to_mpris(state.status)),
                            Property::LoopStatus(repeat_to_loop_status(state.repeat_mode)),
                            Property::Shuffle(state.shuffle_enabled),
                            Property::Volume(state.volume.clamp(0.0, 1.0) as f64),
                            Property::Metadata(build_mpris_metadata(state.current_track.as_ref())),
                            Property::CanGoNext(can_next),
                            Property::CanGoPrevious(can_prev),
                            Property::CanPlay(has_track),
                            Property::CanPause(has_track),
                            Property::CanSeek(has_track),
                        ])
                        .await
                    {
                        eprintln!("[moss-mpris] failed to emit PropertiesChanged: {err}");
                    }
                }
                MprisUpdate::QueueCaps { can_next, can_prev } => {
                    let _ = server
                        .properties_changed([
                            Property::CanGoNext(can_next),
                            Property::CanGoPrevious(can_prev),
                        ])
                        .await;
                }
                MprisUpdate::Seeked(pos_ms) => {
                    if let Err(err) = server
                        .emit(Signal::Seeked {
                            position: Time::from_micros(ms_to_micros(pos_ms)),
                        })
                        .await
                    {
                        eprintln!("[moss-mpris] failed to emit Seeked signal: {err}");
                    }
                }
            }
        }
    });

    MprisHandle { tx }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_track(id: i64, art: Option<&str>) -> TrackRow {
        TrackRow {
            id,
            library_root_id: Some(1),
            provider_id: "local".into(),
            external_id: None,
            path: "/music/my song.flac".into(),
            title: "Archangel".into(),
            artist_id: Some(1),
            artist_name: Some("Burial".into()),
            album_id: Some(1),
            album_title: Some("Untrue".into()),
            track_number: Some(2),
            disc_number: Some(1),
            year: Some(2007),
            genre: Some("Electronic".into()),
            duration_ms: 238_000,
            sample_rate: Some(44_100),
            bitrate_kbps: Some(900),
            format: Some("flac".into()),
            artwork_thumb_path: art.map(str::to_string),
            artwork_large_path: art.map(str::to_string),
            dominant_hex: None,
            accent_hex: None,
            replaygain_track_db: None,
            lyrics_path: None,
            created_at: 0,
        }
    }

    #[test]
    fn loop_status_round_trips_bidirectionally() {
        for mode in [RepeatMode::Off, RepeatMode::All, RepeatMode::One] {
            let status = repeat_to_loop_status(mode);
            assert_eq!(loop_status_to_repeat(status), mode);
        }
        assert_eq!(repeat_to_loop_status(RepeatMode::Off), LoopStatus::None);
        assert_eq!(
            repeat_to_loop_status(RepeatMode::All),
            LoopStatus::Playlist
        );
        assert_eq!(repeat_to_loop_status(RepeatMode::One), LoopStatus::Track);
    }

    #[test]
    fn time_conversion_and_clamped_seek_helpers() {
        assert_eq!(ms_to_micros(238_000), 238_000_000);
        assert_eq!(micros_to_ms(238_000_000), 238_000);
        assert_eq!(micros_to_ms(-5_000), 0);

        // Relative forward and backward seeks clamped cleanly to [0, duration_ms]
        assert_eq!(clamp_seek_target_ms(10_000, 60_000, 5_000_000), 15_000);
        assert_eq!(clamp_seek_target_ms(3_000, 60_000, -10_000_000), 0);
        assert_eq!(clamp_seek_target_ms(55_000, 60_000, 20_000_000), 60_000);
    }

    #[test]
    fn track_object_path_and_file_url_formatting() {
        assert_eq!(format_track_object_path(42), "/io/moss/track/42");
        assert_eq!(format_track_object_path(-1), "/io/moss/track/0");
        assert!(TrackId::try_from(format_track_object_path(42)).is_ok());

        assert_eq!(
            path_to_file_url("/home/user/.cache/moss/artwork/my cover #1.jpg"),
            "file:///home/user/.cache/moss/artwork/my%20cover%20%231.jpg"
        );
    }

    #[test]
    fn builds_complete_mpris_metadata_and_no_track_fallback() {
        let empty = build_mpris_metadata(None);
        assert_eq!(empty.trackid(), Some(TrackId::NO_TRACK));

        let track = sample_track(7, Some("/tmp/cover art.jpg"));
        let meta = build_mpris_metadata(Some(&track));
        assert_eq!(meta.trackid().unwrap().as_str(), "/io/moss/track/7");
        assert_eq!(meta.length(), Some(Time::from_micros(238_000_000)));
        assert_eq!(meta.title(), Some("Archangel"));
        assert_eq!(meta.artist(), Some(vec!["Burial".to_string()]));
        assert_eq!(meta.album(), Some("Untrue"));
        assert_eq!(meta.art_url().as_deref(), Some("file:///tmp/cover%20art.jpg"));
    }
}
