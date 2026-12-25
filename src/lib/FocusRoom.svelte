<script lang="ts">
 import type {Task} from './tasks';
 import {focusClock,focusView,focusLabel,type FocusTimer,type FocusMode,type FocusConfig,type FocusAction} from './focus';
 let {timer,now,eligible,task,taskChoice,onStart,onAction,onReset,onComplete,onCollapse,desktop,blocked,error}:{timer:FocusTimer|null;now:number;eligible:Task[];task:Task|undefined;taskChoice:string;onStart:(c:FocusConfig)=>void;onAction:(action:FocusAction)=>void;onReset:()=>void;onComplete:()=>void;onCollapse:()=>void;desktop:boolean;blocked:boolean;error:string}=$props();
 let mode=$state<FocusMode>('pomodoro'),work=$state(25),rest=$state(5),long=$state(15),choice=$state('');
 $effect(()=>{choice=taskChoice;const selected=eligible.find(t=>t.id===taskChoice);if(selected?.minutes)work=selected.minutes;});
 let view=$derived(timer?focusView(timer,now):null);
 function start(){onStart({mode,taskId:choice||null,workMinutes:work,breakMinutes:rest,longBreakMinutes:long});}
</script>
<section class="focus-space">
 <header><div><h1>Focus room</h1><p>One case at a time.</p></div>{#if desktop&&timer}<button class="subtle" onclick={onCollapse}>Collapse to island</button>{/if}</header>
 {#if !timer}
  <div class="focus-card setup">
   <div class="tabs" aria-label="Timer type">{#each ['pomodoro','countdown','stopwatch'] as kind}<button class={{chosen:mode===kind}} onclick={()=>mode=kind as FocusMode}>{kind==='pomodoro'?'Pomodoro':kind==='countdown'?'Countdown':'Stopwatch'}</button>{/each}</div>
   <label>Case to work on<select aria-label="Focus case" bind:value={choice} onchange={()=>{const t=eligible.find(t=>t.id===choice);if(t?.minutes)work=t.minutes;}}><option value="">Unassigned focus</option>{#each eligible as t}<option value={t.id}>{t.title}</option>{/each}</select></label>
   {#if mode!=='stopwatch'}<div class="lengths"><label>Focus minutes<input type="number" min="1" max="1440" bind:value={work}/></label>{#if mode==='pomodoro'}<label>Short break<input type="number" min="1" max="1440" bind:value={rest}/></label><label>Long break<input type="number" min="1" max="1440" bind:value={long}/></label>{/if}</div>{/if}
   <div class="preview-clock">{mode==='stopwatch'?'00:00':String(work||0).padStart(2,'0')+':00'}</div>
   <button class="main-action" disabled={blocked} onclick={start}>Start focus</button>
  </div>
 {:else if view}
  <div class="focus-card active-timer">
   <span class="state">{focusLabel(timer,now)}{timer.mode==='pomodoro'?' · Round '+timer.round:''}</span>
   <h2>{task?.title??(timer.taskId?'Case removed':'Unassigned focus')}</h2>
   <div class="dial" style:--progress={(view.progress??0)*100+'%'}><div class="dial-core"><div class="clock" aria-label="Focus time">{focusClock(timer,now)}</div><span>{timer.mode==='stopwatch'?'Elapsed':view.status==='finished'?'Session ended': 'Remaining'}</span></div></div>
   <div class="controls">
    {#if view.status==='running'}<button class="main-action" onclick={()=>onAction('pause')}>Pause</button>{:else if view.status==='paused'}<button class="main-action" onclick={()=>onAction('resume')}>Resume</button>{/if}
    {#if view.status!=='finished'}<button class="subtle" onclick={()=>onAction('finish')}>Finish session</button>{:else if timer.mode==='pomodoro'}<button class="main-action" onclick={()=>onAction('next')}>{timer.phase==='work'?'Start '+(timer.round%4===0?'long':'short')+' break':'Start next focus'}</button>{/if}
    {#if view.status==='finished'&&timer.phase==='work'&&task&&!task.completed}<button class="subtle" disabled={blocked||!eligible.some(t=>t.id===task?.id)} onclick={onComplete}>Complete Slice</button>{/if}
    <button class="subtle" onclick={onReset}>{view.status==='finished'?'New timer':'Discard timer'}</button>
   </div>
   {#if view.status==='finished'}<p role="status">Session finished. {task&&!task.completed?'Mark your task complete only when the work is done.':''}</p>{/if}
   {#if task?.completed}<p>Case completed.</p>{/if}
  </div>
 {/if}
 {#if error}<p role="alert" class="problem">{error}</p>{/if}
</section>
<style>
 .focus-space{max-width:820px;margin:0 auto;padding:20px 12px}.focus-space header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:20px}.focus-space h1{font:700 32px Georgia,serif;margin:0}.focus-space p{color:var(--muted);margin:5px 0}.focus-card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:30px;display:grid;gap:18px;box-shadow:var(--shadow)}.tabs,.controls,.lengths{display:flex;gap:9px;flex-wrap:wrap}.tabs button{flex:1}.focus-card label{display:grid;gap:6px;flex:1;min-width:90px;font-size:13px;font-weight:650}.focus-card input,.focus-card select{width:100%;box-sizing:border-box;background:var(--bg);border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:10px;font:inherit}.focus-space button{border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:9px;padding:10px 17px;font:inherit;cursor:pointer}.focus-space button.chosen{border-color:var(--accent);color:var(--accent);font-weight:700}.focus-space button.main-action{background:var(--accent);color:var(--surface);border-color:var(--accent);font-weight:700}.focus-space button:disabled{opacity:.5;cursor:default}.preview-clock,.clock{font:600 clamp(38px,8vw,76px) ui-monospace,monospace;letter-spacing:-4px;text-align:center;font-variant-numeric:tabular-nums}.active-timer{text-align:center;justify-items:center}.state{text-transform:uppercase;font-size:11px;color:var(--accent);letter-spacing:1.4px;font-weight:700}.active-timer h2{font:700 23px Georgia,serif;margin:0}.dial{width:min(270px,70vw);aspect-ratio:1;border-radius:50%;padding:6px;background:conic-gradient(var(--accent) var(--progress),var(--line) var(--progress));display:grid;box-sizing:border-box}.dial-core{background:var(--surface);border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center}.dial-core span{font-size:12px;color:var(--muted)}.controls{justify-content:center}.problem{color:#b65043!important}
</style>
