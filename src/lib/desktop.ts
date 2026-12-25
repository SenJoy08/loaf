import type {Snapshot} from './repository.ts';
import type {FocusTimer} from './focus.ts';
import {focusLimit} from './focus.ts';
import {deadlineMinute,localMinute} from './calendar.ts';
import {localDay,unmetPrerequisites} from './tasks.ts';
export type DesktopPreferences={keepRunning:boolean;notifications:boolean;quietStart:number;quietEnd:number};
export type DesktopStatus={prefs:DesktopPreferences;trayReady:boolean;startupEnabled:boolean;startupCurrent:boolean;snoozeUntil:number;error:string|null};
export type Reminder={id:string;title:string;body:string;at:number;until:number};
const minute=60_000,dayMs=24*60*minute;
export function remindersFor(s:Snapshot,focus:FocusTimer|null,now:number):Reminder[]{
 const candidates:Reminder[]=[];
 const add=(id:string,title:string,body:string,at:number,until:number)=>{
  if(Number.isSafeInteger(at)&&Number.isSafeInteger(until)&&at>=0&&until>now&&until>at)candidates.push({id,title:title.slice(0,110),body:body.slice(0,220),at,until});
 };
 const tasks=s.workspace.tasks.filter(t=>!t.completed),byId=new Map(tasks.map(t=>[t.id,t]));
 const day=localDay(new Date(now));
 for(const t of tasks){
  // Deadline alerts include blocked tasks: a blocked deadline is still real.
  if(!t.due)continue;
  try{
   const due=deadlineMinute(t)!*minute;
   if(t.dueTime)add('deadline-soon:'+t.id+':'+due,'Deadline approaching',t.title,due-30*minute,due);
   else{const morning=localMinute(t.due,'09:00')*minute;add('deadline-day:'+t.id+':'+t.due,'Due today',t.title,morning,due);}
   add('deadline:'+t.id+':'+due,'Deadline reached',t.title,due,due+dayMs);
   if(due+dayMs<=now){const morning=localMinute(day,'09:00')*minute;add('overdue:'+t.id+':'+day,'Overdue Slice',t.title,morning,morning+12*60*minute);}
  }catch{/* invalid/nonexistent local deadline cannot schedule a reminder */}
 }
 for(const b of s.calendar?.sessions??[]){
  const task=byId.get(b.taskId);
  if(!task||unmetPrerequisites(task.id,s.workspace.tasks,s.dependencies??[]).length)continue;
  const start=b.start*minute,end=b.end*minute;
  add('session-soon:'+b.id+':'+start,'Session in 10 minutes',task.title,start-10*minute,start);
  add('session-start:'+b.id+':'+start,'Casework session starting',task.title,start,Math.min(end,start+10*minute));
 }
 if(focus&&focus.runningSince!==null&&!focus.finished){
  const limit=focusLimit(focus);
  if(limit!==null){const end=Math.round(focus.runningSince+Math.max(0,limit-focus.elapsedMs));add('focus:'+focus.id,focus.phase==='work'?'Focus session finished':'Break finished',byId.get(focus.taskId??'')?.title??'Return to the Focus room',end,end+30*minute);}
 }
 return candidates.sort((a,b)=>a.at-b.at).slice(0,2000);
}
export const minuteLabel=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
export const toMinute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3));
