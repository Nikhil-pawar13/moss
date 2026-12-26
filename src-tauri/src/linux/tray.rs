use std::sync::Arc;

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::AppHandle;

use crate::db::repo::library::TrackRow;
use crate::error::{AppError, AppResult};
use crate::linux::{quit_app, toggle_main_window};
use crate::playback::service::PlaybackService;

const TRAY_ID: &str = "moss-tray";
const MENU_STATUS: &str = "tray-status";
const MENU_PLAY_PAUSE: &str = "tray-play-pause";
const MENU_NEXT: &str = "tray-next";
const MENU_PREV: &str = "tray-prev";
const MENU_TOGGLE_WINDOW: &str = "tray-toggle-window";
const MENU_QUIT: &str = "tray-quit";

const TRAY_ICON_PNG: &[u8] = include_bytes!("../../icons/tray.png");

#[derive(Clone)]
pub struct TrayHandle {
    status_item: MenuItem<tauri::Wry>,
    _tray: Arc<TrayIcon<tauri::Wry>>,
}

impl TrayHandle {
    pub fn update_track(&self, track: Option<&TrackRow>) {
        let label = format_tray_status(track);
        let _ = self.status_item.set_text(label);
    }
}

pub fn format_tray_status(track: Option<&TrackRow>) -> String {
    match track {
        None => "Moss — Idle".into(),
        Some(t) => match t.artist_name.as_deref() {
            Some(artist) if !artist.trim().is_empty() => format!("{} — {}", t.title, artist),
            _ => t.title.clone(),
        },
    }
}

pub fn setup_system_tray(app: AppHandle, playback: Arc<PlaybackService>) -> AppResult<TrayHandle> {
    let initial_track = playback.snapshot().state.current_track;
    let status_item = MenuItem::with_id(
        &app,
        MENU_STATUS,
        format_tray_status(initial_track.as_ref()),
        false,
        None::<&str>,
    )
    .map_err(|e| AppError::State(format!("tray status item: {e}")))?;

    let sep1 = PredefinedMenuItem::separator(&app)
        .map_err(|e| AppError::State(format!("tray separator: {e}")))?;
    let play_pause = MenuItem::with_id(&app, MENU_PLAY_PAUSE, "Play / Pause", true, None::<&str>)
        .map_err(|e| AppError::State(format!("tray play/pause item: {e}")))?;
    let next = MenuItem::with_id(&app, MENU_NEXT, "Next Track", true, None::<&str>)
        .map_err(|e| AppError::State(format!("tray next item: {e}")))?;
    let prev = MenuItem::with_id(&app, MENU_PREV, "Previous Track", true, None::<&str>)
        .map_err(|e| AppError::State(format!("tray prev item: {e}")))?;
    let sep2 = PredefinedMenuItem::separator(&app)
        .map_err(|e| AppError::State(format!("tray separator: {e}")))?;
    let toggle_win =
        MenuItem::with_id(&app, MENU_TOGGLE_WINDOW, "Show / Hide Moss", true, None::<&str>)
            .map_err(|e| AppError::State(format!("tray toggle item: {e}")))?;
    let quit = MenuItem::with_id(&app, MENU_QUIT, "Quit", true, None::<&str>)
        .map_err(|e| AppError::State(format!("tray quit item: {e}")))?;

    let menu = Menu::with_items(
        &app,
        &[
            &status_item,
            &sep1,
            &play_pause,
            &next,
            &prev,
            &sep2,
            &toggle_win,
            &quit,
        ],
    )
    .map_err(|e| AppError::State(format!("tray menu: {e}")))?;

    let icon = Image::from_bytes(TRAY_ICON_PNG)
        .map_err(|e| AppError::State(format!("tray icon decode: {e}")))?;

    let pb_for_menu = Arc::clone(&playback);
    let tray = TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Moss")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app_handle, event| match event.id().as_ref() {
            MENU_PLAY_PAUSE => {
                let _ = pb_for_menu.toggle_playback();
            }
            MENU_NEXT => {
                let _ = pb_for_menu.next();
            }
            MENU_PREV => {
                let _ = pb_for_menu.previous();
            }
            MENU_TOGGLE_WINDOW => {
                toggle_main_window(app_handle);
            }
            MENU_QUIT => {
                quit_app(app_handle);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray_icon, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray_icon.app_handle());
            }
        })
        .build(&app)
        .map_err(|e| AppError::State(format!("tray icon build: {e}")))?;

    Ok(TrayHandle {
        status_item,
        _tray: Arc::new(tray),
    })
}
