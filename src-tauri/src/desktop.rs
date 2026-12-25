use serde::{Deserialize,Serialize};
use std::{collections::HashMap,fs,sync::Mutex,time::{SystemTime,UNIX_EPOCH}};
use tauri::{AppHandle,Emitter,Manager,WebviewWindow};

#[derive(Clone,Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
pub struct Preferences{keep_running:bool,notifications:bool,quiet_start:u16,quiet_end:u16}
impl Default for Preferences{fn default()->Self{Self{keep_running:true,notifications:false,quiet_start:1320,quiet_end:420}}}
#[derive(Clone,Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
pub struct Reminder{id:String,title:String,body:String,at:i64,until:i64}
#[derive(Default,Serialize,Deserialize)]
#[serde(default,rename_all="camelCase")]
struct Saved{prefs:Preferences,seen:HashMap<String,i64>,snooze_until:i64,last_sent:i64,last_id:Option<String>,snoozed:Vec<String>}
#[derive(Default)]
struct Inner{saved:Saved,reminders:Vec<Reminder>,tray_ready:bool,error:Option<String>}
#[derive(Default)]
pub struct Desktop(Mutex<Inner>);
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct Status{prefs:Preferences,tray_ready:bool,startup_enabled:bool,startup_current:bool,snooze_until:i64,error:Option<String>}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn now()->i64{SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as i64}
fn only(w:&WebviewWindow)->Result<(),String>{if w.label()=="main"{Ok(())}else{Err("Desktop settings require the main window".into())}}
fn path(app:&AppHandle)->Result<std::path::PathBuf,String>{Ok(app.path().app_data_dir().map_err(err)?.join("desktop-preferences.json"))}
fn persist(app:&AppHandle,s:&Saved)->Result<(),String>{let p=path(app)?;if let Some(dir)=p.parent(){fs::create_dir_all(dir).map_err(err)?;}fs::write(p,serde_json::to_vec(s).map_err(err)?).map_err(err)}
fn quiet(p:&Preferences,minute:u16)->bool{if p.quiet_start==p.quiet_end{false}else if p.quiet_start<p.quiet_end{minute>=p.quiet_start&&minute<p.quiet_end}else{minute>=p.quiet_start||minute<p.quiet_end}}
fn candidate(s:&Inner,t:i64,minute:u16)->Option<Reminder>{
 if !s.saved.prefs.notifications||t<s.saved.snooze_until||quiet(&s.saved.prefs,minute)||t.saturating_sub(s.saved.last_sent)<30_000{return None}
 s.reminders.iter().filter(|r|r.at<=t&&t<r.until&&!s.saved.seen.contains_key(&r.id)).min_by_key(|r|std::cmp::Reverse(r.at)).cloned()
}
fn snooze(app:&AppHandle,minutes:i64)->Result<(),String>{
 let state=app.state::<Desktop>();let mut s=state.0.lock().map_err(err)?;
 s.saved.snooze_until=if minutes==0{0}else{now()+minutes*60_000};
 // Reissue the last still-valid reminder at most once after snoozing.
 if minutes>0{if let Some(id)=s.saved.last_id.clone(){if !s.saved.snoozed.contains(&id){s.saved.seen.remove(&id);s.saved.snoozed.push(id);}}}
 persist(app,&s.saved)
}
pub fn show_main(app:&AppHandle){if let Some(w)=app.get_webview_window("main"){let _=w.show();let _=w.unminimize();let _=w.set_focus();}}
fn request_quit(app:&AppHandle){let _=app.emit_to("main","desktop-quit",());}
pub fn setup(app:&AppHandle){
 let state=app.state::<Desktop>();
 if let Ok(mut s)=state.0.lock(){if let Ok(p)=path(app){match fs::read(p){Ok(bytes)=>match serde_json::from_slice::<Saved>(&bytes){Ok(v) if v.prefs.quiet_start<1440&&v.prefs.quiet_end<1440=>s.saved=v,_=>s.error=Some("Desktop preferences could not be read; using safe defaults.".into())},Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{},Err(e)=>s.error=Some(err(e))}}}
 #[cfg(windows)] win::start(app);
 #[cfg(not(windows))] show_main(app);
}
pub fn window_event(window:&tauri::Window,event:&tauri::WindowEvent){
 if window.label()!="main"{return}
 if let tauri::WindowEvent::CloseRequested{api,..}=event{
  let app=window.app_handle();let state=app.state::<Desktop>();
  let hide=state.0.lock().map(|s|s.tray_ready&&s.saved.prefs.keep_running).unwrap_or(false);
  api.prevent_close();
  if hide{if window.hide().is_err(){request_quit(app);}}else{request_quit(app);}
 }
}
#[tauri::command]pub fn desktop_status(window:WebviewWindow,state:tauri::State<Desktop>)->Result<Status,String>{
 only(&window)?;let s=state.0.lock().map_err(err)?;
 #[cfg(windows)] let (enabled,current,startup_error)=match win::startup_status(){Ok((a,b))=>(a,b,None),Err(e)=>(false,false,Some(e))};
 #[cfg(not(windows))] let (enabled,current,startup_error)=(false,false,None);
 Ok(Status{prefs:s.saved.prefs.clone(),tray_ready:s.tray_ready,startup_enabled:enabled,startup_current:current,snooze_until:s.saved.snooze_until,error:s.error.clone().or(startup_error)})
}
#[tauri::command]pub fn desktop_preferences(window:WebviewWindow,state:tauri::State<Desktop>,prefs:Preferences)->Result<(),String>{
 only(&window)?;if prefs.quiet_start>=1440||prefs.quiet_end>=1440{return Err("Invalid quiet hours".into())}
 let mut s=state.0.lock().map_err(err)?;let old=s.saved.prefs.clone();s.saved.prefs=prefs;
 if let Err(e)=persist(window.app_handle(),&s.saved){s.saved.prefs=old;return Err(e)}Ok(())
}
#[tauri::command]pub fn desktop_startup(window:WebviewWindow,enabled:bool)->Result<(),String>{only(&window)?;#[cfg(windows)]{win::set_startup(enabled)}#[cfg(not(windows))]{let _=enabled;Err("Windows only".into())}}
#[tauri::command]pub fn desktop_snooze(window:WebviewWindow,minutes:i64)->Result<(),String>{only(&window)?;if !matches!(minutes,0|10|30|60){return Err("Invalid snooze duration".into())}snooze(window.app_handle(),minutes)}
#[tauri::command]pub fn desktop_publish(window:WebviewWindow,state:tauri::State<Desktop>,reminders:Vec<Reminder>)->Result<(),String>{
 only(&window)?;if reminders.len()>2000||reminders.iter().any(|r|r.id.is_empty()||r.id.len()>256||r.title.len()>500||r.body.len()>1000||r.at<0||r.until<=r.at){return Err("Invalid reminders".into())}
 state.0.lock().map_err(err)?.reminders=reminders;Ok(())
}
#[tauri::command]pub fn desktop_test(window:WebviewWindow)->Result<(),String>{only(&window)?;#[cfg(windows)]{win::notify("Loaf reminder","Native reminders are working.")}#[cfg(not(windows))]{Err("Windows only".into())}}
#[tauri::command]pub fn desktop_exit(window:WebviewWindow)->Result<(),String>{only(&window)?;#[cfg(windows)]win::remove_icon();crate::island::save_for_exit(window.app_handle());window.app_handle().exit(0);Ok(())}

#[cfg(windows)]
pub mod win{
 use super::*;use std::{ptr::{null,null_mut},sync::{OnceLock,atomic::{AtomicIsize,AtomicU32,Ordering}},os::windows::ffi::OsStrExt};
 use windows_sys::Win32::{Foundation::*,UI::{WindowsAndMessaging::*,Shell::*},System::{LibraryLoader::GetModuleHandleW,Threading::CreateMutexW,Registry::*,SystemInformation::GetLocalTime}};
 static APP:OnceLock<AppHandle>=OnceLock::new();
 static HWND:AtomicIsize=AtomicIsize::new(0);static ICON:AtomicIsize=AtomicIsize::new(0);static TASKBAR:AtomicU32=AtomicU32::new(0);
 const CLASS:&str="Loaf.Desktop.Tray.2026";const CALLBACK:u32=WM_APP+11;const OPEN:u32=WM_APP+12;
 const RUN:&str="Software\\Microsoft\\Windows\\CurrentVersion\\Run";const VALUE:&str="Loaf";
 fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain(Some(0)).collect()}
 fn oswide(s:&std::ffi::OsStr)->Vec<u16>{s.encode_wide().chain(Some(0)).collect()}
 fn copy(buf:&mut [u16],s:&str){let mut i=0;for c in s.chars(){let mut tmp=[0;2];let u=c.encode_utf16(&mut tmp);if i+u.len()>=buf.len(){break}buf[i..i+u.len()].copy_from_slice(u);i+=u.len();}buf[i]=0;}
 fn hwnd()->windows_sys::Win32::Foundation::HWND{HWND.load(Ordering::SeqCst) as _}
 fn data(h:windows_sys::Win32::Foundation::HWND)->NOTIFYICONDATAW{let mut d:NOTIFYICONDATAW=unsafe{std::mem::zeroed()};d.cbSize=std::mem::size_of::<NOTIFYICONDATAW>() as u32;d.hWnd=h;d.uID=1;d}
 // Hold the mutex handle for process lifetime; Windows closes it on exit.
 pub fn single_instance()->bool{unsafe{
  let h=CreateMutexW(null(),0,wide("Local\\Loaf.Desktop.2026").as_ptr());if h.is_null(){return true}
  if GetLastError()!=ERROR_ALREADY_EXISTS{return true}
  if !std::env::args().any(|a|a=="--background"){for _ in 0..20{let w=FindWindowW(wide(CLASS).as_ptr(),null());if !w.is_null(){PostMessageW(w,OPEN,0,0);break}std::thread::sleep(std::time::Duration::from_millis(100));}}
  CloseHandle(h);false
 }}
 fn startup_command()->Result<Vec<u16>,String>{let exe=std::env::current_exe().map_err(err)?;let mut cmd=vec![34];cmd.extend(exe.as_os_str().encode_wide());cmd.extend(wide("\" --background"));Ok(cmd)}
 pub fn startup_status()->Result<(bool,bool),String>{unsafe{
  let mut size=0u32;let r=RegGetValueW(HKEY_CURRENT_USER,wide(RUN).as_ptr(),wide(VALUE).as_ptr(),RRF_RT_REG_SZ,null_mut(),null_mut(),&mut size);
  if r==ERROR_FILE_NOT_FOUND||r==ERROR_PATH_NOT_FOUND{return Ok((false,false))}if r!=0{return Err(format!("Startup registry error {r}"))}
  let mut value=vec![0u16;size as usize/2+1];let r=RegGetValueW(HKEY_CURRENT_USER,wide(RUN).as_ptr(),wide(VALUE).as_ptr(),RRF_RT_REG_SZ,null_mut(),value.as_mut_ptr().cast(),&mut size);
  if r!=0{return Err(format!("Startup registry error {r}"))}let expected=startup_command()?;
  Ok((true,value.iter().copied().take_while(|x|*x!=0).eq(expected.iter().copied().take_while(|x|*x!=0))))
 }}
 pub fn set_startup(enabled:bool)->Result<(),String>{unsafe{
  let r=if enabled{let cmd=startup_command()?;RegSetKeyValueW(HKEY_CURRENT_USER,wide(RUN).as_ptr(),wide(VALUE).as_ptr(),REG_SZ,cmd.as_ptr().cast(),(cmd.len()*2) as u32)}else{RegDeleteKeyValueW(HKEY_CURRENT_USER,wide(RUN).as_ptr(),wide(VALUE).as_ptr())};
  if r==0||!enabled&&(r==ERROR_FILE_NOT_FOUND||r==ERROR_PATH_NOT_FOUND){Ok(())}else{Err(format!("Startup registry error {r}"))}
 }}
 fn add_icon(h:windows_sys::Win32::Foundation::HWND)->bool{unsafe{let mut d=data(h);d.uFlags=NIF_ICON|NIF_MESSAGE|NIF_TIP;d.uCallbackMessage=CALLBACK;d.hIcon=ICON.load(Ordering::SeqCst) as _;copy(&mut d.szTip,"Loaf - life, one slice at a time");Shell_NotifyIconW(NIM_ADD,&d)!=0}}
 pub fn remove_icon(){let h=hwnd();if !h.is_null(){unsafe{Shell_NotifyIconW(NIM_DELETE,&data(h));}}}
 pub fn notify(title:&str,body:&str)->Result<(),String>{let h=hwnd();if h.is_null(){return Err("Windows system tray is unavailable".into())}unsafe{let mut d=data(h);d.uFlags=NIF_INFO;d.dwInfoFlags=NIIF_INFO|NIIF_NOSOUND;copy(&mut d.szInfoTitle,title);copy(&mut d.szInfo,body);if Shell_NotifyIconW(NIM_MODIFY,&d)!=0{Ok(())}else{Err("Windows did not accept the tray notification".into())}}}
 fn tick(app:&AppHandle){
  let state=app.state::<Desktop>();let Ok(mut s)=state.0.lock() else{return};let t=now();
  let mut local:SYSTEMTIME=unsafe{std::mem::zeroed()};unsafe{GetLocalTime(&mut local);}
  if let Some(r)=candidate(&s,t,local.wHour*60+local.wMinute){match notify(&r.title,&r.body){Ok(())=>{s.saved.seen.insert(r.id.clone(),t);s.saved.last_id=Some(r.id);s.saved.last_sent=t;s.saved.seen.retain(|_,v|t.saturating_sub(*v)<7*86_400_000);let seen=s.saved.seen.clone();let active:Vec<_>=s.reminders.iter().filter(|r|r.until>t).map(|r|r.id.clone()).collect();s.saved.snoozed.retain(|id|seen.contains_key(id)||active.contains(id));if let Err(e)=persist(app,&s.saved){s.error=Some(e)}},Err(e)=>{s.error=Some(e);s.saved.last_sent=t;}}}
 }
 fn dispatch(action:u32){if let Some(app)=APP.get(){let a=app.clone();let _=app.run_on_main_thread(move||match action{1=>show_main(&a),2=>{let _=crate::global_capture::show_capture(&a);},3=>{if let Some(w)=a.get_webview_window("main"){let _=crate::island::island_show(w,None);}},4=>{let _=snooze(&a,10);},5=>request_quit(&a),_=>{}});}}
 unsafe fn menu(h:windows_sys::Win32::Foundation::HWND){
  let m=CreatePopupMenu();if m.is_null(){return}
  for (id,label) in [(1,"Open Loaf"),(2,"Quick capture"),(3,"Show island"),(4,"Snooze reminders 10 min"),(5,"Quit Loaf")]{AppendMenuW(m,MF_STRING,id as usize,wide(label).as_ptr());}
  let mut p:POINT=std::mem::zeroed();GetCursorPos(&mut p);SetForegroundWindow(h);
  let choice=TrackPopupMenu(m,TPM_RETURNCMD|TPM_RIGHTBUTTON,p.x,p.y,0,h,null());DestroyMenu(m);PostMessageW(h,WM_NULL,0,0);if choice>0{dispatch(choice as u32);}
 }
 unsafe extern "system" fn proc(h:windows_sys::Win32::Foundation::HWND,msg:u32,w:WPARAM,l:LPARAM)->LRESULT{
  if msg==OPEN{dispatch(1);return 0}
  if msg==CALLBACK{match l as u32{WM_LBUTTONDBLCLK=>dispatch(1),WM_RBUTTONUP=>menu(h),NIN_BALLOONUSERCLICK=>dispatch(1),_=>{}}return 0}
  if msg==WM_TIMER{if let Some(app)=APP.get(){tick(app);}return 0}
  if msg==TASKBAR.load(Ordering::SeqCst)&&msg!=0{let ready=add_icon(h);if let Some(app)=APP.get(){if let Ok(mut s)=app.state::<Desktop>().0.lock(){s.tray_ready=ready;}}return 0}
  if msg==WM_DESTROY{PostQuitMessage(0);return 0}DefWindowProcW(h,msg,w,l)
 }
 pub fn start(app:&AppHandle){
  let _=APP.set(app.clone());let a=app.clone();std::thread::spawn(move||unsafe{
   let class=wide(CLASS);let instance=GetModuleHandleW(null());
   let mut wc:WNDCLASSW=std::mem::zeroed();wc.lpfnWndProc=Some(proc);wc.hInstance=instance;wc.lpszClassName=class.as_ptr();
   let h=if RegisterClassW(&wc)!=0{CreateWindowExW(0,class.as_ptr(),class.as_ptr(),0,0,0,0,0,null_mut(),null_mut(),instance,null())}else{null_mut()};
   if h.is_null(){if let Ok(mut s)=a.state::<Desktop>().0.lock(){s.error=Some("Could not create the Windows tray window.".into());}dispatch(1);return}
   HWND.store(h as isize,Ordering::SeqCst);TASKBAR.store(RegisterWindowMessageW(wide("TaskbarCreated").as_ptr()),Ordering::SeqCst);
   let mut icon=null_mut();if let Ok(exe)=std::env::current_exe(){ExtractIconExW(oswide(exe.as_os_str()).as_ptr(),0,null_mut(),&mut icon,1);}
   let owned=!icon.is_null();if !owned{icon=LoadIconW(null_mut(),IDI_APPLICATION);}ICON.store(icon as isize,Ordering::SeqCst);
   let ready=add_icon(h);if let Ok(mut s)=a.state::<Desktop>().0.lock(){s.tray_ready=ready;if !ready{s.error=Some("Windows did not create the tray icon. Closing will quit Loaf.".into());}}
   if !ready||!std::env::args().any(|a|a=="--background"){dispatch(1);}
   if SetTimer(h,1,2000,None)==0{if let Ok(mut s)=a.state::<Desktop>().0.lock(){s.error=Some("Reminder timer unavailable".into());}}let mut msg:MSG=std::mem::zeroed();while GetMessageW(&mut msg,null_mut(),0,0)>0{TranslateMessage(&msg);DispatchMessageW(&msg);}
   remove_icon();if owned{DestroyIcon(icon);}HWND.store(0,Ordering::SeqCst);
  });
 }
}
#[cfg(test)]mod tests{use super::*;#[test]fn quiet_wrap_and_snooze_and_dedup(){let mut s=Inner::default();s.saved.prefs.notifications=true;s.reminders=vec![Reminder{id:"x".into(),title:"T".into(),body:"B".into(),at:100_000,until:200_000}];assert!(candidate(&s,110_000,1380).is_none());assert!(candidate(&s,110_000,480).is_some());s.saved.snooze_until=120_000;assert!(candidate(&s,110_000,480).is_none());assert!(candidate(&s,121_000,480).is_some());s.saved.seen.insert("x".into(),121_000);assert!(candidate(&s,150_000,480).is_none());}}
