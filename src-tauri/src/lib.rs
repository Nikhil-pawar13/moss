pub mod audio;
pub mod commands;
pub mod db;
pub mod error;
pub mod library;
#[cfg(target_os = "linux")]
pub mod linux;
pub mod paths;
pub mod playback;
pub mod providers;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use audio::fft::VisualizerController;
use audio::symphonia_engine::SymphoniaEngine;
use db::Database;
use library::scanner::ScanCoordinator;
use library::watcher::LibraryWatcher;
use paths::AppPaths;
use playback::service::{PlaybackService, TauriPlaybackEmitter};
use providers::local::LocalProvider;
use tauri::{Manager, RunEvent, WindowEvent};

pub struct AppState {
    pub paths: AppPaths,
    pub db: Arc<Database>,
    pub playback: Arc<PlaybackService>,
    pub visualizer: Arc<VisualizerController>,
    pub scan_coordinator: Arc<ScanCoordinator>,
    pub watcher: Mutex<Option<LibraryWatcher>>,
    pub mpris_active: Arc<AtomicBool>,
    pub is_quitting: AtomicBool,
    #[cfg(target_os = "linux")]
    pub tray: Mutex<Option<linux::tray::TrayHandle>>,
}

impl AppState {
    pub fn initialize() -> error::AppResult<Self> {
        let paths = AppPaths::resolve()?;
        paths.ensure_dirs()?;
        let db = Arc::new(Database::open(&paths.db_path)?);
        let engine = SymphoniaEngine::new();
        let visualizer = engine.visualizer_controller();
        let providers: Vec<Box<dyn providers::MusicProvider + Send + Sync>> =
            vec![Box::new(LocalProvider::new())];
        let playback = Arc::new(PlaybackService::new(
            Arc::clone(&db),
            Box::new(engine),
            providers,
        ));

        Ok(Self {
            paths,
            db,
            playback,
            visualizer,
            scan_coordinator: Arc::new(ScanCoordinator::new()),
            watcher: Mutex::new(None),
            mpris_active: Arc::new(AtomicBool::new(false)),
            is_quitting: AtomicBool::new(false),
            #[cfg(target_os = "linux")]
            tray: Mutex::new(None),
        })
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState::initialize().expect("failed to initialize Moss backend state");

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            #[cfg(target_os = "linux")]
            linux::focus_main_window(app);
            #[cfg(not(target_os = "linux"))]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .setup(|app| {
            let state = app.state::<AppState>();

            // Wire playback emitter, hydrate persisted queue/position in paused state, start 4 Hz monitor.
            state
                .playback
                .set_emitter(Arc::new(TauriPlaybackEmitter::new(app.handle().clone())));
            if let Err(err) = state.playback.hydrate_from_db() {
                eprintln!("[moss-playback] failed to hydrate persisted state: {err}");
            }
            state.playback.start_monitor();

            #[cfg(target_os = "linux")]
            {
                let (desktop_emitter, tray_handle) = linux::DesktopIntegrationEmitter::new(
                    app.handle().clone(),
                    Arc::clone(&state.db),
                    Arc::clone(&state.playback),
                    Arc::clone(&state.mpris_active),
                );
                state.playback.add_emitter(Arc::new(desktop_emitter));
                if let Ok(mut slot) = state.tray.lock() {
                    *slot = tray_handle;
                }
            }

            match LibraryWatcher::new(
                app.handle().clone(),
                Arc::clone(&state.db),
                state.paths.artwork_dir.clone(),
                Arc::clone(&state.scan_coordinator),
            ) {
                Ok(watcher) => {
                    if let Ok(roots) = db::repo::library::get_library_roots(&state.db) {
                        if let Err(err) = watcher.sync_roots(&roots) {
                            eprintln!("[moss-watcher] initial sync failed: {err}");
                        }
                    }
                    if let Ok(mut slot) = state.watcher.lock() {
                        *slot = Some(watcher);
                    }
                }
                Err(err) => {
                    eprintln!("[moss-watcher] failed to start watcher: {err}");
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() != "main" {
                    return;
                }
                let app_handle = window.app_handle();
                if let Some(state) = app_handle.try_state::<AppState>() {
                    let quitting = state.is_quitting.load(Ordering::Acquire);
                    if !quitting && state.db.get_bool_setting("close_to_tray") {
                        api.prevent_close();
                        #[cfg(target_os = "linux")]
                        linux::hide_main_window_to_tray(app_handle);
                        #[cfg(not(target_os = "linux"))]
                        {
                            state.visualizer.stop();
                            state.playback.persist_on_exit();
                            let _ = window.hide();
                        }
                        return;
                    }
                    state.visualizer.stop();
                    state.playback.persist_on_exit();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::system::get_app_info,
            commands::system::get_settings,
            commands::system::set_setting,
            commands::system::get_library_roots,
            commands::library::add_library_root,
            commands::library::remove_library_root,
            commands::library::scan_library,
            commands::library::get_tracks,
            commands::library::get_albums,
            commands::library::get_album_tracks,
            commands::library::get_artists,
            commands::library::get_artist_tracks,
            commands::library::search_library,
            commands::library::get_library_stats,
            commands::playback::get_playback_snapshot,
            commands::playback::play_track,
            commands::playback::play_context,
            commands::playback::toggle_playback,
            commands::playback::pause_playback,
            commands::playback::resume_playback,
            commands::playback::next_track,
            commands::playback::previous_track,
            commands::playback::seek_playback,
            commands::playback::set_volume,
            commands::playback::toggle_mute,
            commands::playback::set_shuffle,
            commands::playback::set_repeat,
            commands::playback::enqueue_next,
            commands::playback::enqueue_end,
            commands::playback::remove_queue_item,
            commands::playback::reorder_queue,
            commands::playback::clear_queue,
            commands::playback::start_visualizer,
            commands::playback::stop_visualizer,
            commands::playlists::list_playlists,
            commands::playlists::get_playlist_tracks,
            commands::playlists::create_playlist,
            commands::playlists::rename_playlist,
            commands::playlists::delete_playlist,
            commands::playlists::add_tracks_to_playlist,
            commands::playlists::remove_playlist_item,
            commands::playlists::reorder_playlist_item,
            commands::favourites::toggle_favourite_track,
            commands::favourites::get_favourite_track_ids,
            commands::favourites::get_favourite_tracks,
            commands::favourites::get_recently_played,
            commands::favourites::get_most_played,
            commands::favourites::clear_play_history,
            commands::favourites::get_home_recommendations,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Moss desktop application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            if let Some(state) = app_handle.try_state::<AppState>() {
                state.visualizer.stop();
                state.playback.persist_on_exit();
            }
        }
    });
}
