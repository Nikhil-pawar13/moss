pub mod fft;
pub mod pipeline;
pub mod symphonia_engine;

use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use crossbeam_channel::Receiver;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::providers::StreamSource;

/// Audio formats supported in the initial Moss desktop scope.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AudioFormat {
    Mp3,
    Wav,
    Flac,
}

impl AudioFormat {
    pub fn as_str(&self) -> &'static str {
        match self {
            AudioFormat::Mp3 => "mp3",
            AudioFormat::Wav => "wav",
            AudioFormat::Flac => "flac",
        }
    }

    pub fn from_extension(ext: &str) -> Option<Self> {
        match ext.trim().trim_start_matches('.').to_ascii_lowercase().as_str() {
            "mp3" => Some(AudioFormat::Mp3),
            "wav" => Some(AudioFormat::Wav),
            "flac" => Some(AudioFormat::Flac),
            _ => None,
        }
    }

    pub const fn supported_extensions() -> &'static [&'static str] {
        &["mp3", "wav", "flac"]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlaybackState {
    Stopped,
    Loading,
    Playing,
    Paused,
}

impl PlaybackState {
    pub fn as_u8(self) -> u8 {
        match self {
            PlaybackState::Stopped => 0,
            PlaybackState::Loading => 1,
            PlaybackState::Playing => 2,
            PlaybackState::Paused => 3,
        }
    }

    pub fn from_u8(value: u8) -> Self {
        match value {
            1 => PlaybackState::Loading,
            2 => PlaybackState::Playing,
            3 => PlaybackState::Paused,
            _ => PlaybackState::Stopped,
        }
    }
}

/// Asynchronous events emitted by the audio engine thread.
#[derive(Debug, Clone)]
pub enum AudioEvent {
    Ended,
    DeviceError(String),
    DecodeError(String),
}

/// Core audio engine boundary implemented by `SymphoniaEngine` (and `StubAudioEngine` in tests).
pub trait AudioEngine {
    fn load(&mut self, path: &Path) -> AppResult<()>;
    fn load_source(&mut self, source: StreamSource, start_ms: u64, auto_play: bool) -> AppResult<()> {
        let StreamSource::LocalPath(path) = source;
        self.load(&path)?;
        if start_ms > 0 {
            self.seek_ms(start_ms)?;
        }
        if auto_play {
            self.play()?;
        }
        Ok(())
    }
    fn play(&mut self) -> AppResult<()>;
    fn pause(&mut self) -> AppResult<()>;
    fn stop(&mut self) -> AppResult<()>;
    fn seek_ms(&mut self, position_ms: u64) -> AppResult<()>;
    fn set_volume(&mut self, volume: f32) -> AppResult<()>;
    fn set_muted(&mut self, _muted: bool) {}
    fn is_muted(&self) -> bool {
        false
    }
    fn state(&self) -> PlaybackState;
    fn position_ms(&self) -> u64;
    fn duration_ms(&self) -> u64;
    fn volume(&self) -> f32;
    fn take_event_receiver(&mut self) -> Option<Receiver<AudioEvent>> {
        None
    }
    /// Lock-free PCM tap toggle for Phase 5 visualizer FFT hook.
    fn tap_enabled_flag(&self) -> Arc<AtomicBool> {
        Arc::new(AtomicBool::new(false))
    }
}

/// Stub audio engine retained for unit tests and headless fallback.
#[derive(Debug)]
pub struct StubAudioEngine {
    state: PlaybackState,
    volume: f32,
    muted: bool,
}

impl Default for StubAudioEngine {
    fn default() -> Self {
        Self {
            state: PlaybackState::Stopped,
            volume: 1.0,
            muted: false,
        }
    }
}

impl AudioEngine for StubAudioEngine {
    fn load(&mut self, path: &Path) -> AppResult<()> {
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or_default();
        if AudioFormat::from_extension(ext).is_none() {
            return Err(AppError::Validation(format!(
                "Unsupported audio format '.{ext}'. Supported formats: mp3, wav, flac"
            )));
        }
        Err(AppError::NotImplemented(
            "StubAudioEngine does not decode audio".into(),
        ))
    }

    fn play(&mut self) -> AppResult<()> {
        Err(AppError::NotImplemented(
            "StubAudioEngine does not play audio".into(),
        ))
    }

    fn pause(&mut self) -> AppResult<()> {
        Err(AppError::NotImplemented(
            "StubAudioEngine does not pause audio".into(),
        ))
    }

    fn stop(&mut self) -> AppResult<()> {
        self.state = PlaybackState::Stopped;
        Ok(())
    }

    fn seek_ms(&mut self, _position_ms: u64) -> AppResult<()> {
        Err(AppError::NotImplemented(
            "StubAudioEngine does not seek audio".into(),
        ))
    }

    fn set_volume(&mut self, volume: f32) -> AppResult<()> {
        if !(0.0..=1.0).contains(&volume) || !volume.is_finite() {
            return Err(AppError::Validation(
                "Volume must be a finite number between 0.0 and 1.0".into(),
            ));
        }
        self.volume = volume;
        Ok(())
    }

    fn set_muted(&mut self, muted: bool) {
        self.muted = muted;
    }

    fn is_muted(&self) -> bool {
        self.muted
    }

    fn state(&self) -> PlaybackState {
        self.state
    }

    fn position_ms(&self) -> u64 {
        0
    }

    fn duration_ms(&self) -> u64 {
        0
    }

    fn volume(&self) -> f32 {
        self.volume
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_supported_extensions_only() {
        assert_eq!(AudioFormat::from_extension("mp3"), Some(AudioFormat::Mp3));
        assert_eq!(AudioFormat::from_extension(".WAV"), Some(AudioFormat::Wav));
        assert_eq!(AudioFormat::from_extension("Flac"), Some(AudioFormat::Flac));
        assert_eq!(AudioFormat::from_extension("ogg"), None);
        assert_eq!(AudioFormat::from_extension("opus"), None);
    }

    #[test]
    fn stub_engine_reports_not_implemented_for_supported_format() {
        let mut engine = StubAudioEngine::default();
        assert_eq!(engine.state(), PlaybackState::Stopped);
        let err = engine.load(Path::new("song.flac")).unwrap_err();
        assert_eq!(err.code(), "NOT_IMPLEMENTED");
        let err = engine.load(Path::new("song.ogg")).unwrap_err();
        assert_eq!(err.code(), "VALIDATION_ERROR");
    }
}
