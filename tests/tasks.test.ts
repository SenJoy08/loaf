import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTask,parseWorkspace,emptyWorkspace,isToday} from '../src/lib/tasks.ts';
test('trim, defaults, independent identities',()=>{const a=createTask('  Physics  ');assert.equal(a.title,'Physics');assert.equal(a.due,null);assert.equal(a.completed,false);assert.notEqual(a.id,createTask('Physics').id)});
test('reject invalid captures',()=>{assert.throws(()=>createTask(' '));assert.throws(()=>createTask('test',null,0));assert.throws(()=>createTask('test','not-date'));});
test('local persistence round trip and corrupt data rejection',()=>{const a=emptyWorkspace();a.tasks=[createTask('test')];assert.deepEqual(parseWorkspace(JSON.stringify(a)),a);assert.throws(()=>parseWorkspace('{"version":1,"tasks":[null]}'));});
test('overdue incomplete slice is surfaced, not completed overdue',()=>{const a=createTask('old','2026-12-01');assert.equal(isToday(a,'2026-12-21'),true);assert.equal(isToday({...a,completed:true},'2026-12-21'),false)});
