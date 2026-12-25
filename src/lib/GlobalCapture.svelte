<script lang="ts">
 import {onMount,tick} from 'svelte';
 import DateTimePicker from './DateTimePicker.svelte';
 import {desktopBridge} from './island';
 import type {CaptureContext,CaptureView,CaptureInput} from './globalCapture';
 const desktop=desktopBridge();
 let context=$state<CaptureContext>({theme:'light',available:false,loaves:[]});
 let mode=$state<'slice'|'batch'>('slice'), title=$state(''),raw=$state(''),due=$state(''),dueTime=$state(''),minutes=$state<number|undefined>(),loafId=$state('');
 let details=$state(false),requestId=$state(''),message=$state(''),failed=$state(false),titleEl=$state<HTMLInputElement>(),rawEl=$state<HTMLTextAreaElement>();
 let refreshing=false;
 async function focusField(){await tick();if(!requestId){if(mode==='slice')titleEl?.focus();else rawEl?.focus();}}
 async function refresh(){
  if(!desktop||refreshing)return;
  refreshing=true;
  try{
   const view=await desktop.core.invoke<CaptureView>('capture_read');context=view.context;
   if(requestId&&view.receipt?.id===requestId){
    const r=view.receipt;message=r.message;
    if(r.status==='saved'){requestId='';failed=false;if(mode==='slice'){title='';due='';dueTime='';minutes=undefined;loafId='';details=false;}else raw='';void focusField();}
    else if(r.status==='error'){requestId='';failed=true;}
   }
  }catch(e){if(!requestId){message=String(e);failed=true;}}
  finally{refreshing=false;}
 }
 onMount(()=>{void refresh();void focusField();const timer=setInterval(refresh,450);return()=>clearInterval(timer);});
 async function hide(){try{await desktop?.core.invoke('capture_hide');}catch(e){message=String(e);failed=true;}}
 function switchMode(next:'slice'|'batch'){if(requestId)return;mode=next;message='';failed=false;void focusField();}
 async function submit(){
  if(!desktop||!context.available||requestId)return;
  const input:CaptureInput=mode==='slice'?{kind:'slice',title,due,dueTime:due?dueTime:'',minutes:minutes??null,loafId}:{kind:'batch',raw};
  requestId=crypto.randomUUID();message='Saving locally...';failed=false;
  try{await desktop.core.invoke('capture_submit',{request:{id:requestId,input}});await refresh();}
  catch(e){requestId='';message=String(e);failed=true;}
 }
 function key(e:KeyboardEvent){if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();void hide();}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void submit();}}
</script>
<svelte:window onfocus={()=>{void refresh();void focusField();}} onkeydown={key}/>
<main class={['capture-window',{dark:context.theme==='dark'}]}>
 <header><div class="brand">loaf.</div><span>FIELD NOTES / QUICK CAPTURE</span></header>
 <nav aria-label="Capture type"><button class={{active:mode==='slice'}} disabled={!!requestId} onclick={()=>switchMode('slice')}>New Slice</button><button class={{active:mode==='batch'}} disabled={!!requestId} onclick={()=>switchMode('batch')}>Brain Dump</button></nav>
 <form onsubmit={e=>{e.preventDefault();void submit();}}>
  {#if mode==='slice'}
   <label for="quick-title">What needs doing?</label>
   <input id="quick-title" bind:this={titleEl} bind:value={title} placeholder="Give this Slice a title" maxlength="200" required disabled={!!requestId}/>
   <button type="button" class="details" onclick={()=>details=!details} disabled={!!requestId}>{details?'− Hide details':'+ Add details'}</button>
   {#if details}
    <div class="fields">
     <label>Loaf<select bind:value={loafId} disabled={!!requestId}><option value="">Bread Basket</option>{#each context.loaves as l}<option value={l.id}>{l.title}</option>{/each}</select></label>
     <label>Minutes<input type="number" min="1" max="1440" bind:value={minutes} placeholder="Optional" disabled={!!requestId}/></label>
     <div><DateTimePicker kind="date" label="Due date" bind:value={due}/></div>
     {#if due}<div><DateTimePicker kind="time" label="Due time" bind:value={dueTime}/></div>{/if}
    </div>
   {/if}
  {:else}
   <label for="quick-dump">One thought per line</label>
   <textarea id="quick-dump" bind:this={rawEl} bind:value={raw} rows="6" maxlength="30000" placeholder={'Review lecture notes 45m @tomorrow\nSubmit lab report @2027-01-02 5pm'} required disabled={!!requestId}></textarea>
   <p>Clear entries become Slices. Uncertain dates, tags and duplicates go to Inbox for review.</p>
  {/if}
  {#if !context.available}<p role="status">Waiting for the local workspace to become available.</p>{/if}
  {#if message}<p role="status" class={{failed}}>{message}</p>{/if}
  <footer><button type="button" onclick={hide}>Hide · Esc</button><button class="primary" type="submit" disabled={!context.available||!!requestId||!(mode==='slice'?title.trim():raw.trim())}>{requestId?'Saving…':mode==='slice'?'Save Slice':'Capture batch'}</button></footer>
 </form>
 <small>Ctrl + Enter to save · Your draft stays here when hidden.</small>
</main>
<style>
 :global(body){margin:0}
 .capture-window{--bg:#f4e9d7;--surface:#fff8eb;--ink:#34281f;--muted:#786956;--line:#c6b39b;--accent:#98613c;--shadow:0 8px 24px #38261930;min-height:100vh;box-sizing:border-box;padding:22px 25px;background:var(--bg);color:var(--ink);font-family:system-ui,sans-serif;font-size:14px}
 .capture-window.dark{--bg:#2b251f;--surface:#383028;--ink:#f4e8d6;--muted:#baa995;--line:#675746;--accent:#d4a675;--shadow:0 8px 24px #0006}
 header{display:flex;align-items:center;gap:16px;border-bottom:1px solid var(--line);padding-bottom:12px;margin-bottom:14px}.brand{font:900 31px Georgia,serif;letter-spacing:-2px}header span{font-size:10px;letter-spacing:1.8px;color:var(--muted);font-weight:700}
 nav{display:flex;gap:8px;margin-bottom:16px}button,input,textarea,select{font:inherit;color:inherit;box-sizing:border-box;border:1px solid var(--line);background:var(--surface);border-radius:7px;padding:9px 12px}button{cursor:pointer}button:disabled{opacity:.55;cursor:default}button.active{border-color:var(--accent);color:var(--accent);font-weight:700}form,label{display:grid;gap:8px}form{gap:11px}label{font-weight:600}input,textarea,select{width:100%;min-width:0}textarea{resize:vertical}.details{justify-self:start;padding:5px 8px;background:transparent}.fields{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}.primary{color:var(--bg);background:var(--accent);border-color:var(--accent);font-weight:700}footer{display:flex;justify-content:space-between;gap:8px;margin-top:5px}p{margin:0;color:var(--muted);font-size:13px}.failed{color:#b94e35}small{display:block;margin-top:12px;color:var(--muted)}:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
</style>
