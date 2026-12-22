import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planWork,subtractIntervals,type PlanInput} from '../src/lib/scheduler.ts';
const base:PlanInput={now:0,windows:[{day:'2026-12-22',start:0,end:240},{day:'2026-12-23',start:1440,end:1680}],reserved:[],tasks:[],dailyLimit:120,breakMinutes:10,minimumSession:25};
test('subtract overlapping reservations and allow exact boundaries',()=>{
 assert.deepEqual(subtractIntervals({start:0,end:100},[{start:20,end:40},{start:30,end:60},{start:80,end:100}]),[{start:0,end:20},{start:60,end:80}]);
});
test('undated tasks fit today then tomorrow without exceeding workload',()=>{
 const result=planWork({...base,tasks:[{id:'a',minutes:60},{id:'b',minutes:60},{id:'c',minutes:60}]});
 assert.deepEqual(result.sessions.map(s=>[s.taskId,s.start,s.end]),[['a',0,60],['b',70,130],['c',1440,1500]]);
 assert.deepEqual(result.unscheduled,[]);
});
test('fixed, protected and locked reservations stay intact and deadline is hard',()=>{
 const reserved=[{kind:'fixed' as const,start:0,end:60},{kind:'protected' as const,start:90,end:120},{kind:'locked' as const,start:150,end:180}];
 const before=JSON.stringify(reserved);
 const result=planWork({...base,reserved,tasks:[{id:'a',minutes:30,deadline:90},{id:'b',minutes:40,deadline:180}]});
 assert.deepEqual(result.sessions.map(s=>[s.taskId,s.start,s.end]),[['a',60,90]]);
 assert.deepEqual(result.unscheduled,[{taskId:'b',reason:'deadline-capacity'}]);assert.equal(JSON.stringify(reserved),before);
});
test('dependent urgency promotes prerequisites and respects actual planned finish',()=>{
 const tasks=[{id:'a',minutes:30},{id:'b',minutes:30,after:['a'],deadline:100},{id:'c',minutes:30,deadline:110}];
 const result=planWork({...base,tasks});
 assert.deepEqual(result.sessions.map(s=>[s.taskId,s.start]),[['a',0],['b',40],['c',80]]);
 assert.deepEqual(planWork({...base,tasks:[...tasks].reverse()}),result);
});
test('overdue prerequisite is not silently moved and dependent is flagged',()=>{
 const result=planWork({...base,now:10,tasks:[{id:'a',minutes:20,deadline:5},{id:'b',minutes:30,after:['a']}]});
 assert.deepEqual(result.unscheduled,[{taskId:'a',reason:'deadline-passed'},{taskId:'b',reason:'prerequisite'}]);
});
test('split sessions only when permitted, minimum lengths and no partial allocation',()=>{
 const windows=[{day:'2026-12-22',start:0,end:60},{day:'2026-12-22',start:120,end:160}];
 const a=planWork({...base,windows,tasks:[{id:'a',minutes:85,split:true},{id:'b',minutes:30}]});
 assert.deepEqual(a.sessions.map(s=>[s.taskId,s.start,s.end]),[['a',0,60],['a',120,145]]);
 assert.deepEqual(a.unscheduled,[{taskId:'b',reason:'no-capacity'}]);
 const b=planWork({...base,windows,tasks:[{id:'a',minutes:100,deadline:140,split:true},{id:'b',minutes:30}]});
 assert.deepEqual(b.sessions.map(s=>[s.taskId,s.start,s.end]),[['b',0,30]]);
 assert.deepEqual(b.unscheduled,[{taskId:'a',reason:'deadline-capacity'}]);
 const c=planWork({...base,windows,tasks:[{id:'a',minutes:85}]});
 assert.equal(c.sessions.length,0);
});
test('completed dependencies consume no time; now and earliest restrict start',()=>{
 const result=planWork({...base,now:15,tasks:[{id:'a',minutes:20,completed:true},{id:'b',minutes:25,earliest:45,after:['a']}]});
 assert.equal(result.sessions[0].start,45);
});
test('invalid windows, durations and dependency cycles are rejected',()=>{
 assert.throws(()=>planWork({...base,windows:[...base.windows,{day:'2026-12-22',start:100,end:200}]}),/overlapping/);
 assert.throws(()=>planWork({...base,tasks:[{id:'a',minutes:10,after:['b']},{id:'b',minutes:10,after:['a']}]}),/Cyclic/);
 assert.throws(()=>planWork({...base,tasks:[{id:'a',minutes:0}]}),/Invalid/);
});
test('break remains enforced when split sessions surround a short reservation',()=>{
 const result=planWork({...base,windows:[{day:'2026-12-22',start:0,end:100}],reserved:[{kind:'fixed',start:40,end:42}],tasks:[{id:'a',minutes:80,split:true}]});
 assert.deepEqual(result.sessions.map(s=>[s.start,s.end]),[[0,40],[50,90]]);
});
