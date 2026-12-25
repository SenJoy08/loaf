#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod repository;
mod island;
mod global_capture;
mod desktop;
use repository::{Snapshot, Stored};
use std::{fs, path::PathBuf};
use tauri::Manager;

fn db_path(window: &tauri::WebviewWindow) -> Result<PathBuf, String> {
    if window.label() != "main" {
        return Err("Workspace commands require the main window".into());
    }
    let dir = window
        .app_handle()
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("loaf.sqlite3"))
}
#[tauri::command]
fn load_workspace(window: tauri::WebviewWindow) -> Result<Option<serde_json::Value>, String> {
    let path = db_path(&window)?;
    match repository::open(&path).and_then(|mut c| repository::load(&mut c)) {
        Ok(data) => data
            .map(|v| serde_json::to_value(v).map_err(|e| e.to_string()))
            .transpose(),
        Err(error) => {
            // A failed migration/open must not replace existing records or silently switch stores.
            if let Ok(Some(data)) = repository::read_existing(&path) {
                let mut value = serde_json::to_value(data).map_err(|e| e.to_string())?;
                value["readOnly"] = serde_json::Value::String(error);
                Ok(Some(value))
            } else {
                Err(error)
            }
        }
    }
}
#[tauri::command]
fn initialize_workspace(
    window: tauri::WebviewWindow,
    snapshot: Snapshot,
    legacy: String,
) -> Result<Stored, String> {
    repository::initialize(&mut repository::open(&db_path(&window)?)?, snapshot, legacy)
}
#[tauri::command]
fn save_workspace(
    window: tauri::WebviewWindow,
    expected: i64,
    snapshot: Snapshot,
) -> Result<i64, String> {
    repository::save(
        &mut repository::open(&db_path(&window)?)?,
        expected,
        &snapshot,
    )
}
#[tauri::command]
fn export_workspace(window: tauri::WebviewWindow) -> Result<String, String> {
    use std::io::Write;
    let path = db_path(&window)?;
    let value = repository::export(&mut repository::open(&path)?)?;
    let time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let target = path.with_file_name(format!("loaf-export-{time}.json"));
    let json = serde_json::to_vec_pretty(&value).map_err(|e| e.to_string())?;
    let mut file = fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&target)
        .map_err(|e| e.to_string())?;
    file.write_all(&json)
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    Ok(target.to_string_lossy().into_owned())
}
#[tauri::command]
fn backup_workspace(window: tauri::WebviewWindow) -> Result<String, String> {
    let path=db_path(&window)?;
    if !path.is_file(){return Err("Workspace not initialized".into());}
    let stamp=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos();
    let target=path.with_file_name(format!("loaf-recovery-{stamp}.sqlite3"));
    repository::recovery_copy(&mut repository::open(&path)?,&target)?;
    Ok(target.to_string_lossy().into_owned())
}
fn main() {
    #[cfg(windows)] if !desktop::win::single_instance(){return;}
    tauri::Builder::default()
        .manage(island::Island::default())
        .manage(global_capture::Capture::default())
        .manage(desktop::Desktop::default())
        .setup(|app| {global_capture::setup(app.handle());desktop::setup(app.handle());Ok(())})
        .on_window_event(|window,event| {island::window_event(window,event);global_capture::window_event(window,event);desktop::window_event(window,event);})
        .invoke_handler(tauri::generate_handler![
            load_workspace,
            initialize_workspace,
            save_workspace,
            export_workspace, backup_workspace,
            island::island_show, island::island_publish, island::island_read, island::island_action,
            global_capture::capture_open,global_capture::capture_hide,global_capture::capture_shortcut,global_capture::capture_set_shortcut,global_capture::capture_publish,global_capture::capture_read,global_capture::capture_submit,global_capture::capture_take,global_capture::capture_finish,
            desktop::desktop_status,desktop::desktop_preferences,desktop::desktop_startup,desktop::desktop_snooze,desktop::desktop_publish,desktop::desktop_test,desktop::desktop_exit
        ])
        .run(tauri::generate_context!())
        .expect("error while running Loaf");
}
