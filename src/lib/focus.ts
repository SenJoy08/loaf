export type FocusMode='countdown'|'stopwatch'|'pomodoro';
export type FocusPhase='work'|'break'|'longBreak';
export type FocusTimer={id:string;taskId:string|null;mode:FocusMode;phase:FocusPhase;round:number;workMinutes:number;breakMinutes:number;longBreakMinutes:number;elapsedMs:number;runningSince:number|null;finished:boolean};
export type FocusConfig={taskId:string|null;mode:FocusMode;workMinutes:number;breakMinutes:number;longBreakMinutes:number};
export const focusKey='loaf-focus-v1';
const validMinutes=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=1440;
export function readFocus(raw:string|null):FocusTimer|null{
 if(!raw)return null;
 try{const v=JSON.parse(raw) as FocusTimer;
  if(!v||typeof v.id!=='string'||!v.id||!(v.taskId===null||typeof v.taskId==='string')||!['countdown','stopwatch','pomodoro'].includes(v.mode)||!['work','break','longBreak'].includes(v.phase)||v.mode!=='pomodoro'&&v.phase!=='work'||!Number.isSafeInteger(v.round)||v.round<1||!validMinutes(v.workMinutes)||!validMinutes(v.breakMinutes)||!validMinutes(v.longBreakMinutes)||!Number.isFinite(v.elapsedMs)||v.elapsedMs<0||!(v.runningSince===null||Number.isFinite(v.runningSince)&&v.runningSince>=0)||typeof v.finished!=='boolean'||v.finished&&v.runningSince!==null)return null;
  return v;
 }catch{return null;}
}
export function startFocus(c:FocusConfig,now:number):FocusTimer{
 if(!validMinutes(c.workMinutes)||!validMinutes(c.breakMinutes)||!validMinutes(c.longBreakMinutes))throw new Error('Enter minutes between 1 and 1440.');
 return {id:crypto.randomUUID(),...c,phase:'work',round:1,elapsedMs:0,runningSince:now,finished:false};
}
export function focusLimit(t:FocusTimer):number|null{
 return t.mode==='stopwatch'?null:(t.phase==='work'?t.workMinutes:t.phase==='break'?t.breakMinutes:t.longBreakMinutes)*60_000;
}
export function focusView(t:FocusTimer,now:number){
 const limit=focusLimit(t),total=t.elapsedMs+(t.runningSince===null?0:Math.max(0,now-t.runningSince));
 const elapsed=limit===null?total:Math.min(total,limit);
 const finished=t.finished||(limit!==null&&elapsed>=limit);
 return {elapsed,remaining:limit===null?null:Math.max(0,limit-elapsed),progress:limit===null?null:elapsed/limit,status:finished?'finished' as const:t.runningSince===null?'paused' as const:'running' as const};
}
export type FocusAction='pause'|'resume'|'finish'|'next';
export function controlFocus(t:FocusTimer,action:FocusAction,now:number):FocusTimer{
 const v=focusView(t,now);
 if(action==='pause'&&v.status==='running')return {...t,elapsedMs:v.elapsed,runningSince:null};
 if(action==='resume'&&v.status==='paused')return {...t,runningSince:now};
 if(action==='finish'&&v.status!=='finished')return {...t,elapsedMs:v.elapsed,runningSince:null,finished:true};
 if(action==='next'&&v.status==='finished'&&t.mode==='pomodoro'){
  const phase=t.phase==='work'?(t.round%4===0?'longBreak':'break'):'work';
  return {...t,id:crypto.randomUUID(),phase,round:t.phase==='work'?t.round:t.round+1,elapsedMs:0,runningSince:now,finished:false};
 }
 return t;
}
export function focusClock(t:FocusTimer,now:number):string{
 const v=focusView(t,now),seconds=v.remaining===null?Math.floor(v.elapsed/1000):Math.ceil(v.remaining/1000);
 const h=Math.floor(seconds/3600),m=Math.floor(seconds/60)%60,s=seconds%60;
 return (h?h+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}
export function focusLabel(t:FocusTimer,now:number){
 const v=focusView(t,now),phase=t.phase==='work'?'Focus':t.phase==='break'?'Short break':'Long break';
 return v.status==='finished'?phase+' finished':v.status==='paused'?phase+' paused':phase;
}
