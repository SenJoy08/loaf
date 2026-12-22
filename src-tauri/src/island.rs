use serde::{Deserialize,Serialize};
use std::{fs,path::PathBuf,sync::Mutex};
use tauri::{Emitter,Manager,PhysicalPosition,WebviewWindow};

#[derive(Clone,Default,Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
pub struct Card { id:String,title:String,label:String,#[serde(skip_serializing_if="Option::is_none")] start:Option<f64>,#[serde(skip_serializing_if="Option::is_none")] end:Option<f64> }
#[derive(Clone,Serialize,Deserialize)]
pub struct Projection { theme:String,card:Option<Card>,available:bool }
impl Default for Projection { fn default()->Self{ Self{theme:"light".into(),card:None,available:false} } }
#[derive(Default)]
pub struct Island(pub Mutex<Projection>);
fn require(w:&WebviewWindow,label:&str)->Result<(),String>{if w.label()==label{Ok(())}else{Err("Window not authorized for island operation".into())}}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn location(w:&WebviewWindow)->Result<PathBuf,String>{Ok(w.app_handle().path().app_data_dir().map_err(err)?.join("island-position.json"))}
fn save_position(w:&WebviewWindow){if let (Ok(path),Ok(p))=(location(w),w.outer_position()){if let Ok(bytes)=serde_json::to_vec(&[p.x,p.y]){let _=fs::write(path,bytes);}}}
fn clamp_axis(value:i32,origin:i32,extent:u32,size:u32)->i32{let max=(origin as i64+(extent.saturating_sub(size)) as i64).min(i32::MAX as i64) as i32;value.clamp(origin,max)}
fn position(w:&WebviewWindow,restore:bool)->Result<(),String>{
 let saved=if restore{location(w).ok().and_then(|p|fs::read(p).ok()).and_then(|x|serde_json::from_slice::<[i32;2]>(&x).ok())}else{None};
 let size=w.outer_size().map_err(err)?;
 let saved_monitor=saved.and_then(|p|w.monitor_from_point((p[0] as f64)+size.width as f64/2.,(p[1] as f64)+size.height as f64/2.).ok().flatten());
 let main=w.app_handle().get_webview_window("main");
 let monitor=saved_monitor.or_else(||main.and_then(|m|m.current_monitor().ok().flatten())).or(w.primary_monitor().map_err(err)?).ok_or("No monitor available")?;
 let a=monitor.work_area();let margin=(24.*monitor.scale_factor()).round() as i32;
 let default_x=a.position.x+(a.size.width.saturating_sub(size.width)/2) as i32;
 let default_y=a.position.y+a.size.height.saturating_sub(size.height) as i32-margin;
 let [x,y]=saved.unwrap_or([default_x,default_y]);
 w.set_position(PhysicalPosition::new(clamp_axis(x,a.position.x,a.size.width,size.width),clamp_axis(y,a.position.y,a.size.height,size.height))).map_err(err)
}
#[tauri::command]
pub fn island_show(window:WebviewWindow)->Result<(),String>{require(&window,"main")?;let i=window.app_handle().get_webview_window("island").ok_or("Island unavailable")?;if !i.is_visible().map_err(err)?{position(&i,true)?;i.show().map_err(err)?;}Ok(())}
#[tauri::command]
pub fn island_publish(window:WebviewWindow,store:tauri::State<Island>,state:Projection)->Result<(),String>{require(&window,"main")?;if !matches!(state.theme.as_str(),"light"|"dark"){return Err("Invalid theme".into())}*store.0.lock().map_err(err)?=state;Ok(())}
#[tauri::command]
pub fn island_read(window:WebviewWindow,store:tauri::State<Island>)->Result<Projection,String>{require(&window,"island")?;Ok(store.0.lock().map_err(err)?.clone())}
#[derive(Clone,Serialize)]
struct Action {action:String,id:Option<String>}
#[tauri::command]
pub fn island_action(window:WebviewWindow,action:String,id:Option<String>)->Result<(),String>{require(&window,"island")?;match action.as_str(){
 "drag"=>window.start_dragging().map_err(err),
 "reset"=>{position(&window,false)?;save_position(&window);Ok(())},
 "hide"=>{save_position(&window);window.hide().map_err(err)},
 "open"|"inspect"|"capture"=>{let main=window.app_handle().get_webview_window("main").ok_or("Main workspace unavailable")?;main.show().map_err(err)?;main.unminimize().map_err(err)?;main.set_focus().map_err(err)?;if action!="open"{main.emit_to("main","island-action",Action{action,id}).map_err(err)?;}Ok(())},
 _=>Err("Unknown island action".into())}}
pub fn window_event(window:&tauri::Window,event:&tauri::WindowEvent){
 if window.label()=="island" {if let tauri::WindowEvent::CloseRequested{api,..}=event{api.prevent_close();if let Some(i)=window.app_handle().get_webview_window("island"){save_position(&i);let _=i.hide();}}}
 if window.label()=="main"&&matches!(event,tauri::WindowEvent::Destroyed){if let Some(i)=window.app_handle().get_webview_window("island"){if i.is_visible().unwrap_or(false){save_position(&i);}let _=i.destroy();}}
}
#[cfg(test)]mod tests{use super::*;#[test]fn clamp_handles_negative_monitor_and_taskbar(){assert_eq!(clamp_axis(-2000,-1920,1920,360),-1920);assert_eq!(clamp_axis(500,0,1040,160),500);assert_eq!(clamp_axis(1000,0,1040,160),880);assert_eq!(clamp_axis(50,-100,100,360),-100);}}
