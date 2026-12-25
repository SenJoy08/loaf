use serde::{Deserialize,Serialize};
use std::{fs,sync::{Arc,Mutex,mpsc},time::Duration};
use tauri::{AppHandle,Emitter,Manager,WebviewWindow};

#[derive(Clone,Copy,Debug,Serialize,Deserialize,PartialEq,Eq)]
#[serde(rename_all="lowercase")]
pub enum Shortcut { Space, Letter, Off }
impl Default for Shortcut{fn default()->Self{Self::Space}}
#[derive(Clone,Serialize)]
#[serde(rename_all="camelCase")]
pub struct ShortcutStatus{choice:Shortcut,registered:bool,message:String}
impl Default for ShortcutStatus{fn default()->Self{Self{choice:Shortcut::Space,registered:false,message:"Starting keyboard shortcut…".into()}}}
#[derive(Clone,Deserialize,Serialize)]
pub struct LoafChoice{id:String,title:String}
#[derive(Clone,Deserialize,Serialize)]
pub struct Context{theme:String,available:bool,loaves:Vec<LoafChoice>}
impl Default for Context{fn default()->Self{Self{theme:"light".into(),available:false,loaves:Vec::new()}}}
#[derive(Clone,Deserialize,Serialize)]
pub struct Request{id:String,input:serde_json::Value}
#[derive(Clone,Serialize)]
pub struct Receipt{id:String,status:String,message:String}
#[derive(Default)]
struct Inner{context:Context,shortcut:ShortcutStatus,request:Option<Request>,receipt:Option<Receipt>}
#[derive(Clone,Serialize)]
pub struct CaptureView{context:Context,receipt:Option<Receipt>}
#[derive(Clone,Copy)]enum Control{Set(Shortcut),Stop}
#[derive(Default)]
pub struct Capture{inner:Arc<Mutex<Inner>>,worker:Mutex<Option<mpsc::Sender<Control>>>}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn only(w:&WebviewWindow,label:&str)->Result<(),String>{if w.label()==label{Ok(())}else{Err("Window not authorized".into())}}
fn config_path(app:&AppHandle)->Result<std::path::PathBuf,String>{Ok(app.path().app_data_dir().map_err(err)?.join("capture-shortcut.json"))}
pub fn show_capture(app:&AppHandle)->Result<(),String>{
 let w=app.get_webview_window("capture").ok_or("Capture window unavailable")?;
 if !w.is_visible().map_err(err)?{w.center().map_err(err)?;w.show().map_err(err)?;}
 w.unminimize().map_err(err)?;w.set_focus().map_err(err)
}
#[cfg(target_os="windows")]
mod hotkey{
 use super::*;use std::ffi::c_void;
 const MODIFIERS:u32=0x1|0x2|0x4000; // Alt, Ctrl, no autorepeat
 const ID:i32=1;const WM_HOTKEY:u32=0x0312;
 #[repr(C)]struct Point{x:i32,y:i32}
 #[repr(C)]struct Message{hwnd:*mut c_void,message:u32,wparam:usize,lparam:isize,time:u32,pt:Point,private:u32}
 #[link(name="user32")]
 extern "system"{fn RegisterHotKey(hwnd:*mut c_void,id:i32,modifiers:u32,key:u32)->i32;fn UnregisterHotKey(hwnd:*mut c_void,id:i32)->i32;fn PeekMessageW(message:*mut Message,hwnd:*mut c_void,min:u32,max:u32,remove:u32)->i32;}
 fn register(choice:Shortcut)->ShortcutStatus{
  if choice==Shortcut::Off{return ShortcutStatus{choice,registered:false,message:"Global shortcut disabled.".into()}}
  let key=if choice==Shortcut::Space{0x20}else{0x4c};
  // RegisterHotKey registers only this combination, never a keyboard hook.
  let ok=unsafe{RegisterHotKey(std::ptr::null_mut(),ID,MODIFIERS,key)}!=0;
  ShortcutStatus{choice,registered:ok,message:if ok{"Shortcut registered while Loaf is running.".into()}else{"Shortcut is unavailable (it may be reserved by another app). Choose another combination or disable it.".into()}}
 }
 pub(super) fn run(app:AppHandle,shared:Arc<Mutex<Inner>>,rx:mpsc::Receiver<Control>,mut choice:Shortcut){
  let mut message:Message=unsafe{std::mem::zeroed()};
  // Initialize this thread's Win32 message queue before registration.
  unsafe{PeekMessageW(&mut message,std::ptr::null_mut(),0,0,0);}
  let mut status=register(choice);if let Ok(mut s)=shared.lock(){s.shortcut=status.clone();}
  loop{
   match rx.recv_timeout(Duration::from_millis(80)){
    Ok(Control::Set(new))=>{if status.registered{unsafe{UnregisterHotKey(std::ptr::null_mut(),ID);}}if new!=choice{choice=new;}status=register(choice);if let Ok(mut s)=shared.lock(){s.shortcut=status.clone();}},
    Ok(Control::Stop)|Err(mpsc::RecvTimeoutError::Disconnected)=>break,
    Err(mpsc::RecvTimeoutError::Timeout)=>{}
   }
   while unsafe{PeekMessageW(&mut message,std::ptr::null_mut(),WM_HOTKEY,WM_HOTKEY,1)}!=0{
    if status.registered&&message.wparam==ID as usize{let a=app.clone();let _=app.run_on_main_thread(move||{let _=show_capture(&a);});}
   }
  }
  if status.registered{unsafe{UnregisterHotKey(std::ptr::null_mut(),ID);}}
 }
}
fn start_worker(app:&AppHandle){
 let state=app.state::<Capture>();let choice=config_path(app).ok().and_then(|p|fs::read(p).ok()).and_then(|b|serde_json::from_slice::<Shortcut>(&b).ok()).unwrap_or_default();
 #[cfg(target_os="windows")]{let (tx,rx)=mpsc::channel();if let Ok(mut w)=state.worker.lock(){*w=Some(tx);}let a=app.clone();let shared=state.inner.clone();std::thread::spawn(move||hotkey::run(a,shared,rx,choice));}
 #[cfg(not(target_os="windows"))]{if let Ok(mut s)=state.inner.lock(){s.shortcut=ShortcutStatus{choice,registered:false,message:"Global shortcuts are Windows-only for now.".into()};}}
}
pub fn setup(app:&AppHandle){start_worker(app);}
#[tauri::command]pub fn capture_open(window:WebviewWindow)->Result<(),String>{if !matches!(window.label(),"main"|"island"){return Err("Window not authorized".into())}show_capture(window.app_handle())}
#[tauri::command]pub fn capture_hide(window:WebviewWindow)->Result<(),String>{only(&window,"capture")?;window.hide().map_err(err)}
#[tauri::command]pub fn capture_shortcut(window:WebviewWindow,state:tauri::State<Capture>)->Result<ShortcutStatus,String>{only(&window,"main")?;Ok(state.inner.lock().map_err(err)?.shortcut.clone())}
#[tauri::command]pub fn capture_set_shortcut(window:WebviewWindow,state:tauri::State<Capture>,choice:Shortcut)->Result<(),String>{
 only(&window,"main")?;let worker=state.worker.lock().map_err(err)?;let sender=worker.as_ref().ok_or("Global shortcut service unavailable")?;
 let p=config_path(window.app_handle())?;if let Some(dir)=p.parent(){fs::create_dir_all(dir).map_err(err)?;}fs::write(p,serde_json::to_vec(&choice).map_err(err)?).map_err(err)?;
 {let mut s=state.inner.lock().map_err(err)?;s.shortcut=ShortcutStatus{choice,registered:false,message:"Registering shortcut…".into()};}
 sender.send(Control::Set(choice)).map_err(err)
}
#[tauri::command]pub fn capture_publish(window:WebviewWindow,state:tauri::State<Capture>,context:Context)->Result<(),String>{only(&window,"main")?;if !matches!(context.theme.as_str(),"light"|"dark"){return Err("Invalid theme".into())}state.inner.lock().map_err(err)?.context=context;Ok(())}
#[tauri::command]pub fn capture_read(window:WebviewWindow,state:tauri::State<Capture>)->Result<CaptureView,String>{only(&window,"capture")?;let s=state.inner.lock().map_err(err)?;Ok(CaptureView{context:s.context.clone(),receipt:s.receipt.clone()})}
fn queue(s:&mut Inner,request:Request)->Result<(),String>{
 if !s.context.available{return Err("Workspace unavailable. Open Loaf or retry after storage loads.".into())}
 if request.id.is_empty()||request.id.len()>80||serde_json::to_vec(&request.input).map_err(err)?.len()>150000{return Err("Invalid capture request".into())}
 if s.receipt.as_ref().is_some_and(|r|r.id==request.id){return Ok(())} // same request is never saved twice
 if s.receipt.as_ref().is_some_and(|r|matches!(r.status.as_str(),"queued"|"saving")){return Err("Another capture is being saved".into())}
 s.receipt=Some(Receipt{id:request.id.clone(),status:"queued".into(),message:"Waiting for Loaf…".into()});s.request=Some(request);Ok(())
}
fn take(s:&mut Inner)->Option<Request>{let request=s.request.take()?;if let Some(r)=&mut s.receipt{r.status="saving".into();r.message="Saving locally…".into();}Some(request)}
fn finish(s:&mut Inner,id:String,success:bool,message:String)->Result<(),String>{let r=s.receipt.as_mut().ok_or("No pending capture")?;if r.id!=id||r.status!="saving"{return Err("Capture acknowledgement does not match".into())}r.status=if success{"saved"}else{"error"}.into();r.message=message;Ok(())}
#[tauri::command]pub fn capture_submit(window:WebviewWindow,state:tauri::State<Capture>,request:Request)->Result<(),String>{only(&window,"capture")?;{let mut s=state.inner.lock().map_err(err)?;queue(&mut s,request)?;}let _=window.emit_to("main","capture-request",());Ok(())}
#[tauri::command]pub fn capture_take(window:WebviewWindow,state:tauri::State<Capture>)->Result<Option<Request>,String>{only(&window,"main")?;let mut s=state.inner.lock().map_err(err)?;Ok(take(&mut s))}
#[tauri::command]pub fn capture_finish(window:WebviewWindow,state:tauri::State<Capture>,id:String,success:bool,message:String)->Result<(),String>{only(&window,"main")?;let mut s=state.inner.lock().map_err(err)?;finish(&mut s,id,success,message)}
pub fn window_event(window:&tauri::Window,event:&tauri::WindowEvent){
 if window.label()=="capture"{if let tauri::WindowEvent::CloseRequested{api,..}=event{api.prevent_close();let _=window.hide();}}
 if window.label()=="main"&&matches!(event,tauri::WindowEvent::Destroyed){let state=window.app_handle().state::<Capture>();if let Ok(mut worker)=state.worker.lock(){if let Some(tx)=worker.take(){let _=tx.send(Control::Stop);}}if let Some(w)=window.app_handle().get_webview_window("capture"){let _=w.destroy();}}
}
#[cfg(test)]mod tests{use super::*;#[test]fn mailbox_claims_once_and_requires_matching_ack(){let mut s=Inner::default();let req=Request{id:"one".into(),input:serde_json::json!({"kind":"slice","title":"Test"})};assert!(queue(&mut s,req.clone()).is_err());s.context.available=true;queue(&mut s,req.clone()).unwrap();queue(&mut s,req.clone()).unwrap();assert_eq!(take(&mut s).unwrap().id,"one");assert!(take(&mut s).is_none());assert!(finish(&mut s,"other".into(),true,"saved".into()).is_err());finish(&mut s,"one".into(),true,"saved".into()).unwrap();queue(&mut s,req).unwrap();assert!(take(&mut s).is_none());assert_eq!(s.receipt.unwrap().status,"saved");}}
