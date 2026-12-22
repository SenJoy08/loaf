import {localDay,validDate,validTime,type Task,type Dependency} from './tasks.ts';
import {planWork,type Plan,type Reservation,type Session,type WorkWindow} from './scheduler.ts';
export type Availability={start:string;end:string;dailyLimit:number;breakMinutes:number;restDays:number[]};
export type Commitment={id:string;title:string;day:string;start:string;end:string;kind:'fixed'|'protected'};
export function addDays(day:string,count:number):string{
 if(!validDate(day)||!Number.isInteger(count))throw new Error('Invalid calendar date.');
 const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+count);return d.toISOString().slice(0,10);
}
export function localMinute(day:string,time:string):number{
 if(!validDate(day)||!validTime(time))throw new Error('Enter a valid local date and time.');
 const d=new Date(day+'T'+time+':00');
 if(!Number.isFinite(d.valueOf())||localDay(d)!==day||d.getHours()!==Number(time.slice(0,2))||d.getMinutes()!==Number(time.slice(3)))throw new Error('That time does not exist in the local time zone.');
 return d.valueOf()/60000;
}
export function deadlineMinute(task:Task):number|undefined{
 return task.due?task.dueTime?localMinute(task.due,task.dueTime):localMinute(addDays(task.due,1),'00:00'):undefined;
}
export function labelMinute(minute:number):string{
 return new Date(minute*60000).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
}
export function calendarProposal(tasks:Task[],dependencies:Dependency[],availability:Availability,commitments:Commitment[],now=new Date(),days=7,locked:SavedSession[]=[]):Plan{
 if(!validTime(availability.start)||!validTime(availability.end)||availability.start>=availability.end)throw new Error('Choose working hours (start before end).');
 if(!Number.isInteger(days)||days<1||days>30)throw new Error('Invalid planning horizon.');
 const today=localDay(now),windows:WorkWindow[]=[],reserved:Reservation[]=[];
 for(let i=0;i<days;i++){
  const day=addDays(today,i);
  if(availability.restDays.includes(new Date(day+'T00:00:00').getDay()))continue;
  windows.push({day,start:localMinute(day,availability.start),end:localMinute(day,availability.end)});
 }
 for(const c of commitments)reserved.push({start:localMinute(c.day,c.start),end:localMinute(c.day,c.end),kind:c.kind});
 validateCalendar({version:1,availability,commitments,sessions:locked},tasks);
 const minute=Math.ceil(now.valueOf()/60000);
 validateLockedAvailability(availability,commitments,locked,minute);
 const active=locked.filter(l=>l.end>minute);
 for(const l of active){
  const t=tasks.find(t=>t.id===l.taskId)!;
  if(active.filter(x=>x.taskId===t.id).reduce((n,x)=>n+x.end-x.start,0)>(t.minutes??25))throw new Error("Locked work exceeds the current task estimate. Unlock before replanning.");
  if(dependencies.some(([a,b])=>b===t.id&&!tasks.find(x=>x.id===a)?.completed)||tasks.some(c=>c.parentId===t.id))throw new Error("A locked task is blocked or now a verification step. Unlock it before replanning.");
  const parent=tasks.find(p=>p.id===t.parentId);const bound=Math.min(deadlineMinute(t)??Infinity,parent?deadlineMinute(parent)??Infinity:Infinity);
  if(l.end>bound)throw new Error("A locked session exceeds its deadline. Unlock it before replanning.");
 }
 return planWork({locked:locked.filter(l=>l.day>=today),now:Math.ceil(now.valueOf()/60000),windows,reserved,dailyLimit:availability.dailyLimit,breakMinutes:availability.breakMinutes,minimumSession:25,
 tasks:tasks.map(t=>{
 const parent=tasks.find(p=>p.id===t.parentId),own=deadlineMinute(t),inherited=parent?deadlineMinute(parent):undefined;
 const deadline=own===undefined?inherited:inherited===undefined?own:Math.min(own,inherited);
 return {id:t.id,minutes:t.minutes??25,completed:t.completed,deadline,verification:tasks.some(c=>c.parentId===t.id),split:true,after:dependencies.filter(([,b])=>b===t.id).map(([a])=>a)};})});
}

export type SavedSession=Session & {id:string;locked:boolean};
export type CalendarState={version:1;availability:Availability;commitments:Commitment[];sessions:SavedSession[]};
export const overlap=(a:{start:number;end:number},b:{start:number;end:number})=>a.start<b.end&&b.start<a.end;
export function validateCalendar(c:CalendarState,tasks:Task[]){
 if(!c||c.version!==1||!c.availability||!Array.isArray(c.commitments)||!Array.isArray(c.sessions))throw new Error('Invalid calendar data.');
 const a=c.availability;
 if(!validTime(a.start)||!validTime(a.end)||a.start>=a.end||!Number.isInteger(a.dailyLimit)||a.dailyLimit<1||a.dailyLimit>1440||!Number.isInteger(a.breakMinutes)||a.breakMinutes<0||a.breakMinutes>120||!Array.isArray(a.restDays)||a.restDays.some(d=>!Number.isInteger(d)||d<0||d>6)||new Set(a.restDays).size!==a.restDays.length)throw new Error('Invalid calendar availability.');
 const ids=new Set<string>(),taskIds=new Set(tasks.map(t=>t.id));
 for(const item of c.commitments){
  if(!item||typeof item.id!=='string'||!item.id||ids.has(item.id)||typeof item.title!=='string'||!item.title.trim()||item.title.length>200||!validDate(item.day)||!validTime(item.start)||!validTime(item.end)||item.start>=item.end||!['fixed','protected'].includes(item.kind))throw new Error('Invalid calendar commitment.');
  ids.add(item.id);
 }
 const sorted=[...c.sessions].sort((a,b)=>a.start-b.start);
 for(let i=0;i<sorted.length;i++){
  const s=sorted[i];
  if(!s||typeof s.id!=='string'||!s.id||ids.has(s.id)||!taskIds.has(s.taskId)||typeof s.locked!=='boolean'||!validDate(s.day)||!Number.isSafeInteger(s.start)||!Number.isSafeInteger(s.end)||Math.abs(s.start)>144000000||Math.abs(s.end)>144000000||s.end<=s.start||s.end-s.start>1440||(i>0&&sorted[i-1].end>s.start))throw new Error('Invalid or overlapping calendar session.');
  ids.add(s.id);
 }
}
export function validateLockedAvailability(a:Availability,commitments:Commitment[],locked:SavedSession[],now:number){
 const usage=new Map<string,number>();
 for(const l of locked.filter(l=>l.end>now)){
  if(l.start<localMinute(l.day,a.start)||l.end>localMinute(l.day,a.end)||a.restDays.includes(new Date(l.day+'T00:00:00').getDay())||commitments.some(c=>overlap(l,{start:localMinute(c.day,c.start),end:localMinute(c.day,c.end)})))throw new Error('A locked session conflicts with availability or a commitment. Unlock it or revise the settings.');
  usage.set(l.day,(usage.get(l.day)??0)+l.end-l.start);
 }
 if([...usage.values()].some(n=>n>a.dailyLimit))throw new Error('Locked work exceeds the daily limit. Unlock a session or revise the limit.');
}
export function approveCalendar(availability:Availability,commitments:Commitment[],plan:Plan,locked:SavedSession[],tasks:Task[],now=new Date()):CalendarState{
 const minute=Math.ceil(now.valueOf()/60000);
 if(plan.sessions.some(s=>s.start<minute))throw new Error('The proposal has aged. Preview again before approval.');
 validateLockedAvailability(availability,commitments,locked,minute);
 const c:CalendarState={version:1,availability,commitments,sessions:[...locked,...plan.sessions.map(s=>({...s,id:crypto.randomUUID(),locked:false}))].sort((a,b)=>a.start-b.start)};
 validateCalendar(c,tasks);return c;
}
export function reconcileCalendar(c:CalendarState,tasks:Task[]):CalendarState{
 const open=new Set(tasks.filter(t=>!t.completed).map(t=>t.id));
 return {...c,sessions:c.sessions.filter(s=>open.has(s.taskId))};
}

/** Move one flexible session without silently changing any other calendar records. */
export function moveCalendarSession(c:CalendarState,id:string,day:string,time:string,tasks:Task[],dependencies:Dependency[],now=new Date()):CalendarState{
 const session=c.sessions.find(s=>s.id===id);
 if(!session||session.locked)throw new Error('Unlock the session before moving it.');
 const minute=Math.ceil(now.valueOf()/60000),start=localMinute(day,time),end=start+session.end-session.start;
 if(day<localDay(now)||day>addDays(localDay(now),6))throw new Error("Choose a day in the current seven-day calendar.");
 if(start<minute)throw new Error('Choose a time that has not passed.');
 const a=c.availability;
 if(start<localMinute(day,a.start)||end>localMinute(day,a.end)||a.restDays.includes(new Date(day+'T00:00:00').getDay()))throw new Error('Outside your working hours or on a rest day.');
 const task=tasks.find(t=>t.id===session.taskId);
 if(!task||task.completed||tasks.some(t=>t.parentId===task.id))throw new Error('This task is no longer actionable.');
 const parent=tasks.find(t=>t.id===task.parentId);
 if(end>Math.min(deadlineMinute(task)??Infinity,parent?deadlineMinute(parent)??Infinity:Infinity))throw new Error('This move exceeds the deadline.');
 const moved={...session,day,start,end};
 if(c.commitments.some(x=>overlap(moved,{start:localMinute(x.day,x.start),end:localMinute(x.day,x.end)})))throw new Error('This move overlaps a fixed or protected commitment.');
 if(c.sessions.some(s=>s.id!==id&&overlap({start:start-a.breakMinutes,end:end+a.breakMinutes},s)))throw new Error('This move overlaps another session or its break.');
 const sessions=c.sessions.map(s=>s.id===id?moved:s).sort((x,y)=>x.start-y.start);
 if(sessions.filter(s=>s.day===day).reduce((n,s)=>n+s.end-s.start,0)>a.dailyLimit)throw new Error('This move exceeds the daily workload limit.');
 const upcoming=(taskId:string)=>sessions.filter(s=>s.taskId===taskId&&s.end>minute);
 for(const [before,after] of dependencies){
  if(before!==task.id&&after!==task.id)continue;
  const p=tasks.find(t=>t.id===before)!;
  if(p.completed)continue;
  const prior=upcoming(before),later=upcoming(after);
  if(later.length&&(tasks.some(t=>t.parentId===p.id)||prior.reduce((n,s)=>n+s.end-s.start,0)<(p.minutes??25)||Math.max(...prior.map(s=>s.end))>Math.min(...later.map(s=>s.start))))throw new Error('This move would put work before its prerequisite.');
 }
 const next={...c,sessions};validateCalendar(next,tasks);return next;
}

/** Detect stale approved sessions after task edits; never move them implicitly. */
export function calendarIssues(c:CalendarState,tasks:Task[],dependencies:Dependency[],now=new Date()):{taskId:string;reason:string}[]{
 const minute=Math.ceil(now.valueOf()/60000),issues:{taskId:string;reason:string}[]=[];
 const active=c.sessions.filter(s=>s.end>minute);
 for(const t of tasks.filter(t=>!t.completed)){
  const session=active.filter(s=>s.taskId===t.id);if(!session.length)continue;
  const parent=tasks.find(p=>p.id===t.parentId);
  if(tasks.some(x=>x.parentId===t.id)){issues.push({taskId:t.id,reason:'Parent is now a verification step.'});continue;}
  try{
   if(session.some(s=>s.end>Math.min(deadlineMinute(t)??Infinity,parent?deadlineMinute(parent)??Infinity:Infinity)))issues.push({taskId:t.id,reason:'Scheduled work now exceeds the deadline.'});
  }catch{issues.push({taskId:t.id,reason:'Deadline time is invalid in the current time zone.'});}
  if(session.reduce((n,s)=>n+s.end-s.start,0)>(t.minutes??25))issues.push({taskId:t.id,reason:'Scheduled effort now exceeds the estimate.'});
  for(const [a,b] of dependencies){
   if(b!==t.id)continue;const prereq=tasks.find(x=>x.id===a);if(!prereq||prereq.completed)continue;
   const previous=active.filter(s=>s.taskId===a);
   if(tasks.some(x=>x.parentId===a)||previous.reduce((n,s)=>n+s.end-s.start,0)<(prereq.minutes??25)||Math.max(...previous.map(s=>s.end))>Math.min(...session.map(s=>s.start)))issues.push({taskId:t.id,reason:'Prerequisite no longer fits before scheduled work.'});
  }
 }
 return issues;
}
