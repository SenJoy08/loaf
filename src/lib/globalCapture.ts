import type {Snapshot} from './repository.ts';
import {createTask,isArchivedLoaf} from './tasks.ts';
import {parseBatch} from './capture.ts';
export type CaptureInput={kind:'slice';title:string;due:string;dueTime:string;minutes:number|null;loafId:string}|{kind:'batch';raw:string};
export type CaptureRequest={id:string;input:unknown};
export type CaptureContext={theme:'light'|'dark';available:boolean;loaves:{id:string;title:string}[]};
export type CaptureReceipt={id:string;status:'queued'|'saving'|'saved'|'error';message:string};
export type CaptureView={context:CaptureContext;receipt:CaptureReceipt|null};
export type ShortcutChoice='space'|'letter'|'off';
export type ShortcutStatus={choice:ShortcutChoice;registered:boolean;message:string};
export function applyExternalCapture(s:Snapshot,input:unknown,day:string){
 const active=(s.workspace.loaves??[]).filter(l=>!isArchivedLoaf(l,s.workspace.tasks));
 if(!input||typeof input!=='object')throw new Error('Invalid capture.');
 const v=input as Record<string,unknown>;
 if(v.kind==='batch'){
  if(typeof v.raw!=='string')throw new Error('Invalid Brain Dump.');
  const batch=parseBatch(v.raw,day,active,s.workspace.tasks);
  return {kind:'batch' as const,snapshot:{...s,workspace:{...s.workspace,tasks:[...batch.tasks,...s.workspace.tasks]},inbox:[...s.inbox??[],...batch.inbox]},created:batch.tasks.length,review:batch.inbox.length};
 }
 if(v.kind!=='slice'||typeof v.title!=='string'||typeof v.due!=='string'||typeof v.dueTime!=='string'||typeof v.loafId!=='string'||!(v.minutes===null||typeof v.minutes==='number'))throw new Error('Invalid Slice.');
 if(v.loafId&&!active.some(l=>l.id===v.loafId))throw new Error('That Loaf is no longer active. Choose another Loaf or the Bread Basket.');
 const task=createTask(v.title,v.due||null,v.minutes,v.dueTime||undefined);
 return {kind:'slice' as const,snapshot:{...s,workspace:{...s.workspace,tasks:[{...task,...(v.loafId?{loafId:v.loafId}:{})},...s.workspace.tasks]}},created:1,review:0};
}
