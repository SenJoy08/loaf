import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyExternalCapture} from '../src/lib/globalCapture.ts';
import {emptySnapshot,validateSnapshot} from '../src/lib/repository.ts';
import {createLoaf} from '../src/lib/tasks.ts';
const day='2026-12-24';
const slice={kind:'slice',title:'Write report',due:'',dueTime:'',minutes:null,loafId:''};
test('global capture creates one Slice without changing existing snapshot',()=>{
 const old=emptySnapshot(),r=applyExternalCapture(old,slice,day);
 assert.equal(r.created,1);assert.equal(old.workspace.tasks.length,0);
 assert.equal(r.snapshot.workspace.tasks[0].title,'Write report');
 validateSnapshot(r.snapshot);
});
test('capture honors specific Loaf, duration and deadline',()=>{
 const old=emptySnapshot(),loaf=createLoaf('Course');old.workspace.loaves=[loaf];
 const r=applyExternalCapture(old,{...slice,loafId:loaf.id,minutes:45,due:day,dueTime:'17:30'},day);
 assert.equal(r.snapshot.workspace.tasks[0].loafId,loaf.id);
 assert.equal(r.snapshot.workspace.tasks[0].dueTime,'17:30');
 assert.equal(r.snapshot.workspace.tasks[0].minutes,45);
 validateSnapshot(r.snapshot);
});
test('invalid external input cannot corrupt workspace',()=>{
 const s=emptySnapshot();
 for(const bad of [null,{}, {...slice,title:' '},{...slice,minutes:-4},{...slice,loafId:'missing'},{...slice,dueTime:'12:00'}])assert.throws(()=>applyExternalCapture(s,bad,day));
 assert.equal(s.workspace.tasks.length,0);
});
test('batch uses existing parser and Inbox review rules',()=>{
 const r=applyExternalCapture(emptySnapshot(),{kind:'batch',raw:'Read 45m @tomorrow\nRead 45m @tomorrow\nReport @later'},day);
 assert.equal(r.created,1);assert.equal(r.review,2);
 assert.equal(r.snapshot.workspace.tasks[0].due,'2026-12-25');
 assert.equal(r.snapshot.inbox?.length,2);validateSnapshot(r.snapshot);
});
