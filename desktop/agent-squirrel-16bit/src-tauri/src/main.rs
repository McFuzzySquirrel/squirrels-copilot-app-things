#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bridge;
mod integration;
mod model;

use bridge::Shared;
use model::{Settings, Status};
use serde::Deserialize;
use serde_json::Value;
use std::sync::{Arc, Mutex};
use tauri::{Manager, State};

struct AppState(Arc<Mutex<Shared>>, Mutex<Option<tauri::PhysicalSize<u32>>>);

#[derive(Deserialize)]
struct SettingInput {
    key: String,
    value: Value,
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> Result<Settings, String> {
    Ok(state
        .0
        .lock()
        .map_err(|_| "Desktop state unavailable")?
        .saved
        .settings
        .clone())
}

#[tauri::command]
fn set_setting(input: SettingInput, state: State<AppState>) -> Result<Settings, String> {
    let mut shared = state.0.lock().map_err(|_| "Desktop state unavailable")?;
    let old = shared.saved.settings.clone();
    shared.saved.settings.set(&input.key, &input.value)?;
    if let Err(error) = shared.save() {
        shared.saved.settings = old;
        return Err(format!("Could not save setting: {error}"));
    }
    Ok(shared.saved.settings.clone())
}

#[tauri::command]
fn get_status(state: State<AppState>) -> Result<Status, String> {
    let mut shared = state.0.lock().map_err(|_| "Desktop state unavailable")?;
    if let Some(error) = &shared.error {
        return Err(error.clone());
    }
    let acorns = shared.saved.acorns;
    Ok(shared.model.status(acorns))
}

#[tauri::command]
fn integration(source: &str, install: bool) -> Result<String, String> {
    integration::configure(source, install)
}

#[tauri::command]
fn get_window_preferences(state: State<AppState>) -> Result<Settings, String> {
    get_settings(state)
}

#[tauri::command]
fn toggle_floating(window: tauri::WebviewWindow, state: State<AppState>) -> Result<bool, String> {
    let mut shared = state.0.lock().map_err(|_| "Desktop state unavailable")?;
    let value = !shared.saved.settings.floating;
    let previous_size = window.inner_size().map_err(|e| e.to_string())?;
    let mut normal_size = state.1.lock().map_err(|_| "Window state unavailable")?;
    window.set_always_on_top(value).map_err(|e| e.to_string())?;
    let resize = if value {
        window.set_size(tauri::LogicalSize::new(300.0, 400.0))
    } else if let Some(size) = *normal_size {
        window.set_size(size)
    } else {
        window.set_size(tauri::LogicalSize::new(460.0, 780.0))
    };
    if let Err(error) = resize {
        window
            .set_always_on_top(!value)
            .map_err(|e| e.to_string())?;
        return Err(format!("Could not resize window: {error}"));
    }
    shared.saved.settings.floating = value;
    if let Err(error) = shared.save() {
        shared.saved.settings.floating = !value;
        window
            .set_always_on_top(!value)
            .map_err(|e| e.to_string())?;
        window.set_size(previous_size).map_err(|e| e.to_string())?;
        return Err(format!("Could not save window mode: {error}"));
    }
    if value {
        *normal_size = Some(previous_size);
    }
    Ok(value)
}

#[tauri::command]
fn toggle_appearance(state: State<AppState>) -> Result<bool, String> {
    let mut shared = state.0.lock().map_err(|_| "Desktop state unavailable")?;
    let value = !shared.saved.settings.transparent;
    shared.saved.settings.transparent = value;
    if let Err(error) = shared.save() {
        shared.saved.settings.transparent = !value;
        return Err(format!("Could not save appearance: {error}"));
    }
    Ok(value)
}

fn main() {
    let mut args = std::env::args();
    let _ = args.next();
    if args.next().as_deref() == Some("--squirrel-hook") {
        if let Some(event) = args.next() {
            if let Err(error) = bridge::hook(&event) {
                eprintln!("Agent Squirrel hook: {error}");
            }
        }
        return;
    }
    let shared = Arc::new(Mutex::new(
        Shared::load().expect("Cannot load desktop companion settings"),
    ));
    bridge::start(shared.clone()).expect("Cannot start desktop companion bridge");
    tauri::Builder::default()
        .manage(AppState(shared, Mutex::new(None)))
        .setup(|app| {
            let state = app.state::<AppState>();
            let floating = state
                .0
                .lock()
                .map_err(|_| "Desktop state unavailable")?
                .saved
                .settings
                .floating;
            if floating {
                let window = app
                    .get_webview_window("main")
                    .ok_or("Missing companion window")?;
                window.set_always_on_top(true)?;
                window.set_size(tauri::LogicalSize::new(300.0, 400.0))?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            set_setting,
            get_status,
            integration,
            get_window_preferences,
            toggle_floating,
            toggle_appearance
        ])
        .run(tauri::generate_context!())
        .expect("Cannot start desktop companion");
}
