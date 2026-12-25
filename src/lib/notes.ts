import {campaignProgress,isClearedBasketTask,loafOf,type Workspace} from './tasks.ts';

export type NoteTarget={id:string;title:string;kind:'Loaf'|'Slice'|'Crumb';active:boolean};
// Retain historical names for existing note links, but never offer them for new assignments.
export function noteTargetCatalog(workspace:Workspace):NoteTarget[]{
 const tasks=workspace.tasks;
 const loaves=(workspace.loaves??[]).map(l=>({id:l.id,title:l.title,kind:'Loaf' as const,active:!campaignProgress(tasks,l.id).closed}));
 const activeLoaves=new Set(loaves.filter(l=>l.active).map(l=>l.id));
 return [...loaves,...tasks.map(t=>{const loaf=loafOf(t,tasks);return {id:t.id,title:t.title,kind:t.parentId?'Crumb' as const:'Slice' as const,active:!t.completed&&!isClearedBasketTask(t,tasks)&&(!loaf||activeLoaves.has(loaf))};})];
}


export const MAX_ATTACHMENT_BYTES=20*1024*1024;
export type NoteAttachment={id:string;name:string;mime:string;size:number};
export type AttachmentPayload={id:string;data:string};
export function validAttachmentData(a:NoteAttachment,data:string){return typeof data==='string'&&data.length===Math.ceil(a.size/3)*4&&!/[^A-Za-z0-9+/=]/.test(data)&&!data.slice(0,-2).includes('=')&&data.endsWith(a.size%3===1?'==':a.size%3===2?'=':'')&&(a.size%3!==0||!data.endsWith('='));}
export function noteUrl(raw:string){try{const u=new URL(raw.trim());return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!/[\x00- ]/.test(raw.trim())?u.href:null}catch{return null}}
export type Note={id:string;title:string;body:string;createdAt:string;updatedAt:string;targets:string[];pinned:boolean;attachments?:NoteAttachment[]};
export function createNote(targets:string[]=[],pinned=false):Note {
 const now=new Date().toISOString();
 return {id:crypto.randomUUID(),title:'',body:'',createdAt:now,updatedAt:now,targets:[...targets],pinned};
}
export function validateNotes(notes:Note[],workspace:Workspace){
 if(!Array.isArray(notes))throw new Error('Invalid notes');
 const entities=new Set([...workspace.tasks,...(workspace.loaves??[])].map(x=>x.id));
 const ids=new Set(entities);const attachmentIds=new Set<string>();
 for(const n of notes){
  if(!n||typeof n.id!=='string'||!n.id||n.id.startsWith('@')||ids.has(n.id)||typeof n.title!=='string'||!n.title.trim()||n.title.length>120||typeof n.body!=='string'||n.body.length>12000||typeof n.createdAt!=='string'||!n.createdAt||typeof n.updatedAt!=='string'||!n.updatedAt||typeof n.pinned!=='boolean'||!Array.isArray(n.targets)||new Set(n.targets).size!==n.targets.length||n.targets.some(id=>!entities.has(id)))throw new Error('Invalid note or linked case');
  ids.add(n.id);
  const attachments=n.attachments??[];
  if(!Array.isArray(attachments)||attachments.length>20)throw new Error('Too many attachments');
  for(const a of attachments){
   if(!a||!/^[a-f0-9-]{36}$/.test(a.id)||attachmentIds.has(a.id)||typeof a.name!=='string'||!a.name.trim()||a.name.length>255||/[\\/\x00-\x1f]/.test(a.name)||typeof a.mime!=='string'||a.mime.length>150||!Number.isInteger(a.size)||a.size<0||a.size>MAX_ATTACHMENT_BYTES)throw new Error('Invalid note attachment');
   attachmentIds.add(a.id);
  }
 }
}
export function detachNoteTarget(notes:Note[],id:string):Note[]{
 return notes.map(n=>n.targets.includes(id)?{...n,targets:n.targets.filter(t=>t!==id)}:n);
}
export function noteGroup(note:Note,workspace:Workspace,activeIds:Set<string>):string|undefined{
 if(!note.targets.length)return '@basket';
 for(const id of note.targets){
  const loaf=workspace.loaves?.find(l=>l.id===id);
  if(loaf&&activeIds.has(loaf.id))return loaf.id;
  const task=workspace.tasks.find(t=>t.id===id);
  if(task){
   const root=task.parentId?workspace.tasks.find(t=>t.id===task.parentId):task;
   if(!root?.loafId)return '@basket';
   if(activeIds.has(root.loafId))return root.loafId;
  }
 }
 return undefined;
}
// A deliberately small Markdown subset. All output is rendered as text, never HTML.
export type NoteToken={kind:'text'|'bold'|'italic'|'code'|'link';text:string;url?:string};
export function noteInline(line:string):NoteToken[]{
 const tokens:NoteToken[]=[];let last=0;
 const pattern=/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|`([^`\n]+)`/g;
 for(const m of line.matchAll(pattern)){
  const index=m.index??0;if(index>last)tokens.push({kind:'text',text:line.slice(last,index)});
  tokens.push(m[1]?{kind:'link',text:m[1],url:m[2]}:m[3]?{kind:'bold',text:m[3]}:m[4]?{kind:'italic',text:m[4]}:{kind:'code',text:m[5]});last=index+m[0].length;
 }
 if(last<line.length)tokens.push({kind:'text',text:line.slice(last)});
 return tokens;
}
export function noteLines(body:string){
 return body.split(/\r?\n/).map(line=>{
  const head=line.match(/^#{1,3}\s+(.+)$/),bullet=line.match(/^[-*]\s+(.+)$/);
  return {kind:head?'heading':bullet?'bullet':'paragraph',tokens:noteInline(head?.[1]??bullet?.[1]??line)};
 });
}
