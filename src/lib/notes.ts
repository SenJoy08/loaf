import type {Workspace} from './tasks.ts';

export type Note={id:string;title:string;body:string;createdAt:string;updatedAt:string;targets:string[];pinned:boolean};
export function createNote(targets:string[]=[],pinned=false):Note {
 const now=new Date().toISOString();
 return {id:crypto.randomUUID(),title:'',body:'',createdAt:now,updatedAt:now,targets:[...targets],pinned};
}
export function validateNotes(notes:Note[],workspace:Workspace){
 if(!Array.isArray(notes))throw new Error('Invalid notes');
 const entities=new Set([...workspace.tasks,...(workspace.loaves??[])].map(x=>x.id));
 const ids=new Set(entities);
 for(const n of notes){
  if(!n||typeof n.id!=='string'||!n.id||n.id.startsWith('@')||ids.has(n.id)||typeof n.title!=='string'||!n.title.trim()||n.title.length>120||typeof n.body!=='string'||n.body.length>12000||typeof n.createdAt!=='string'||!n.createdAt||typeof n.updatedAt!=='string'||!n.updatedAt||typeof n.pinned!=='boolean'||!Array.isArray(n.targets)||new Set(n.targets).size!==n.targets.length||n.targets.some(id=>!entities.has(id)))throw new Error('Invalid note or linked case');
  ids.add(n.id);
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
