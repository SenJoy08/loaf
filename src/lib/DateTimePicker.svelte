<script lang="ts">
 import {tick} from 'svelte';
 import {localDay,validDate,validTime} from './tasks';
 let {kind,label,value=$bindable(''),clearable=true}:{kind:'date'|'time';label:string;value?:string;clearable?:boolean}=$props();
 let open=$state(false),root=$state<HTMLDivElement>(),trigger=$state<HTMLButtonElement>();
 let month=$state(new Date(new Date().getFullYear(),new Date().getMonth(),1));
 let hour=$state(10),minute=$state(0),period=$state(0);
 let hours=$state<HTMLDivElement>(),minutes=$state<HTMLDivElement>(),periods=$state<HTMLDivElement>();
 let ready=$state(false),above=$state(false),offset=$state(0);
 const weekdays=['S','M','T','W','T','F','S'];
 const pad=(n:number)=>String(n).padStart(2,'0');
 function buildDays(date:Date){
  const first=new Date(date.getFullYear(),date.getMonth(),1);
  const count=new Date(date.getFullYear(),date.getMonth()+1,0).getDate();
  const cells:(string|null)[]=Array(first.getDay()).fill(null);
  for(let n=1;n<=count;n++)cells.push(localDay(new Date(date.getFullYear(),date.getMonth(),n,12)));
  while(cells.length%7)cells.push(null);
  return cells;
 }
 let cells=$derived(buildDays(month));
 let timeValue=$derived(pad(hour%12+period*12)+':'+pad(minute));
 const formatted=(v:string)=>kind==='date'?new Date(v+'T12:00:00').toLocaleDateString([], {day:'numeric',month:'short',year:'numeric'}):new Date('2000-01-01T'+v+':00').toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
 async function toggle(){
  if(open){close();return;}
  open=true;ready=false;
  if(trigger&&root){
   const r=root.getBoundingClientRect(),t=trigger.getBoundingClientRect();
   above=innerHeight-t.bottom<310&&t.top>innerHeight-t.bottom;
   offset=Math.min(0,innerWidth-12-r.left-230);
  }
  if(kind==='date'){const d=validDate(value)?new Date(value+'T12:00:00'):new Date();month=new Date(d.getFullYear(),d.getMonth(),1);}
  else{
   const [h,m]=(validTime(value)?value:'10:00').split(':').map(Number);
   hour=h%12||12;minute=m;period=h>=12?1:0;
   await tick();
   scroll(hours,hour-1);scroll(minutes,minute);scroll(periods,period);
   ready=true;
  }
 }
 function close(){open=false;ready=false;trigger?.focus();}
 function choose(v:string){value=v;close();}
 function scroll(el:HTMLDivElement|undefined,index:number){if(el)el.scrollTop=index*40;}
 function pick(part:'hour'|'minute'|'period',index:number){
  if(part==='hour'){hour=index+1;scroll(hours,index);}
  if(part==='minute'){minute=index;scroll(minutes,index);}
  if(part==='period'){period=index;scroll(periods,index);}
 }
 function scrolled(part:'hour'|'minute'|'period',e:Event){
  if(!ready)return;const el=e.currentTarget as HTMLElement,index=Math.max(0,Math.min(part==='hour'?11:part==='minute'?59:1,Math.round(el.scrollTop/40)));
  if(part==='hour')hour=index+1;else if(part==='minute')minute=index;else period=index;
 }
 function wheelKeys(part:'hour'|'minute'|'period',e:KeyboardEvent){
  if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  e.preventDefault();const current=part==='hour'?hour-1:part==='minute'?minute:period,max=part==='hour'?11:part==='minute'?59:1;
  pick(part,e.key==='Home'?0:e.key==='End'?max:Math.max(0,Math.min(max,current+(e.key==='ArrowDown'?1:-1))));
 }
 function outside(e:PointerEvent){if(open&&root&&!root.contains(e.target as Node)){open=false;ready=false;}}
 function escape(e:KeyboardEvent){if(open&&e.key==='Escape'){e.stopPropagation();close();}}
 function moveMonth(delta:number){month=new Date(month.getFullYear(),month.getMonth()+delta,1);}
</script>
<svelte:window onpointerdown={outside} onkeydown={escape}/>
<div class="picker-field" bind:this={root} role="group" aria-label={label}>
 <span class="field-label">{label}</span>
 <!-- Hidden value controls retain form compatibility and allow deterministic test setup without a system picker. -->
 {#if kind==='date'}<input type="date" bind:value hidden aria-hidden="true" tabindex="-1"/>
 {:else}<input type="time" bind:value hidden aria-hidden="true" tabindex="-1"/>{/if}
 <button type="button" class="picker-trigger" bind:this={trigger} aria-label={label+(value?', '+formatted(value):'')} aria-expanded={open} onclick={toggle}>
  <span class="picker-symbol" aria-hidden="true">{kind==='date'?'▦':'◷'}</span><span class={{empty:!value}}>{value?formatted(value):kind==='date'?'Choose date':'Choose time'}</span><span aria-hidden="true">⌄</span>
 </button>
 {#if open}
  <div class="picker-popover" style:left={offset+'px'} style:top={above?'auto':'100%'} style:bottom={above?'100%':'auto'}>
   {#if kind==='date'}
    <div class="calendar-head"><button type="button" aria-label="Previous month" onclick={()=>moveMonth(-1)}>‹</button><strong>{month.toLocaleDateString([], {month:'long',year:'numeric'})}</strong><button type="button" aria-label="Next month" onclick={()=>moveMonth(1)}>›</button></div>
    <div class="calendar-grid weekdays">{#each weekdays as day}<span>{day}</span>{/each}</div>
    <div class="calendar-grid">
     {#each cells as cell}
      {#if cell}<button type="button" class={["day",{selected:value===cell,today:localDay()===cell}]} aria-label={cell} aria-pressed={value===cell} onclick={()=>choose(cell)}>{Number(cell.slice(-2))}</button>{:else}<span></span>{/if}
     {/each}
    </div>
    <div class="picker-actions"><button type="button" onclick={()=>choose(localDay())}>Today</button>{#if clearable}<button type="button" onclick={()=>choose('')}>Clear</button>{/if}<button type="button" onclick={close}>Cancel</button></div>
   {:else}
    <div class="wheel-labels"><span>Hour</span><span>Minute</span><span>AM/PM</span></div>
    <div class="time-wheel">
     <div class="wheel-column" bind:this={hours} onscroll={e=>scrolled('hour',e)} onkeydown={e=>wheelKeys('hour',e)} role="listbox" aria-label="Hour" tabindex="0">
      <div class="wheel-spacer"></div>{#each Array.from({length:12},(_,i)=>i+1) as h}<button type="button" role="option" aria-selected={hour===h} class={{active:hour===h}} onclick={()=>pick('hour',h-1)}>{pad(h)}</button>{/each}<div class="wheel-spacer"></div>
     </div>
     <div class="wheel-column" bind:this={minutes} onscroll={e=>scrolled('minute',e)} onkeydown={e=>wheelKeys('minute',e)} role="listbox" aria-label="Minute" tabindex="0">
      <div class="wheel-spacer"></div>{#each Array.from({length:60},(_,i)=>i) as m}<button type="button" role="option" aria-selected={minute===m} class={{active:minute===m}} onclick={()=>pick('minute',m)}>{pad(m)}</button>{/each}<div class="wheel-spacer"></div>
     </div>
     <div class="wheel-column" bind:this={periods} onscroll={e=>scrolled('period',e)} onkeydown={e=>wheelKeys('period',e)} role="listbox" aria-label="AM/PM" tabindex="0">
      <div class="wheel-spacer"></div>{#each ['AM','PM'] as name,i}<button type="button" role="option" aria-selected={period===i} class={{active:period===i}} onclick={()=>pick('period',i)}>{name}</button>{/each}<div class="wheel-spacer"></div>
     </div>
     <div class="wheel-selection"></div><div class="wheel-fade top"></div><div class="wheel-fade bottom"></div>
    </div>
    <div class="picker-actions"><button type="button" onclick={close}>Cancel</button>{#if clearable}<button type="button" onclick={()=>choose('')}>Clear</button>{/if}<button class="done" type="button" onclick={()=>choose(timeValue)}>Done · {formatted(timeValue)}</button></div>
   {/if}
  </div>
 {/if}
</div>
<style>
 .picker-field{display:grid;gap:5px;min-width:0;align-content:start;position:relative;flex:1;min-width:125px;font-size:12px;font-weight:650}
 .picker-field input[hidden]{display:none!important}
 button{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:7px;cursor:pointer}
 .picker-trigger{display:flex;align-items:center;text-align:left;width:100%;gap:8px;padding:9px;min-height:36px}
 .picker-trigger span:nth-child(2){flex:1}.picker-symbol{font-size:16px;color:var(--accent)}.empty{color:var(--muted)}
 .picker-popover{position:absolute;top:100%;left:0;width:230px;max-width:calc(100vw - 40px);max-height:calc(100vh - 30px);overflow:auto;box-sizing:border-box;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:10px;box-shadow:var(--shadow);min-width:0;z-index:2}
 .calendar-head{display:flex;justify-content:space-between;gap:4px;align-items:center;margin-bottom:8px;text-align:center}
 .calendar-head button{width:28px;height:28px;font-size:18px;flex-shrink:0}
 .calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px;text-align:center}
 .weekdays{margin-bottom:5px;color:var(--muted);font-size:10px}
 .day{padding:0;min-height:25px;aspect-ratio:1;border:1px solid transparent;background:var(--bg);border-radius:6px;font-variant-numeric:tabular-nums}
 .day.today{border-color:var(--accent)}.day.selected,.done{background:var(--accent);color:var(--bg);font-weight:750}
 .picker-actions{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;margin-top:10px}
 .picker-actions button{padding:6px 8px;font-size:11px}
 .wheel-labels{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;color:var(--muted);font-size:10px;margin-bottom:5px}
 .time-wheel{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));height:200px;position:relative;overflow:hidden;border-radius:8px;background:var(--bg)}
 .wheel-column{height:200px;overflow-y:auto;scroll-snap-type:y mandatory;scrollbar-width:none;overscroll-behavior:contain;position:relative;z-index:1;scroll-behavior:auto}
 .wheel-column::-webkit-scrollbar{display:none}.wheel-spacer{height:80px;flex:none}
 .wheel-column button{display:block;width:100%;height:40px;padding:0;border:0;border-radius:0;scroll-snap-align:center;background:transparent;font-size:18px;color:var(--muted);font-variant-numeric:tabular-nums}
 .wheel-column button.active{color:var(--ink);font-weight:800;font-size:20px}
 .wheel-selection{position:absolute;pointer-events:none;inset:80px 3px 80px;border:1px solid var(--line);border-radius:7px;background:var(--soft);z-index:0}
 .wheel-fade{position:absolute;pointer-events:none;left:0;right:0;height:66px;z-index:2}.wheel-fade.top{top:0;background:linear-gradient(var(--bg),transparent)}.wheel-fade.bottom{bottom:0;background:linear-gradient(transparent,var(--bg))}
</style>
