use std::fs;
use std::path::{Path, PathBuf};

use directories::BaseDirs;

use crate::error::{AppError, AppResult};

pub const APP_DIR_NAME: &str = "moss";
pub const DB_FILE_NAME: &str = "moss.db";
pub const ARTWORK_DIR_NAME: &str = "artwork";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppPaths {
    pub data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub config_dir: PathBuf,
    pub artwork_dir: PathBuf,
    pub db_path: PathBuf,
}

impl AppPaths {
    /// Resolve XDG base directories (`$XDG_DATA_HOME/moss`, `$XDG_CACHE_HOME/moss`,
    /// `$XDG_CONFIG_HOME/moss`) via the `directories` crate.
    pub fn resolve() -> AppResult<Self> {
        let base_dirs = BaseDirs::new()
            .ok_or_else(|| AppError::Path("Unable to resolve user base directories".into()))?;

        Ok(Self::from_bases(
            base_dirs.data_dir(),
            base_dirs.cache_dir(),
            base_dirs.config_dir(),
        ))
    }

    pub fn from_bases(data_base: &Path, cache_base: &Path, config_base: &Path) -> Self {
        let data_dir = data_base.join(APP_DIR_NAME);
        let cache_dir = cache_base.join(APP_DIR_NAME);
        let config_dir = config_base.join(APP_DIR_NAME);
        let artwork_dir = cache_dir.join(ARTWORK_DIR_NAME);
        let db_path = data_dir.join(DB_FILE_NAME);

        Self {
            data_dir,
            cache_dir,
            config_dir,
            artwork_dir,
            db_path,
        }
    }

    pub fn ensure_dirs(&self) -> AppResult<()> {
        fs::create_dir_all(&self.data_dir)?;
        fs::create_dir_all(&self.cache_dir)?;
        fs::create_dir_all(&self.artwork_dir)?;
        fs::create_dir_all(&self.config_dir)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_xdg_subdirectories_under_moss() {
        let paths = AppPaths::from_bases(
            Path::new("/tmp/xdg/data"),
            Path::new("/tmp/xdg/cache"),
            Path::new("/tmp/xdg/config"),
        );

        assert_eq!(paths.data_dir, PathBuf::from("/tmp/xdg/data/moss"));
        assert_eq!(paths.cache_dir, PathBuf::from("/tmp/xdg/cache/moss"));
        assert_eq!(paths.config_dir, PathBuf::from("/tmp/xdg/config/moss"));
        assert_eq!(
            paths.artwork_dir,
            PathBuf::from("/tmp/xdg/cache/moss/artwork")
        );
        assert_eq!(paths.db_path, PathBuf::from("/tmp/xdg/data/moss/moss.db"));
    }

    #[test]
    fn resolve_returns_moss_suffixed_directories() {
        let paths = AppPaths::resolve().expect("BaseDirs should resolve on Linux");
        assert!(paths.data_dir.ends_with(APP_DIR_NAME));
        assert!(paths.cache_dir.ends_with(APP_DIR_NAME));
        assert!(paths.config_dir.ends_with(APP_DIR_NAME));
        assert_eq!(paths.artwork_dir, paths.cache_dir.join(ARTWORK_DIR_NAME));
        assert_eq!(paths.db_path, paths.data_dir.join(DB_FILE_NAME));
    }
}
