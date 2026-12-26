use crate::error::{AppError, AppResult};
use crate::providers::{MusicProvider, ProviderTrackRef};

pub const LOCAL_PROVIDER_ID: &str = "local";

/// Local filesystem music provider (implementation deferred to Phase 2 indexing).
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
        Err(AppError::NotImplemented(
            "LocalProvider URI resolution will be implemented in Phase 2".into(),
        ))
    }
}
