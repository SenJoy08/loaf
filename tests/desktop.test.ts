import {test} from 'node:test';
import assert from 'node:assert/strict';
import {remindersFor,minuteLabel,toMinute} from '../src/lib/desktop.ts';
import {emptySnapshot} from '../src/lib/repository.ts';
import {createTask} from '../src/lib/tasks.ts';
import {localMinute} from '../src/lib/calendar.ts';
import {startFocus,controlFocus} from '../src/lib/focus.ts';
const date='2026-12-24', now=localMinute(date,'10:00')*60000;
test('timed deadlines, date-only and undated work produce distinct reminder candidates',()=>{
 const s=emptySnapshot(),a=createTask('Report',date,30,'11:00'),b=createTask('Read',date,25),c=createTask('Unscheduled'),d=createTask('Done',date);d.completed=true;s.workspace.tasks=[a,b,c,d];
 const r=remindersFor(s,null,now);
 assert.ok(r.some(x=>x.id.startsWith('deadline-soon:'+a.id)&&x.at===localMinute(date,'10:30')*60000));
 assert.ok(r.some(x=>x.id.startsWith('deadline-day:'+b.id)));
 assert.ok(!r.some(x=>x.id.includes(c.id)||x.id.includes(d.id)));
});
test('approved sessions are eligible only for open unblocked work and move changes identity',()=>{
 const s=emptySnapshot(),a=createTask('Study'),b=createTask('Dependent');s.workspace.tasks=[a,b];s.dependencies=[[a.id,b.id]];
 const session={id:'approved',taskId:a.id,start:now/60000+20,end:now/60000+50,day:date,locked:false};
 s.calendar={version:1,availability:{start:'09:00',end:'17:00',dailyLimit:120,breakMinutes:0,restDays:[]},commitments:[],sessions:[session,{...session,id:'blocked',taskId:b.id}]};
 const r=remindersFor(s,null,now);assert.equal(r.length,2);assert.ok(r.every(x=>x.id.includes('approved')));
 s.calendar.sessions[0].start+=20;assert.ok(remindersFor(s,null,now).every(x=>!r.some(y=>y.id===x.id)));
});
test('focus expiry is timestamp-based; pause cancels its candidate and stopwatch has none',()=>{
 const s=emptySnapshot(),t=startFocus({taskId:null,mode:'countdown',workMinutes:25,breakMinutes:5,longBreakMinutes:15},now);
 assert.equal(remindersFor(s,t,now)[0].at,now+25*60000);
 const paused=controlFocus(t,'pause',now+5*60000);assert.equal(remindersFor(s,paused,now).length,0);
 const resumed=controlFocus(paused,'resume',now+15*60000);assert.equal(remindersFor(s,resumed,now)[0].at,now+35*60000);
 assert.equal(remindersFor(s,{...t,mode:'stopwatch'},now).length,0);
});
test('quiet hour conversion supports midnight',()=>{assert.equal(minuteLabel(0),'00:00');assert.equal(toMinute('22:00'),1320);});
