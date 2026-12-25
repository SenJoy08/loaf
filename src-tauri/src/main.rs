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
    attachment_payloads: Option<Vec<repository::AttachmentPayload>>,
) -> Result<i64, String> {
    repository::save_with_attachments(
        &mut repository::open(&db_path(&window)?)?,
        expected,
        &snapshot,
        &attachment_payloads.unwrap_or_default(),
    )
}
#[derive(serde::Serialize)]
struct ClipboardFile { name:String, mime:String, data:String }
#[tauri::command]
async fn paste_note_files()->Result<Vec<ClipboardFile>,String>{
    #[cfg(windows)] {
        use windows_sys::Win32::{System::DataExchange::{OpenClipboard,CloseClipboard,GetClipboardData},UI::Shell::DragQueryFileW};
        use std::os::windows::ffi::OsStringExt;
        use base64::{Engine as _,engine::general_purpose::STANDARD};
        let paths={
            if unsafe{OpenClipboard(std::ptr::null_mut())}==0{return Err("Windows clipboard is busy".into());}
            struct Close;impl Drop for Close{fn drop(&mut self){unsafe{CloseClipboard();}}}
            let _close=Close;
            let handle=unsafe{GetClipboardData(15)};
            if handle.is_null(){return Ok(vec![]);}
            let count=unsafe{DragQueryFileW(handle,0xffffffff,std::ptr::null_mut(),0)};
            if count>20{return Err("Copy at most 20 files at once".into());}
            let mut paths=Vec::new();
            for i in 0..count{
                let len=unsafe{DragQueryFileW(handle,i,std::ptr::null_mut(),0)};
                if len==0||len>32768{return Err("Invalid clipboard file path".into());}
                let mut buf=vec![0u16;len as usize+1];
                if unsafe{DragQueryFileW(handle,i,buf.as_mut_ptr(),len+1)}!=len{return Err("Could not read clipboard path".into());}
                paths.push(std::path::PathBuf::from(std::ffi::OsString::from_wide(&buf[..len as usize])));
            }
            paths
        };
        // The explicit paste action reads only regular local files copied in Explorer.
        let mut total=0u64;let mut files=Vec::new();
        for path in paths{
            let meta=std::fs::symlink_metadata(&path).map_err(|e|e.to_string())?;
            if !meta.is_file()||meta.len()>20*1024*1024{return Err("Choose regular files, up to 20 MiB each".into());}
            total+=meta.len();if total>40*1024*1024{return Err("Paste up to 40 MiB at a time".into());}
            let name=path.file_name().ok_or("Missing filename")?.to_string_lossy().into_owned();
            let mime=match path.extension().and_then(|e|e.to_str()).unwrap_or("").to_ascii_lowercase().as_str(){
                "png"=>"image/png","jpg"|"jpeg"=>"image/jpeg","gif"=>"image/gif","webp"=>"image/webp","bmp"=>"image/bmp","pdf"=>"application/pdf",_=>"application/octet-stream"
            }.to_string();
            use std::io::Read;
            let mut bytes=Vec::new();std::fs::File::open(&path).map_err(|e|e.to_string())?.take(20*1024*1024+1).read_to_end(&mut bytes).map_err(|e|e.to_string())?;
            if bytes.len()>20*1024*1024{return Err("Clipboard file too large".into());}
            files.push(ClipboardFile{name,mime,data:STANDARD.encode(bytes)});
        }
        Ok(files)
    }
    #[cfg(not(windows))] {Ok(vec![])}
}
#[tauri::command]
fn read_note_attachment(window:tauri::WebviewWindow,id:String)->Result<String,String>{
    repository::read_attachment(&repository::open(&db_path(&window)?)?,&id)
}
#[tauri::command]
fn open_note_link(url:String)->Result<(),String>{
    let parsed=tauri::Url::parse(&url).map_err(|_|"Invalid link")?;
    if !matches!(parsed.scheme(),"https"|"http")||parsed.host().is_none()||!parsed.username().is_empty()||parsed.password().is_some(){return Err("Only HTTP(S) links are supported".into())}
    #[cfg(windows)] {
        use std::os::windows::ffi::OsStrExt;
        let wide=|s:&str|std::ffi::OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect::<Vec<_>>();
        let verb=wide("open");let target=wide(parsed.as_str());
        let result=unsafe{windows_sys::Win32::UI::Shell::ShellExecuteW(std::ptr::null_mut(),verb.as_ptr(),target.as_ptr(),std::ptr::null(),std::ptr::null(),1)};
        if result as isize<=32{return Err("Could not open browser".into());}
        Ok(())
    }
    #[cfg(not(windows))] {Err("Not supported on this platform".into())}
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
            save_workspace, read_note_attachment, open_note_link, paste_note_files,
            export_workspace, backup_workspace,
            island::island_show, island::island_publish, island::island_read, island::island_action,
            global_capture::capture_open,global_capture::capture_hide,global_capture::capture_shortcut,global_capture::capture_set_shortcut,global_capture::capture_publish,global_capture::capture_read,global_capture::capture_submit,global_capture::capture_take,global_capture::capture_finish,
            desktop::desktop_status,desktop::desktop_preferences,desktop::desktop_startup,desktop::desktop_snooze,desktop::desktop_publish,desktop::desktop_test,desktop::desktop_exit
        ])
        .run(tauri::generate_context!())
        .expect("error while running Loaf");
}
