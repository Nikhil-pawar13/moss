use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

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

/// Core audio engine boundary.
///
/// Phase 1 defines the trait contract only; decoding and playback via
/// Symphonia + `cpal` (scoped initially to `mp3`, `wav`, `flac`) arrive in Phase 3.
pub trait AudioEngine {
    fn load(&mut self, path: &Path) -> AppResult<()>;
    fn play(&mut self) -> AppResult<()>;
    fn pause(&mut self) -> AppResult<()>;
    fn stop(&mut self) -> AppResult<()>;
    fn seek_ms(&mut self, position_ms: u64) -> AppResult<()>;
    fn set_volume(&mut self, volume: f32) -> AppResult<()>;
    fn state(&self) -> PlaybackState;
    fn position_ms(&self) -> u64;
    fn duration_ms(&self) -> u64;
    fn volume(&self) -> f32;
}

/// Stub audio engine used in Phase 1 before Symphonia + `cpal` integration.
#[derive(Debug)]
pub struct StubAudioEngine {
    state: PlaybackState,
    volume: f32,
}

impl Default for StubAudioEngine {
    fn default() -> Self {
        Self {
            state: PlaybackState::Stopped,
            volume: 1.0,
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
            "Audio decoding backend is scheduled for Phase 3 (Symphonia + cpal)".into(),
        ))
    }

    fn play(&mut self) -> AppResult<()> {
        Err(AppError::NotImplemented(
            "Audio playback backend is scheduled for Phase 3 (Symphonia + cpal)".into(),
        ))
    }

    fn pause(&mut self) -> AppResult<()> {
        Err(AppError::NotImplemented(
            "Audio playback backend is scheduled for Phase 3 (Symphonia + cpal)".into(),
        ))
    }

    fn stop(&mut self) -> AppResult<()> {
        self.state = PlaybackState::Stopped;
        Ok(())
    }

    fn seek_ms(&mut self, _position_ms: u64) -> AppResult<()> {
        Err(AppError::NotImplemented(
            "Audio seeking is scheduled for Phase 3 (Symphonia + cpal)".into(),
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

