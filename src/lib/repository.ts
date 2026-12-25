import {validateNotes,detachNoteTarget,type Note,type AttachmentPayload,validAttachmentData} from './notes.ts';
import {validateCalendar,reconcileCalendar,type CalendarState} from './calendar.ts';
import {validateProgression,validateRewardFields,type Progression} from './progression.ts';
import {validateRecipes,type Recipe} from './recipes.ts';
import {validateInbox, type InboxEntry} from './capture.ts';
import { emptyWorkspace, parseWorkspace, validateHierarchy, validateDependencies, validateRecurrence, validateDeadlineTimes, type Dependency, type Workspace } from './tasks.ts';
import { readPlacements, readLinks, type Placements, type VisualLink } from './board.ts';

export type Snapshot = { workspace: Workspace; today: Placements; all: Placements; links: VisualLink[]; hiddenLinks?:VisualLink[]; dependencies?:Dependency[]; inbox?:InboxEntry[]; recipes?:Recipe[]; progression?:Progression; calendar?:CalendarState; notes?:Note[] };
export type Stored = { revision: number; snapshot: Snapshot; readOnly?:string };
export const legacyKeys = ['loaf-shell-v1','loaf-board-layout-v1-today','loaf-board-layout-v1-all','loaf-board-links-v1'] as const;
export const browserKey = 'loaf-repository-v1';
type Legacy = Record<typeof legacyKeys[number], string|null>;
type Store = Pick<Storage,'getItem'|'setItem'>;
type Invoke = <T>(command:string, args?:Record<string,unknown>) => Promise<T>;
export interface Repository {
  kind: 'SQLite' | 'Browser storage';
  load(): Promise<Stored>;
  save(expected:number, snapshot:Snapshot, attachments?:AttachmentPayload[]):Promise<number>;
  readAttachment(id:string):Promise<string>;
  export():Promise<string>;
}
export const emptySnapshot = ():Snapshot => ({workspace:emptyWorkspace(),today:{},all:{},links:[]});

export function readLegacy(store:Store): {snapshot:Snapshot; raw:Legacy} {
  const raw = Object.fromEntries(legacyKeys.map(k => [k,store.getItem(k)])) as Legacy;
  const snapshot = validateSnapshot({
    workspace:parseWorkspace(raw['loaf-shell-v1']),
    today:strictPositions(raw['loaf-board-layout-v1-today']),
    all:strictPositions(raw['loaf-board-layout-v1-all']),
    links:strictLinks(raw['loaf-board-links-v1'])
  });
  return {snapshot,raw};
}
function strictPositions(raw:string|null):Placements {
  if (raw === null) return {};
  const value = JSON.parse(raw);
  const positions = readPlacements(raw);
  if (!value || Object.keys(value).length !== Object.keys(positions).length || Object.keys(positions).some(id => !id)) throw new Error('Invalid saved card positions');
  return positions;
}
function strictLinks(raw:string|null):VisualLink[] {
  if (raw === null) return [];
  const value = JSON.parse(raw);
  const links = readLinks(raw);
  if (!Array.isArray(value) || value.length !== links.length) throw new Error('Invalid saved visual threads');
  return links.sort(([a,b],[c,d]) => a < c ? -1 : a > c ? 1 : b < d ? -1 : b > d ? 1 : 0);
}
export function validateSnapshot(snapshot:Snapshot):Snapshot {
  const workspace = parseWorkspace(JSON.stringify(snapshot.workspace));
  const ids = new Set<string>();
  for (const t of workspace.tasks) {
    if (!t.id || ids.has(t.id) || !t.title.trim() || t.title.length > 200 || !t.createdAt || (t.minutes !== null && (!Number.isInteger(t.minutes) || t.minutes < 1 || t.minutes > 1440))) throw new Error('Invalid or duplicate task');
    validateRewardFields(t);ids.add(t.id);
  }
  validateHierarchy(workspace);
  const notes=snapshot.notes??[];validateNotes(notes,workspace);
  validateRecurrence(workspace.tasks);
  validateDeadlineTimes(workspace.tasks);
  if(snapshot.progression!==undefined)validateProgression(snapshot.progression,workspace.tasks);
  if(snapshot.calendar!==undefined)validateCalendar(snapshot.calendar,workspace.tasks);
  const recipes=snapshot.recipes??[];validateRecipes(recipes);
  const inbox=snapshot.inbox??[]; validateInbox(inbox);
  const dependencies=snapshot.dependencies??[]; validateDependencies(workspace.tasks,dependencies);
  const hidden= strictLinks(JSON.stringify(snapshot.hiddenLinks??[]));
  return {workspace,...(notes.length?{notes}:{}),...(snapshot.calendar?{calendar:snapshot.calendar}:{}),...(snapshot.progression?{progression:snapshot.progression}:{}),...(recipes.length?{recipes}:{}),...(inbox.length?{inbox}:{}),...(dependencies.length?{dependencies:[...dependencies].sort(([a,b],[c,d])=>a<c?-1:a>c?1:b<d?-1:b>d?1:0)}:{}),...(hidden.length?{hiddenLinks:hidden}:{}),today:strictPositions(JSON.stringify(snapshot.today)),all:strictPositions(JSON.stringify(snapshot.all)),links:strictLinks(JSON.stringify(snapshot.links))};
}
function validateStored(data:Stored):Stored {
  if (!Number.isSafeInteger(data.revision) || data.revision < 1) throw new Error('Invalid storage revision');
  return {revision:data.revision,snapshot:validateSnapshot(data.snapshot),...(data.readOnly?{readOnly:data.readOnly}:{})};
}

export function browserRepository(store:Store, download:(data:string)=>string): Repository {
  function existing():Stored|null { const raw=store.getItem(browserKey); return raw === null ? null : validateStored(JSON.parse(raw)); }
  return {
    kind:'Browser storage',
    async load() {
      const data=existing(); if(data) return data;
      const {snapshot,raw}=readLegacy(store);
      const initial={revision:1,snapshot};
      store.setItem(browserKey,JSON.stringify({...initial,legacyBackup:raw}));
      return initial;
    },
    async save(expected,snapshot,attachments=[]) {
      const data=existing();
      if(data?.revision !== expected) throw new Error('Workspace changed in another window; reopen Loaf');
      const old=data.snapshot.progression,next=snapshot.progression;
      if(old&&(!next||JSON.stringify(next.pools.slice(0,old.pools.length))!==JSON.stringify(old.pools)||JSON.stringify(next.events.slice(0,old.events.length))!==JSON.stringify(old.events)))throw new Error('XP history is append-only.');
      const revision=expected+1;
      const raw=JSON.parse(store.getItem(browserKey)!);
      const clean=validateSnapshot(snapshot),attachmentData:Record<string,string>={};
      const pending=new Map(attachments.map(a=>[a.id,a.data]));
      for(const n of clean.notes??[])for(const a of n.attachments??[]){
        const data=pending.get(a.id)??raw.attachmentData?.[a.id];
        if(!validAttachmentData(a,data))throw new Error('Missing or damaged attachment');
        attachmentData[a.id]=data;pending.delete(a.id);
      }
      if(pending.size)throw new Error('Unreferenced attachment');
      store.setItem(browserKey,JSON.stringify({revision,snapshot:clean,legacyBackup:raw.legacyBackup,attachmentData}));
      return revision;
    },
    async readAttachment(id){const raw=JSON.parse(store.getItem(browserKey)!);if(typeof raw.attachmentData?.[id]!=='string')throw new Error('Attachment missing');return raw.attachmentData[id];},
    async export() {
      const data=existing(); if (!data) throw new Error('Workspace not initialized');
      const legacyBackup=JSON.parse(store.getItem(browserKey)!).legacyBackup;
      return download(JSON.stringify({format:'loaf-export-v1',data,legacyBackup,attachmentData:JSON.parse(store.getItem(browserKey)!).attachmentData??{}},null,2));
    }
  };
}
export function nativeRepository(invoke:Invoke, store:Store):Repository {
  return {
    kind:'SQLite',
    async load() {
      const existing=await invoke<Stored|null>('load_workspace');
      if(existing) return validateStored(existing);
      const {snapshot,raw}=readLegacy(store);
      return validateStored(await invoke<Stored>('initialize_workspace',{snapshot,legacy:JSON.stringify(raw)}));
    },
    async save(expected,snapshot,attachments=[]) { return invoke<number>('save_workspace',{expected,snapshot:validateSnapshot(snapshot),attachmentPayloads:attachments}); },
    async readAttachment(id){return invoke<string>('read_note_attachment',{id});},
    async export() { return invoke<string>('export_workspace'); }
  };
}
export function createRepository():Repository {
  const native=(window as Window & {__TAURI__?:{core:{invoke:Invoke}}}).__TAURI__;
  if (native) return nativeRepository(native.core.invoke,localStorage);
  // A native IPC configuration error must never silently select browser storage.
  if ('__TAURI_INTERNALS__' in window) throw new Error('Native storage bridge unavailable');
  return browserRepository(localStorage,data => {
    const name='loaf-export-'+Date.now()+'.json';
    const a=document.createElement('a'); const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    return name;
  });
}

// Deleting a slice removes only that slice and its own placements and decorative edges.
export function removeSlice(snapshot: Snapshot, id: string): Snapshot {
  if(snapshot.workspace.tasks.some(t=>t.parentId===id)) throw new Error('Remove or reassign Crumbs before deleting their Slice.');
  const dependencies=(snapshot.dependencies??[]).filter(([a,b])=>a!==id&&b!==id);
  const without=(p:Placements)=>Object.fromEntries(Object.entries(p).filter(([key])=>key!==id));
  return {...snapshot,...(snapshot.notes?{notes:detachNoteTarget(snapshot.notes,id)}:{}),...(snapshot.calendar?{calendar:reconcileCalendar(snapshot.calendar,snapshot.workspace.tasks.filter(t=>t.id!==id))}:{}),...(snapshot.dependencies?{dependencies}:{}),workspace:{...snapshot.workspace,tasks:snapshot.workspace.tasks.filter(t=>t.id!==id)},
    today:without(snapshot.today),all:without(snapshot.all),links:snapshot.links.filter(([a,b])=>a!==id&&b!==id),...(snapshot.hiddenLinks?{hiddenLinks:snapshot.hiddenLinks.filter(([a,b])=>a!==id&&b!==id)}:{})};
}

// Delete only the campaign folder. All work, prerequisites and Slice/Crumb relationships survive.
export function dissolveLoaf(snapshot:Snapshot,id:string):Snapshot {
  if(!snapshot.workspace.loaves?.some(l=>l.id===id))throw new Error('Loaf no longer exists.');
  const tasks=snapshot.workspace.tasks.map(t=>{if(t.loafId!==id)return t;const {loafId,...unassigned}=t;return unassigned;});
  const without=(p:Placements)=>Object.fromEntries(Object.entries(p).filter(([key])=>key!==id));
  return {...snapshot,...(snapshot.notes?{notes:detachNoteTarget(snapshot.notes,id)}:{}),workspace:{...snapshot.workspace,loaves:snapshot.workspace.loaves.filter(l=>l.id!==id),tasks},today:without(snapshot.today),all:without(snapshot.all),links:snapshot.links.filter(([a,b])=>a!==id&&b!==id),...(snapshot.hiddenLinks?{hiddenLinks:snapshot.hiddenLinks.filter(([a,b])=>a!==id&&b!==id)}:{})};
}

export function removeNote(snapshot:Snapshot,id:string):Snapshot {
 const without=(p:Placements)=>Object.fromEntries(Object.entries(p).filter(([key])=>key!==id));
 return {...snapshot,notes:(snapshot.notes??[]).filter(n=>n.id!==id),today:without(snapshot.today),all:without(snapshot.all),links:snapshot.links.filter(([a,b])=>a!==id&&b!==id),...(snapshot.hiddenLinks?{hiddenLinks:snapshot.hiddenLinks.filter(([a,b])=>a!==id&&b!==id)}:{})};
}
