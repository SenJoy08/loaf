import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTask,toggleRecurringTask,type Task} from '../src/lib/tasks.ts';
import {emptyProgression,progressionStats,rewardBudget,rewardCompletion,validateProgression,projectedReward,validateRewardFields} from '../src/lib/progression.ts';
import {emptySnapshot,browserRepository} from '../src/lib/repository.ts';

const day='2026-12-22',tomorrow='2026-12-23';
test('XP follows effort, difficulty and explicit override with safe defaults',()=>{
 const t=createTask('Work',null,60);
 assert.equal(rewardBudget(t),60);assert.equal(rewardBudget({...t,difficulty:10}),90);
 assert.equal(rewardBudget({...t,difficulty:1}),36);assert.equal(rewardBudget(createTask('Unset')),25);
 assert.equal(rewardBudget({...t,xpOverride:0}),0);
 assert.throws(()=>validateRewardFields({...t,difficulty:11}));
 assert.throws(()=>validateRewardFields({...t,xpOverride:2161}));
});
test('parent and Crumbs share one frozen pool; reopening restores only the original award day',()=>{
 const root=createTask('Root',null,60);
 const crumb={...createTask('Crumb',null,25),parentId:root.id};
 let tasks:Task[]=[root,crumb],p=emptyProgression();
 const toggle=(id:string,date:string)=>{p=rewardCompletion(p,tasks,id,date);tasks=toggleRecurringTask(tasks,[],id,date);validateProgression(p,tasks);};
 assert.equal(projectedReward(p,tasks,crumb),30);
 toggle(crumb.id,day);assert.equal(progressionStats(p,day).totalXp,30);
 tasks=tasks.map(t=>t.id===root.id?{...t,minutes:120}:t);
 const late={...createTask('Late'),parentId:root.id};tasks.push(late);
 assert.equal(projectedReward(p,tasks,late),0);
 toggle(root.id,day);assert.equal(progressionStats(p,day).totalXp,60);
 toggle(late.id,day);assert.equal(progressionStats(p,day).totalXp,60);
 toggle(root.id,tomorrow);assert.equal(progressionStats(p,tomorrow).totalXp,30);
 toggle(root.id,tomorrow);assert.equal(progressionStats(p,tomorrow).totalXp,60);
 assert.equal(progressionStats(p,tomorrow).todayXp,0);
 assert.equal(p.events.length,4);
 assert.throws(()=>validateProgression({...p,events:[...p.events,p.events[0]]}));
});
test('recurring occurrences earn independently; streaks and levels derive from active awards',()=>{
 let tasks:Task[]=[{...createTask('Daily',day,60),repeat:'daily',difficulty:5}];
 let p=emptyProgression();
 const id=tasks[0].id;p=rewardCompletion(p,tasks,id,day);tasks=toggleRecurringTask(tasks,[],id,day);
 const next=tasks[0];assert.notEqual(next.id,id);assert.equal(next.difficulty,5);
 p=rewardCompletion(p,tasks,next.id,tomorrow);tasks=toggleRecurringTask(tasks,[],next.id,tomorrow);
 validateProgression(p,tasks);
 assert.deepEqual(progressionStats(p,tomorrow),{totalXp:120,level:2,rank:'Rookie',levelXp:20,todayXp:60,current:2,longest:2});
 assert.equal(progressionStats(p,'2026-12-25').current,0);
 assert.equal(progressionStats(p,'2026-12-25').longest,2);
});
test('browser repository preserves XP awards across reload and protects append-only history',async()=>{
 const t=createTask('Persist',null,15),p=rewardCompletion(emptyProgression(),[t],t.id,day);
 const map=new Map<string,string>(),store={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}};
 const repo=browserRepository(store,()=>'');const old=await repo.load();
 const next={...emptySnapshot(),workspace:{...old.snapshot.workspace,tasks:[{...t,completed:true}]},progression:p};
 const rev=await repo.save(old.revision,next);assert.deepEqual((await browserRepository(store,()=>'').load()).snapshot.progression,p);
 await assert.rejects(repo.save(rev,{...next,progression:emptyProgression()}),/append-only/);
});
