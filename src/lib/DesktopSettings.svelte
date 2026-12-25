<script lang="ts">
 import {onMount} from 'svelte';
 import DateTimePicker from './DateTimePicker.svelte';
 import {desktopBridge} from './island';
 import {minuteLabel,toMinute,type DesktopStatus,type DesktopPreferences} from './desktop';
 let {onQuit}:{onQuit:()=>void}=$props();
 const desktop=desktopBridge();
 let status=$state<DesktopStatus|null>(null),message=$state(''),busy=$state(false),quietStart=$state('22:00'),quietEnd=$state('07:00');
 async function refresh(){if(!desktop)return;try{status=await desktop.core.invoke<DesktopStatus>('desktop_status');quietStart=minuteLabel(status.prefs.quietStart);quietEnd=minuteLabel(status.prefs.quietEnd);}catch(e){message=String(e);}}
 onMount(()=>{void refresh();});
 async function command(name:string,args:Record<string,unknown>={},success='Saved.'){if(!desktop||busy)return;busy=true;message='';try{await desktop.core.invoke(name,args);message=success;await refresh();}catch(e){message=String(e);}finally{busy=false;}}
 function prefs(part:Partial<DesktopPreferences>){if(status)void command('desktop_preferences',{prefs:{...status.prefs,...part}});}
</script>
<section class="desktop-panel">
 <h2>Windows desktop integration</h2>
 {#if status}
  <p class="status">{status.trayReady?'System tray is available.':'System tray unavailable — closing exits Loaf.'}</p>
  <label class="setting">Keep Loaf running when the window closes<input type="checkbox" checked={status.prefs.keepRunning} disabled={busy||!status.trayReady} onchange={e=>prefs({keepRunning:e.currentTarget.checked})}/></label>
  <p>Use the tray icon to reopen Loaf or choose Quit Loaf to stop background operation.</p>
  <label class="setting">Launch Loaf when I sign in to Windows<input type="checkbox" checked={status.startupEnabled} disabled={busy} onchange={e=>void command('desktop_startup',{enabled:e.currentTarget.checked})}/></label>
  {#if status.startupEnabled&&!status.startupCurrent}<p role="status">Startup points to a different executable. <button disabled={busy} onclick={()=>void command('desktop_startup',{enabled:true})}>Update startup path</button></p>{/if}
  <label class="setting">Windows reminders<input type="checkbox" checked={status.prefs.notifications} disabled={busy||!status.trayReady} onchange={e=>prefs({notifications:e.currentTarget.checked})}/></label>
  <p>Upcoming work, deadlines and finished focus phases. Windows notification and Do Not Disturb settings still apply.</p>
  <div class="quiet"><DateTimePicker kind="time" label="Quiet hours start" bind:value={quietStart} clearable={false}/><DateTimePicker kind="time" label="Quiet hours end" bind:value={quietEnd} clearable={false}/><button disabled={busy||!quietStart||!quietEnd} onclick={()=>prefs({quietStart:toMinute(quietStart),quietEnd:toMinute(quietEnd)})}>Save hours</button></div>
  <p>Equal start and end disable quiet hours.</p>
  <div class="buttons"><button disabled={busy||!status.trayReady} onclick={()=>void command('desktop_test',{},'Test notification sent to Windows.')}>Test notification</button><button disabled={busy} onclick={()=>void command('desktop_snooze',{minutes:10},'Snoozed for 10 minutes.')}>Snooze 10 min</button><button disabled={busy} onclick={()=>void command('desktop_snooze',{minutes:0},'Snooze cleared.')}>Clear snooze</button></div>
  {#if status.snoozeUntil>Date.now()}<p role="status">Snoozed until {new Date(status.snoozeUntil).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}.</p>{/if}
  {#if status.error}<p role="alert">{status.error}</p>{/if}
 {:else}<p>Checking desktop integration…</p>{/if}
 {#if message}<p role="status">{message}</p>{/if}
 <button class="quit" onclick={onQuit}>Quit Loaf</button>
</section>
<style>
 .desktop-panel{border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:20px;display:grid;gap:12px;margin-bottom:16px}.desktop-panel h2{font:700 21px Georgia,serif;margin:0}.desktop-panel p{margin:0;color:var(--muted);font-size:13px}.setting{display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:600;border-top:1px solid var(--line);padding-top:12px}.setting input{accent-color:var(--accent);width:17px;height:17px}.quiet,.buttons{display:flex;align-items:center;gap:10px;flex-wrap:wrap}button{background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:7px;font:inherit;padding:8px 12px;cursor:pointer}button:disabled{opacity:.5;cursor:default}.quit{justify-self:start;color:var(--red);margin-top:5px}.status{font-weight:600}
</style>
