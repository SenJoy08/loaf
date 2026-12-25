<script lang="ts">
 import {onMount} from 'svelte';
 import {focusView,focusClock,focusLabel} from './focus';
 import {desktopBridge,visibleIslandCards,islandTime,type IslandState,type IslandCard} from './island';
 type Mode='idle'|'collapse'|'expand';
 let projection=$state<IslandState>({theme:'light',card:null,next:null,available:false});
 let error=$state(''),connected=$state(false),now=$state(Date.now());
 let mode=$state<Mode>('collapse'),desired:Mode='collapse',changing=false;
 let hoverTimer:ReturnType<typeof setTimeout>|undefined;
 let pointerStart:{x:number;y:number}|null=null;
 let region:HTMLDivElement;
 const bridge=desktopBridge();
 const shown=$derived(visibleIslandCards(projection,now));
 const card=$derived(shown.card),next=$derived(shown.next);
 const focus=$derived(projection.focus??null);
 const timerView=$derived(focus?focusView(focus.timer,now):null);
 const timing=$derived(islandTime(card,now));
 const compactMode=$derived<Mode>(connected&&projection.available&&!card&&!focus?'idle':'collapse');
 async function act(action:string,id?:string){if(!bridge)return false;try{await bridge.core.invoke('island_action',{action,id:id??null});error='';return true;}catch(e){error=String(e);return false;}}
 async function setMode(target:Mode){
  desired=target;if(changing)return;
  changing=true;try{while(mode!==desired){const requested=desired;if(bridge&&!await act(requested)){desired=mode;break;}mode=requested;}}finally{changing=false;}
 }
 async function refresh(){now=Date.now();if(!bridge)return;try{projection=await bridge.core.invoke<IslandState>('island_read');connected=true;}catch(e){error=String(e);}}
 onMount(()=>{void refresh();const i=setInterval(refresh,1000);return()=>{clearInterval(i);clearTimeout(hoverTimer);};});
 $effect(()=>{const target=compactMode;if(mode!=='expand'&&desired!=='expand'&&!hoverTimer)void setMode(target);});
 function hover(open:boolean){clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>{hoverTimer=undefined;if(!open&&region?.matches(':hover'))return;void setMode(open?'expand':compactMode);},open?220:320);}
 function expandNow(){clearTimeout(hoverTimer);hoverTimer=undefined;void setMode('expand');}
 function pointerDown(e:PointerEvent){if(e.button===0)pointerStart={x:e.clientX,y:e.clientY};}
 function pointerMove(e:PointerEvent){if(pointerStart&&(e.buttons&1)&&Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y)>5){pointerStart=null;clearTimeout(hoverTimer);hoverTimer=undefined;void act('drag');}}
 function clock(m:number){return new Date(m*60000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});}
 function timeLabel(c:IslandCard){if(c.start==null||c.end==null)return c.label;const d=new Date(c.start*60000);const date=d.toDateString()===new Date(now).toDateString()?'':d.toLocaleDateString([],{month:'short',day:'numeric'})+' · ';return `${date}${clock(c.start)}–${clock(c.end)}`;}
 function keyboard(e:KeyboardEvent){if(e.key==='Escape'){clearTimeout(hoverTimer);hoverTimer=undefined;void setMode(compactMode);}}
 async function hide(){clearTimeout(hoverTimer);hoverTimer=undefined;await setMode(compactMode);await act('hide');}
</script>
<svelte:window onkeydown={keyboard}/>
<div bind:this={region} class={["island",{dark:projection.theme==='dark',expanded:mode==='expand',idle:mode==='idle'}]} role="group" aria-label="Loaf desktop island" onpointerenter={()=>hover(true)} onpointerleave={()=>{pointerStart=null;hover(false)}} oncontextmenu={e=>{e.preventDefault();expandNow();}}>
 {#if mode==='expand'}
    {#if focus&&timerView}
   <section class="schedule" aria-label="Active focus timer">
    <div class="heading"><span class="eyebrow">{focusLabel(focus.timer,now).toUpperCase()}{focus.timer.mode==='pomodoro'?' · '+focus.timer.round:''}</span><div class="window-actions"><button class="icon" aria-label="Reset island position" onclick={()=>act('reset')}>↕</button><button class="icon" aria-label="Hide island" onclick={hide}>x</button></div></div>
    <div class="row current"><div class="session"><strong>{focus.title}</strong><span>{focus.timer.mode==='stopwatch'?'Elapsed time':'Focus timer'}</span></div><b class="focus-clock">{focusClock(focus.timer,now)}</b></div>
    {#if timerView.progress!==null}<div class="progress" aria-label="Focus progress"><span style:width={timerView.progress*100+'%'}></span></div>{/if}
    <div class="next"><span class="eyebrow">SCHEDULE</span>{#if card}<div class="session"><strong>{card.title}</strong><span>{timeLabel(card)}</span></div>{:else}<span class="nothing">No approved session</span>{/if}</div>
   </section>
  {:else}
  <section class="schedule" aria-label="Session schedule">
   <div class="heading"><span class="eyebrow">{!bridge||!connected||!projection.available?'WORKSPACE UNAVAILABLE':card?.label==='In session'?'NOW':card?.start!=null?'UPCOMING':'CASEWORK'}</span><div class="window-actions"><button class="icon" aria-label="Reset island position" onclick={()=>act('reset')}>⌖</button><button class="icon" aria-label="Hide island" onclick={hide}>×</button></div></div>
   <div class="row current"><div class="session"><strong>{card?.title??(projection.available?'All clear':'Open Loaf')}</strong><span>{card?timeLabel(card):'No scheduled work or due case'}</span></div>{#if timing.label}<b class="time">{timing.label}</b>{/if}</div>
   {#if timing.progress!==null}<div class="progress" aria-label="Scheduled session progress"><span style:width={timing.progress*100+'%'}></span></div>{/if}
   <div class="next"><span class="eyebrow">NEXT</span>{#if next}<div class="session"><strong>{next.title}</strong><span>{timeLabel(next)}</span></div>{:else}<span class="nothing">No further approved session</span>{/if}</div>
  </section>
  {/if}
 {/if}
 <div class="rail">
  <button class="pill-handle" aria-label={`Loaf island, expand or drag${card?`: ${card.title}`:''}`} aria-expanded={mode==='expand'} onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={()=>pointerStart=null} onpointercancel={()=>pointerStart=null} ondblclick={()=>act(focus?'focus-open':'open')} onclick={expandNow}><span class={["dot",{active:timerView?.status==='running'||!focus&&card?.label==='In session',upcoming:!focus&&card?.start!=null}]}></span><strong>{mode==='expand'?'loaf.':focus?(timerView?.status==='paused'?'Paused · ':timerView?.status==='finished'?'Done · ':'')+focus.title:card?.title??'loaf.'}</strong>{#if mode!=='expand'&&focus}<span class="time">{focusClock(focus.timer,now)}</span>{:else if mode!=='expand'&&timing.label}<span class="time">{timing.label}</span>{/if}</button>
  {#if mode==='expand'}<div class="actions">{#if focus&&timerView}{#if timerView.status!=='finished'}<button class="view" onclick={()=>act(timerView?.status==='running'?'focus-pause':'focus-resume',focus?.timer.id)}>{timerView.status==='running'?'Pause':'Resume'}</button>{/if}<button class="view" onclick={()=>act('focus-open')}>Focus</button>{:else}<button class="view" disabled={!bridge} onclick={()=>act(card?'inspect':'open',card?.id)}>{card?'View case':'Open Loaf'} <span aria-hidden="true">↗</span></button>{/if}<button class="capture" disabled={!bridge||!projection.available} onclick={()=>act('capture')}>+ Slice</button></div>{/if}
 </div>
 {#if error&&mode==='expand'}<div role="alert" class="error">{error}</div>{/if}
</div>
<style>
 :global(html:has(.island)),:global(body:has(.island)){margin:0;overflow:hidden;background:#9e805f!important}
 :global(html:has(.island.dark)),:global(body:has(.island.dark)){background:#92775b!important}
 .island{--paper:#fffaf0;--ink:#382c25;--muted:#79695c;--accent:#8d542d;--line:#d6bfa1;--outline:#9e805f;--green:#657d59;box-sizing:border-box;width:184px;height:36px;max-width:100vw;max-height:100vh;margin:0;background:var(--paper);color:var(--ink);border:0;border-radius:6px;isolation:isolate;clip-path:inset(0 round 6px);display:flex;flex-direction:column;overflow:hidden;font:12px system-ui,sans-serif;position:relative;user-select:none}
 .island.dark{--paper:#302923;--ink:#f2e7d5;--muted:#b6a28b;--accent:#d6a36d;--line:#544438;--outline:#92775b;--green:#9eba8b}
 .island.idle{width:104px}.island.expanded{width:312px;height:150px;border-radius:6px;clip-path:inset(0 round 6px)}
 /* The native window is clipped to the matching rounded shape. The surface
    is fully opaque, with a thicker inset stroke and no translucent perimeter.
    The opaque document backing matches the outline, so any subpixel corner
    mismatch has the same color rather than showing a contrasting sliver. */
 .island::after{content:"";position:absolute;inset:0;box-sizing:border-box;border:3px solid var(--outline);border-radius:inherit;pointer-events:none;z-index:2}
 button{font:inherit;color:var(--ink);cursor:pointer;background:transparent;border:0;min-width:0}button:disabled{opacity:.5;cursor:default}button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
 .rail{height:36px;min-height:36px;display:flex;align-items:center;gap:4px;padding:0 9px}.pill-handle{display:flex;flex:1;align-items:center;gap:7px;min-width:0;height:100%;padding:0;cursor:grab;touch-action:none;text-align:left}.pill-handle:active{cursor:grabbing}.pill-handle strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;font-weight:650;flex:1}.idle .pill-handle strong,.expanded .pill-handle strong{font:700 15px Georgia,serif}.dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--muted)}.dot.upcoming{background:var(--accent)}.dot.active{background:var(--green);box-shadow:0 0 6px var(--green)}.time{font:750 13px ui-monospace,monospace;color:var(--accent);white-space:nowrap;flex:none}
 .schedule{flex:1;min-height:0;padding:7px 12px 4px;display:flex;gap:3px;flex-direction:column}.heading{display:flex;align-items:center;justify-content:space-between;height:16px}.eyebrow{font:700 9px ui-monospace,monospace;letter-spacing:.6px;color:var(--accent);flex:none}.window-actions{display:flex;gap:3px}.icon{font-size:15px;width:23px;height:22px;padding:0;line-height:1;border-radius:5px;color:var(--muted)}.icon:hover,.view:hover{background:var(--line);color:var(--ink)}
 .focus-clock{font:750 22px ui-monospace,monospace;color:var(--accent);white-space:nowrap}.row{display:flex;align-items:center;gap:8px;min-height:27px}.session{display:flex;flex-direction:column;min-width:0;flex:1;gap:1px}.session strong{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.session span,.nothing{font-size:10px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.progress{height:3px;flex:none;background:var(--line);border-radius:8px;overflow:hidden}.progress span{height:100%;display:block;background:var(--green);border-radius:8px}.next{display:flex;align-items:center;gap:10px;border-top:1px solid var(--line);padding-top:4px;min-height:28px}.next .session strong{font-size:11px}.expanded .rail{border-top:1px solid var(--line);padding:0 10px}.actions{display:flex;align-items:center;gap:4px;flex:none}.actions button{border-radius:14px;height:25px;padding:0 8px;font-size:10px;font-weight:650;white-space:nowrap}.capture{background:var(--accent);color:var(--paper)}.dark .capture{color:#211d19}.view{border:1px solid var(--line)}.error{position:absolute;bottom:0;left:0;right:0;background:#a54d43;color:white;padding:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
