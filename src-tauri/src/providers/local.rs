use std::path::PathBuf;

use crate::error::{AppError, AppResult};
use crate::providers::{MusicProvider, ProviderTrackRef, StreamSource};

pub const LOCAL_PROVIDER_ID: &str = "local";

/// Local filesystem music provider.
#[derive(Debug, Default, Clone, Copy)]
pub struct LocalProvider;

impl LocalProvider {
    pub fn new() -> Self {
        Self
    }
}

impl MusicProvider for LocalProvider {
    fn id(&self) -> &'static str {
        LOCAL_PROVIDER_ID
    }

    fn display_name(&self) -> &'static str {
        "Local Library"
    }

    fn is_available(&self) -> bool {
        true
    }

    fn resolve_uri(&self, track: &ProviderTrackRef) -> AppResult<String> {
        if track.provider_id != LOCAL_PROVIDER_ID {
            return Err(AppError::Validation(format!(
                "LocalProvider cannot resolve track for provider '{}'",
                track.provider_id
            )));
        }
        Ok(track.uri.clone())
    }

    fn resolve_stream(&self, track: &ProviderTrackRef) -> AppResult<StreamSource> {
        if track.provider_id != LOCAL_PROVIDER_ID {
            return Err(AppError::Validation(format!(
                "LocalProvider cannot resolve track for provider '{}'",
                track.provider_id
            )));
        }
        let path = PathBuf::from(&track.uri);
        if !path.exists() || !path.is_file() {
            return Err(AppError::NotFound(format!(
                "Audio file not found: {}",
                path.display()
            )));
        }
        Ok(StreamSource::LocalPath(path))
    }
}
