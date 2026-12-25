import type {FocusTimer} from './focus.ts';
import type {Snapshot} from './repository.ts';
import {deadlineLabel,isToday,localDay,unmetPrerequisites} from './tasks.ts';
export type IslandCard={id:string;title:string;label:string;start?:number;end?:number};
export type IslandState={theme:'light'|'dark';card:IslandCard|null;next:IslandCard|null;available:boolean;focus?:{timer:FocusTimer;title:string}|null};
export function islandState(s:Snapshot,now=Date.now(),available=true):IslandState {
 const result:IslandState={theme:s.workspace.theme,card:null,next:null,available};
 if(!available)return result;
 const tasks=s.workspace.tasks, eligible=tasks.filter(t=>!t.completed&&!unmetPrerequisites(t.id,tasks,s.dependencies??[]).length);
 const byId=new Map(eligible.map(t=>[t.id,t]));const minute=now/60000;
 const sessions=(s.calendar?.sessions??[]).filter(x=>x.end>minute&&byId.has(x.taskId)).sort((a,b)=>a.start-b.start);
 const cards=sessions.slice(0,2).map(x=>({id:x.taskId,title:byId.get(x.taskId)!.title,label:x.start<=minute?'In session':'Next session',start:x.start,end:x.end}));
 if(cards.length){result.card=cards[0];result.next=cards[1]??null;return result;}
 const task=eligible.filter(t=>isToday(t,localDay(new Date(now)))).sort((a,b)=>(a.due??'9999').localeCompare(b.due??'9999')||(a.dueTime??'23:59').localeCompare(b.dueTime??'23:59'))[0];
 if(task)result.card={id:task.id,title:task.title,label:deadlineLabel(task)};
 return result;
}
type Invoke=<T>(command:string,args?:Record<string,unknown>)=>Promise<T>;
export function desktopBridge(){return typeof window==='undefined'?undefined:(window as Window&{__TAURI__?:{core:{invoke:Invoke};event:{listen:<T>(event:string,callback:(e:{payload:T})=>void)=>Promise<()=>void>}}}).__TAURI__;}

// Project session timing from the local clock, even when the main window is minimized.
export function visibleIslandCards(state:IslandState,now=Date.now()){
 const minute=now/60000;
 const cards=[state.card,state.next].filter((c):c is IslandCard=>Boolean(c&&(c.end===undefined||c.end>minute)));
 const timing=(c:IslandCard):IslandCard=>c.start===undefined?c:{...c,label:c.start<=minute?'In session':'Next session'};
 return {card:cards[0]?timing(cards[0]):null,next:cards[1]?timing(cards[1]):null};
}
export function islandTime(card:IslandCard|null,now=Date.now()):{label:string;progress:number|null}{
 if(!card||card.start===undefined||card.end===undefined)return {label:'',progress:null};
 const minute=now/60000;
 if(minute<card.start){const delta=Math.ceil(card.start-minute);return {label:delta<=59?`in ${delta}m`:new Date(card.start*60000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}),progress:null};}
 const remaining=Math.max(0,Math.ceil(card.end-minute));
 return {label:`${remaining}m`,progress:Math.max(0,Math.min(1,(minute-card.start)/(card.end-card.start)))};
}
