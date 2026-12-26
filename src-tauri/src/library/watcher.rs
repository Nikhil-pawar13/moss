use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use tauri::{AppHandle, Emitter};

use crate::db::repo::library::get_library_roots;
use crate::db::{Database, LibraryRoot};
use crate::error::{AppError, AppResult};
use crate::library::scanner::{is_supported_audio_file, scan_roots_sync, ScanCoordinator};

const WATCH_DEBOUNCE_MS: u64 = 1500;

/// Manages live recursive filesystem watching across all active `library_roots`.
pub struct LibraryWatcher {
    debouncer: Mutex<Debouncer<RecommendedWatcher>>,
    watched_paths: Mutex<HashSet<PathBuf>>,
}

impl LibraryWatcher {
    pub fn new(
        app_handle: AppHandle,
        db: Arc<Database>,
        artwork_dir: PathBuf,
        coordinator: Arc<ScanCoordinator>,
    ) -> AppResult<Self> {
        let debouncer = new_debouncer(
            Duration::from_millis(WATCH_DEBOUNCE_MS),
            move |result: DebounceEventResult| {
                let events = match result {
                    Ok(ev) => ev,
                    Err(err) => {
                        eprintln!("[moss-watcher] filesystem watch error: {err}");
                        return;
                    }
                };

                let relevant_paths: Vec<PathBuf> = events
                    .into_iter()
                    .map(|e| e.path)
                    .filter(|p| is_supported_audio_file(p) || !p.exists())
                    .collect();

                if relevant_paths.is_empty() {
                    return;
                }

                let Ok(roots) = get_library_roots(&db) else {
                    return;
                };

                let affected: Vec<LibraryRoot> = roots
                    .into_iter()
                    .filter(|root| {
                        let root_path = Path::new(&root.path);
                        relevant_paths.iter().any(|p| p.starts_with(root_path))
                    })
                    .collect();

                if affected.is_empty() {
                    return;
                }

                let db_clone = Arc::clone(&db);
                let artwork_clone = artwork_dir.clone();
                let coord_clone = Arc::clone(&coordinator);
                let handle_clone = app_handle.clone();

                std::thread::spawn(move || {
                    let Ok(_guard) = coord_clone.try_acquire() else {
                        return;
                    };

                    if let Ok(summary) =
                        scan_roots_sync(&db_clone, &artwork_clone, &affected, |_| {})
                    {
                        if summary.added > 0
                            || summary.updated > 0
                            || summary.removed > 0
                        {
                            let _ = handle_clone.emit("library:updated", &summary);
                        }
                    }
                });
            },
        )
        .map_err(|e| AppError::Watcher(format!("Failed to initialize file watcher: {e}")))?;

        Ok(Self {
            debouncer: Mutex::new(debouncer),
            watched_paths: Mutex::new(HashSet::new()),
        })
    }

    /// Synchronizes watched directories with the current set of enabled library roots.
    pub fn sync_roots(&self, roots: &[LibraryRoot]) -> AppResult<()> {
        let desired: HashSet<PathBuf> = roots
            .iter()
            .filter(|r| r.enabled)
            .map(|r| PathBuf::from(&r.path))
            .filter(|p| p.exists() && p.is_dir())
            .collect();

        let mut watched = self
            .watched_paths
            .lock()
            .map_err(|_| AppError::State("Watcher paths mutex poisoned".into()))?;
        let mut debouncer = self
            .debouncer
            .lock()
            .map_err(|_| AppError::State("Watcher debouncer mutex poisoned".into()))?;

        let watcher = debouncer.watcher();

        for old_path in watched.difference(&desired).cloned().collect::<Vec<_>>() {
            if let Err(err) = watcher.unwatch(&old_path) {
                eprintln!(
                    "[moss-watcher] failed to unwatch '{}': {err}",
                    old_path.display()
                );
            }
            watched.remove(&old_path);
        }

        for new_path in desired.difference(&watched).cloned().collect::<Vec<_>>() {
            if let Err(err) = watcher.watch(&new_path, RecursiveMode::Recursive) {
                eprintln!(
                    "[moss-watcher] failed to watch '{}': {err}",
                    new_path.display()
                );
            } else {
                watched.insert(new_path);
            }
        }

        Ok(())
    }
}
