import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserRepository, nativeRepository, readLegacy, legacyKeys, browserKey, emptySnapshot, removeSlice, validateSnapshot, type Stored } from '../src/lib/repository.ts';
import {createTask, editTask, createLoaf, loafOf, validateDependencies, toggleTask, toggleRecurringTask, campaignProgress, validateRecurrence, nextRepeatDate, unmetPrerequisites} from '../src/lib/tasks.ts';

function seed() {
  const data=new Map<string,string>(); const store={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};
  const a=createTask('Review',null,30), b=createTask('Practice');
  const keys=[JSON.stringify({version:1,tasks:[{...a,completed:true},b],theme:'dark',pinned:false}),JSON.stringify({[a.id]:{x:24,y:-12}}),JSON.stringify({[b.id]:{x:48,y:0}}),JSON.stringify([[b.id,a.id]])];
  legacyKeys.forEach((k,i)=>store.setItem(k,keys[i]));
  return {data,store,keys};
}
test('browser migration retains original four keys, preserves all fields, restart and export',async()=>{
  const {store,keys}=seed(); let exported='';
  const repo=browserRepository(store,d=>{exported=d;return 'backup.json'});
  const original=await repo.load(); assert.equal(original.revision,1);
  assert.equal(original.snapshot.workspace.tasks[0].completed,true);
  assert.equal(original.snapshot.workspace.theme,'dark');
  assert.equal(Object.keys(original.snapshot.today).length,1);
  assert.equal(Object.keys(original.snapshot.all).length,1);
  assert.equal(original.snapshot.links.length,1);
  const next={...original.snapshot,workspace:{...original.snapshot.workspace,pinned:true}};
  assert.equal(await repo.save(1,next),2);
  assert.deepEqual(await browserRepository(store,()=> '').load(),{revision:2,snapshot:next});
  legacyKeys.forEach((k,i)=>assert.equal(store.getItem(k),keys[i]));
  await repo.export(); assert.equal(JSON.parse(exported).legacyBackup[legacyKeys[0]],keys[0]);
  await assert.rejects(repo.save(1,original.snapshot),/another window/);
});
test('corrupt legacy layout or duplicate task fails migration without writing new data',async()=>{
  const {store}=seed(); store.setItem(legacyKeys[1],'{"x":{"x":1}}');
  await assert.rejects(browserRepository(store,()=> '').load(),/Invalid saved card positions/);
  assert.equal(store.getItem(browserKey),null);
  store.setItem(legacyKeys[1],'{}');
  const w=JSON.parse(store.getItem(legacyKeys[0])!); w.tasks.push(w.tasks[0]);
  store.setItem(legacyKeys[0],JSON.stringify(w));
  assert.throws(()=>readLegacy(store),/duplicate task/);
});
test('native adapter only imports on empty DB, never falls back after a native error',async()=>{
  const {store}=seed(); let db:Stored|null=null; const calls:string[]=[];
  const invoke=async<T>(cmd:string,args?:Record<string,unknown>):Promise<T>=>{
    calls.push(cmd);
    if(cmd==='load_workspace') return db as T;
    if(cmd==='initialize_workspace'){ assert.ok(JSON.parse(args!.legacy as string)[legacyKeys[0]]); db={revision:1,snapshot:args!.snapshot as Stored['snapshot']};return db as T; }
    if(cmd==='save_workspace') throw new Error('Disk full');
    throw new Error('Unexpected call');
  };
  const repo=nativeRepository(invoke,store);
  const first=await repo.load(); assert.equal(first.revision,1);
  store.setItem(legacyKeys[0],'corrupt but obsolete');
  assert.deepEqual(await repo.load(),first);
  await assert.rejects(repo.save(1,emptySnapshot()),/Disk full/);
  assert.deepEqual(calls,['load_workspace','initialize_workspace','load_workspace','save_workspace']);
  assert.equal(store.getItem(browserKey),null);
});

test('edit preserves slice identity/completion and confirmed removal cleans both board scopes and edges',async()=>{
  const {store}=seed();
  const repo=browserRepository(store,()=> '');
  const original=await repo.load();
  const [a,b]=original.snapshot.workspace.tasks;
  const edited=editTask(a,'Updated title','2026-12-23',60);
  assert.equal(edited.id,a.id); assert.equal(edited.createdAt,a.createdAt);
  assert.equal(edited.completed,a.completed); assert.equal(edited.title,'Updated title');
  assert.throws(()=>editTask(a,'',null,30));
  const next={...original.snapshot,workspace:{...original.snapshot.workspace,tasks:[edited,b]},all:{...original.snapshot.all,[a.id]:{x:-300,y:2500,absolute:true}}};
  const revision=await repo.save(original.revision,next);
  assert.deepEqual((await repo.load()).snapshot,next);
  const removed=removeSlice(next,a.id);
  assert.deepEqual(removed.workspace.tasks,[b]);
  assert.equal(removed.today[a.id],undefined);
  assert.equal(removed.all[a.id],undefined);
  assert.deepEqual(removed.links,[]);
  await repo.save(revision,removed);
  assert.deepEqual((await repo.load()).snapshot,removed);
});

test('Loaves, Crumbs and suppressed threads survive browser restart; invalid hierarchy rejected',async()=>{
  const {store}=seed();const repo=browserRepository(store,()=>'');
  const state=await repo.load();
  const loaf=createLoaf('Finals'), slice={...createTask('Physics'),loafId:loaf.id}, crumb={...createTask('Derive formulas'),parentId:slice.id};
  const hiddenLinks:[string,string][]=[[crumb.id,slice.id].sort() as [string,string]];
  const next={...state.snapshot,workspace:{...state.snapshot.workspace,loaves:[loaf],tasks:[slice,crumb]},hiddenLinks};
  await repo.save(state.revision,next);
  const loaded=(await browserRepository(store,()=>'').load()).snapshot;
  assert.deepEqual(loaded,next); assert.equal(loafOf(crumb,loaded.workspace.tasks),loaf.id);
  assert.throws(()=>removeSlice(loaded,slice.id),/Crumbs/);
  assert.deepEqual(removeSlice(loaded,crumb.id).hiddenLinks,[]);
  assert.throws(()=>validateSnapshot({...next,workspace:{...next.workspace,tasks:[slice,{...crumb,parentId:'missing'}]}}),/Crumb/);
  assert.throws(()=>validateSnapshot({...next,workspace:{...next.workspace,tasks:[slice,{...crumb,loafId:loaf.id}]}}),/Crumb/);
});
test('native read-only workspace preserves data and does not initialize',async()=>{
  const {store}=seed(); const snapshot=readLegacy(store).snapshot;
  const invoke=async<T>(cmd:string):Promise<T>=>{assert.equal(cmd,'load_workspace');return {revision:1,snapshot,readOnly:'Access denied'} as T;};
  assert.deepEqual(await nativeRepository(invoke,store).load(),{revision:1,snapshot,readOnly:'Access denied'});
});

test('directed dependencies block completion and reopening, reject cycles and survive reload',async()=>{
  const a=createTask('Prerequisite'),b=createTask('Dependent'),c=createTask('Other');
  const dependencies=[[a.id,b.id],[b.id,c.id]] as const;
  const edges=[...dependencies];
  validateDependencies([a,b,c],edges);
  assert.throws(()=>validateDependencies([a,b,c],[...edges,[c.id,a.id]]),/cycle/);
  assert.throws(()=>validateDependencies([a,b,c],[[a.id,'missing']]),/Invalid/);
  assert.deepEqual(unmetPrerequisites(b.id,[a,b,c],edges),[a]);
  assert.throws(()=>toggleTask([a,b,c],edges,b.id),/prerequisites/);
  const complete=toggleTask(toggleTask([a,b,c],edges,a.id),edges,b.id);
  assert.throws(()=>toggleTask(complete,edges,a.id),/dependent/);
  const {store}=seed(),repo=browserRepository(store,()=>'');
  const data=await repo.load();
  const next={...emptySnapshot(),workspace:{...data.snapshot.workspace,tasks:complete},dependencies:edges};
  await repo.save(data.revision,next);
  const loaded=(await browserRepository(store,()=>'').load()).snapshot;
  assert.equal(loaded.dependencies?.length,2);
  assert.deepEqual(removeSlice(loaded,b.id).dependencies,[]);
});

test('campaign closure includes every Crumb and reopening reactivates a nonempty campaign',()=>{
 const loaf=createLoaf('Finals'),a={...createTask('Slice'),loafId:loaf.id,completed:true},b={...createTask('Crumb'),parentId:a.id};
 assert.deepEqual(campaignProgress([],loaf.id),{total:0,completed:0,closed:false});
 assert.equal(campaignProgress([a,b],loaf.id).closed,false);
 const done=toggleTask([a,b],[],b.id);assert.equal(campaignProgress(done,loaf.id).closed,true);
 assert.equal(campaignProgress(toggleTask(done,[],a.id),loaf.id).closed,false);
});
test('daily/weekly recurrence preserves completed history, carries overdue work and creates exactly one successor',async()=>{
 const loaf=createLoaf('Daily work'), t={...createTask('Review','2026-12-19',20),loafId:loaf.id,repeat:'daily' as const};
 const result=toggleRecurringTask([t],[],t.id,'2026-12-22');
 assert.equal(result.length,2);assert.equal(result[0].due,'2026-12-23');assert.equal(result[0].loafId,loaf.id);assert.equal(result[0].repeat,'daily');assert.notEqual(result[0].id,t.id);
 assert.equal(result[1].completed,true);assert.equal(result[1].repeat,undefined);assert.equal(result[1].due,t.due);
 assert.equal(campaignProgress(result,loaf.id).closed,false);
 const reopen=toggleRecurringTask(result,[],t.id,'2026-12-22');assert.equal(toggleRecurringTask(reopen,[],t.id,'2026-12-22').length,2);
 assert.equal(nextRepeatDate('2026-12-01','weekly','2026-12-22'),'2026-12-29');
 assert.equal(nextRepeatDate('2028-02-28','daily','2028-02-28'),'2028-02-29');
 assert.throws(()=>validateRecurrence([{...t,due:'2026-02-30'}]),/dated/);
 assert.throws(()=>validateRecurrence([t,{...createTask('Crumb'),parentId:t.id}]),/Crumbs/);
 const {store}=seed(),repo=browserRepository(store,()=>'');const loaded=await repo.load();
 const next={...emptySnapshot(),workspace:{...loaded.snapshot.workspace,tasks:result,loaves:[loaf]}};
 await repo.save(loaded.revision,next);assert.deepEqual((await repo.load()).snapshot,next);
});
