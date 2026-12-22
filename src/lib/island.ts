import type {Snapshot} from './repository.ts';
import {deadlineLabel,isToday,localDay,unmetPrerequisites} from './tasks.ts';
export type IslandCard={id:string;title:string;label:string;start?:number;end?:number};
export type IslandState={theme:'light'|'dark';card:IslandCard|null;available:boolean};
export function islandState(s:Snapshot,now=Date.now(),available=true):IslandState {
 const result:IslandState={theme:s.workspace.theme,card:null,available};
 if(!available)return result;
 const tasks=s.workspace.tasks, eligible=tasks.filter(t=>!t.completed&&!unmetPrerequisites(t.id,tasks,s.dependencies??[]).length);
 const byId=new Map(eligible.map(t=>[t.id,t]));const minute=now/60000;
 const next=(s.calendar?.sessions??[]).filter(x=>x.end>minute&&byId.has(x.taskId)).sort((a,b)=>a.start-b.start)[0];
 if(next){const t=byId.get(next.taskId)!;result.card={id:t.id,title:t.title,label:next.start<=minute?'In session':'Next session',start:next.start,end:next.end};return result;}
 const task=eligible.filter(t=>isToday(t,localDay(new Date(now)))).sort((a,b)=>(a.due??'9999').localeCompare(b.due??'9999')||(a.dueTime??'23:59').localeCompare(b.dueTime??'23:59'))[0];
 if(task)result.card={id:task.id,title:task.title,label:deadlineLabel(task)};
 return result;
}
type Invoke=<T>(command:string,args?:Record<string,unknown>)=>Promise<T>;
export function desktopBridge(){return typeof window==='undefined'?undefined:(window as Window&{__TAURI__?:{core:{invoke:Invoke};event:{listen:<T>(event:string,callback:(e:{payload:T})=>void)=>Promise<()=>void>}}}).__TAURI__;}
