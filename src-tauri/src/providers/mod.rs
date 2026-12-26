pub mod local;

use serde::{Deserialize, Serialize};

use crate::error::AppResult;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProviderTrackRef {
    pub provider_id: String,
    pub external_id: Option<String>,
    pub uri: String,
}

/// Extension boundary for music sources (local filesystem first, remote providers later).
pub trait MusicProvider {
    fn id(&self) -> &'static str;
    fn display_name(&self) -> &'static str;
    fn is_available(&self) -> bool;
    fn resolve_uri(&self, track: &ProviderTrackRef) -> AppResult<String>;
}
