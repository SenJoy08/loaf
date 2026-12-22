import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseLine,parseBatch,validateInbox} from '../src/lib/capture.ts';
import {createLoaf,createTask,renameLoaf} from '../src/lib/tasks.ts';
import {emptySnapshot,dissolveLoaf,browserRepository} from '../src/lib/repository.ts';

test('batch capture recognizes explicit metadata and natural terminal dates without guessing',()=>{
 const loaf=createLoaf('Semester 2');
 assert.deepEqual(parseLine('Review physics @tomorrow 45m #"Semester 2"','2026-12-22',[loaf]),{kind:'clear',title:'Review physics',due:'2026-12-23',minutes:45,loafId:loaf.id});
 assert.deepEqual(parseLine('Submit work by tomorrow 1.5h','2026-12-22',[]),{kind:'clear',title:'Submit work',due:'2026-12-23',minutes:90});
 assert.deepEqual(parseLine('Buy notebooks','2026-12-22',[]),{kind:'clear',title:'Buy notebooks',due:null,minutes:null});
 for(const line of ['Submit @2026-02-30','Review #unknown','Do work next Friday','Review @today @tomorrow','Study 0m','@tomorrow','Study 45m 2h'])assert.equal(parseLine(line,'2026-12-22',[]).kind,'review',line);
 const batch=parseBatch('Review 45m\nReview 45m\nSend next Friday\nBuy milk','2026-12-22',[]);
 assert.equal(batch.tasks.length,2);assert.equal(batch.inbox.length,2);assert.match(batch.inbox[0].reason,/duplicate/);
 assert.throws(()=>parseBatch('','2026-12-22',[]));
 assert.throws(()=>validateInbox([batch.inbox[0],batch.inbox[0]]));
});

test('renaming and dissolving a Loaf preserve tasks, Crumbs, recurrence and dependencies',()=>{
 const l=createLoaf('Semester'),a={...createTask('Slice'),loafId:l.id},b={...createTask('Crumb'),parentId:a.id};
 const state={...emptySnapshot(),workspace:{...emptySnapshot().workspace,tasks:[a,b],loaves:[l]},today:{[l.id]:{x:1,y:2}},all:{[a.id]:{x:5,y:6}},links:[[l.id,a.id],[a.id,b.id]] as [string,string][],dependencies:[[a.id,b.id]] as [string,string][]};
 assert.equal(renameLoaf(l,' Finals ').id,l.id);assert.equal(renameLoaf(l,' Finals ').title,'Finals');
 const next=dissolveLoaf(state,l.id);assert.equal(next.workspace.loaves?.length,0);assert.equal(next.workspace.tasks[0].loafId,undefined);assert.equal(next.workspace.tasks[1].parentId,a.id);assert.deepEqual(next.dependencies,state.dependencies);assert.deepEqual(next.all,state.all);assert.equal(next.today[l.id],undefined);assert.deepEqual(next.links,[[a.id,b.id]]);
});

test('Inbox survives browser repository restart and can be removed atomically with reviewed task',async()=>{
 const map=new Map<string,string>(),store={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}};
 const repo=browserRepository(store,()=>'');const original=await repo.load();
 const captured=parseBatch('Review @nextweek\nRead book','2026-12-22',[]);
 const data={...original.snapshot,workspace:{...original.snapshot.workspace,tasks:captured.tasks},inbox:captured.inbox};
 await repo.save(original.revision,data);
 const loaded=await browserRepository(store,()=>'').load();
 assert.deepEqual(loaded.snapshot,data);
 await repo.save(loaded.revision,{...loaded.snapshot,workspace:{...loaded.snapshot.workspace,tasks:[...captured.tasks,createTask('Review')]},inbox:[]});
 assert.equal((await repo.load()).snapshot.inbox,undefined);
});

test('deadline times parse independently of effort and missing date is reviewed',()=>{
 assert.deepEqual(parseLine('Submit tomorrow 5pm 45m','2026-12-22',[]),{kind:'clear',title:'Submit',due:'2026-12-23',dueTime:'17:00',minutes:45});
 assert.deepEqual(parseLine('Upload @2026-12-28 23:59','2026-12-22',[]),{kind:'clear',title:'Upload',due:'2026-12-28',dueTime:'23:59',minutes:null});
 assert.equal(parseLine('Submit by 5pm','2026-12-22',[]).kind,'review');
 assert.equal(parseLine('Submit tomorrow 25:00','2026-12-22',[]).kind,'review');
 const midnight=parseLine('Submit tomorrow 12am','2026-12-22',[]);assert.equal(midnight.kind==='clear'&&midnight.dueTime,'00:00');
 assert.equal(parseBatch('Submit tomorrow 5pm','2026-12-22',[]).tasks[0].dueTime,'17:00');
});
