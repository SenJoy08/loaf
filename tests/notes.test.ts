import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNote,validateNotes,noteGroup,noteLines} from '../src/lib/notes.ts';
import {createLoaf,createTask} from '../src/lib/tasks.ts';
import {emptySnapshot,validateSnapshot,browserRepository,removeSlice,dissolveLoaf,removeNote} from '../src/lib/repository.ts';
test('note stays separate from tasks and survives repository restart',async()=>{
 const s=emptySnapshot();const l=createLoaf('Case'),t={...createTask('Lead'),loafId:l.id};s.workspace.loaves=[l];s.workspace.tasks=[t];
 const n={...createNote([t.id,l.id],true),title:'Evidence',body:'**Details**'};s.notes=[n];
 const map=new Map<string,string>();const store={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}};
 const repo=browserRepository(store,()=> 'export.json');await repo.load();await repo.save(1,s);
 const loaded=(await browserRepository(store,()=> 'export.json').load()).snapshot;
 assert.deepEqual(loaded.notes,[n]);assert.deepEqual(loaded.workspace.tasks,[t]);
 assert.equal(noteGroup(n,s.workspace,new Set([l.id])),l.id);
 assert.equal(noteGroup(n,s.workspace,new Set()),undefined);
 assert.equal(noteGroup({...n,targets:[]},s.workspace,new Set()),'@basket');
 assert.throws(()=>validateNotes([{...n,targets:['missing']}],s.workspace));
 assert.throws(()=>validateNotes([{...n,id:t.id}],s.workspace));
});
test('removing case targets detaches notes, deleting note removes only note graph records',()=>{
 const s=emptySnapshot(),l=createLoaf('Case'),t={...createTask('Lead'),loafId:l.id};s.workspace.loaves=[l];s.workspace.tasks=[t];
 const n={...createNote([t.id,l.id],true),title:'Evidence',body:'Keep this'};s.notes=[n];s.all[n.id]={x:3,y:4};s.links=[[n.id,t.id].sort() as [string,string]];
 const removed=removeSlice(s,t.id);assert.deepEqual(removed.notes?.[0].targets,[l.id]);assert.equal(removed.notes?.[0].body,n.body);
 const dissolved=dissolveLoaf(removed,l.id);assert.deepEqual(dissolved.notes?.[0].targets,[]);validateSnapshot(dissolved);
 const noNote=removeNote(s,n.id);assert.equal(noNote.notes?.length,0);assert.deepEqual(noNote.workspace,s.workspace);assert.equal(noNote.all[n.id],undefined);assert.equal(noNote.links.length,0);
});
test('markdown text formatting and external reference parsing never emits raw HTML',()=>{
 const lines=noteLines('# Heading\n- **bold** and *italic*\n[site](https://example.org)\n[bad](javascript:alert(1))\n<img src=x onerror=alert(1)>');
 assert.equal(lines[0].kind,'heading');assert.equal(lines[1].kind,'bullet');
 assert.equal(lines[1].tokens[0].kind,'bold');assert.equal(lines[2].tokens[0].url,'https://example.org');
 assert.equal(lines[3].tokens[0].kind,'text');assert.equal(lines[4].tokens[0].kind,'text');
});
