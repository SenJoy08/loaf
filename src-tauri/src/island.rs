use serde::{Deserialize,Serialize};
use std::{fs,path::PathBuf,sync::Mutex};
use tauri::{Emitter,Manager,PhysicalPosition,PhysicalSize,WebviewWindow};

#[derive(Clone,Default,Serialize,Deserialize)]
#[serde(rename_all="camelCase")]
pub struct Card { id:String,title:String,label:String,#[serde(skip_serializing_if="Option::is_none")] start:Option<f64>,#[serde(skip_serializing_if="Option::is_none")] end:Option<f64> }
#[derive(Clone,Serialize,Deserialize)]
pub struct Projection { theme:String,card:Option<Card>,#[serde(default)] next:Option<Card>,available:bool,#[serde(default)] focus:Option<serde_json::Value> }
impl Default for Projection { fn default()->Self{ Self{theme:"light".into(),card:None,next:None,available:false,focus:None} } }
#[derive(Default)]
pub struct Island(pub Mutex<Projection>);
fn require(w:&WebviewWindow,label:&str)->Result<(),String>{if w.label()==label{Ok(())}else{Err("Window not authorized for island operation".into())}}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn location(w:&WebviewWindow)->Result<PathBuf,String>{Ok(w.app_handle().path().app_data_dir().map_err(err)?.join("island-anchor.json"))}
fn anchor(pos:PhysicalPosition<i32>,size:PhysicalSize<u32>)->[i32;2]{[pos.x.saturating_add((size.width/2) as i32),pos.y.saturating_add(size.height as i32)]}
pub fn save_for_exit(app:&tauri::AppHandle){if let Some(w)=app.get_webview_window("island"){if w.is_visible().unwrap_or(false){save_position(&w);}}}
fn save_position(w:&WebviewWindow){if let (Ok(path),Ok(p),Ok(s))=(location(w),w.outer_position(),w.outer_size()){if let Ok(bytes)=serde_json::to_vec(&anchor(p,s)){let _=fs::write(path,bytes);}}}
fn clamp_axis(value:i32,origin:i32,extent:u32,size:u32)->i32{let max=(origin as i64+(extent.saturating_sub(size)) as i64).min(i32::MAX as i64) as i32;value.clamp(origin,max)}
fn anchored_position(a:[i32;2],size:PhysicalSize<u32>,origin:PhysicalPosition<i32>,area:PhysicalSize<u32>)->PhysicalPosition<i32>{
 PhysicalPosition::new(clamp_axis(a[0].saturating_sub((size.width/2) as i32),origin.x,area.width,size.width),clamp_axis(a[1].saturating_sub(size.height as i32),origin.y,area.height,size.height))
}
// A transparent Tao HWND enables DwmEnableBlurBehindWindow. Even an alpha-zero
// WebView can then have a rectangular compositor surface and shadow. An opaque
// HWND with a real Win32 region excludes those corners from the window itself.
fn region_diameter(size:PhysicalSize<u32>,scale:f64)->i32{
 // Keep native and CSS curvature identical in all modes: 6 logical pixels.
 ((12.*scale).round() as i32).min(size.height as i32).min(size.width as i32)
}
#[cfg(target_os="windows")]
mod win_shape{
 use super::*;
 use std::ffi::c_void;
 type Handle=*mut c_void;
 #[link(name="gdi32")]
 extern "system" {fn CreateRoundRectRgn(left:i32,top:i32,right:i32,bottom:i32,ell_width:i32,ell_height:i32)->Handle;fn DeleteObject(object:Handle)->i32;#[cfg(test)] fn PtInRegion(region:Handle,x:i32,y:i32)->i32;}
 #[link(name="user32")]
 extern "system" {fn SetWindowRgn(hwnd:Handle,region:Handle,redraw:i32)->i32;}
 #[link(name="dwmapi")]
 extern "system" {fn DwmSetWindowAttribute(hwnd:Handle,attribute:u32,value:*const c_void,size:u32)->i32;}
 static APPLIED:Mutex<Option<(isize,u32,u32,i32)>>=Mutex::new(None);
 fn create_region(size:PhysicalSize<u32>,diameter:i32)->Handle{
  // SAFETY: physical dimensions and ellipse diameter are positive and bounded
  // by the fixed island sizes. The caller owns the returned GDI region.
  unsafe{CreateRoundRectRgn(0,0,size.width as i32,size.height as i32,diameter,diameter)}
 }
 pub(super) fn apply(w:&WebviewWindow,size:PhysicalSize<u32>,scale:f64)->Result<(),String>{
  let hwnd=w.hwnd().map_err(err)?.0;let diameter=region_diameter(size,scale);
  if diameter<=0{return Ok(())} // Minimized/zero-size notification.
  let key=(hwnd as isize,size.width,size.height,diameter);
  // SetWindowRgn may synchronously trigger resize messages. Never hold this
  // mutex across the Win32 call; record the intended region first.
  {let mut cache=APPLIED.lock().map_err(err)?;if *cache==Some(key){return Ok(())}*cache=Some(key);}
  let region=create_region(size,diameter);
  if region.is_null(){*APPLIED.lock().map_err(err)?=None;return Err("Could not create native island shape".into())}
  // SAFETY: valid HWND, owned GDI region. On success SetWindowRgn transfers
  // ownership to Windows. On failure we must free it ourselves.
  if unsafe{SetWindowRgn(hwnd,region,1)}==0{unsafe{DeleteObject(region);};*APPLIED.lock().map_err(err)?=None;return Err("Could not apply native island shape".into())}
  // Suppress a second non-client DWM frame/shadow. Older Windows versions may
  // ignore corner/border attributes; the actual region is still authoritative.
  const DWMWA_NCRENDERING_POLICY:u32=2;const DWMNCRP_DISABLED:u32=1;
  const DWMWA_WINDOW_CORNER_PREFERENCE:u32=33;const DWMWCP_DONOTROUND:u32=1;
  const DWMWA_BORDER_COLOR:u32=34;const DWMWA_COLOR_NONE:u32=0xfffffffe;
  unsafe{for (attribute,value) in [(DWMWA_NCRENDERING_POLICY,DWMNCRP_DISABLED),(DWMWA_WINDOW_CORNER_PREFERENCE,DWMWCP_DONOTROUND),(DWMWA_BORDER_COLOR,DWMWA_COLOR_NONE)]{let _=DwmSetWindowAttribute(hwnd,attribute,(&value as *const u32).cast(),4);}}
  Ok(())
 }
 #[cfg(test)]mod tests{use super::*;#[test]fn actual_gdi_regions_exclude_all_four_corners_at_multiple_dpi(){
  for scale in [1.0_f64,1.25,1.5,2.]{for (width,height) in [(104.,36.),(184.,36.),(312.,150.)]{
   let s=PhysicalSize::new((width*scale).round() as u32,(height*scale).round() as u32);assert_eq!(region_diameter(s,scale),(12.*scale).round() as i32);let r=create_region(s,region_diameter(s,scale));assert!(!r.is_null());
   let(w,h)=(s.width as i32,s.height as i32);
   unsafe{for (x,y) in [(0,0),(w-1,0),(0,h-1),(w-1,h-1)]{assert_eq!(PtInRegion(r,x,y),0)}assert_ne!(PtInRegion(r,w/2,h/2),0);assert_ne!(PtInRegion(r,w/2,1),0);DeleteObject(r);}
  }}
 }}
}
fn apply_native_shape(w:&WebviewWindow,size:PhysicalSize<u32>,scale:f64)->Result<(),String>{
 #[cfg(target_os="windows")] {win_shape::apply(w,size,scale)}
 #[cfg(not(target_os="windows"))] {let _=(w,size,scale);Ok(())}
}
fn place(w:&WebviewWindow,requested:Option<[i32;2]>,dims:Option<(u32,u32)>)->Result<(),String>{
 let main=w.app_handle().get_webview_window("main");
 let monitor=requested.and_then(|p|w.monitor_from_point(p[0] as f64,p[1].saturating_sub(1) as f64).ok().flatten()).or_else(||main.and_then(|m|m.current_monitor().ok().flatten())).or(w.primary_monitor().map_err(err)?).ok_or("No monitor available")?;
 let a=monitor.work_area(); let scale=monitor.scale_factor();
 let size=if let Some((width,height))=dims{PhysicalSize::new((width as f64*scale).round() as u32,(height as f64*scale).round() as u32)}else{w.outer_size().map_err(err)?};
 let margin=(24.*scale).round() as i32;
 let target=requested.filter(|p|w.monitor_from_point(p[0] as f64,p[1].saturating_sub(1) as f64).ok().flatten().is_some()).unwrap_or([a.position.x+(a.size.width/2) as i32,a.position.y+a.size.height as i32-margin]);
 let pos=anchored_position(target,size,a.position,a.size);
 // Resize the real native HWND, not an invisible full-size overlay. Keep the
 // pill's bottom-center stable when expansion has space above it.
 if dims.is_some(){w.set_size(size).map_err(err)?;}
 w.set_position(pos).map_err(err)?;apply_native_shape(w,size,scale)
}
fn position(w:&WebviewWindow,restore:bool)->Result<(),String>{
 let saved=if restore{
  location(w).ok().and_then(|p|{
   fs::read(&p).ok().and_then(|x|serde_json::from_slice::<[i32;2]>(&x).ok()).or_else(||{
    // V0.1 stored the top-left of the previous 360×156 logical window.
    let old=serde_json::from_slice::<[i32;2]>(&fs::read(p.with_file_name("island-position.json")).ok()?).ok()?;
    let monitor=w.monitor_from_point(old[0] as f64,old[1] as f64).ok().flatten()?;
    let scale=monitor.scale_factor();Some([old[0].saturating_add((180.*scale).round() as i32),old[1].saturating_add((156.*scale).round() as i32)])
   })
  })
 }else{None};
 place(w,saved,None)
}
fn resize(w:&WebviewWindow,dims:(u32,u32))->Result<(),String>{
 let a=anchor(w.outer_position().map_err(err)?,w.outer_size().map_err(err)?);
 place(w,Some(a),Some(dims))
}
#[tauri::command]
pub fn island_show(window:WebviewWindow,minimize:Option<bool>)->Result<(),String>{require(&window,"main")?;let i=window.app_handle().get_webview_window("island").ok_or("Island unavailable")?;if !i.is_visible().map_err(err)?{position(&i,true)?;i.show().map_err(err)?;}if minimize.unwrap_or(false){window.minimize().map_err(err)?;}Ok(())}
#[tauri::command]
pub fn island_publish(window:WebviewWindow,store:tauri::State<Island>,state:Projection)->Result<(),String>{require(&window,"main")?;if !matches!(state.theme.as_str(),"light"|"dark"){return Err("Invalid theme".into())}*store.0.lock().map_err(err)?=state;Ok(())}
#[tauri::command]
pub fn island_read(window:WebviewWindow,store:tauri::State<Island>)->Result<Projection,String>{require(&window,"island")?;Ok(store.0.lock().map_err(err)?.clone())}
#[derive(Clone,Serialize)]
struct Action {action:String,id:Option<String>}
#[tauri::command]
pub fn island_action(window:WebviewWindow,action:String,id:Option<String>)->Result<(),String>{require(&window,"island")?;match action.as_str(){
 "expand"=>resize(&window,(312,150)),
 "collapse"=>resize(&window,(184,36)),
 "idle"=>resize(&window,(104,36)),
 "drag"=>window.start_dragging().map_err(err),
 "reset"=>{position(&window,false)?;save_position(&window);Ok(())},
 "hide"=>{save_position(&window);window.hide().map_err(err)},
 "capture"=>crate::global_capture::show_capture(window.app_handle()),
 "focus-pause"|"focus-resume"=>{let main=window.app_handle().get_webview_window("main").ok_or("Main workspace unavailable")?;main.emit_to("main","island-action",Action{action,id}).map_err(err)},
 "open"|"inspect"|"focus-open"=>{let main=window.app_handle().get_webview_window("main").ok_or("Main workspace unavailable")?;main.show().map_err(err)?;main.unminimize().map_err(err)?;main.set_focus().map_err(err)?;if action!="open"{main.emit_to("main","island-action",Action{action,id}).map_err(err)?;}Ok(())},
 _=>Err("Unknown island action".into())}}
pub fn window_event(window:&tauri::Window,event:&tauri::WindowEvent){
 if window.label()=="island" {if let Some(i)=window.app_handle().get_webview_window("island"){
  match event{
   tauri::WindowEvent::CloseRequested{api,..}=>{api.prevent_close();save_position(&i);let _=i.hide();},
   tauri::WindowEvent::Resized(size)=>{if let Ok(scale)=i.scale_factor(){let _=apply_native_shape(&i,*size,scale);}},
   tauri::WindowEvent::ScaleFactorChanged{scale_factor,new_inner_size,..}=>{let _=apply_native_shape(&i,*new_inner_size,*scale_factor);},
   _=>{}
  }
 }}
 if window.label()=="main"&&matches!(event,tauri::WindowEvent::Destroyed){if let Some(i)=window.app_handle().get_webview_window("island"){if i.is_visible().unwrap_or(false){save_position(&i);}let _=i.destroy();}}
}
#[cfg(test)]mod tests{use super::*;#[test]fn clamp_handles_negative_monitor_and_taskbar(){assert_eq!(clamp_axis(-2000,-1920,1920,360),-1920);assert_eq!(clamp_axis(500,0,1040,160),500);assert_eq!(clamp_axis(1000,0,1040,160),880);assert_eq!(clamp_axis(50,-100,100,360),-100);}
#[test]fn resizing_preserves_bottom_center_or_clamps(){let a=[-600,980];let origin=PhysicalPosition::new(-1920,0);let area=PhysicalSize::new(1920,1040);let small=PhysicalSize::new(184,36);let large=PhysicalSize::new(312,150);let p=anchored_position(a,small,origin,area);assert_eq!(anchor(p,small),a);let p=anchored_position(a,large,origin,area);assert_eq!(anchor(p,large),a);let p=anchored_position([-1910,20],large,origin,area);assert_eq!(p,PhysicalPosition::new(-1920,0));}}

