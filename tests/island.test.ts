import {test} from 'node:test';
import assert from 'node:assert/strict';
import {islandState,islandTime,visibleIslandCards} from '../src/lib/island.ts';
import {emptySnapshot} from '../src/lib/repository.ts';
import {createTask,localDay} from '../src/lib/tasks.ts';
const now=new Date(2026,11,22,10,0).getTime(), minute=now/60000;
test('island chooses current session, then next approved session, skipping completed and blocked work',()=>{
 const s=emptySnapshot();const a=createTask('Active'),b=createTask('Later'),c=createTask('Blocked'),d=createTask('Completed');d.completed=true;
 s.workspace.tasks=[a,b,c,d];s.dependencies=[[b.id,c.id]];
 s.calendar={version:1,availability:{start:'09:00',end:'17:00',dailyLimit:240,breakMinutes:10,restDays:[]},commitments:[],sessions:[{id:'bad',taskId:c.id,start:minute-10,end:minute+20,day:localDay(new Date(now)),locked:false},{id:'done',taskId:d.id,start:minute,end:minute+10,day:localDay(new Date(now)),locked:false},{id:'active',taskId:a.id,start:minute-10,end:minute+10,day:localDay(new Date(now)),locked:false},{id:'later',taskId:b.id,start:minute+30,end:minute+55,day:localDay(new Date(now)),locked:false}]};
 assert.equal(islandState(s,now).card?.title,'Active');assert.equal(islandState(s,now).card?.label,'In session');assert.equal(islandState(s,now).next?.id,b.id);assert.equal(islandState(s,now+20*60000).next,null);
 assert.equal(islandState(s,now+20*60000).card?.title,'Later');assert.equal(islandState(s,now+20*60000).card?.label,'Next session');
 assert.equal(islandState(s,now,false).card,null);
});
test('island falls back to due work without claiming a session; empty is all clear',()=>{
 const s=emptySnapshot();assert.equal(islandState(s,now).card,null);s.workspace.theme='dark';s.workspace.tasks=[createTask('Due now',localDay(new Date(now)))];
 const p=islandState(s,now);assert.equal(p.theme,'dark');assert.equal(p.card?.title,'Due now');assert.equal(p.card?.start,undefined);
});

test('island clock rolls forward into the next session when main window publication is delayed',()=>{
 const s={theme:'dark' as const,available:true,card:{id:'a',title:'A',label:'In session',start:minute-10,end:minute+10},next:{id:'b',title:'B',label:'Next session',start:minute+30,end:minute+55}};
 assert.deepEqual(islandTime(s.card,now),{label:'10m',progress:0.5});
 assert.equal(islandTime(s.next,now).label,'in 30m');
 assert.equal(visibleIslandCards(s,now+10*60000).card?.id,'b');
 assert.equal(visibleIslandCards(s,now+31*60000).card?.label,'In session');
 assert.equal(visibleIslandCards(s,now+55*60000).card,null);
});
