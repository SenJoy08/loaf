<script lang="ts">
 import { onMount } from 'svelte';
 import Tour from '../lib/Tour.svelte';
 import Island from '../lib/Island.svelte';
 import DesktopSettings from '../lib/DesktopSettings.svelte';
 import {remindersFor} from '../lib/desktop';
 import FocusRoom from '../lib/FocusRoom.svelte';
 import {focusKey,readFocus,startFocus,controlFocus,type FocusTimer,type FocusConfig,type FocusAction} from '../lib/focus';
 import GlobalCapture from '../lib/GlobalCapture.svelte';
 import {applyExternalCapture,type CaptureRequest,type ShortcutChoice,type ShortcutStatus} from '../lib/globalCapture';
 import {desktopBridge,islandState} from '../lib/island';
 const islandMode=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('island')==='1';
 const captureMode=typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('capture')==='1';
 const desktop=desktopBridge();
 let islandError=$state('');
 async function openIsland(){try{await desktop?.core.invoke('island_show');islandError='';}catch(e){islandError=String(e);}}
 import { createTask, editTask, deadlineLabel, createLoaf, renameLoaf, loafOf, validateDependencies, unmetPrerequisites, toggleRecurringTask, campaignProgress, isArchivedLoaf, validateRecurrence, type Repeat, isToday, localDay, type Task, type Workspace, type Loaf } from '../lib/tasks';
 import {emptyProgression,progressionStats,projectedReward,rewardCompletion,validateRewardFields} from '../lib/progression';
 import EvidenceBoard from '../lib/EvidenceBoard.svelte';
 import CalendarPlanner from '../lib/CalendarPlanner.svelte';
 import DateTimePicker from '../lib/DateTimePicker.svelte';
 import {isClearedBasketTask} from '../lib/tasks';
 import AgencyIcon from '../lib/AgencyIcon.svelte';
 import {noteTargetCatalog,type AttachmentPayload} from '../lib/notes';
 import NoteAttachments from '../lib/NoteAttachments.svelte';
 import NoteEditor from '../lib/NoteEditor.svelte';
 import NoteContent from '../lib/NoteContent.svelte';
 import {createNote,noteGroup,type Note} from '../lib/notes';
 import {reconcileCalendar,type CalendarState} from '../lib/calendar';
 import {createRepository, emptySnapshot, removeSlice, dissolveLoaf, removeNote, type Repository, type Snapshot, type Stored} from '../lib/repository';
 import {builtInRecipes,generateRecipe,instantiateRecipe,validateRecipe,detachRecipeStep,type RecipeStep} from '../lib/recipes';
 import {parseBatch,type InboxEntry} from '../lib/capture';
 import {placeCard, BASKET_NODE, SAMPLE_NODE, type Placements, type VisualLink, type Point} from '../lib/board';

 let snapshot = $state<Snapshot>(emptySnapshot());
 let workspace = $derived(snapshot.workspace);
 let progression=$derived(snapshot.progression??emptyProgression());
 let difficulty=$state<number|undefined>(undefined), xpOverride=$state<number|undefined>(undefined);
 let repository: Repository; let committed: Stored; let tail: Promise<boolean> = Promise.resolve(true);
 let pending = $state(0), storageKind = $state("Loading"), boardEpoch = $state(0), exportMessage = $state("");
 let ready = $state(false), damaged = $state(false), error = $state(''), page = $state('Today'), compact = $state(false), details = $state(false), capturing = $state(false), title = $state(''), due = $state(''), minutes = $state<number|undefined>(undefined), selected = $state<string|null>(null);
 let todayView: 'board'|'list' = $state('board');
 let example = $state(false);
 let tourOpen=$state(false),tourReturn='Today';
 const tourKey='loaf-walkthrough-v1';
 function startTour(){tourReturn=page;tourOpen=true;}
 function tourPage(target:string,sample:boolean){changePage(target);if(sample)preview();}
 function closeTour(){tourOpen=false;try{localStorage.setItem(tourKey,'seen')}catch{};changePage(tourReturn==='Recipes'?'Today':tourReturn);}
 let titleInput = $state<HTMLInputElement>();
 const nav = [['Today','◷'],['Inbox','▤'],['All Slices','☷'],['Calendar','▦'],['Focus','◷'],['Investigation Board','◇'],['Notes','▧'],['Shared Loaves','♧'],['Friends','◎'],['Archive','▣'],['Settings','⚙']];
 let day = $state(localDay());
 let stats=$derived(progressionStats(progression,day));
 const exampleSeed = [
   ['Review electrostatics', 45, false],
   ['Derive key formulas', 15, false],
   ['Practice integration', 40, true],
   ['Finish circuit tutorial', 60, false],
   ['Solve five circuit questions', 20, true],
   ['Revise lecture notes', 25, false]
 ] as const;
 const sampleCrumbParents = {"example-1":"example-0","example-4":"example-3"};
 let exampleTasks: Task[] = $state([]);
 let examplePositions:Placements = $state({});
 let exampleLinks:VisualLink[] = $state([]);
 let exampleHidden:VisualLink[] = $state([]);
 let themeOverride = $state<Workspace["theme"]|null>(null), pinnedOverride = $state<boolean|null>(null);
 let theme = $derived(themeOverride ?? workspace.theme), pinned = $derived(pinnedOverride ?? workspace.pinned);
 let hasSnapshot = $state(false);
 let loafFilter = $state(""), assignment = $state(""), makingLoaf = $state(false), crumbParent = $state<Task|null>(null);
 let loaves = $derived(workspace.loaves ?? []);
 let chosenLoaf = $derived(loaves.find(l=>l.id===loafFilter));
 let capturePosition = $state<{point:Point; positions:Placements; scope:'today'|'all'; sample:boolean}|null>(null);
 let editing = $state<Task|null>(null);
 let editingLoaf = $state<Loaf|null>(null), loafDeleteConfirm = $state(false);
 let reviewEntry = $state<InboxEntry|null>(null), discardId = $state('');
 let recipeKind=$state('exam'),recipeTitle=$state(''),recipeTopics=$state(''),recipeDate=$state(''),recipeTime=$state(''),recipeName=$state(''),recipeError=$state(''),recipeMessage=$state('');
 let board=$state<{beginLink:(id:string)=>void}>();
 let boardNavExpanded=$state(false);
 let lastPoints=$state<Record<string,Point>>({});
 let boardScope=$derived(example?'example':page==='Today'?'today':'all');
 let recipePosition=$state<{point:Point;positions:Placements;scope:'today'|'all'}|null>(null);
 let recipeSteps=$state<RecipeStep[]>([]);
 let savedRecipes=$derived(snapshot.recipes??[]);
 let brainDump = $state(''), batchMessage = $state(''), batchError = $state('');
 let undoBatchState = $state<{before:Snapshot;revision:number}|null>(null);
 let inbox = $derived(snapshot.inbox??[]);

 let repeat = $state<Repeat|''>('');
 let dueTime = $state('');
 let captureError = $state('');
 let deleteConfirm = $state(false);
 let dependencyChoice = $state(''), dependencyError = $state('');
 let dependencies = $derived(snapshot.dependencies??[]);
 let tasks = $derived(workspace.tasks);
 let archivedLoaves=$derived(loaves.filter(l=>isArchivedLoaf(l,tasks)));
 let archivedIds=$derived(new Set(archivedLoaves.map(l=>l.id)));
 let displayedLoaves=$derived(page==='Archive'?archivedLoaves:loaves.filter(l=>!archivedIds.has(l.id)));
 let clearedBasketIds=$derived(new Set(tasks.filter(t=>isClearedBasketTask(t,tasks)).map(t=>t.id)));
 let archiveTaskIds=$derived(new Set(tasks.filter(t=>clearedBasketIds.has(t.id)||archivedIds.has(loafOf(t,tasks)??'')).map(t=>t.id)));
 $effect(()=>{
   if(loafFilter&&loafFilter!==BASKET_NODE&&!displayedLoaves.some(l=>l.id===loafFilter)){loafFilter='';selected=null;loafDeleteConfirm=false;}
   if(selected&&page!=='Archive'&&['Today','All Slices','Investigation Board'].includes(page)&&(archivedIds.has(selected)||archiveTaskIds.has(selected)))selected=null;
 });

 let focusTimer=$state<FocusTimer|null>(null),focusNow=$state(Date.now()),focusChoice=$state(''),focusError=$state('');
 let focusEligible=$derived(tasks.filter(t=>!t.completed&&!archiveTaskIds.has(t.id)&&!unmetPrerequisites(t.id,tasks,dependencies).length));
 let focusTask=$derived(tasks.find(t=>t.id===focusTimer?.taskId));
 function storeFocus(next:FocusTimer|null){
   focusTimer=next;focusNow=Date.now();focusError='';
   try{if(next)localStorage.setItem(focusKey,JSON.stringify(next));else localStorage.removeItem(focusKey);}catch{focusError='Timer is active, but its state could not be saved for restart.';}
 }
 function beginFocus(c:FocusConfig){
   if(focusTimer||!ready||damaged)return;
   if(c.taskId&&!focusEligible.some(t=>t.id===c.taskId)){focusError='Choose an available Slice or Crumb.';return;}
   try{storeFocus(startFocus(c,Date.now()));}catch(e){focusError=String(e);}
 }
 function focusAction(action:FocusAction,id?:string){if(focusTimer&&(!id||focusTimer.id===id))storeFocus(controlFocus(focusTimer,action,Date.now()));}
 function openFocus(id=''){focusChoice=id;changePage('Focus');}
 async function collapseFocus(){try{await desktop?.core.invoke('island_show',{minimize:true});}catch(e){focusError=String(e);}}
 function completeFocus(){if(focusTask&&!focusTask.completed&&focusEligible.some(t=>t.id===focusTask?.id)&&!pending&&!damaged)toggle(focusTask);}
 let blockedIds = $derived(tasks.filter(t=>unmetPrerequisites(t.id,tasks,dependencies).length>0).map(t=>t.id));
 let filtered = $derived(tasks.filter(t=>(page==='Archive'?archiveTaskIds.has(t.id):!archiveTaskIds.has(t.id))&&(!loafFilter || (loafFilter===BASKET_NODE ? !loafOf(t,tasks) : loafOf(t,tasks)===loafFilter))));
 let visible = $derived(page === 'Today' ? filtered.filter(t => isToday(t, day)) : filtered);
 let boardVisible = $derived(example ? exampleTasks : visible);
 let scopeTasks = $derived((page==='Today'?tasks.filter(t=>isToday(t,day)):tasks).filter(t=>page==='Archive'||!clearedBasketIds.has(t.id)));
 let notes=$derived(snapshot.notes??[]);
 let noteSearch=$state('');
 let noteDraft=$state<Note|null>(null), notePosition=$state<{point:Point;positions:Placements}|null>(null);
 let noteTargets=$derived(noteTargetCatalog(workspace));
 let activeBoardLoaves=$derived(new Set(loaves.filter(l=>!archivedIds.has(l.id)).map(l=>l.id)));
 let placedNotes=$derived(page==='Investigation Board'&&!example?notes.filter(n=>n.pinned).map(n=>({note:n,group:noteGroup(n,workspace,activeBoardLoaves)})).filter(v=>v.group!==undefined):[]);
 let shownNotes=$derived(placedNotes.filter(n=>!loafFilter||loafFilter===n.group).map(n=>n.note));
 let selectedNote=$derived(shownNotes.find(n=>n.id===selected));
 let foundNotes=$derived(notes.filter(n=>!noteSearch.trim()||[n.title,n.body,...n.targets.map(id=>noteTargets.find(t=>t.id===id)?.title??'')].join(' ').toLowerCase().includes(noteSearch.trim().toLowerCase())).slice().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)));
 function openNote(n:Note){notePosition=null;noteDraft=n;}
 function newNote(target?:string,pinned=false){notePosition=null;noteDraft=createNote(target?[target]:[],pinned);}
 function noteAt(point:Point,positions:Placements){newNote(chosenLoaf?.id,true);notePosition={point,positions};}
 async function saveNote(n:Note,attachments:AttachmentPayload[]){
  if(pending||damaged)return false;
  const next=[...notes.filter(x=>x.id!==n.id),n];
  return commit({...snapshot,notes:next,...(notePosition&&n.pinned?{all:placeCard(notePosition.positions,n.id,notePosition.point)}:{})},attachments);
 }
 async function deleteNote(id:string){if(pending||damaged)return false;const ok=await commit(removeNote(snapshot,id));if(ok&&selected===id)selected=null;return ok;}
 function closeNote(){noteDraft=null;notePosition=null;}
 function viewNoteTarget(id:string){
  const l=loaves.find(l=>l.id===id);
  if(l){changePage(archivedIds.has(id)?'Archive':'Investigation Board');loafFilter=id;selected=archivedIds.has(id)?null:id;return;}
  const task=tasks.find(t=>t.id===id);
  if(task){changePage(archiveTaskIds.has(id)?'Archive':'Investigation Board');selected=id;}
 }
 let groups = $derived([
   {id:BASKET_NODE,title:'The Bread Basket',taskIds:[...scopeTasks.filter(t=>!loafOf(t,tasks)).map(t=>t.id),...placedNotes.filter(n=>n.group===BASKET_NODE).map(n=>n.note.id)],total:scopeTasks.filter(t=>!loafOf(t,tasks)).length,completed:scopeTasks.filter(t=>!loafOf(t,tasks)&&t.completed).length},
   ...displayedLoaves.map(l=>({id:l.id,title:l.title,taskIds:[...scopeTasks.filter(t=>loafOf(t,tasks)===l.id).map(t=>t.id),...placedNotes.filter(n=>n.group===l.id).map(n=>n.note.id)],allTaskIds:[...tasks.filter(t=>loafOf(t,tasks)===l.id).map(t=>t.id),...placedNotes.filter(n=>n.group===l.id).map(n=>n.note.id)],...campaignProgress(tasks,l.id)}))
 ]);
 let selectedRoot=$derived(example?(selected===SAMPLE_NODE?{id:SAMPLE_NODE,title:'Operation: Finals'}:undefined):groups.find(g=>g.id===selected));
 let active = $derived((example ? exampleTasks : tasks).find(t => t.id === selected));
 let actionLoaf=$derived(loaves.find(l=>l.id===selected)??(!example&&!active&&page==='Investigation Board'&&!selectedRoot?chosenLoaf:undefined));
 $effect(() => { selected; deleteConfirm=false;dependencyChoice="";dependencyError=""; });
 let openCount = $derived(boardVisible.filter(t => !t.completed).length);
 let doneCount = $derived(boardVisible.length - openCount);
 let boardMode = $derived(page === 'Investigation Board' || (page === 'Today' && todayView === 'board' && !compact));

 async function loadStorage() {
   if(pending) return;
   ready=false;
   try {
     repository=createRepository(); storageKind=repository.kind;
     committed=await repository.load(); snapshot=committed.snapshot; hasSnapshot=true;
     damaged=Boolean(committed.readOnly);
     error=committed.readOnly ? 'Read-only workspace. Your saved data is visible, but changes cannot be saved. Start Loaf from your regular Windows terminal or retry storage. '+committed.readOnly : '';
     if(!damaged) {themeOverride=null;pinnedOverride=null;}
     if(loafFilter && loafFilter!==BASKET_NODE && !snapshot.workspace.loaves?.some(l=>l.id===loafFilter)) loafFilter='';
     boardEpoch++;
   } catch(e) {damaged=true; error='Storage could not be opened. Existing data has not been overwritten. '+String(e);}
   ready=true;
 }
 onMount(() => {
   if(islandMode||captureMode)return;
   try{focusTimer=readFocus(localStorage.getItem(focusKey));}catch{focusError="Saved timer could not be read.";}
   const focusTick=setInterval(()=>{if(focusTimer&&page==="Focus")focusNow=Date.now();},500);
   void loadStorage().then(()=>{try{if(hasSnapshot&&!localStorage.getItem(tourKey))startTour()}catch{}});
   const interval = setInterval(() => {day=localDay();publishIsland();publishReminders();},15000);
   let unlisten:(()=>void)|undefined;let disposed=false;
   if(desktop)void desktop.event.listen<{action:string;id?:string}>('island-action',({payload})=>{
     if(payload.action==='focus-pause'||payload.action==='focus-resume'){focusAction(payload.action==='focus-pause'?'pause':'resume',payload.id);return;}
     if(capturing||noteDraft||tourOpen)return;
     if(payload.action==='focus-open'){openFocus();return;}
     if(payload.action==='capture'&&ready&&!damaged){changePage('Today');capture();}
     if(payload.action==='inspect'&&tasks.some(t=>t.id===payload.id)){changePage('Investigation Board');selected=payload.id??null;}
   }).then(fn=>{if(disposed)fn();else unlisten=fn;}).catch(e=>islandError=String(e));
   let quitUnlisten:(()=>void)|undefined;
   if(desktop)void desktop.event.listen('desktop-quit',()=>void quitDesktop()).then(fn=>{if(disposed)fn();else quitUnlisten=fn;}).catch(e=>captureDesktopError=String(e));
   let captureUnlisten:(()=>void)|undefined;
   if(desktop)void desktop.event.listen('capture-request',()=>void drainExternalCapture()).then(fn=>{if(disposed)fn();else captureUnlisten=fn;}).catch(e=>captureDesktopError=String(e));
   const captureTimer=setInterval(()=>{void drainExternalCapture();if(page==='Settings')void refreshShortcut();},1500);
   return () => {disposed=true;clearInterval(interval);clearInterval(captureTimer);clearInterval(focusTick);unlisten?.();captureUnlisten?.();quitUnlisten?.();};
 });
 let quitting=false;
 async function quitDesktop(){
   if(!desktop||quitting)return;quitting=true;
   try{
     while(drainingCapture||pending){if(pending)await tail;else await new Promise(r=>setTimeout(r,50));}
     await drainExternalCapture();
     while(pending)await tail;
     await desktop.core.invoke('desktop_exit');
   }catch(e){captureDesktopError=String(e);quitting=false;}
 }
 function publishReminders(){if(desktop&&!islandMode&&!captureMode&&ready&&!pending)void desktop.core.invoke('desktop_publish',{reminders:damaged?[]:remindersFor(snapshot,focusTimer,Date.now())}).catch(e=>captureDesktopError=String(e));}
 $effect(()=>{snapshot;focusTimer;ready;pending;damaged;publishReminders();});
 function publishIsland(){if(desktop&&!islandMode&&!captureMode&&ready&&!pending)void desktop.core.invoke('island_publish',{state:{...islandState(snapshot,Date.now(),!damaged),focus:focusTimer?{timer:focusTimer,title:focusTask?.title??'Unassigned focus'}:null}}).catch(e=>islandError=String(e));}
 $effect(()=>{snapshot;ready;pending;damaged;focusTimer;focusTask;publishIsland();});
 let shortcut=$state<ShortcutStatus|null>(null),captureDesktopError=$state('');
 let drainingCapture=false;
 async function refreshShortcut(){if(!desktop)return;try{shortcut=await desktop.core.invoke<ShortcutStatus>('capture_shortcut');}catch(e){captureDesktopError=String(e);}}
 async function setShortcut(choice:ShortcutChoice){try{captureDesktopError='';await desktop?.core.invoke('capture_set_shortcut',{choice});await refreshShortcut();}catch(e){captureDesktopError=String(e);}}
 async function openGlobalCapture(){try{captureDesktopError='';await desktop?.core.invoke('capture_open');}catch(e){captureDesktopError=String(e);}}
 $effect(()=>{if(desktop&&!captureMode&&!islandMode&&page==='Settings')void refreshShortcut();});
 $effect(()=>{
   if(!desktop||islandMode||captureMode)return;
   const context={theme,available:ready&&!damaged,loaves:loaves.filter(l=>!archivedIds.has(l.id)).map(l=>({id:l.id,title:l.title}))};
   void desktop.core.invoke('capture_publish',{context}).catch(e=>captureDesktopError=String(e));
 });
 async function drainExternalCapture(){
   if(!desktop||drainingCapture||!ready||islandMode||captureMode)return;
   drainingCapture=true;
   try{
    const req=await desktop.core.invoke<CaptureRequest|null>('capture_take');
    if(!req)return;
    let success=false,message='';
    try{
     while(pending&&!damaged)await tail;
     if(damaged||!ready)throw new Error('Workspace is read-only or unavailable. Your draft has not been cleared.');
     const before:Snapshot=JSON.parse(JSON.stringify(snapshot)),revision=committed.revision;
     const result=applyExternalCapture(snapshot,req.input,localDay());
     success=await commit(result.snapshot);
     if(success){
      message=result.kind==='slice'?'Slice saved locally.':result.created+' Slices captured · '+result.review+' to review.';
      if(result.kind==='batch'){batchMessage=message;if(!pending&&committed.revision===revision+1)undoBatchState={before,revision:committed.revision};}
     }else message='Save failed. Your draft has been kept.';
    }catch(e){message=e instanceof Error?e.message:String(e);}
    await desktop.core.invoke('capture_finish',{id:req.id,success,message});
   }catch(e){captureDesktopError=String(e);}finally{drainingCapture=false;}
 }
 function appearance(nextTheme:Workspace["theme"],nextPinned:boolean) {
   if(damaged || !ready) {themeOverride=nextTheme; pinnedOverride=nextPinned;return;}
   void save({...workspace,theme:nextTheme,pinned:nextPinned}).then(ok=>{if(!ok){themeOverride=nextTheme;pinnedOverride=nextPinned;}});
 }
 function commit(next: Snapshot,attachments:AttachmentPayload[]=[]):Promise<boolean> {
   if (damaged) return Promise.resolve(false);
   if (!ready) { error = 'Storage is still loading.'; return Promise.resolve(false); }
   const data:Snapshot = JSON.parse(JSON.stringify({...next,...(next.calendar?{calendar:reconcileCalendar(next.calendar,next.workspace.tasks)}:{})}));
   undoBatchState=null;
   snapshot = data;
   pending++;
   const job=tail.then(async () => {
     if(damaged) return false;
     try {
       const revision=await repository.save(committed.revision,data,attachments);
       committed={revision,snapshot:data}; error='';
       return true;
     } catch(e) {
       damaged=true; snapshot=committed.snapshot; boardEpoch++;
       error='Save failed. Last confirmed data restored; reopen Loaf before editing. '+String(e);
       return false;
     }
   }).finally(()=>pending--);
   tail=job;
   return job;
 }
 function save(next:Workspace) { return commit({...snapshot,workspace:next}); }
 function savePositions(scope:'today'|'all', positions:Placements) { return commit({...snapshot,[scope]:positions}); }
 function saveLinks(links:VisualLink[],hiddenLinks:VisualLink[]) { return commit({...snapshot,links,hiddenLinks}); }
 let backupBusy=$state(false);
 async function backupData(){
   if(!desktop||backupBusy||!ready||damaged)return;
   backupBusy=true;exportMessage='';
   try{await tail;exportMessage='Verified recovery copy saved: '+await desktop.core.invoke<string>('backup_workspace');}
   catch(e){exportMessage='Recovery copy failed: '+String(e);}
   finally{backupBusy=false;}
 }
 async function exportData() {
   await tail;
   if (!repository || !ready) return;
   try { exportMessage='Export saved: '+await repository.export(); }
   catch(e) { exportMessage='Export failed: '+String(e); }
 }
 function openCapture() { captureError=''; capturing=true; setTimeout(() => titleInput?.focus(),0); }
 function resetCapture() { title=''; due=''; dueTime='';minutes=undefined;difficulty=undefined;xpOverride=undefined;repeat=''; details=false; editing=null; capturePosition=null; captureError=''; makingLoaf=false; editingLoaf=null;reviewEntry=null;crumbParent=null; assignment=page==='Archive'?'':chosenLoaf?.id??''; }
 function closeCapture() { capturing=false; resetCapture(); }
 function capture() {
   if (!ready) { error='Storage is still loading.'; return; }
   if (example) { example=false; selected=null; }
   resetCapture(); openCapture();
 }
 function captureAt(point:Point, positions:Placements) {
   if (!example && !ready) return;
   resetCapture();
   capturePosition={point,positions,scope:page==='Today'?'today':'all',sample:example};
   openCapture();
 }
 function startEdit(t:Task) {
   if (!example && (!ready || damaged)) return;
   resetCapture(); editing=t; repeat=t.repeat??'';assignment=t.loafId??''; title=t.title; due=t.due??'';dueTime=t.dueTime??''; minutes=t.minutes??undefined;difficulty=t.difficulty;xpOverride=t.xpOverride; details=true;
   openCapture();
 }
 function openRecipes(point?:Point,positions?:Placements){recipePosition=point&&positions?{point,positions,scope:page==='Today'?'today':'all'}:null;changePage('Recipes');recipeError='';recipeMessage='';}
 function loadRecipePreview(){
   recipeError='';recipeMessage='';
   try{
     const stored=savedRecipes.find(r=>r.id===recipeKind);
     recipeSteps=stored?JSON.parse(JSON.stringify(stored.steps)):generateRecipe(recipeKind,recipeTopics.split(/\r?\n/));
     if(stored)recipeName=stored.title;
     else recipeName=builtInRecipes.find(r=>r.id===recipeKind)?.title??'Custom recipe';
   }catch(e){recipeError=e instanceof Error?e.message:String(e);}
 }
 function dropStep(id:string){
   recipeSteps=recipeSteps.filter(s=>s.id!==id).map(s=>{if(s.after!==id)return s;const {after,...rest}=s;return rest;});
 }
 async function saveRecipeTemplate(){
   if(damaged||pending)return;
   recipeError='';recipeMessage='';
   try{
     const recipe={id:crypto.randomUUID(),title:recipeName.trim(),steps:JSON.parse(JSON.stringify(recipeSteps)) as RecipeStep[]};
     validateRecipe(recipe);
     if(await commit({...snapshot,recipes:[...savedRecipes,recipe]})){recipeKind=recipe.id;recipeMessage='Saved reusable recipe.';}
   }catch(e){recipeError=e instanceof Error?e.message:String(e);}
 }
 async function createRecipeCampaign(){
   if(damaged||pending)return;
   recipeError='';
   try{
     if(recipeTime&&!recipeDate)throw new Error('A deadline time needs a date.');
     const instance=instantiateRecipe({id:'preview',title:recipeName||'Recipe',steps:recipeSteps},recipeTitle,recipeDate||null,day,recipeTime||undefined);
     if(await commit({...snapshot,workspace:{...workspace,loaves:[...loaves,instance.loaf],tasks:[...instance.tasks,...tasks]},dependencies:[...dependencies,...instance.dependencies],...(recipePosition?{all:placeCard(recipePosition.scope==='all'?recipePosition.positions:snapshot.all,instance.loaf.id,recipePosition.point),...(recipePosition.scope==='today'?{today:placeCard(recipePosition.positions,instance.loaf.id,recipePosition.point)}:{})}:{})})){
       changePage('Investigation Board');loafFilter=instance.loaf.id;recipeKind='exam';recipeTitle='';recipeTopics='';recipeDate='';recipeTime='';recipeName='';recipeSteps=[];recipeError='';recipeMessage='';recipePosition=null;
     }
   }catch(e){recipeError=e instanceof Error?e.message:String(e);}
 }
 function newLoaf() {resetCapture();makingLoaf=true;openCapture();}
 function newLoafAt(point:Point,positions:Placements){newLoaf();capturePosition={point,positions,scope:page==='Today'?'today':'all',sample:false};}
 function editLoaf(l:Loaf) {resetCapture();makingLoaf=true;editingLoaf=l;title=l.title;openCapture();}
 async function deleteLoaf(l:Loaf) {
   if(pending||damaged)return;
   if(await commit(dissolveLoaf(snapshot,l.id))){loafFilter=page==='Archive'?'':BASKET_NODE;selected=null;loafDeleteConfirm=false;}
 }
 async function setKeepOnBoard(l:Loaf,keep:boolean){
   if(pending||damaged)return;
   const closed=campaignProgress(tasks,l.id).closed;
   if(await save({...workspace,loaves:loaves.map(x=>x.id===l.id?{...x,keepOnBoard:keep}:x)})){
     if(closed){changePage(keep?'Investigation Board':'Archive');loafFilter=l.id;}
   }
 }
 function startReview(entry:InboxEntry) {
   resetCapture();reviewEntry=entry;title=entry.raw.length<=200?entry.raw:'';details=true;openCapture();
 }
 async function discardEntry(id:string) {
   if(pending||damaged)return;
   if(await commit({...snapshot,inbox:inbox.filter(e=>e.id!==id)}))discardId='';
 }
 async function captureBatch() {
   if(pending||damaged||!ready)return;
   batchError='';batchMessage='';
   try{
     const batch=parseBatch(brainDump,day,loaves,tasks);
     const before:Snapshot=JSON.parse(JSON.stringify(snapshot));
     if(await commit({...snapshot,workspace:{...workspace,tasks:[...batch.tasks,...tasks]},inbox:[...inbox,...batch.inbox]})){
       brainDump='';batchMessage=batch.tasks.length+' Slices captured · '+batch.inbox.length+' to review.';
       undoBatchState={before,revision:committed.revision};
     }
   }catch(e){batchError=e instanceof Error?e.message:String(e);}
 }
 async function undoBatch() {
   const saved=undoBatchState;
   if(!saved||pending||damaged||committed.revision!==saved.revision)return;
   if(await commit(saved.before)){batchMessage='Batch undone.';undoBatchState=null;}
 }

 function newCrumb(t:Task) {resetCapture();crumbParent=t;openCapture();}
 async function add() {
   if (pending || (damaged && !example)) return;
   try {
     if(makingLoaf) {
       const loaf=editingLoaf?renameLoaf(editingLoaf,title):createLoaf(title);
       const at=editingLoaf?null:capturePosition;
       if(await commit({...snapshot,workspace:{...workspace,loaves:editingLoaf?loaves.map(l=>l.id===loaf.id?loaf:l):[...loaves,loaf]},...(at?{all:placeCard(at.scope==='all'?at.positions:snapshot.all,loaf.id,at.point),...(at.scope==='today'?{today:placeCard(at.positions,loaf.id,at.point)}:{})}:{})})) {changePage('Investigation Board');loafFilter=loaf.id;closeCapture();}
       return;
     }
     const t=editing?editTask(editing,title,due||null,minutes??null,dueTime):createTask(title,due||null,minutes??null,dueTime);
     const wasEdit=Boolean(editing);
     const wasReview=Boolean(reviewEntry);
     const at=capturePosition;
     if ((wasEdit && example) || at?.sample) {
       exampleTasks=wasEdit?exampleTasks.map(x=>x.id===t.id?t:x):[t,...exampleTasks];
       if(at) examplePositions=placeCard(at.positions,t.id,at.point);
       closeCapture(); return;
     }
     if(crumbParent) {t.parentId=crumbParent.id;delete t.loafId;}
     else if(!t.parentId) {if(assignment)t.loafId=assignment;else delete t.loafId;}
     if(!t.parentId){if(difficulty===undefined)delete t.difficulty;else t.difficulty=difficulty;if(xpOverride===undefined)delete t.xpOverride;else t.xpOverride=xpOverride;}
     validateRewardFields(t);
     if(repeat){t.repeat=repeat;if(!t.due)t.due=day;}else delete t.repeat;
     const nextTasks=wasEdit?tasks.map(x=>x.id===t.id?t:x):[t,...tasks];
     validateRecurrence(nextTasks);
     let next:Snapshot={...snapshot,workspace:{...workspace,tasks:nextTasks},...(reviewEntry?{inbox:inbox.filter(e=>e.id!==reviewEntry?.id)}:{})};
     if(at) {
       next={...next,[at.scope]:placeCard(at.positions,t.id,at.point)};
       // A future-dated task is not shown on Today; retain its pin on All investigations.
       if(at.scope==='today'&&!isToday(t,day)) next={...next,all:placeCard(snapshot.all,t.id,at.point)};
     }
     if (await commit(next)) {
       closeCapture();
       if(!wasEdit) selected=null;
       if(loafFilter && (loafFilter===BASKET_NODE ? Boolean(loafOf(t,nextTasks)) : loafOf(t,nextTasks)!==loafFilter)) loafFilter='';
       if (!wasReview && !wasEdit && page !== 'Investigation Board' && (page !== 'Today' || !isToday(t, day) || !boardMode)) page = at?'Investigation Board':'All Slices';
     }
   } catch(e) { captureError = e instanceof Error?e.message:'Could not save slice.'; }
 }
 async function deleteSlice(t:Task) {
   if(example) {
     exampleTasks=exampleTasks.filter(x=>x.id!==t.id);
     examplePositions=Object.fromEntries(Object.entries(examplePositions).filter(([id])=>id!==t.id));
     exampleHidden=exampleHidden.filter(([a,b])=>a!==t.id&&b!==t.id);
     exampleLinks=exampleLinks.filter(([a,b])=>a!==t.id&&b!==t.id);
     selected=null; return;
   }
   if(!ready || damaged || pending) return;
   try {if(await commit(removeSlice(snapshot,t.id))) selected=null;} catch(e) {error=String(e);deleteConfirm=false;}
 }
 async function updatePositions(positions:Placements) {
   if(example) {examplePositions=positions;return true;}
   return savePositions(page==='Today'?'today':'all',positions);
 }
 async function updateLinks(links:VisualLink[],hidden:VisualLink[]) {
   if(example) {exampleLinks=links;exampleHidden=hidden;return true;}
   return saveLinks(links,hidden);
 }
 function toggle(t: Task) {
   if (example) { exampleTasks = exampleTasks.map(x => x.id === t.id ? {...x, completed: !x.completed} : x); return; }
   try {
     const nextTasks=toggleRecurringTask(tasks,dependencies,t.id,day);
     const nextProgression=rewardCompletion(progression,tasks,t.id,day);
     void commit({...snapshot,workspace:{...workspace,tasks:nextTasks},progression:nextProgression});
   }
   catch(e) {error=String(e);}
 }
 async function addDependency(id:string) {
   if(!dependencyChoice||damaged||pending) return;
   const next=[...dependencies,[dependencyChoice,id] as const];
   try {validateDependencies(tasks,next);if(await commit({...snapshot,dependencies:next})){dependencyChoice="";dependencyError="";}}
   catch(e){dependencyError=e instanceof Error?e.message:String(e);}
 }
 async function removeDependency(a:string,b:string) {
   if(damaged||pending)return;
   if(await commit({...snapshot,dependencies:dependencies.filter(([x,y])=>x!==a||y!==b)}))dependencyError="";

 }
 function changePage(p: string) { if(p==="Focus")focusNow=Date.now(); loafDeleteConfirm=false;discardId="";page = p; boardNavExpanded=false; selected = null; example = false; loafFilter=""; }
 function preview() {
   selected = null;
   if (example) { example = false; return; }
   exampleTasks = exampleSeed.map(([name, duration, completed], i) => ({id: 'example-' + i, title: name, createdAt: day + 'T12:00:00', due: day, minutes: duration, completed}));
   examplePositions={}; exampleLinks=[]; exampleHidden=[];
   example = true;
 }
 function changeToday(view: 'board'|'list') { todayView = view; if (view === 'list') example = false; selected = null; }
 function toggleCompact() { compact = !compact; selected = null; if (page === 'Today' && compact) example = false; }
 function key(e: KeyboardEvent) {
   if(tourOpen)return;
   if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); capture(); }
   if (e.key === 'Escape') { if(noteDraft)closeNote();else if(capturing) closeCapture(); else selected = null; }
 }
 const deferred: Record<string, string> = {'Inbox':'Batch capture and import review are next in the capture engine.','Calendar':'Local calendar and conflict-aware scheduling are not implemented yet.','Notes':'Lightweight linked notes are planned.','Shared Loaves':'Shared campaigns arrive after cloud synchronization.','Friends':'Friend requests and invites arrive with shared campaigns.'};
</script>
<svelte:head><title>loaf. - Life, one slice at a time.</title></svelte:head>
<svelte:window onkeydown={e=>{if(!islandMode&&!captureMode)key(e)}}/>
{#if islandMode}<Island/>{:else if captureMode}<GlobalCapture/>{:else}
<div inert={tourOpen} class={["app", {dark: theme === 'dark', compact, investigation:page==='Investigation Board', 'board-nav-open':boardNavExpanded}]}>
 <aside class={['sidebar', {closed: page==='Investigation Board'?!boardNavExpanded:!pinned || compact}]}>
  <button class="wordmark" onclick={() => changePage('Today')} aria-label="Loaf home">loaf<span>.</span></button>
  <button class="pin" aria-label={(page==='Investigation Board'?boardNavExpanded:pinned)?'Collapse sidebar':'Pin sidebar'} onclick={()=>{if(page==='Investigation Board')boardNavExpanded=!boardNavExpanded;else if(compact)compact=false;else appearance(theme,!pinned)}}>{(page==='Investigation Board'?boardNavExpanded:pinned)?'‹':'›'}</button>
  <nav aria-label="Main navigation">
   {#each nav as n,i}
    {#if i === 6 || i === 8}<hr/>{/if}
    <button class={{chosen: page === n[0]}} aria-current={page === n[0] ? 'page' : undefined} aria-label={n[0]} title={n[0]} onclick={() => changePage(n[0])}><span class="navicon">{n[1]}</span><span class="navtext">{n[0]}{#if n[0]==='Inbox' && inbox.length} ({inbox.length}){/if}</span></button>
   {/each}
  </nav>
  <div class="sidefoot"><div class="agency-portrait"><img src="/assets/characters/detective-loaf/default-128.webp" alt=""/></div><span>Big goals.<br/>Small slices.</span></div>
 </aside>
 <main>
  {#if page!=='Investigation Board'}<header><div class="location"><span class="location-mark">⌂</span> <span>{page}</span></div><div class="tools"><button class="ghost agency-tool" aria-label="Agency profile" title={`Level ${stats.level} • ${stats.totalXp} XP`} onclick={()=>changePage('Agency profile')}><AgencyIcon name="xp"/></button>{#if pending}<span class="saving" role="status">Saving locally…</span>{/if}{#if desktop}<button class="ghost" onclick={openIsland} title="Show desktop island">Island</button>{/if}<button class="ghost" onclick={toggleCompact}>{compact ? 'Full workspace' : 'Compact'}</button><button class="ghost theme" aria-label="Toggle theme" title={theme === 'light' ? 'Midnight Agency' : 'Morning Agency'} onclick={() => appearance(theme === 'light' ? 'dark' : 'light',pinned)}>{theme === 'light' ? '☾' : '☀'}</button><button class="ghost" onclick={()=>changePage('Inbox')}>Brain dump</button><button class="primary" onclick={capture}>+ New slice <kbd>Ctrl K</kbd></button></div></header>{/if}
  {#if error}<div role="alert" class="alert">{error} {#if damaged}<button class="ghost" onclick={loadStorage} disabled={!ready || pending>0}>Retry storage</button><p>Theme and sidebar changes are temporary while storage is unavailable.</p>{/if}</div>{/if}
  {#if page === 'Today' || page === 'All Slices' || page === 'Investigation Board' || page==='Archive'}
   <section class="heading">
    <div><p class="date">{new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long'}).format(new Date(day+'T12:00:00'))}</p><h1>{page === 'Today' ? "Today's casework" : page === 'All Slices' ? 'All slices' : page==='Archive'?'Archive':'Investigation Board'}</h1><p>{page === 'Today' ? 'What needs your attention today.' : page === 'All Slices' ? 'Your Bread Basket — tasks without a Loaf.' : 'Connect the dots, one slice at a time.'}</p></div>
    <div class="heading-tools">
     {#if page==='Investigation Board'}{#if desktop}<button class="ghost agency-tool" aria-label="Show desktop island" title="Show desktop island" onclick={openIsland}><AgencyIcon name="island"/></button>{/if}<button class="ghost agency-tool" aria-label="Agency profile" title={`Level ${stats.level} • ${stats.totalXp} XP`} onclick={()=>changePage('Agency profile')}><AgencyIcon name="xp"/></button>{#if pending}<span class="saving" role="status">Saving.</span>{/if}<button class="ghost agency-tool" aria-label="Toggle theme" title={theme==='light'?'Midnight Agency':'Morning Agency'} onclick={()=>appearance(theme==='light'?'dark':'light',pinned)}><AgencyIcon name={theme==='light'?'moon':'sun'}/></button>{/if}
     {#if page === 'Today' && !compact}<div class="view-switch" aria-label="Today view"><button class={{current: todayView === 'board'}} aria-pressed={todayView === 'board'} onclick={() => changeToday('board')}>◇ Board</button><button class={{current: todayView === 'list'}} aria-pressed={todayView === 'list'} onclick={() => changeToday('list')}>☷ List</button></div>{/if}
     {#if !example}<select aria-label="Filter by Loaf" class="loaf-filter" value={loafFilter} onchange={(e)=>{loafFilter=e.currentTarget.value;selected=null;loafDeleteConfirm=false;}}><option value="">{page==='Archive'?'All archived cases':'All Loaves & slices'}</option><option value={BASKET_NODE}>{page==='Archive'?'Cleared Bread Basket':'Bread Basket (unassigned)'}</option>{#each displayedLoaves as l (l.id)}<option value={l.id}>{l.title}</option>{/each}</select>{#if page==='Archive'}<button class="ghost" onclick={()=>changePage('Investigation Board')}>Back to board</button>{:else if page!=='Investigation Board'}<button class="ghost" onclick={newLoaf} disabled={!ready || damaged}>+ New Loaf</button><button class="ghost" onclick={()=>openRecipes()} disabled={!ready||damaged}>Recipes</button>{:else}<button class="ghost agency-tool" aria-label="New Slice" title="New Slice" onclick={capture} disabled={!ready||damaged}><AgencyIcon name="slice"/></button>{/if}{/if}
     {#if !example&&page!=='Archive'}<button class="ghost agency-tool" aria-label="Campaign archive" title={`Archive • ${archivedLoaves.length} Loaves, ${clearedBasketIds.size} cleared Bread Basket items`} onclick={()=>changePage('Archive')}><AgencyIcon name="archive"/></button>{/if}
     {#if boardMode}<button class="ghost example-button" onclick={preview}>{example ? 'Back to my slices' : 'Try example board'}</button>{/if}
    </div>
   </section>
   {#if !example && chosenLoaf && page!=='Investigation Board'}
    <div class="loaf-management">
      <span><strong>{chosenLoaf.title}</strong> · {campaignProgress(tasks,chosenLoaf.id).closed?'Case closed':'Active campaign'}</span>
      <button class="ghost" disabled={damaged||pending>0} onclick={()=>chosenLoaf&&newNote(chosenLoaf.id)}>+ Add note</button>{#each notes.filter(n=>n.targets.includes(chosenLoaf!.id)) as n}<button class="ghost" onclick={()=>openNote(n)}>{n.title}</button>{/each}<button class="ghost" disabled={damaged||pending>0} onclick={()=>chosenLoaf&&editLoaf(chosenLoaf)}>Rename Loaf</button><button class="ghost" disabled={damaged||pending>0} onclick={()=>chosenLoaf&&setKeepOnBoard(chosenLoaf,!chosenLoaf.keepOnBoard)}>{chosenLoaf.keepOnBoard?(campaignProgress(tasks,chosenLoaf.id).closed?'Archive Loaf':'Auto-archive on completion'):'Keep on grid'}</button>
      {#if loafDeleteConfirm}<span>Remove this folder? All Slices and Crumbs stay in the Bread Basket.</span><button class="danger" disabled={damaged||pending>0} onclick={()=>chosenLoaf&&deleteLoaf(chosenLoaf)}>Remove folder</button><button class="ghost" onclick={()=>loafDeleteConfirm=false}>Cancel</button>{:else}<button class="ghost" disabled={damaged||pending>0} onclick={()=>loafDeleteConfirm=true}>Delete Loaf</button>{/if}
    </div>
   {/if}
   {#if example}<div class="example-notice"><strong>Example investigation</strong><span>Try the sample Loaf, Slices and Crumbs. Changes here are not added to your workspace.</span></div>{/if}
   {#if !example && !boardMode && !loafFilter && displayedLoaves.length}<div class="heading-tools campaign-list">{#each displayedLoaves as l (l.id)}<button class="ghost" onclick={()=>{loafFilter=l.id;selected=null;}}>{l.title} · {campaignProgress(tasks,l.id).closed?"Case closed":scopeTasks.filter(t=>loafOf(t,tasks)===l.id).length}</button>{/each}</div>{/if}
   <div class="summary"><div><span class="metric-dot open-dot"></span><strong>{openCount}</strong><span>{example ? "Open items" : "Open slices"}</span></div><div><span class="metric-dot done-dot"></span><strong>{doneCount}</strong><span>Completed</span></div><div><span class="metric-dot basket-dot"></span><strong>{example ? exampleTasks.length : filtered.length}</strong><span>{example ? 'Example items' : 'Total items'}</span></div></div>
   {#if !ready}<div class="panel">Loading…</div>{:else if !hasSnapshot && !example}<div class="panel">Workspace unavailable. Retry storage to see your existing data.</div>{:else if boardMode}
    {#key page + String(example) + boardEpoch + loafFilter}<EvidenceBoard bind:this={board} immersive={page==='Investigation Board'} lastPoint={lastPoints[boardScope]} onRemember={(p)=>lastPoints={...lastPoints,[boardScope]:p}} onCreateLoafAt={newLoafAt} onRecipeAt={openRecipes} notes={shownNotes} onNoteAt={!example&&page==='Investigation Board'?noteAt:undefined} tasks={boardVisible} scope={page === 'Today' ? 'today' : 'all'} {example} crumbParents={example ? sampleCrumbParents : {}} {selected} onSelect={(id) => selected = id} onToggle={toggle} onCapture={capture} onCaptureAt={captureAt} initialOffsets={example ? examplePositions : snapshot[page === 'Today' ? 'today' : 'all']} initialLinks={example ? exampleLinks : snapshot.links} initialHidden={example ? exampleHidden : snapshot.hiddenLinks ?? []} rootId={example?SAMPLE_NODE:chosenLoaf?.id??BASKET_NODE} groups={example?undefined:groups} filter={example?"":loafFilter} onRootSelect={(id)=>{selected=id;loafDeleteConfirm=false;}} dependencies={example?[]:dependencies} blockedIds={example?[]:blockedIds} readOnly={!example && damaged} onPositions={updatePositions} onLinks={updateLinks}/>{/key}
   {:else}
    <section class="panel list-panel"><div class="paneltitle"><h2>{chosenLoaf?.title ?? (loafFilter===BASKET_NODE?'Bread Basket':'All slices')}{#if chosenLoaf&&campaignProgress(tasks,chosenLoaf.id).closed} · Case closed{/if}</h2>{#if page!=='Archive'}<button class="textbutton" onclick={capture}>+ Add slice</button>{/if}</div>
     {#if page==='Archive'&&visible.length===0}<div class="empty"><h3>Nothing archived yet.</h3><p>Completed Bread Basket Slices and archived Loaves appear here.</p></div>{:else if visible.length === 0}<div class="empty"><img src="/assets/characters/crusty-tony/default-256.webp" alt=""/><h3>{page === 'Today' ? 'The streets are quiet.' : 'Nothing in the basket yet.'}</h3><p>Capture a task to get started.</p><button class="primary" onclick={capture}>Create a slice</button></div>
     {:else}{#each visible as t (t.id)}<div class={["task",{completed:t.completed}]}><button class="check" aria-label={t.completed ? 'Reopen '+t.title : 'Complete '+t.title} disabled={damaged || blockedIds.includes(t.id)} title={blockedIds.includes(t.id)?"Complete prerequisites first":undefined} onclick={() => toggle(t)}>{t.completed ? '✓' : ''}</button><img src={'/assets/characters/crusty-tony/' + (t.completed ? 'shocked' : 'default') + '-128.webp'} alt=""/><button class="taskname" onclick={() => selected=t.id}><strong>{t.parentId ? "↳ " : ""}{t.title}</strong><small>{t.parentId ? "Crumb · " : ""}{loaves.find(l=>l.id===loafOf(t,tasks))?.title ? loaves.find(l=>l.id===loafOf(t,tasks))?.title+" · " : ""}{t.repeat ? (t.repeat==='daily'?'Daily · ':'Weekly · ') : ''}{t.due ? 'Due '+deadlineLabel(t) : 'No deadline · Unscheduled'}{t.minutes ? ' · '+t.minutes+' min' : ''}</small></button><span class="status">{t.completed ? 'Apprehended' : blockedIds.includes(t.id)?'Blocked':''}</span></div>{/each}{/if}
    </section>
   {/if}
  {:else if page === 'Recipes'}
   <section class="heading"><div><h1>Recipes</h1><p>Build a reusable campaign, preview its Slices and adjust the effort or prerequisites before creating it.</p></div><button class="ghost" onclick={()=>changePage('Investigation Board')}>Back to board</button></section>
   <section class="panel recipe-builder">
    <label>Recipe<select bind:value={recipeKind} onchange={()=>{recipeSteps=[];recipeError='';recipeMessage='';}}>{#each builtInRecipes as r}<option value={r.id}>{r.title}</option>{/each}{#each savedRecipes as r (r.id)}<option value={r.id}>{r.title} (saved)</option>{/each}</select></label>
    <label>Campaign name<input bind:value={recipeTitle} maxlength="200" placeholder="Semester 2 physics"/></label>
    <div class="fields"><DateTimePicker kind="date" label="Target date (optional)" bind:value={recipeDate}/><DateTimePicker kind="time" label="Deadline time" bind:value={recipeTime}/></div>
    {#if !savedRecipes.some(r=>r.id===recipeKind)}<label>Topics or steps, one per line<textarea rows="4" bind:value={recipeTopics} placeholder="Electrostatics&#10;Buy notebook.&#10;Magnetostatics"></textarea></label><p class="notice">{recipeKind==='blank'?'Number groups as Step 1-1, Step 1-2, Step 2-1 to create separate chains. A full stop makes a standalone Slice and splits unnumbered chains.':recipeKind==='daily'||recipeKind==='weekly'?'Routine steps are independent.':'Steps run in sequence. A full stop (.) makes a standalone Slice. Use Blank recipe for separately numbered chains.'}</p>{/if}
    <button class="primary" onclick={loadRecipePreview}>Preview recipe</button>
   </section>
   {#if recipeSteps.length}
   <section class="panel recipe-preview"><div class="paneltitle"><h2>Preview · {recipeSteps.reduce((sum,s)=>sum+(s.sessions??1),0)} Slices</h2><span>{recipeSteps.reduce((sum,s)=>sum+(s.minutes||0)*(s.sessions??1),0)} min estimated</span></div>
    {#each recipeSteps as step,i (step.id)}
      <div class="recipe-row"><label>Slice {i+1}<input bind:value={step.title} maxlength="200" onchange={(e)=>{const value=e.currentTarget.value.trim();if(value.endsWith('.')&&value.slice(0,-1).trim())recipeSteps=detachRecipeStep(recipeSteps,step.id,value.slice(0,-1).trim());}}/></label><label>Sessions<input type="number" min="1" max="30" value={step.sessions??1} disabled={Boolean(step.repeat)} onchange={(e)=>step.sessions=e.currentTarget.valueAsNumber}/></label><label>Minutes / session<input type="number" min="1" max="1440" bind:value={step.minutes}/></label><label>After<select value={step.after??''} onchange={(e)=>{if(e.currentTarget.value)step.after=e.currentTarget.value;else delete step.after;}}><option value="">No prerequisite</option>{#each recipeSteps.slice(0,i) as earlier}<option value={earlier.id}>{earlier.title}</option>{/each}</select></label><label>Repeat<select value={step.repeat??''} onchange={(e)=>{if(e.currentTarget.value){step.repeat=e.currentTarget.value as Repeat;step.sessions=1;}else delete step.repeat;}}><option value="">Never</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label><button class="ghost" aria-label={'Remove step '+(i+1)} onclick={()=>dropStep(step.id)}>Remove</button></div>
    {/each}
    <button class="ghost" onclick={()=>recipeSteps=[...recipeSteps,{id:crypto.randomUUID(),title:'New Slice',minutes:30}]} disabled={recipeSteps.length>=100}>+ Add step</button>
    <p class="notice">Target dates are deadlines, not scheduled time blocks. Undated steps stay unscheduled; repeating steps without a date start today.</p>
    <div class="recipe-save"><label>Reusable recipe name<input bind:value={recipeName} maxlength="200"/></label><button class="ghost" onclick={saveRecipeTemplate} disabled={pending>0||damaged}>Save as recipe</button><button class="primary" onclick={createRecipeCampaign} disabled={pending>0||damaged||!recipeTitle.trim()}>Create campaign</button></div>
   </section>
   {/if}
   {#if recipeError}<div role="alert" class="alert">{recipeError}</div>{/if}{#if recipeMessage}<p role="status">{recipeMessage}</p>{/if}
  {:else if page === 'Inbox'}
   <section class="heading"><div><h1>Brain Dump</h1><p>Capture one task per line. Clear entries become Slices; uncertain ones stay in your Inbox.</p></div></section>
   {#if !ready||!hasSnapshot}<div class="panel">Workspace unavailable. Retry storage before capturing.</div>{:else}
   <section class="panel dump-panel">
    <label for="brain-dump">What's on your mind?</label>
    <textarea id="brain-dump" rows="7" maxlength="30000" bind:value={brainDump} placeholder={'Review circuit notes @tomorrow 45m\nBuy notebooks\nFinish assignment @2026-12-28 1h'}></textarea>
    <p class="notice">Use today, tomorrow, @YYYY-MM-DD, minutes (45m), hours (1h), or #Loaf-name / #"Loaf name". Tags match existing Loaves only.</p>
    <div class="batch-actions"><button class="primary" disabled={damaged||pending>0||!brainDump.trim()} onclick={captureBatch}>Capture batch</button>{#if undoBatchState}<button class="ghost" disabled={pending>0||damaged} onclick={undoBatch}>Undo batch</button>{/if}{#if batchMessage}<span role="status">{batchMessage}</span>{/if}</div>
    {#if batchError}<p class="danger-text" role="alert">{batchError}</p>{/if}
   </section>
   <section class="panel inbox-panel"><div class="paneltitle"><h2>Needs review ({inbox.length})</h2></div>
    {#if !inbox.length}<p class="notice">No unresolved captures.</p>{/if}
    {#each inbox as entry (entry.id)}<div class="inbox-row"><div><strong>{entry.raw}</strong><p class="notice">{entry.reason}</p></div><div class="batch-actions"><button class="ghost" disabled={damaged||pending>0} onclick={()=>startReview(entry)}>Review</button>{#if discardId===entry.id}<button class="danger" disabled={damaged||pending>0} onclick={()=>discardEntry(entry.id)}>Confirm discard</button><button class="ghost" onclick={()=>discardId=""}>Cancel</button>{:else}<button class="ghost" disabled={damaged||pending>0} onclick={()=>discardId=entry.id}>Discard</button>{/if}</div></div>{/each}
   </section>
   {/if}
  {:else if page === 'Notes'}
   <section class="heading"><div><h1>Notes</h1><p>Keep observations and references beside your casework.</p></div><button class="primary" disabled={damaged||!ready} onclick={()=>newNote()}>+ New note</button></section>
   <div class="notes-search"><input aria-label="Search notes" placeholder="Search notes or linked cases" bind:value={noteSearch}/><span>{foundNotes.length} {foundNotes.length===1?'note':'notes'}</span></div>
   {#if !foundNotes.length}<section class="panel"><p class="notice">{notes.length?'No matching notes.':'No notes yet. Create a note or attach one from a case file.'}</p></section>{:else}
   <div class="notes-grid">{#each foundNotes as n (n.id)}
    <article class="panel note-sheet"><button class="note-open" onclick={()=>openNote(n)} aria-label={'Open note '+n.title}><h2>{n.title}</h2><small>{n.pinned?'Pinned on board · ':''}{new Date(n.updatedAt).toLocaleDateString()}</small></button>
     <div class="note-excerpt"><NoteContent body={n.body||'Empty note'}/></div>
     {#if n.targets.length}<div class="note-links">{#each n.targets as id}<button class="ghost" onclick={()=>viewNoteTarget(id)}>{noteTargets.find(t=>t.id===id)?.title??'Unknown case'}</button>{/each}</div>{/if}
     <button class="ghost" onclick={()=>openNote(n)}>Edit note</button>
    </article>
   {/each}</div>{/if}
  {:else if page === 'Calendar'}
   {#if ready&&hasSnapshot}<CalendarPlanner {tasks} {dependencies} saved={snapshot.calendar} blocked={damaged||pending>0} onSave={(calendar:CalendarState|undefined)=>commit({...snapshot,calendar})} onSelect={id=>selected=id}/>{:else}<section class="panel">Workspace unavailable. Retry storage before planning.</section>{/if}
  {:else if page === 'Focus'}
   <FocusRoom timer={focusTimer} now={focusNow} eligible={focusEligible} task={focusTask} taskChoice={focusChoice} onStart={beginFocus} onAction={focusAction} onReset={()=>storeFocus(null)} onComplete={completeFocus} onCollapse={collapseFocus} desktop={!!desktop} blocked={!ready||damaged||pending>0} error={focusError}/>
  {:else if page === 'Agency profile'}
   <section class="heading"><div><h1>Agency profile</h1><p>Your local progression and casework history.</p></div></section>
   <section class="panel profile-panel">
    <div class="profile-portrait"><img src="/assets/characters/commissioner/default-256.webp" alt="The Commissioner"/></div>
    <div class="profile-rank"><p class="notice">Level {stats.level}</p><h2>{stats.rank}</h2><div class="xp-total">{stats.totalXp} XP</div><progress max="100" value={stats.levelXp} aria-label="Progress to next level"></progress><p class="notice">{100-stats.levelXp} XP to Level {stats.level+1}</p></div>
    <div class="profile-streak"><h2>{stats.current} day{stats.current===1?'':'s'}</h2><span class="notice">Current streak</span><p>Longest: {stats.longest} day{stats.longest===1?'':'s'}</p><progress max="15" value={Math.min(15,stats.todayXp)} aria-label="Today's streak progress"></progress><p class="notice">{stats.todayXp} / 15 XP today</p></div>
   </section>
   <section class="panel reward-history"><div class="paneltitle"><h2>XP ledger</h2><span class="notice">Most recent entries</span></div>
   {#if !progression.events.length}<p class="notice">Complete a Slice or Crumb to earn XP. Earlier completed work is not awarded retroactively.</p>{/if}
   {#each [...progression.events].reverse().slice(0,15) as event (event.id)}<div class="reward-row"><div><strong>{event.title}</strong><small>{event.day} · {event.delta>0?'Award':'Reversal'}</small></div><strong class={{positive:event.delta>0}}>{event.delta>0?'+':''}{event.delta} XP</strong></div>{/each}
   </section>
  {:else if page === 'Settings'}
   <section class="heading"><div><h1>Settings</h1><p>Workspace preferences</p></div><button class="ghost" onclick={startTour}>App walkthrough</button></section>{#if desktop}<DesktopSettings onQuit={quitDesktop}/><section class="panel"><h2>Desktop island</h2><p>Show the floating case companion above other windows.</p><button class="primary" onclick={openIsland}>Show island</button>{#if islandError}<p role="alert">{islandError}</p>{/if}</section><section class="panel"><h2>Global capture</h2><p>Capture a Slice or Brain Dump from any app while Loaf is running.</p><label class="setting">Windows shortcut <select value={shortcut?.choice??'space'} onchange={e=>void setShortcut(e.currentTarget.value as ShortcutChoice)}><option value="space">Ctrl + Alt + Space</option><option value="letter">Ctrl + Alt + L</option><option value="off">Disabled</option></select></label><p role="status">{shortcut?.message??'Checking shortcut…'}</p><button class="ghost" onclick={()=>void setShortcut(shortcut?.choice??'space')}>Retry shortcut</button> <button class="primary" onclick={openGlobalCapture}>Open quick capture</button>{#if captureDesktopError}<p role="alert">{captureDesktopError}</p>{/if}</section>{/if}<section class="panel"><label class="setting">Theme <select value={theme} onchange={(e) => appearance(e.currentTarget.value as 'light'|'dark',pinned)}><option value="light">Morning Agency</option><option value="dark">Midnight Agency</option></select></label><label class="setting">Pin sidebar <input type="checkbox" checked={pinned} onchange={(e) => appearance(theme,e.currentTarget.checked)}/></label><p class="notice">Local storage: {storageKind}. {pending ? "Saving…" : damaged ? "Editing blocked to protect data." : "Saved locally."} Cloud sync is not connected.</p><button class="ghost" onclick={exportData} disabled={!ready || damaged || pending > 0}>Export local data</button>{#if desktop}<button class="ghost" onclick={backupData} disabled={!ready||damaged||pending>0||backupBusy}>{backupBusy?"Verifying copy…":"Create recovery copy"}</button>{/if}{#if exportMessage}<p role="status" class="notice">{exportMessage}</p>{/if}</section>
  {:else}
   <section class="heading"><div><h1>{page}</h1><p>{deferred[page]}</p></div></section><section class="panel pending"><span>Planned for a later development slice</span><button class="ghost" onclick={() => changePage('Today')}>Return to Today</button></section>
  {/if}
 </main>
 {#if selectedNote}<aside class="detail"><button class="ghost close-detail" onclick={()=>selected=null} aria-label="Close details">x</button><div class="dossier-tab">FIELD NOTE</div><h2>{selectedNote.title}</h2><NoteContent body={selectedNote.body||'Empty note'}/><NoteAttachments attachments={selectedNote.attachments??[]} read={id=>repository.readAttachment(id)}/><button class="ghost" onclick={()=>selectedNote&&openNote(selectedNote)}>Edit note</button><button class="ghost" disabled={damaged} onclick={()=>selectedNote&&board?.beginLink(selectedNote.id)}>Link / unlink</button>{#each selectedNote.targets as id}<button class="ghost" onclick={()=>viewNoteTarget(id)}>{noteTargets.find(t=>t.id===id)?.title??'Unknown case'}</button>{/each}</aside>{:else if active}<aside class="detail"><button class="ghost close-detail" onclick={() => selected=null} aria-label="Close details">×</button><div class="dossier-tab">CASE FILE{example ? ' · EXAMPLE' : ''}</div><div class="dossier-heading"><div class="detail-photo"><img src={(active.parentId || (example && Object.hasOwn(sampleCrumbParents,active.id))) ? '/assets/characters/rookie-crumb/default-256.webp' : '/assets/characters/crusty-tony/' + (active.completed ? 'shocked' : 'default') + '-256.webp'} alt=""/>{#if active.completed}<span class="detail-stamp">APPREHENDED</span>{/if}</div><h2>{active.title}</h2></div><dl>{#if !example}<dt>Loaf</dt><dd>{loaves.find(l=>l.id===loafOf(active,tasks))?.title??"Bread Basket"}</dd>{#if active.parentId}<dt>Parent slice</dt><dd>{tasks.find(t=>t.id===active?.parentId)?.title}</dd>{/if}{/if}<dt>Status</dt><dd>{active.completed ? 'Apprehended' : !example&&blockedIds.includes(active.id)?'Blocked by prerequisites':'Open'}</dd><dt>Deadline</dt><dd>{deadlineLabel(active)}</dd>{#if active.repeat}<dt>Repeats</dt><dd>{active.repeat==='daily'?'Daily':'Weekly'} · next occurrence created on completion</dd>{/if}<dt>Estimated effort</dt><dd>{active.minutes ? active.minutes+' minutes' : 'No duration set'}</dd>{#if !example}<dt>XP reward</dt><dd>{projectedReward(progression,tasks,active)} XP</dd>{#if !active.parentId}<dt>Difficulty</dt><dd>{active.difficulty??5}/10</dd>{/if}{/if}</dl><button class="primary" disabled={!example && (damaged || blockedIds.includes(active.id))} onclick={() => active && toggle(active)}>{active.completed ? 'Reopen slice' : 'Complete slice'}</button>
 {#if boardMode}<button class="ghost" disabled={!example&&damaged} onclick={()=>active&&board?.beginLink(active.id)}>Link / unlink</button>{/if}
 {#if !example}
 <details class="dependency-disclosure" open={page!=='Investigation Board'}><summary>Prerequisites ({dependencies.filter(([,b])=>b===active?.id).length})</summary><section class="dependency-panel">
 {#each dependencies.filter(([,b])=>b===active?.id) as [a,b] (a)}
 <div class="dependency-row"><span>{tasks.find(t=>t.id===a)?.completed?'✓ ': '○ '}{tasks.find(t=>t.id===a)?.title}</span><button class="ghost" disabled={damaged||pending>0} aria-label={'Remove prerequisite '+tasks.find(t=>t.id===a)?.title} onclick={()=>removeDependency(a,b)}>×</button></div>
 {/each}
 <label for="dependency-choice">Must complete first</label><select id="dependency-choice" bind:value={dependencyChoice}><option value="">Choose a Slice or Crumb</option>{#each tasks.filter(t=>t.id!==active?.id&&!dependencies.some(([a,b])=>a===t.id&&b===active?.id)) as t (t.id)}<option value={t.id}>{t.title}</option>{/each}</select>
 <button class="ghost" disabled={!dependencyChoice||damaged||pending>0} onclick={()=>active&&addDependency(active.id)}>Add prerequisite</button>
 {#if dependencyError}<p role="alert" class="danger-text">{dependencyError}</p>{/if}
 {#each dependencies.filter(([a])=>a===active?.id) as [,b] (b)}<p class="notice">Required by: {tasks.find(t=>t.id===b)?.title}</p>{/each}
 </section></details>
 {/if}
 {#if !example}<section class="linked-notes"><h3>Linked notes</h3>{#each notes.filter(n=>n.targets.includes(active!.id)) as n}<button class="ghost" onclick={()=>openNote(n)}>{n.title}</button>{/each}<button class="ghost" disabled={damaged||pending>0} onclick={()=>active&&newNote(active.id)}>+ Add note</button></section>{/if}
 <button class="ghost" disabled={!example && (damaged || pending>0)} onclick={() => active && startEdit(active)}>Edit {active.parentId?"crumb":"slice"}</button>
 {#if !example && !active.parentId && !active.repeat}<button class="ghost" disabled={damaged || pending>0} onclick={()=>active && newCrumb(active)}>+ Add Crumb</button>{/if}
 {#if deleteConfirm}<div class="delete-confirm"><p>Delete this slice and its board connections? This cannot be undone.</p><button class="danger" onclick={() => active && deleteSlice(active)} disabled={!example && (damaged || pending>0)}>Confirm deletion</button><button class="ghost" onclick={() => deleteConfirm=false}>Cancel</button></div>{:else}<button class="textbutton danger-text" disabled={!example && (damaged || pending>0)} onclick={() => {if(!example&&tasks.some(t=>t.parentId===active?.id)) error="Delete the Crumbs before deleting their Slice.";else deleteConfirm=true}}>Delete slice</button>{/if}</aside>{:else if boardMode&&(selectedRoot||actionLoaf)}<aside class="detail"><button class="ghost close-detail" onclick={()=>{selected=null;if(actionLoaf?.id===loafFilter)loafFilter='';}} aria-label="Close details">x</button><div class="dossier-tab">CAMPAIGN</div><h2>{selectedRoot?.title??actionLoaf?.title}</h2>
 {#if selectedRoot}<button class="ghost" disabled={!example&&damaged} onclick={()=>selectedRoot&&board?.beginLink(selectedRoot.id)}>Link / unlink</button>{#if !example&&loafFilter!==selectedRoot.id}<button class="ghost" onclick={()=>{loafFilter=selectedRoot?.id??'';selected=null;}}>Focus Loaf</button>{/if}{/if}
 {#if actionLoaf}<section class="linked-notes"><h3>Linked notes</h3>{#each notes.filter(n=>n.targets.includes(actionLoaf!.id)) as n}<button class="ghost" onclick={()=>openNote(n)}>{n.title}</button>{/each}<button class="ghost" disabled={damaged||pending>0} onclick={()=>actionLoaf&&newNote(actionLoaf.id)}>+ Add note</button></section><button class="ghost" disabled={damaged||pending>0} onclick={()=>actionLoaf&&editLoaf(actionLoaf)}>Rename Loaf</button><button class="ghost" disabled={damaged||pending>0} onclick={()=>actionLoaf&&setKeepOnBoard(actionLoaf,!actionLoaf.keepOnBoard)}>{actionLoaf.keepOnBoard?(campaignProgress(tasks,actionLoaf.id).closed?'Archive Loaf':'Auto-archive on completion'):'Keep on grid'}</button>{#if loafDeleteConfirm}<p>Remove this folder? Slices and Crumbs stay in the Bread Basket.</p><button class="danger" disabled={damaged||pending>0} onclick={()=>actionLoaf&&deleteLoaf(actionLoaf)}>Remove folder</button><button class="ghost" onclick={()=>loafDeleteConfirm=false}>Cancel</button>{:else}<button class="ghost" disabled={damaged||pending>0} onclick={()=>loafDeleteConfirm=true}>Delete Loaf</button>{/if}{/if}</aside>{/if}
 {#if noteDraft}<NoteEditor initial={noteDraft} existing={notes.some(n=>n.id===noteDraft?.id)} targets={noteTargets} blocked={damaged||pending>0} onSave={saveNote} readAttachment={id=>repository.readAttachment(id)} onDelete={deleteNote} onClose={closeNote}/>{/if}
 {#if capturing}<div class="overlay" role="presentation" onclick={(e) => {if (e.target === e.currentTarget) closeCapture()}}><div class="capture" role="dialog" aria-modal="true" aria-label={makingLoaf ? (editingLoaf?"Rename Loaf":"New Loaf") : reviewEntry?"Review capture":editing ? "Edit slice" : crumbParent ? "New Crumb" : "New slice"}><div class="paneltitle"><h2>{makingLoaf ? (editingLoaf?"Rename Loaf":"New Loaf") : reviewEntry?"Review capture":editing ? "Edit slice" : crumbParent ? "New Crumb" : "New slice"}</h2><button class="ghost" aria-label="Close capture" onclick={closeCapture}>×</button></div>{#if reviewEntry}<p class="notice">Original: {reviewEntry.raw}</p><p class="notice">{reviewEntry.reason}</p>{/if}{#if capturePosition}<p class="notice">Pinned at your chosen board position{capturePosition.sample ? " (example only)" : ""}.</p>{/if}<form onsubmit={(e) => {e.preventDefault();add()}}><label for="task-title">{makingLoaf?"Name your campaign":crumbParent?"What smaller step needs doing?":"What needs doing?"}</label><input id="task-title" bind:this={titleInput} bind:value={title} maxlength="200" placeholder="Finish physics tutorial" required/>{#if !makingLoaf && !example && !crumbParent && !editing?.parentId}<label>Loaf<select bind:value={assignment}><option value="">Bread Basket (unassigned)</option>{#each loaves as l (l.id)}<option value={l.id}>{l.title}</option>{/each}</select></label>{/if}{#if !makingLoaf}<button class="textbutton" type="button" onclick={() => details=!details}>{details ? 'Hide' : 'Add'} optional details</button>{#if details}<div class="fields"><DateTimePicker kind="date" label="Deadline" bind:value={due}/><DateTimePicker kind="time" label="Deadline time" bind:value={dueTime}/><label>Minutes<input type="number" min="1" max="1440" bind:value={minutes}/></label></div>{#if !example&&!crumbParent&&!editing?.parentId}<div class="fields"><label>Difficulty (1-10)<input type="number" min="1" max="10" placeholder="5" bind:value={difficulty}/></label><label>XP override (optional)<input type="number" min="0" max="2160" placeholder="Automatic" bind:value={xpOverride}/></label></div>{#if editing&&progression.pools.some(p=>p.rootId===editing?.id)}<p class="notice">The XP pool was locked when work first earned XP; changes to difficulty or effort will not change this pool.</p>{/if}{/if}{#if !example && !crumbParent && !editing?.parentId && !editing?.completed && (!editing||!tasks.some(t=>t.parentId===editing?.id))}<label>Repeat<select bind:value={repeat}><option value="">Never</option><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label>{#if repeat}<p class="notice">If no deadline is set, starts today. Missed work carries forward until completed; then the next scheduled occurrence is created.</p>{/if}{/if}{/if}{/if}{#if damaged && !example}<p class="danger-text">Storage is read-only. Retry storage before saving.</p>{/if}{#if captureError}<p role="alert" class="danger-text">{captureError}</p>{/if}<button class="primary submit" type="submit" disabled={pending > 0 || (damaged && !example)}>{makingLoaf ? (editingLoaf?"Save Loaf":"Create Loaf") : reviewEntry?"Create slice from capture":editing ? "Save changes" : crumbParent ? "Create Crumb" : "Create slice"}</button></form></div></div>{/if}
</div>
{#if tourOpen}<Tour dark={theme==='dark'} onPage={tourPage} onClose={closeTour}/>{/if}
{/if}
<style>
 .notes-search{display:flex;gap:12px;align-items:center;margin-bottom:14px}.notes-search input{flex:1;max-width:480px;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink)}.notes-search span{font-size:12px;color:var(--muted)}
 .notes-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px}.note-sheet{border-top:4px solid #b7944e;display:flex;flex-direction:column;gap:12px;min-width:0}.note-open{text-align:left;border:0;background:none;color:var(--ink);cursor:pointer;padding:0}.note-open h2{margin:0 0 5px;font:700 22px Georgia,serif;overflow-wrap:anywhere}.note-open small{color:var(--muted)}.note-excerpt{max-height:180px;overflow:auto;font-size:14px;flex:1}.note-links,.linked-notes{display:flex;flex-wrap:wrap;gap:6px}.linked-notes h3{width:100%;margin:6px 0;font-size:12px}

 :global(*){box-sizing:border-box}
 :global(body){margin:0;font-family:Inter,system-ui,sans-serif}
 button,input,select{font:inherit}
 button{cursor:pointer;color:inherit}
 :global(button:focus-visible),:global(input:focus-visible),:global(select:focus-visible){outline:3px solid var(--accent,#986032);outline-offset:3px}
 .app{--bg:#f7f0e3;--surface:#fff9ed;--soft:#efe2cb;--ink:#382c25;--muted:#79695c;--accent:#87522f;--red:#a54d43;--success:#597649;--line:#dfceb4;--sidebar:#392b23;--sidebar-ink:#e7d8bf;--shadow:0 9px 28px #67422212,0 2px 5px #6742220d;display:flex;min-height:100vh;color:var(--ink);background:var(--bg);font-size:14px}
 .dark{--bg:#211812;--surface:#32241c;--soft:#453226;--ink:#f5e8d1;--muted:#cebaa0;--accent:#e7b36b;--red:#d47d72;--success:#9eba8b;--line:#524438;--sidebar:#160f0b;--sidebar-ink:#e1cdb2;--shadow:0 9px 28px #0005}
 .sidebar{width:220px;flex-shrink:0;padding:26px 13px 19px;position:sticky;top:0;height:100vh;background:var(--sidebar);color:var(--sidebar-ink);box-shadow:4px 0 16px #38282020;display:flex;flex-direction:column;gap:26px;z-index:4}
 .sidebar.closed{width:71px;align-items:center}.closed .navtext,.closed .sidefoot{display:none}.closed .wordmark{font-size:23px;padding:0}
 .wordmark{border:0;background:none;font:bold 45px/1 Georgia,serif;text-align:left;padding:0 10px;color:#f8e9cf;letter-spacing:-3.5px}.wordmark span{color:#d9a25f}
 .pin{position:absolute;right:-11px;top:35px;border:1px solid #ae8a56;border-radius:50%;background:#e5c999;color:#4b3120;width:24px;height:24px;box-shadow:0 2px 7px #3d29182d;font-size:19px;line-height:1;z-index:2}
 nav{display:flex;flex-direction:column;gap:4px;width:100%}
 nav button{display:flex;align-items:center;gap:11px;text-align:left;padding:11px 10px;background:transparent;border:1px solid transparent;border-radius:7px;white-space:nowrap;color:var(--sidebar-ink);font-size:13px}
 nav button:hover{background:#ffffff10}
 nav button.chosen{background:#eed5a5;color:#4a3221;font-weight:700;border-color:#b99263;box-shadow:0 2px 7px #1e110f55}
 .navicon{font-size:20px;width:22px;text-align:center;flex:none}
 .closed nav button{justify-content:center;padding:8px}
 hr{border:0;border-top:1px solid #c7a77e26;width:100%;margin:8px 0}
 .sidefoot{margin-top:auto;padding:13px 3px 0;border-top:1px solid #d7b17a39;display:flex;align-items:center;gap:10px;color:#d9bd95;font:italic 16px/1.25 Georgia,serif}
 .agency-portrait{width:48px;height:54px;background:#f0d9b2;border:1px solid #b78d58;padding:3px;transform:rotate(-4deg);box-shadow:2px 3px 5px #21160e66}.agency-portrait img{width:100%;height:100%;object-fit:contain}
 main{flex:1;min-width:0;padding:0 clamp(18px,2.4vw,44px) 34px}
 header{display:flex;align-items:center;justify-content:space-between;gap:12px;height:67px;border-bottom:1px solid var(--line)}
 .location{display:flex;gap:9px;align-items:center;font-weight:600;color:var(--muted);font-size:13px}.location-mark{font-size:21px;color:var(--accent)}
 .tools{display:flex;gap:8px;align-items:center}
 button.primary,button.ghost{border-radius:8px;padding:9px 13px;font-weight:650;white-space:nowrap}
 button.primary{border:1px solid transparent;background:var(--accent);color:#fff8e9;box-shadow:var(--shadow)}.dark button.primary{color:#211d19}
 button.ghost{border:1px solid var(--line);background:var(--surface);box-shadow:0 1px 3px #3825130a}
 .theme{font-size:18px;line-height:18px;width:38px;padding:9px 0!important}
 kbd{font:10px monospace;margin-left:8px;opacity:.75}
 .heading{padding:24px 0 17px;display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap}
 .heading h1{font:700 clamp(31px,3.6vw,45px)/1.08 Georgia,serif;letter-spacing:-1.3px;margin:5px 0 8px}
 .heading p{margin:0;color:var(--muted);font-size:13px}
 .date{font-weight:650}
 .agency-tool{display:inline-grid;place-items:center;width:42px;height:38px;padding:5px;color:var(--accent)}
 .heading-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
 .view-switch{display:flex;gap:2px;border:1px solid var(--line);background:var(--soft);border-radius:9px;padding:3px}
 .view-switch button{border:0;border-radius:6px;padding:7px 12px;background:transparent;font-weight:650;font-size:12px;color:var(--muted)}
 .view-switch button.current{background:var(--surface);color:var(--ink);box-shadow:0 1px 4px #50351e23}
 .recipe-builder,.recipe-preview{display:grid;gap:12px}.recipe-builder{max-width:760px}.recipe-preview{margin-top:16px}.recipe-builder label,.recipe-row label,.recipe-save label{display:grid;gap:5px;font-weight:600}.recipe-builder input,.recipe-preview input,.recipe-builder textarea{font:inherit;border:1px solid var(--muted);border-radius:8px;padding:10px;background:var(--bg);color:var(--ink);width:100%}.recipe-row{display:grid;grid-template-columns:minmax(140px,2fr) 85px minmax(120px,1fr) 110px auto;gap:8px;align-items:end;padding:10px 0;border-top:1px solid var(--line)}.recipe-save{display:flex;gap:10px;align-items:end;flex-wrap:wrap}.recipe-save label{flex:1;min-width:180px}@media(max-width:950px){.recipe-row{grid-template-columns:1fr 1fr}.recipe-row label:first-child{grid-column:1/-1}}
 .loaf-management,.batch-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.loaf-management{padding:10px 12px;margin-bottom:12px;background:var(--surface);border:1px solid var(--line);border-radius:8px}.loaf-management>span:first-child{margin-right:auto}.dump-panel{display:grid;gap:12px}.dump-panel label{font-weight:650}.dump-panel textarea{font:inherit;resize:vertical;width:100%;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:12px;line-height:1.6}.dump-panel p,.inbox-row p{margin:0}.inbox-panel{margin-top:16px}.inbox-row{display:flex;gap:12px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:14px 0;flex-wrap:wrap}.inbox-row>div:first-child{min-width:0;overflow-wrap:anywhere;flex:1}.example-button{font-size:12px}.campaign-list{margin-bottom:12px}.loaf-filter{width:auto;max-width:230px;font-size:12px;padding:8px}
 .example-notice{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;border:1px solid var(--line);background:var(--soft);padding:10px 13px;border-radius:8px;margin-bottom:12px;font-size:12px}
 .example-notice span{color:var(--muted)}
 .summary{display:flex;align-items:center;gap:22px;flex-wrap:wrap;padding:0 0 15px;margin-bottom:14px;border-bottom:1px solid var(--line)}
 .summary>div{display:flex;align-items:center;gap:7px}.summary strong{font:700 22px Georgia,serif}.summary span:not(.metric-dot){color:var(--muted);font-size:12px}
 .metric-dot{width:7px;height:7px;border-radius:50%}.open-dot{background:#ad5a41}.done-dot{background:var(--success)}.basket-dot{background:#ab8758}
 .panel{background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);padding:22px}
 .paneltitle{display:flex;justify-content:space-between;align-items:center;gap:10px}h2{font:700 23px Georgia,serif;margin:0}.textbutton{color:var(--accent);background:none;border:0;padding:8px 0;font-weight:650}
 .empty{padding:25px 0 30px;text-align:center}.empty img{width:112px;height:112px;object-fit:contain}.empty h3{font:700 21px Georgia,serif;margin:6px 0}.empty p{color:var(--muted);margin:9px 0 18px}
 .task{display:flex;align-items:center;gap:12px;border-top:1px solid var(--line);padding:14px 0}.task img{width:44px;height:44px;object-fit:contain;background:#f4e3c8;border:1px solid #c3a479;border-radius:3px;padding:2px;transform:rotate(-2deg)}
 .check{width:24px;height:24px;border:1px solid var(--muted);border-radius:6px;background:transparent;flex-shrink:0;font-weight:bold}.completed .check{background:var(--success);border-color:var(--success);color:var(--surface)}
 .taskname{background:none;border:0;text-align:left;flex:1;min-width:0}.taskname strong{display:block;overflow-wrap:anywhere}.completed .taskname strong{text-decoration:line-through;color:var(--muted)}small{display:block;color:var(--muted);margin-top:4px}.status{font:700 11px ui-monospace,monospace;color:var(--success);border:0}
 .detail{width:286px;flex:none;position:sticky;top:0;height:100vh;overflow:auto;padding:22px 20px;background:var(--surface);border-left:1px solid var(--line);box-shadow:-7px 0 20px #35291c15;display:flex;flex-direction:column;gap:16px;z-index:5}
 .close-detail{align-self:flex-end}.dossier-tab{background:var(--soft);border:1px solid var(--line);padding:7px 11px;width:max-content;border-radius:6px 6px 0 0;color:var(--muted);font:700 11px ui-monospace,monospace;letter-spacing:.9px}
 .detail-photo{position:relative;align-self:center;background:#f9e8cb;border:1px solid #b48e61;padding:6px 6px 20px;width:158px;height:175px;transform:rotate(-3deg);box-shadow:2px 4px 7px #36291a33}.detail-photo img{width:100%;height:100%;object-fit:contain}
 .detail-stamp{position:absolute;bottom:20px;left:8px;transform:rotate(-10deg);color:#596f44;border:3px solid #596f44;font:bold 14px ui-monospace,monospace;padding:5px;background:#f6e4bbb0}
 .dependency-panel{display:grid;gap:8px;border-top:1px solid var(--line);padding-top:12px}.dependency-disclosure summary{cursor:pointer;font-weight:650;padding:8px 0;color:var(--ink)}.dependency-panel label{font-size:12px;color:var(--muted)}.dependency-panel p{margin:0;font-size:12px}.dependency-row{display:flex;justify-content:space-between;align-items:center;gap:6px;overflow-wrap:anywhere}.dependency-row button{padding:4px 8px!important}.detail h2{overflow-wrap:anywhere}.detail dl{margin:0;display:grid;gap:6px}.detail dt{color:var(--muted);font-size:12px}.detail dd{margin:0 0 8px;font-weight:600}
 .setting{display:flex;justify-content:space-between;align-items:center;padding:15px 0;border-bottom:1px solid var(--line)}.notice,.pending{color:var(--muted)}.pending{display:flex;justify-content:space-between;align-items:center;gap:15px}
 .danger-text{color:var(--red)}.delete-confirm{border:1px solid var(--red);padding:12px;border-radius:8px;display:grid;gap:9px}.delete-confirm p{margin:0;line-height:1.45}.danger{background:var(--red);color:#fff;border:0;border-radius:8px;padding:10px;font-weight:650}
 .saving{color:var(--muted);font-size:12px;white-space:nowrap}
 .alert{background:var(--surface);border:1px solid var(--red);padding:12px;border-radius:10px;margin-top:14px;color:var(--red)}
 .overlay{position:fixed;inset:0;background:#21191188;display:grid;place-items:center;padding:16px;z-index:9}
 .capture{background:var(--surface);border:1px solid var(--line);border-top:6px solid var(--accent);border-radius:10px;padding:25px;width:min(480px,100%);box-shadow:0 18px 70px #21191171}
 .capture form{display:flex;flex-direction:column;gap:12px;margin-top:20px}.capture label{font-weight:600}.capture input,select{width:100%;border:1px solid var(--muted);border-radius:8px;padding:10px 12px;background:var(--bg);color:var(--ink)}.setting select{max-width:220px}.capture .textbutton{align-self:flex-start}.fields{display:flex;gap:12px;flex-wrap:wrap}.fields label{min-width:120px!important}.fields label{flex:1;min-width:0}.fields input{margin-top:7px}.submit{margin-top:7px}
 .compact main{padding:0 20px 30px}.compact .heading{padding:20px 0}.compact .summary{display:none}
 @media(max-width:1100px){.detail{position:fixed;right:0;box-shadow:-10px 0 35px #21191155}.heading{align-items:flex-start}}
 @media(max-width:900px){.sidebar{gap:20px}.sidebar:not(.closed){width:190px}.closed .navtext,.closed .sidefoot{display:none}.closed .wordmark{font-size:23px;padding:0}.closed nav button{justify-content:center;padding:8px}main{padding:0 20px 30px}kbd{display:none}.summary{gap:14px}.heading-tools{margin-top:4px}}
 @media(max-width:600px){main{padding:0 12px 22px}header{height:65px}.location,.tools .ghost:first-child{display:none}header .tools{margin-left:auto}.heading h1{font-size:29px}.panel{padding:15px}.task img,.status{display:none}.summary{gap:8px}.summary strong{font-size:18px}.summary span:not(.metric-dot){font-size:10px}}
 @media(prefers-reduced-motion:no-preference){button{transition:background .15s,box-shadow .15s}}
 .app.investigation{height:100vh;overflow:hidden}
 .investigation main{position:relative;width:100%;height:100vh;min-width:0;padding:0;overflow:hidden}
 .investigation .summary,.investigation .example-notice{display:none}
 .investigation .sidebar{position:fixed;left:0;top:0;z-index:21;height:100vh;box-shadow:4px 0 18px #21191155}
 .investigation .heading{position:absolute;z-index:4;top:12px;left:83px;right:12px;padding:0;pointer-events:none}
 .investigation.board-nav-open .heading{left:232px}
 .investigation .heading>div:first-child{display:none}
 .investigation .agency-tool{display:inline-grid;place-items:center;width:42px;height:38px;padding:5px;color:var(--accent)}
 .heading-tools{pointer-events:auto;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:5px;box-shadow:0 4px 15px #21191140}
 .investigation .detail{position:fixed;right:16px;top:12px;width:280px;max-height:calc(100vh - 95px);height:auto;border:1px solid var(--line);border-radius:12px;padding:14px;gap:9px;z-index:22;box-shadow:0 6px 22px #21191155}
 .dossier-heading{display:flex;flex-direction:column;gap:12px}
 .investigation .detail{scrollbar-width:thin;scrollbar-color:var(--muted) var(--surface)}
 .investigation .close-detail{position:absolute;right:12px;top:10px;padding:4px 9px}
 .investigation .dossier-heading{flex-direction:row;align-items:center;gap:12px}
 .investigation .detail-photo{flex:none;width:65px;height:70px;padding:3px}.investigation .detail-stamp{font-size:7px;bottom:8px;left:0;padding:2px;border-width:2px}
 .investigation .dependency-panel{border:0;padding-top:4px}.investigation .dependency-disclosure{border-top:1px solid var(--line)}
 .investigation .detail .ghost:not(.close-detail),.investigation .detail .primary{padding:8px 12px}
 .investigation .detail dl{grid-template-columns:auto 1fr;gap:5px 10px;align-items:baseline}.investigation .detail dd{margin:0;font-size:12px}.investigation .detail h2{font-size:19px}
 .investigation .overlay{z-index:30}.investigation .alert{position:absolute;bottom:62px;left:85px;z-index:5;max-width:60vw}
 .recipe-row{grid-template-columns:minmax(140px,2fr) 82px 110px minmax(120px,1fr) 105px auto}
 @media(max-width:950px){.recipe-row{grid-template-columns:1fr 1fr}.recipe-row label:first-child{grid-column:1/-1}.investigation .detail{top:80px;max-height:calc(100vh - 160px)}}
 .profile-panel{display:flex;gap:24px;align-items:center;flex-wrap:wrap}
 .profile-portrait{width:120px;height:132px;background:#f7e9cb;border:1px solid #bc945e;padding:5px;transform:rotate(-2deg)}.profile-portrait img{width:100%;height:100%;object-fit:contain}
 .profile-rank,.profile-streak{flex:1;min-width:180px}.profile-rank p,.profile-streak p{margin:6px 0}.xp-total{font:bold 28px Georgia,serif;margin:10px 0}.profile-panel progress{width:100%;accent-color:var(--success);height:12px}
 .reward-history{margin-top:16px}.reward-row{display:flex;justify-content:space-between;gap:12px;align-items:center;border-top:1px solid var(--line);padding:12px 0}.reward-row .positive{color:var(--success)}
</style>
