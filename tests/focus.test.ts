import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startFocus,focusView,focusClock,controlFocus,readFocus} from '../src/lib/focus.ts';
const base={taskId:null,mode:'countdown' as const,workMinutes:25,breakMinutes:5,longBreakMinutes:15};
const now=1000000;
test('countdown derives from clock, clamps at zero and does not drift with delayed ticks',()=>{
 const t=startFocus(base,now);
 assert.equal(focusClock(t,now),'25:00');
 assert.equal(focusClock(t,now+61_000),'23:59');
 assert.equal(focusView(t,now+1_000_000_000).status,'finished');
 assert.equal(focusClock(t,now+1_000_000_000),'00:00');
 assert.equal(focusView(t,now+1_000_000_000).progress,1);
});
test('pause freezes time; resume excludes paused interval and cannot resume finished timer',()=>{
 const t=startFocus(base,now),paused=controlFocus(t,'pause',now+60_000);
 assert.equal(focusClock(paused,now+900_000),'24:00');
 const resumed=controlFocus(paused,'resume',now+900_000);
 assert.equal(focusClock(resumed,now+960_000),'23:00');
 const ended=controlFocus(resumed,'finish',now+960_000);
 assert.equal(focusView(ended,now+9_000_000).status,'finished');
 assert.deepEqual(controlFocus(ended,'resume',now+9_000_000),ended);
});
test('stopwatch counts elapsed and stays independent from task completion',()=>{
 const t=startFocus({...base,mode:'stopwatch',taskId:'case'},now);
 assert.equal(focusClock(t,now+3_600_000),'1:00:00');
 assert.equal(focusView(t,now+3_600_000).remaining,null);
 assert.equal(controlFocus(t,'finish',now+9000).taskId,'case');
});
test('Pomodoro transitions manually between work and breaks with a long break every fourth round',()=>{
 let t=startFocus({...base,mode:'pomodoro'},now);
 assert.deepEqual(controlFocus(t,'next',now),t);
 let clock=now;
 for(let i=1;i<=4;i++){
  clock+=25*60_000;t=controlFocus(t,'next',clock);
  assert.equal(t.phase,i===4?'longBreak':'break');assert.equal(t.round,i);
  clock+=(i===4?15:5)*60_000;t=controlFocus(t,'next',clock);
  assert.equal(t.phase,'work');assert.equal(t.round,i+1);
 }
});
test('saved timer is validated and restored with wall-clock accounting',()=>{
 const t=startFocus(base,now);assert.deepEqual(readFocus(JSON.stringify(t)),t);
 assert.equal(focusClock(readFocus(JSON.stringify(t))!,now+300_000),'20:00');
 for(const raw of ['{','{}',JSON.stringify({...t,elapsedMs:-1}),JSON.stringify({...t,workMinutes:0})])assert.equal(readFocus(raw),null);
 assert.throws(()=>startFocus({...base,workMinutes:0},now));
});
