<script lang="ts">
 import {onMount} from 'svelte';
 import {desktopBridge,type IslandState} from './island';
 let projection=$state<IslandState>({theme:'light',card:null,available:false});
 let error=$state(''), connected=$state(false);
 const bridge=desktopBridge();
 async function refresh(){if(!bridge)return;try{projection=await bridge.core.invoke<IslandState>('island_read');connected=true;}catch(e){error=String(e);}}
 onMount(()=>{void refresh();const i=setInterval(refresh,1000);return()=>clearInterval(i);});
 async function act(action:string,id?:string){try{await bridge?.core.invoke('island_action',{action,id:id??null});error='';}catch(e){error=String(e);}}
 function clock(m:number){return new Date(m*60000).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});}
 function timeLabel(start:number,end:number){const d=new Date(start*60000);return `${d.toLocaleDateString([],{month:'short',day:'numeric'})} • ${clock(start)}–${clock(end)}`;}
</script>
<div class={["island",{dark:projection.theme==='dark'}]}>
 <header><button class="grip" aria-label="Drag island" onpointerdown={e=>{if(e.button===0)void act('drag')}}><span>⠿</span> loaf.</button><button class="icon" aria-label="Reset island position" title="Reset position" onclick={()=>act('reset')}>⌖</button><button class="icon" aria-label="Hide island" title="Hide island" onclick={()=>act('hide')}>×</button></header>
 <div class="case"><img src="/assets/characters/crusty-tony/default-256.webp" alt=""/><div class="case-text"><small>{!bridge?'Desktop only':!connected||!projection.available?'Workspace unavailable':projection.card?.label??'All clear'}</small><strong>{projection.card?.title??(projection.available?'No session or case due':'Open Loaf to view casework')}</strong>{#if projection.card?.start!=null&&projection.card.end!=null}<span>{timeLabel(projection.card.start,projection.card.end)}</span>{/if}</div></div>
 <footer><button class="primary" disabled={!bridge} onclick={()=>act(projection.card?'inspect':'open',projection.card?.id)}>{projection.card?'View case':'Open Loaf'}</button><button disabled={!bridge||!projection.available} onclick={()=>act('capture')}>+ Slice</button></footer>
 {#if error}<div role="alert" class="error">{error}</div>{/if}
</div>
<style>
 :global(body:has(.island)){margin:0;overflow:hidden}
 .island{--paper:#fffaef;--ink:#392b21;--muted:#786656;--accent:#8a4827;--line:#d4bfa3;box-sizing:border-box;width:100vw;height:100vh;background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:11px;padding:9px 12px;display:flex;flex-direction:column;gap:7px;font:13px system-ui,sans-serif;overflow:hidden}
 .island.dark{--paper:#2d2722;--ink:#f1e5d2;--muted:#b6a797;--accent:#a26b39;--line:#594638}
 header,footer{display:flex;gap:6px;align-items:center}header{border-bottom:1px solid var(--line);padding-bottom:4px}.grip{flex:1;text-align:left;border:0;cursor:grab;touch-action:none;font:700 18px Georgia,serif;padding:0;background:transparent}.grip span{color:var(--muted);margin-right:6px}.icon{min-width:28px;font-size:17px;padding:1px 5px;background:transparent;border:0}
 button{font:inherit;border:1px solid var(--line);background:transparent;color:var(--ink);border-radius:5px;padding:5px 9px;cursor:pointer}button:disabled{opacity:.5;cursor:default}.primary{color:#fff;background:var(--accent);border-color:var(--accent)}
 .case{display:flex;gap:9px;align-items:center;flex:1;min-height:0}img{width:45px;height:45px;object-fit:contain;border-radius:4px}.case-text{display:flex;flex-direction:column;min-width:0;gap:2px}.case-text small,.case-text span{color:var(--muted);font-size:11px}.case-text strong{font-size:15px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}footer button:first-child{flex:1}.error{position:absolute;bottom:0;left:0;right:0;background:#a54d43;color:white;padding:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
