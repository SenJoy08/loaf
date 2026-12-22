import {browserRepository} from '../src/lib/repository.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarProposal,addDays,localMinute,deadlineMinute,approveCalendar,reconcileCalendar,validateCalendar,moveCalendarSession,calendarIssues} from '../src/lib/calendar.ts';
import {type Task} from '../src/lib/tasks.ts';
const t=(id:string,extra:Partial<Task>={}):Task=>({id,title:id,createdAt:'2026-12-22T00:00:00Z',due:null,minutes:30,completed:false,...extra});
const availability={start:'09:00',end:'17:00',dailyLimit:120,breakMinutes:10,restDays:[]};
const now=new Date('2026-12-22T08:00:00');
test('local deadline date is end of day, timed deadline stays distinct',()=>{
 assert.equal(deadlineMinute(t('a',{due:'2026-12-22'})),localMinute('2026-12-23','00:00'));
 assert.equal(deadlineMinute(t('a',{due:'2026-12-22',dueTime:'13:00'})),localMinute('2026-12-22','13:00'));
 assert.equal(addDays('2026-12-31',1),'2027-01-01');
 assert.equal(deadlineMinute(t('a')),undefined);
});
test('calendar preview respects user availability, rest day and commitments',()=>{
 const result=calendarProposal([t('a')],[],{...availability,restDays:[now.getDay()]},[{id:'f',title:'Class',day:'2026-12-23',start:'09:00',end:'10:00',kind:'fixed'}],now);
 assert.equal(result.sessions[0].start,localMinute('2026-12-23','10:00'));
 assert.throws(()=>calendarProposal([t('a')],[],{...availability,start:''},[],now),/working hours/);
});
test('Crumbs book their own effort; parent stays verification and downstream waits',()=>{
 const tasks=[t('p',{minutes:90,due:'2026-12-22',dueTime:'11:00'}),t('crumb',{parentId:'p',minutes:30}),t('next')];
 const result=calendarProposal(tasks,[['p','next']],availability,[],now);
 assert.deepEqual(result.sessions.map(s=>[s.taskId,s.end-s.start]),[['crumb',30]]);
 assert.deepEqual(result.unscheduled.map(x=>[x.taskId,x.reason]),[['p','verification'],['next','prerequisite']]);
});
test('split defaults on and no input task or deadline is changed',()=>{
 const tasks=[t('a',{minutes:85})],before=JSON.stringify(tasks);
 const result=calendarProposal(tasks,[],{...availability,start:'09:00',end:'10:00'},[],now);
 assert.deepEqual(result.sessions.map(s=>s.end-s.start),[60,25]);
 assert.equal(JSON.stringify(tasks),before);
});

test('locked sessions are preserved, count against workload, and reduce task effort',()=>{
 const tasks=[t('a',{minutes:90}),t('b',{minutes:30})];
 const lock={id:'locked-a',taskId:'a',day:'2026-12-22',start:localMinute('2026-12-22','09:00'),end:localMinute('2026-12-22','10:00'),locked:true};
 const result=calendarProposal(tasks,[],availability,[],now,7,[lock]);
 assert.deepEqual(result.sessions.map(s=>[s.taskId,s.day,s.end-s.start]),[['a','2026-12-22',30],['b','2026-12-22',30]]);
 assert.equal(result.sessions[0].start,lock.end+10);
 const approved=approveCalendar(availability,[],result,[lock],tasks,now);
 assert.deepEqual(approved.sessions[0],lock);
 assert.equal(approved.sessions.reduce((n,s)=>n+s.end-s.start,0),120);
 assert.throws(()=>calendarProposal(tasks,[],{...availability,dailyLimit:30},[],now,7,[lock]),/daily limit/);
 assert.throws(()=>calendarProposal(tasks,[],availability,[{id:'f',title:'Class',day:lock.day,start:'09:30',end:'10:30',kind:'fixed'}],now,7,[lock]),/conflicts/);
});
test('missed locked session stays but does not count toward unfinished effort',()=>{
 const tasks=[t('a',{minutes:60})];
 const lock={id:'old',taskId:'a',day:'2026-12-21',start:localMinute('2026-12-21','09:00'),end:localMinute('2026-12-21','10:00'),locked:true};
 const result=calendarProposal(tasks,[],availability,[],now,7,[lock]);
 assert.equal(result.sessions.reduce((n,s)=>n+s.end-s.start,0),60);
 const approved=approveCalendar(availability,[],result,[lock],tasks,now);
 assert.deepEqual(approved.sessions[0],lock);
 assert.equal(reconcileCalendar(approved,[{...tasks[0],completed:true}]).sessions.length,0);
});
test('approved calendar survives browser restart and undo restores only prior calendar',async()=>{
 const tasks=[t('a')],storeData=new Map<string,string>();
 const repo=browserRepository({getItem:k=>storeData.get(k)??null,setItem:(k,v)=>{storeData.set(k,v)}},()=>'');
 const initial=await repo.load(),workspace={...initial.snapshot.workspace,tasks};
 const calendar=approveCalendar(availability,[],calendarProposal(tasks,[],availability,[],now),[],tasks,now);
 await repo.save(initial.revision,{...initial.snapshot,workspace,calendar});
 const saved=await repo.load();assert.deepEqual(saved.snapshot.calendar,calendar);assert.deepEqual(saved.snapshot.workspace.tasks,tasks);
 assert.throws(()=>validateCalendar({...calendar,sessions:[...calendar.sessions,{...calendar.sessions[0],id:'collision'}]},tasks),/overlapping/);
 await repo.save(saved.revision,{...saved.snapshot,calendar:undefined});
 assert.equal((await repo.load()).snapshot.calendar,undefined);
});

test('manual moves preserve identity and reject conflicts, lock, workload and dependency violations',()=>{
 const tasks=[t('a'),t('b',{due:'2026-12-22',dueTime:'16:00'})],deps=[['a','b']] as const;
 const commitments=[{id:'f',title:'Class',day:'2026-12-22',start:'12:00',end:'13:00',kind:'fixed' as const}];
 const c=approveCalendar(availability,commitments,calendarProposal(tasks,[...deps],availability,commitments,now),[],tasks,now);
 const a=c.sessions.find(s=>s.taskId==='a')!,b=c.sessions.find(s=>s.taskId==='b')!,original=JSON.stringify(c);
 const moved=moveCalendarSession(c,b.id,b.day,'14:00',tasks,[...deps],now);
 assert.equal(moved.sessions.find(s=>s.id===b.id)?.start,localMinute(b.day,'14:00'));
 assert.equal(JSON.stringify(c),original);
 assert.throws(()=>moveCalendarSession(c,b.id,b.day,'12:00',tasks,[...deps],now),/commitment/);
 assert.throws(()=>moveCalendarSession(c,b.id,b.day,'16:00',tasks,[...deps],now),/deadline/);
 assert.throws(()=>moveCalendarSession(c,a.id,a.day,'14:00',tasks,[...deps],now),/prerequisite/);
 assert.throws(()=>moveCalendarSession({...c,sessions:c.sessions.map(s=>s.id===b.id?{...s,locked:true}:s)},b.id,b.day,'14:00',tasks,[...deps],now),/Unlock/);
});
test('deadline edits surface conflicts without silently changing an approved block',()=>{
 const tasks=[t('a')],c=approveCalendar(availability,[],calendarProposal(tasks,[],availability,[],now),[],tasks,now),original=JSON.stringify(c);
 assert.equal(calendarIssues(c,[t('a',{due:'2026-12-22',dueTime:'08:30'})],[],now)[0].taskId,'a');
 assert.equal(JSON.stringify(c),original);
});
