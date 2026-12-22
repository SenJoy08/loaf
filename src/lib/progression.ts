import {validDate,type Task} from './tasks.ts';

export type RewardPool={rootId:string;budget:number;shares:{taskId:string;xp:number}[]};
export type RewardEvent={id:string;taskId:string;rootId:string;title:string;day:string;occurredAt:string;delta:number};
export type Progression={version:1;pools:RewardPool[];events:RewardEvent[]};
export const emptyProgression=():Progression=>({version:1,pools:[],events:[]});
export function rewardBudget(task:Task):number {
 return task.xpOverride??Math.max(1,Math.round((task.minutes??25)*(5+(task.difficulty??5))/10));
}
export function validateRewardFields(task:Task){
 if(task.difficulty!==undefined&&(!Number.isInteger(task.difficulty)||task.difficulty<1||task.difficulty>10))throw new Error('Difficulty must be between 1 and 10.');
 if(task.xpOverride!==undefined&&(!Number.isInteger(task.xpOverride)||task.xpOverride<0||task.xpOverride>2160||task.parentId))throw new Error('Invalid XP override.');
}
export function validateProgression(p:Progression,tasks:Task[]=[]){
 if(!p||p.version!==1||!Array.isArray(p.pools)||!Array.isArray(p.events))throw new Error('Invalid progression data.');
 const shares=new Map<string,{rootId:string;xp:number}>(),roots=new Set<string>(),eventIds=new Set<string>();
 for(const pool of p.pools){
  if(!pool||typeof pool.rootId!=='string'||!pool.rootId||roots.has(pool.rootId)||!Number.isInteger(pool.budget)||pool.budget<0||pool.budget>2160||!Array.isArray(pool.shares)||!pool.shares.length)throw new Error('Invalid reward pool.');
  roots.add(pool.rootId);let total=0;
  for(const share of pool.shares){
   if(!share||typeof share.taskId!=='string'||!share.taskId||shares.has(share.taskId)||!Number.isInteger(share.xp)||share.xp<0||share.xp>pool.budget)throw new Error('Invalid reward share.');
   shares.set(share.taskId,{rootId:pool.rootId,xp:share.xp});total+=share.xp;
  }
  if(total!==pool.budget||!pool.shares.some(s=>s.taskId===pool.rootId))throw new Error('Reward pool is not balanced.');
 }
 const active=new Set<string>(),firstDays=new Map<string,string>();
 for(const event of p.events){
  const share=shares.get(event?.taskId);
  if(!event||typeof event.id!=='string'||!event.id||eventIds.has(event.id)||!share||share.rootId!==event.rootId||!share.xp||typeof event.title!=='string'||!event.title.trim()||event.title.length>200||typeof event.day!=='string'||!validDate(event.day)||typeof event.occurredAt!=='string'||!Number.isFinite(Date.parse(event.occurredAt)))throw new Error('Invalid XP event.');
  eventIds.add(event.id);
  const initial=firstDays.get(event.taskId);
  if(initial&&initial!==event.day)throw new Error('XP cannot move to a different streak day.');
  if(event.delta===share.xp&&!active.has(event.taskId)){active.add(event.taskId);if(!initial)firstDays.set(event.taskId,event.day);}
  else if(event.delta===-share.xp&&active.has(event.taskId))active.delete(event.taskId);
  else throw new Error('Duplicate or invalid XP award.');
 }
 for(const t of tasks)if(active.has(t.id)&&!t.completed)throw new Error('Open task has active XP.');
}
// Freeze the parent budget and allocation on the first completion within its family.
export function rewardCompletion(p:Progression,tasks:Task[],taskId:string,day:string,occurredAt=new Date().toISOString()):Progression {
 const task=tasks.find(t=>t.id===taskId);
 if(!task)throw new Error('Unknown task.');
 const root=tasks.find(t=>t.id===(task.parentId??task.id))!;
 let pools=p.pools;
 let pool=pools.find(x=>x.rootId===root.id);
 if(!pool&&!task.completed){
  const members=[root,...tasks.filter(t=>t.parentId===root.id).sort((a,b)=>a.id.localeCompare(b.id))];
  const budget=rewardBudget(root),each=Math.floor(budget/members.length),remainder=budget%members.length;
  pool={rootId:root.id,budget,shares:members.map((t,i)=>({taskId:t.id,xp:each+(i<remainder?1:0)}))};
  pools=[...pools,pool];
 }
 const xp=pool?.shares.find(s=>s.taskId===task.id)?.xp??0;
 const history=p.events.filter(e=>e.taskId===task.id);
 const current=history.reduce((sum,e)=>sum+e.delta,0);
 const delta=task.completed?-current:current===0?xp:0;
 if(!delta)return {...p,pools};
 return {...p,pools,events:[...p.events,{id:crypto.randomUUID(),taskId:task.id,rootId:root.id,title:task.title,day:history[0]?.day??day,occurredAt,delta}]};
}
export function projectedReward(p:Progression,tasks:Task[],task:Task):number{
 const root=tasks.find(t=>t.id===(task.parentId??task.id));
 if(!root)return 0;
 const pool=p.pools.find(x=>x.rootId===root.id);
 if(pool)return pool.shares.find(s=>s.taskId===task.id)?.xp??0;
 const members=[root,...tasks.filter(t=>t.parentId===root.id).sort((a,b)=>a.id.localeCompare(b.id))];
 const budget=rewardBudget(root),i=members.findIndex(t=>t.id===task.id);
 return Math.floor(budget/members.length)+(i<budget%members.length?1:0);
}
const dayIndex=(d:string)=>Math.round(Date.parse(d+'T00:00:00Z')/86400000);
export function progressionStats(p:Progression,today:string){
 const totalXp=p.events.reduce((sum,e)=>sum+e.delta,0),level=1+Math.floor(totalXp/100);
 const rank=level>=35?'Commissioner':level>=20?'Chief Inspector':level>=10?'Inspector':level>=5?'Detective':'Rookie';
 const daily=new Map<string,number>();
 for(const e of p.events)daily.set(e.day,(daily.get(e.day)??0)+e.delta);
 const qualifying=[...daily].filter(([d,x])=>x>=15&&d<=today).map(([d])=>dayIndex(d)).sort((a,b)=>a-b);
 let longest=0,run=0,prior=-Infinity;
 for(const day of qualifying){run=day===prior+1?run+1:1;longest=Math.max(longest,run);prior=day;}
 const current=prior>=dayIndex(today)-1?run:0;
 return {totalXp,level,rank,levelXp:totalXp%100,todayXp:daily.get(today)??0,current,longest};
}
