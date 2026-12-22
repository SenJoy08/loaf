// Epoch minutes represent real elapsed time. Local day labels identify workload buckets.
export type Interval = {start:number;end:number};
export type WorkWindow = Interval & {day:string};
export type Reservation = Interval & {kind:'fixed'|'protected'|'locked'};
export type PlanTask = {id:string;minutes:number;deadline?:number;earliest?:number;priority?:number;split?:boolean;completed?:boolean;verification?:boolean;after?:string[]};
export type Session = WorkWindow & {taskId:string};
export type Unscheduled = {taskId:string;reason:'deadline-passed'|'deadline-capacity'|'no-capacity'|'prerequisite'|'verification'};
export type PlanInput = {now:number;windows:WorkWindow[];reserved:Reservation[];tasks:PlanTask[];dailyLimit:number;breakMinutes:number;minimumSession:number;locked?:Session[]};
export type Plan = {sessions:Session[];unscheduled:Unscheduled[]};
const whole=(x:number)=>Number.isSafeInteger(x);
const interval=(x:Interval)=>whole(x.start)&&whole(x.end)&&x.start<x.end;
const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
const ordered=(a:Interval,b:Interval)=>a.start-b.start||a.end-b.end;

export function subtractIntervals(window:Interval,busy:Interval[]):Interval[]{
 const result:Interval[]=[];let cursor=window.start;
 for(const b of [...busy].sort(ordered)){
  if(b.end<=cursor||b.start>=window.end)continue;
  if(b.start>cursor)result.push({start:cursor,end:Math.min(b.start,window.end)});
  cursor=Math.max(cursor,b.end);
  if(cursor>=window.end)break;
 }
 if(cursor<window.end)result.push({start:cursor,end:window.end});
 return result;
}

export function planWork(input:PlanInput):Plan{
 const {now,tasks,reserved,dailyLimit,breakMinutes,minimumSession}=input; const locked=input.locked??[];
 if(!whole(now)||!whole(dailyLimit)||dailyLimit<1||dailyLimit>1440||!whole(breakMinutes)||breakMinutes<0||breakMinutes>120||!whole(minimumSession)||minimumSession<1||minimumSession>1440)throw new Error('Invalid planning preferences.');
 const windows=[...input.windows].sort(ordered);
 if(windows.some((w,i)=>!interval(w)||!/^\d{4}-\d{2}-\d{2}$/.test(w.day)||(i>0&&windows[i-1].end>w.start))||reserved.some(r=>!interval(r)||!['fixed','protected','locked'].includes(r.kind)))throw new Error('Invalid or overlapping working windows or reservation.');
 const byId=new Map(tasks.map(t=>[t.id,t]));
 if(byId.size!==tasks.length||tasks.some(t=>!t.id||!whole(t.minutes)||t.minutes<1||t.minutes>1440||(t.deadline!==undefined&&!whole(t.deadline))||(t.earliest!==undefined&&!whole(t.earliest))||(t.priority!==undefined&&!whole(t.priority))||(t.after??[]).some(a=>!byId.has(a)||a===t.id)||new Set(t.after??[]).size!==(t.after??[]).length))throw new Error('Invalid planning task or prerequisite.');
 // Validate the DAG and propagate dependent deadline urgency to prerequisites.
 const visit=new Set<string>(),done=new Set<string>(),effective=new Map<string,number>();
 const children=new Map(tasks.map(t=>[t.id,[] as string[]]));
 for(const t of tasks)for(const a of t.after??[])children.get(a)!.push(t.id);
 function deadline(id:string):number{
  if(visit.has(id))throw new Error('Cyclic planning prerequisites.');
  if(done.has(id))return effective.get(id)!;
  visit.add(id);const t=byId.get(id)!;
  let d=t.deadline??Infinity;
  for(const c of children.get(id)!) {const child=deadline(c);if(!byId.get(c)!.completed)d=Math.min(d,child);}
  visit.delete(id);done.add(id);effective.set(id,d);return d;
 }
 for(const t of tasks)deadline(t.id);
 const queue=tasks.filter(t=>!t.completed).sort((a,b)=>(effective.get(a.id)!-effective.get(b.id)!)||(b.priority??0)-(a.priority??0)||cmp(a.id,b.id));
 const sessions:Session[]=[],unscheduled:Unscheduled[]=[];
 const finished=new Map(tasks.filter(t=>t.completed).map(t=>[t.id,now]));
 const failed=new Set<string>(),used=new Map<string,number>();
 for(const l of locked){if(!interval(l)||!byId.has(l.taskId))throw new Error("Invalid locked session.");used.set(l.day,(used.get(l.day)??0)+l.end-l.start);}
 const horizon=windows.at(-1)?.end??now;
 while(queue.length){
  const index=queue.findIndex(t=>(t.after??[]).every(id=>finished.has(id)||failed.has(id)));
  if(index<0)throw new Error('Unresolved planning prerequisites.');
  const [task]=queue.splice(index,1);
  function fail(reason:Unscheduled['reason']){failed.add(task.id);unscheduled.push({taskId:task.id,reason});}
  if((task.after??[]).some(id=>failed.has(id))){fail('prerequisite');continue;}
  if(task.verification){fail('verification');continue;}
  const limit=task.deadline??Infinity;
  if(limit<=now){fail('deadline-passed');continue;}
  const taskLocks=locked.filter(l=>l.taskId===task.id&&l.end>now);
  const lockedEnd=Math.max(now,...taskLocks.map(l=>l.end));
  const start=Math.max(lockedEnd,task.earliest??now,...(task.after??[]).map(id=>finished.get(id)!));
  const draft:Session[]=[],consumed=new Map(used);let remaining=Math.max(0,task.minutes-taskLocks.reduce((n,l)=>n+l.end-l.start,0));
  for(const w of windows){
   if(!remaining)break;
   const bounds={start:Math.max(w.start,start),end:Math.min(w.end,limit)};
   if(bounds.start>=bounds.end)continue;
   const busy=[...reserved,...locked,...sessions,...draft].map(b=>('taskId' in b?{start:b.start-breakMinutes,end:b.end+breakMinutes}:b));
   for(const gap of subtractIntervals(bounds,busy)){
    const slotStart=Math.max(gap.start,...draft.map(s=>s.end+breakMinutes));
    const room=Math.min(gap.end-slotStart,dailyLimit-(consumed.get(w.day)??0));
    if(room<=0)continue;
    let duration=remaining;
    if(room<remaining){
     if(!task.split||room<minimumSession||remaining<2*minimumSession)continue;
     duration=Math.min(room,remaining-minimumSession);
     if(duration<minimumSession)continue;
    }
    draft.push({taskId:task.id,day:w.day,start:slotStart,end:slotStart+duration});
    consumed.set(w.day,(consumed.get(w.day)??0)+duration);remaining-=duration;
    if(!remaining)break;
   }
  }
  // Never commit a partially allocated task: downstream work would be misleading.
  if(remaining){fail(limit<=horizon?'deadline-capacity':'no-capacity');continue;}
  sessions.push(...draft);for(const [day,minutes] of consumed)used.set(day,minutes);
  finished.set(task.id,Math.max(lockedEnd,...draft.map(s=>s.end)));
 }
 return {sessions:sessions.sort((a,b)=>ordered(a,b)||cmp(a.taskId,b.taskId)),unscheduled};
}
