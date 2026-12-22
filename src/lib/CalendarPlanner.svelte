<script lang="ts">
 import {tick} from 'svelte';
 import DateTimePicker from './DateTimePicker.svelte';
 import {calendarProposal,approveCalendar,moveCalendarSession,calendarIssues,addDays,labelMinute,localMinute,type Commitment,type Availability,type CalendarState,type SavedSession} from './calendar';
 import {type Task,type Dependency,localDay} from './tasks';
 import type {Plan} from './scheduler';
 let {tasks,dependencies,onSelect,saved,blocked,onSave}:{tasks:Task[];dependencies:Dependency[];onSelect:(id:string)=>void;saved?:CalendarState;blocked:boolean;onSave:(c:CalendarState|undefined)=>Promise<boolean>}=$props();
 let start=$state(''),end=$state(''),dailyLimit=$state<number|undefined>(),breakMinutes=$state<number|undefined>(10),restDays=$state<number[]>([]);
 let commitments=$state<Commitment[]>([]),commitTitle=$state(''),commitDay=$state(localDay()),commitStart=$state(''),commitEnd=$state(''),commitKind=$state<'fixed'|'protected'>('fixed');
 let proposal=$state<Plan|null>(null),proposalDay=$state(''),error=$state(''),commitError=$state(''),plannedSignature=$state('');
 let settingsExpanded=$state(true);
 let lastSaved=$state(""), undo=$state<{before:CalendarState|undefined;after:string;tasks:string}|null>(null), message=$state("");
 $effect(()=>{
  const serialized=JSON.stringify(saved??null);
  if(lastSaved===serialized)return;
  lastSaved=serialized;settingsExpanded=!saved;
  const a=saved?.availability;
  start=a?.start??'';end=a?.end??'';dailyLimit=a?.dailyLimit;breakMinutes=a?.breakMinutes??10;restDays=[...(a?.restDays??[])];commitments=JSON.parse(JSON.stringify(saved?.commitments??[]));proposal=null;
 });
 let locked=$derived(saved?.sessions.filter(s=>s.locked)??[]);
 let settingsDirty=$derived(Boolean(saved&&JSON.stringify({start,end,dailyLimit,breakMinutes,restDays,commitments})!==JSON.stringify({start:saved.availability.start,end:saved.availability.end,dailyLimit:saved.availability.dailyLimit,breakMinutes:saved.availability.breakMinutes,restDays:saved.availability.restDays,commitments:saved.commitments})));
 let taskSignature=$derived(JSON.stringify({tasks,dependencies}));
 let undoAllowed=$derived(undo!==null&&undo.after===JSON.stringify(saved??null)&&undo.tasks===taskSignature);
 let clock=$state(Date.now()); let currentDay=$derived(localDay(new Date(clock)));
 $effect(()=>{const timer=setInterval(()=>clock=Date.now(),60000);return ()=>clearInterval(timer);});
 let missed=$derived(saved?.sessions.filter(s=>s.end<=clock/60000&&!s.locked).length??0);
 let conflicts=$derived(saved?calendarIssues(saved,tasks,dependencies,new Date(clock)):[]);
 let missedLocks=$derived(locked.filter(s=>s.day<currentDay));
 let unplanned=$derived(tasks.filter(t=>!t.completed&&!tasks.some(c=>c.parentId===t.id)&&((saved?.sessions??[]).filter(s=>s.taskId===t.id&&s.end>clock/60000).reduce((n,s)=>n+s.end-s.start,0)<(t.minutes??25))));
 const weekday=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
 let signature=$derived(JSON.stringify({tasks,dependencies,start,end,dailyLimit,breakMinutes,restDays,commitments,locked}));
 let fresh=$derived(proposal!==null&&plannedSignature===signature);
 let replaced=$derived(saved?.sessions.filter(s=>!s.locked&&!proposal?.sessions.some(n=>n.taskId===s.taskId&&n.start===s.start&&n.end===s.end)).length??0);
 let visibleSessions=$derived(fresh?[...locked,...(proposal?.sessions??[]).map(s=>({...s,id:"preview-"+s.taskId+"-"+s.start,locked:false}))]:saved?.sessions??[]);
 let visibleCommitments=$derived(fresh?commitments:saved?.commitments??[]);


 let week=$derived(Array.from({length:7},(_,i)=>addDays(fresh?proposalDay:currentDay,i)));
 const reasons={ 'deadline-passed':'Deadline has passed; review the deadline.', 'deadline-capacity':'Not enough time before the deadline.', 'no-capacity':'Not enough available time in this week.', prerequisite:'Prerequisite needs attention or verification.', verification:'Parent Slice: verify completion manually after its Crumbs.'};
 let timelineScroll=$state<HTMLDivElement>(),agendaScroll=$state<HTMLDivElement>();
 let timeline=$state(false);
 type Drag={id:number;session:SavedSession;source:'grid'|'agenda';x:number;y:number;grab:number;active:boolean;day?:string;minute?:number};
 let drag=$state<Drag|null>(null),menu=$state<{session:SavedSession;x:number;y:number}|null>(null);
 let pointerX=$state(0),pointerY=$state(0),suppressClick=0;
 function flexible(s?:SavedSession){return Boolean(s&&!s.locked&&!fresh&&!blocked);}
 function beginDrag(e:PointerEvent,s:SavedSession|undefined,source:'grid'|'agenda'){
  if(e.button!==0||!s||!flexible(s))return;
  const el=e.currentTarget as HTMLElement;
  drag={id:e.pointerId,session:s,source,x:e.clientX,y:e.clientY,grab:e.clientY-el.getBoundingClientRect().top,active:false};
  el.setPointerCapture(e.pointerId);
 }
 function trackDrag(e:PointerEvent){
  if(!drag||e.pointerId!==drag.id)return;
  pointerX=e.clientX;pointerY=e.clientY;
  if(!drag.active&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
  drag.active=true;menu=null;updateDrop(e.clientX,e.clientY);
 }
 function updateDrop(x:number,y:number){
  if(!drag?.active)return;
  const target=document.elementFromPoint(x,y)?.closest<HTMLElement>(drag.source==='grid'?'.time-track':'.calendar-day');
  drag.day=target?.dataset.day;drag.minute=undefined;
  if(target&&drag.day){
   const rect=target.getBoundingClientRect();
   drag.minute=drag.source==='grid'?Math.max(0,Math.min(1425,Math.round((y-rect.top-drag.grab)/rect.height*1440/15)*15)):wallMinute(drag.session.start);
  }
 }
 $effect(()=>{
  if(!drag?.active)return;
  const timer=setInterval(()=>{
   const scroller=drag?.source==='grid'?timelineScroll:agendaScroll;
   if(!scroller)return;
   const r=scroller.getBoundingClientRect(),x=pointerX,y=pointerY;
   if(x<r.left||x>r.right||y<r.top||y>r.bottom)return;
   const left=x<r.left+35?-16:x>r.right-35?16:0;
   const top=drag?.source==='grid'?(y<r.top+50?-16:y>r.bottom-40?16:0):0;
   if(left||top){scroller.scrollBy(left,top);updateDrop(x,y);}
  },40);
  return ()=>clearInterval(timer);
 });
 function finishDrag(e:PointerEvent){
  if(!drag||e.pointerId!==drag.id)return;
  trackDrag(e);const d=drag;drag=null;
  if(!d.active)return;
  suppressClick=Date.now()+350;
  if(d.day&&d.minute!==undefined&&(d.day!==d.session.day||d.minute!==wallMinute(d.session.start)))void move(d.session.id,d.day,clockText(d.minute));
 }
 function cancelDrag(){drag=null;}
 function sessionClick(s:SavedSession){if(Date.now()>suppressClick)onSelect(s.taskId);}
 function openMenu(e:MouseEvent,s:SavedSession){e.preventDefault();menu={session:s,x:Math.max(4,Math.min(e.clientX,innerWidth-205)),y:Math.max(4,Math.min(e.clientY,innerHeight-155))};}
 function menuKey(e:KeyboardEvent,s:SavedSession){if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();const r=(e.currentTarget as HTMLElement).getBoundingClientRect();menu={session:s,x:Math.max(4,Math.min(r.left,innerWidth-205)),y:Math.max(4,Math.min(r.bottom,innerHeight-155))};}}
 function outsideMenu(e:PointerEvent){if(menu&&!(e.target as HTMLElement).closest('.session-menu'))menu=null;}
 async function locateSession(s:SavedSession){menu=null;await showTimeline();if(timelineScroll)timelineScroll.scrollTop=Math.max(0,wallMinute(s.start)/60*64-120);}
 let timelineDays=$derived(week.map(date=>({date,items:[...visibleCommitments.filter(c=>c.day===date).map(c=>({id:c.id,title:c.title,start:localMinute(c.day,c.start),end:localMinute(c.day,c.end),session:undefined,kind:c.kind})),...visibleSessions.filter(s=>s.day===date).map(s=>({id:s.id,title:tasks.find(t=>t.id===s.taskId)?.title??'Slice',start:s.start,end:s.end,session:s,kind:'work'}))]})));
 async function showTimeline(){timeline=true;await tick();const hour=Number((saved?.availability.start||start||"00:00").slice(0,2));if(timelineScroll)timelineScroll.scrollTop=Math.max(0,hour-1)*64;}
 function wallMinute(epoch:number){const d=new Date(epoch*60000);return d.getHours()*60+d.getMinutes();}
 function clockText(minute:number){return String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');}
 async function move(id:string,date:string,time:string){
  if(!saved||blocked||fresh)return;
  if(settingsDirty){error="Approve or discard your availability and commitment draft before moving a session.";return;}
  try{
   const next=moveCalendarSession(saved,id,date,time,tasks,dependencies);
   if(await onSave(next)){message='Session moved and saved.';undo=null;error='';}
  }catch(e){error=e instanceof Error?e.message:String(e);}
 }
 function preview(){
  try{
   if(dailyLimit===undefined||breakMinutes===undefined)throw new Error('Enter your daily workload and break length.');
   const availability:Availability={start,end,dailyLimit,breakMinutes,restDays:[...restDays]};
   const now=new Date();
   proposal=calendarProposal(tasks,dependencies,availability,commitments,now,7,locked);
   proposalDay=localDay(now);plannedSignature=signature;menu=null;error='';
  }catch(e){proposal=null;error=String(e instanceof Error?e.message:e);}
 }
 async function approve(){
  if(!proposal||!fresh||blocked||dailyLimit===undefined||breakMinutes===undefined)return;
  try{
   const next=approveCalendar({start,end,dailyLimit,breakMinutes,restDays:[...restDays]},commitments,proposal,locked,tasks);
   const before=saved?JSON.parse(JSON.stringify(saved)):undefined;
   const fingerprint=taskSignature;
   if(await onSave(next)){undo={before,after:JSON.stringify(next),tasks:fingerprint};proposal=null;message='Plan approved and saved locally.';}
  }catch(e){error=e instanceof Error?e.message:String(e);}
 }
 async function undoPlan(){
  if(!undoAllowed||!undo||blocked)return;
  if(await onSave(undo.before)){undo=null;message='Previous calendar restored.';proposal=null;}
 }
 async function toggleLock(session:SavedSession){
  if(!saved||blocked)return;
  if(settingsDirty){error="Approve or discard your availability and commitment draft before changing a lock.";return;}
  if(!session.locked&&(session.end<=Date.now()/60000||dependencies.some(([a,b])=>b===session.taskId&&!tasks.find(t=>t.id===a)?.completed)||tasks.some(t=>t.parentId===session.taskId))){error='Only a future session for an actionable Slice or Crumb can be locked.';return;}
  const next={...saved,sessions:saved.sessions.map(s=>s.id===session.id?{...s,locked:!s.locked}:s)};
  if(await onSave(next)){undo=null;message=session.locked?'Session unlocked.':'Session locked.';error='';}
 }
 function addCommitment(){
  try{
   if(!commitTitle.trim()||commitTitle.length>200||localMinute(commitDay,commitStart)>=localMinute(commitDay,commitEnd))throw new Error('Enter a title and a valid start/end on the same day.');
   commitments=[...commitments,{id:crypto.randomUUID(),title:commitTitle.trim(),day:commitDay,start:commitStart,end:commitEnd,kind:commitKind}];
   commitTitle='';commitStart='';commitEnd='';commitError='';
  }catch(e){commitError=String(e instanceof Error?e.message:e);}
 }
 function rest(index:number,checked:boolean){restDays=checked?[...restDays,index]:restDays.filter(d=>d!==index);}
</script>
<svelte:window onpointermove={trackDrag} onpointerup={finishDrag} onpointercancel={cancelDrag} onpointerdown={outsideMenu} onkeydown={e=>{if(e.key==='Escape'){menu=null;cancelDrag();}}}/>
<div class="planner">
 <div class="planner-intro"><h1>Calendar</h1><p>Assisted planning · Set your availability, then preview how your open cases fit into the next seven days.</p></div>
 {#if saved}<div class="actions"><button aria-expanded={settingsExpanded} onclick={()=>settingsExpanded=!settingsExpanded}>{settingsExpanded?"Hide planning settings":"Planning settings"}</button><span>{saved.availability.start}–{saved.availability.end} · {saved.availability.dailyLimit} min/day · {saved.commitments.length} commitments</span></div>{/if}
 {#if settingsExpanded||!saved}<div class="settings-grid">
  <section class="sheet">
   <h2>Availability</h2>
   <div class="fields">
    <DateTimePicker kind="time" label="Work starts" bind:value={start}/>
    <DateTimePicker kind="time" label="Work ends" bind:value={end}/>
    <label>Daily work limit (min) <input type="number" min="1" max="1440" placeholder="e.g. 240" bind:value={dailyLimit}/></label>
    <label>Break between sessions (min) <input type="number" min="0" max="120" bind:value={breakMinutes}/></label>
   </div>
   <div class="rest-label">Rest days</div>
   <div class="rest-days">{#each weekday as name,i}<label><input type="checkbox" checked={restDays.includes(i)} onchange={e=>rest(i,e.currentTarget.checked)}/>{name}</label>{/each}</div>
   <p>Tasks can split into sessions of at least 25 minutes. An entire shorter task stays together.</p>
  </section>
  <section class="sheet">
   <h2>Commitments</h2>
   <div class="fields">
    <label class="wide">Title <input bind:value={commitTitle} maxlength="200" placeholder="Class, lunch, appointment…"/></label>
    <DateTimePicker kind="date" label="Date" bind:value={commitDay}/>
    <label>Type <select bind:value={commitKind}><option value="fixed">Fixed event</option><option value="protected">Protected time</option></select></label>
    <DateTimePicker kind="time" label="Starts" bind:value={commitStart}/>
    <DateTimePicker kind="time" label="Ends" bind:value={commitEnd}/>
   </div>
   <button onclick={addCommitment}>Add commitment</button>
   {#if commitError}<p class="problem" role="alert">{commitError}</p>{/if}
   {#each commitments as c (c.id)}
    <div class="commitment"><span><strong>{c.title}</strong><small>{c.day} · {c.start}–{c.end} · {c.kind}</small></span><button aria-label={'Remove '+c.title} onclick={()=>commitments=commitments.filter(x=>x.id!==c.id)}>Remove</button></div>
   {/each}
  </section>
 </div>
 {/if}
 <div class="actions"><button class="primary" onclick={preview} disabled={!start||!end||dailyLimit===undefined}>Preview plan</button>{#if saved}<button disabled={blocked} onclick={preview}>Fix My Day</button>{/if}{#if fresh}<button class="primary" disabled={blocked} onclick={approve}>Approve plan</button>{/if}{#if undoAllowed}<button disabled={blocked} onclick={undoPlan}>Undo plan</button>{/if}{#if settingsDirty}<button onclick={()=>{if(saved){const a=saved.availability;start=a.start;end=a.end;dailyLimit=a.dailyLimit;breakMinutes=a.breakMinutes;restDays=[...a.restDays];commitments=JSON.parse(JSON.stringify(saved.commitments));proposal=null;}}}>Discard settings draft</button>{/if}<span>Approval saves availability, commitments and sessions together.</span></div>
 {#if message}<p role="status">{message}</p>{/if}{#if error}<p class="problem" role="alert">{error}</p>{/if}
 {#if proposal&&!fresh}<p class="problem">Inputs changed. Generate a fresh proposal.</p>{/if}
 {#if (fresh&&proposal)||saved}
  <section class="sheet result">
   <div class="result-header"><h2>{fresh?"Proposed week":"Approved week"}</h2><p>{fresh?"Review before approval":missed?missed+" missed flexible sessions · Fix My Day to recover":"Saved locally"}</p></div>
   {#if fresh&&saved}<p>{locked.length} locked sessions unchanged · {replaced} flexible sessions changed or removed · {proposal?.sessions.length??0} proposed flexible sessions</p>{/if}
   <div class="view-options"><button onclick={()=>timeline=false} aria-pressed={!timeline}>Agenda</button><button onclick={showTimeline} aria-pressed={timeline}>Hourly grid</button></div>
   {#if timeline}
    <div class="timeline-scroll" bind:this={timelineScroll}>
     <div class="timeline">
      <div class="time-axis">{#each Array.from({length:24},(_,i)=>i) as h}<div>{clockText(h*60)}</div>{/each}</div>
      {#each timelineDays as cell}
       <div class="time-column">
        <h3>{new Date(cell.date+'T12:00:00').toLocaleDateString([],{weekday:'short',day:'numeric',month:'short'})}</h3>
        <div class={["time-track",{"drop-target":drag?.active&&drag.day===cell.date}]} data-day={cell.date} role="region" aria-label={'Schedule '+cell.date}>
         {#each cell.items as item (item.id)}
          <button class={["time-block",{reserved:item.kind!=='work',locked:item.session?.locked,flexible:flexible(item.session),dragging:drag?.active&&drag.session.id===item.id}]} data-session-id={item.session?.id} style:top={(wallMinute(item.start)/1440*100)+'%'} style:height={((item.end-item.start)/1440*100)+'%'} onpointerdown={e=>beginDrag(e,item.session,'grid')} oncontextmenu={e=>item.session&&openMenu(e,item.session)} onkeydown={e=>item.session&&menuKey(e,item.session)} onclick={()=>item.session&&sessionClick(item.session)} title={item.title+' · '+labelMinute(item.start)+'-'+labelMinute(item.end)} disabled={item.kind!=='work'}>
           <strong>{item.title}</strong><small>{labelMinute(item.start)} · {item.session?.locked?'Locked':item.kind==='work'?item.end-item.start+'m':item.kind}</small>
          </button>
         {/each}
        </div>
       </div>
      {/each}
     </div>
    </div>
    <p>Drag flexible sessions to a 15-minute slot. Right-click for actions. Fixed and locked blocks stay put.</p>
   {:else}
   <div class="week" bind:this={agendaScroll}>
    {#each week as date}
     <div class={["calendar-day",{"drop-target":drag?.active&&drag.day===date}]} data-day={date}>
      <h3>{new Date(date+'T12:00:00').toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'})}</h3>
      {#each [...visibleCommitments.filter(c=>c.day===date).map(c=>({start:localMinute(c.day,c.start),end:localMinute(c.day,c.end),title:c.title,kind:c.kind,id:c.id,session:undefined})),...visibleSessions.filter(s=>s.day===date).map(s=>({start:s.start,end:s.end,title:tasks.find(t=>t.id===s.taskId)?.title??'Slice',kind:'work',id:s.taskId,session:s}))].sort((a,b)=>a.start-b.start) as item}
       {#if item.kind==='work'&&item.session}<button class={["calendar-block work",{flexible:flexible(item.session),dragging:drag?.active&&drag.session.id===item.session.id}]} data-session-id={item.session.id} onpointerdown={e=>beginDrag(e,item.session,'agenda')} oncontextmenu={e=>item.session&&openMenu(e,item.session)} onkeydown={e=>item.session&&menuKey(e,item.session)} onclick={()=>item.session&&sessionClick(item.session)}><small>{labelMinute(item.start)} - {labelMinute(item.end)}</small><strong>{item.title}</strong><small>{item.end-item.start} min{item.session.locked?" · Locked":""}{item.end<=clock/60000?" · Missed":""}</small></button>
       {:else}<div class="calendar-block reserved"><small>{labelMinute(item.start)} – {labelMinute(item.end)}</small><strong>{item.title}</strong><small>{item.kind}</small></div>{/if}
      {/each}
      {#if !visibleSessions.some(s=>s.day===date)&&!visibleCommitments.some(c=>c.day===date)}<span class="empty">No sessions</span>{/if}
     </div>
    {/each}
   </div>
   {/if}
   {#if !timeline}<p>Drag a flexible session to another day, keeping its time. Use the hourly grid to change its time. Right-click for actions.</p>{/if}
  </section>
  {#if !fresh&&conflicts.length}<section class="sheet"><h2>Schedule conflicts ({conflicts.length})</h2><p>Tasks changed since approval. Fix My Day to review a new plan.</p>{#each conflicts as issue}<div class="commitment"><span><strong>{tasks.find(t=>t.id===issue.taskId)?.title}</strong><small>{issue.reason}</small></span><button onclick={()=>onSelect(issue.taskId)}>Inspect</button></div>{/each}</section>{/if}
  {#if !fresh&&saved&&unplanned.length}<section class="sheet"><h2>Unplanned work ({unplanned.length})</h2><p>Preview or Fix My Day to allocate remaining work and check deadlines.</p>{#each unplanned as task (task.id)}<div class="commitment"><span>{task.title}</span><button onclick={()=>onSelect(task.id)}>Inspect</button></div>{/each}</section>{/if}
  {#if !fresh&&missedLocks.length}<section class="sheet"><h2>Earlier locked sessions</h2>{#each missedLocks as s (s.id)}<div class="commitment"><span>{tasks.find(t=>t.id===s.taskId)?.title} · {s.day} {labelMinute(s.start)}</span><button disabled={blocked} onclick={()=>toggleLock(s)}>Unlock</button></div>{/each}</section>{/if}
  {#if fresh&&proposal&&proposal.unscheduled.length}
   <section class="sheet"><h2>Needs attention ({proposal.unscheduled.length})</h2>
    {#each proposal.unscheduled as item (item.taskId)}<div class="commitment"><span><strong>{tasks.find(t=>t.id===item.taskId)?.title}</strong><small>{reasons[item.reason]}</small></span><button onclick={()=>onSelect(item.taskId)}>Inspect</button></div>{/each}
   </section>
  {/if}
 {/if}
 {#if menu}
  <div class="session-menu" role="group" aria-label="Calendar item actions" style:left={menu.x+'px'} style:top={menu.y+'px'}>
   <button onclick={()=>{if(menu){onSelect(menu.session.taskId);menu=null;}}}>Inspect task</button>
   {#if !fresh}<button disabled={blocked} onclick={()=>{if(menu){const s=menu.session;menu=null;void toggleLock(s);}}}>{menu.session.locked?'Unlock':'Lock'}</button>
    {#if !menu.session.locked&&!timeline}<button onclick={()=>menu&&locateSession(menu.session)}>Move in hourly grid</button>{/if}
   {/if}
  </div>
 {/if}
 {#if drag?.active}<div class="drag-ghost" style:left={pointerX+12+'px'} style:top={pointerY+12+'px'}><strong>{tasks.find(t=>t.id===drag?.session.taskId)?.title}</strong><small>{drag.day&&drag.minute!==undefined?drag.day+' · '+clockText(drag.minute):'Drop on a day'}</small></div>{/if}
</div>
<style>
 .planner{display:grid;gap:16px;padding:24px 0;color:var(--ink)}
 .planner-intro h1{font:700 clamp(31px,3.6vw,45px)/1.08 Georgia,serif;margin:0 0 8px;letter-spacing:-1px}
 p,.actions span,.empty,small{color:var(--muted);font-size:12px;line-height:1.45}
 .planner-intro p{margin:0;font-size:13px}
 .settings-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
 .sheet{border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:16px;box-shadow:var(--shadow);min-width:0}
 h2{font:700 20px Georgia,serif;margin:0 0 12px}
 .fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:12px}
 .fields label{display:grid;gap:5px;font-size:12px;font-weight:650}
 .wide{grid-column:1/-1}
 input,select{min-width:0;box-sizing:border-box;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px;font:inherit}
 .rest-label{font-size:12px;font-weight:650;margin:12px 0 6px}
 .rest-days{display:flex;gap:8px;flex-wrap:wrap}
 .rest-days label{display:flex;align-items:center;gap:3px;font-size:12px}
 button{font:inherit;color:var(--ink);border:1px solid var(--line);background:var(--surface);border-radius:7px;padding:8px 12px;cursor:pointer}
 button:disabled{opacity:.5;cursor:not-allowed}
 .primary{background:var(--accent);color:var(--bg);font-weight:700}
 .actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
 .commitment{display:flex;gap:10px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:10px 0;overflow-wrap:anywhere}
 .commitment span{display:grid;gap:3px}
 .problem{color:var(--red);font-weight:600}
 .result-header{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
 .week{display:grid;grid-template-columns:repeat(7,minmax(116px,1fr));overflow-x:auto;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:8px}
 .calendar-day{min-width:0;min-height:200px;background:var(--bg);padding:8px 6px;display:flex;flex-direction:column;gap:7px}
 h3{font-size:12px;margin:0 0 4px;text-align:center}
 .calendar-block{display:grid;gap:3px;text-align:left;border-radius:6px;border:1px solid var(--line);padding:7px;overflow-wrap:anywhere}
  .view-options{display:flex;gap:6px;margin:0 0 10px}.view-options button[aria-pressed=true]{background:var(--soft);font-weight:700}
 .timeline-scroll{max-height:600px;overflow:auto;border:1px solid var(--line);border-radius:8px}
 .timeline{display:grid;grid-template-columns:48px repeat(7,minmax(118px,1fr));min-width:894px}
 .time-axis{padding-top:30px;color:var(--muted);font-size:10px}.time-axis div{height:64px;box-sizing:border-box;padding:2px 4px}
 .time-column h3{height:30px;box-sizing:border-box;margin:0;padding:8px 0;background:var(--surface);position:sticky;top:0;z-index:2}
 .time-track{position:relative;height:1536px;background:repeating-linear-gradient(to bottom,var(--line) 0 1px,var(--bg) 1px 64px);border-left:1px solid var(--line)}
 .time-block{position:absolute;left:3px;width:calc(100% - 6px);min-height:12px;border-radius:4px;overflow:hidden;padding:2px 4px;text-align:left;background:var(--surface);border-left:3px solid var(--accent);font-size:11px;line-height:1.15;display:flex;flex-direction:column;gap:2px}
 .time-block small{font-size:10px}.time-block.locked{border-left-color:var(--success)}.time-block.reserved{background:var(--soft);border-left-color:var(--muted);opacity:1;cursor:default}

 .flexible{cursor:grab;touch-action:none;user-select:none}.flexible:active{cursor:grabbing}.dragging{opacity:.35}
 .drop-target{outline:2px solid var(--accent);outline-offset:-2px}
 .session-menu,.drag-ghost{position:fixed;z-index:100;background:var(--surface);border:1px solid var(--line);border-radius:9px;padding:6px;box-shadow:var(--shadow);display:grid;gap:3px}
 .session-menu{width:190px}.session-menu button{text-align:left;border:0;background:transparent}.session-menu button:hover{background:var(--soft)}
 .drag-ghost{pointer-events:none;max-width:180px;padding:8px;font-size:12px}

 .calendar-block strong{font-size:12px}
 .work{background:var(--surface);border-left:3px solid var(--accent)}
 .reserved{background:var(--soft);border-left:3px solid var(--muted)}
 .empty{text-align:center;padding:8px}
 @media(max-width:1100px){.settings-grid{grid-template-columns:1fr}}
</style>
