<script lang="ts">
 import {untrack} from 'svelte';
 import type {Note} from './notes';
 import NoteContent from './NoteContent.svelte';
 let {initial,targets,blocked,onSave,onDelete,onClose,existing}:{initial:Note;targets:{id:string;title:string;kind:string}[];blocked:boolean;existing:boolean;onSave:(note:Note)=>Promise<boolean>;onDelete:(id:string)=>Promise<boolean>;onClose:()=>void}=$props();
 let draft=$state<Note>(untrack(()=>({...initial,targets:[...initial.targets]})));
 let choice=$state(''),preview=$state(false),confirmDelete=$state(false),error=$state('');
 async function save(){
  if(!draft.title.trim()){error='Enter a note title.';return;}
  if(await onSave({...draft,title:draft.title.trim(),updatedAt:new Date().toISOString()}))onClose();else error='Could not save the note.';
 }
 async function remove(){if(await onDelete(draft.id))onClose();else error='Could not delete the note.';}
</script>
<div class="note-overlay" role="presentation" onclick={e=>{if(e.target===e.currentTarget)onClose()}}>
 <div class="note-editor" role="dialog" aria-modal="true" aria-label={existing?'Edit note':'New note'}>
  <header><h2>{existing?'Edit note':'New note'}</h2><button aria-label="Close note editor" onclick={onClose}>×</button></header>
  <form onsubmit={e=>{e.preventDefault();void save();}}>
   <label>Title<input aria-label="Note title" maxlength="120" required bind:value={draft.title} placeholder="Case observations"/></label>
   <div class="switch"><button type="button" aria-pressed={!preview} onclick={()=>preview=false}>Write</button><button type="button" aria-pressed={preview} onclick={()=>preview=true}>Preview</button><small>{draft.body.length}/12000</small></div>
   {#if preview}<div class="preview"><NoteContent body={draft.body||'No note text yet.'}/></div>{:else}<textarea aria-label="Note body" maxlength="12000" rows="9" bind:value={draft.body} placeholder="# Observations&#10;- Key points&#10;**Important** or [reference](https://...)"></textarea>{/if}
   <label class="pin"><input type="checkbox" bind:checked={draft.pinned}/> Pin on Investigation Board</label>
   <div class="linked-label">Linked cases</div>
   <div class="target-list">{#each draft.targets as id}<span>{targets.find(t=>t.id===id)?.title??'Unknown case'}<button aria-label={'Unlink '+(targets.find(t=>t.id===id)?.title??id)} type="button" onclick={()=>draft.targets=draft.targets.filter(t=>t!==id)}>×</button></span>{/each}</div>
   <div class="target-picker"><select aria-label="Link to case" bind:value={choice}><option value="">Choose a Loaf, Slice or Crumb</option>{#each targets.filter(t=>!draft.targets.includes(t.id)) as t}<option value={t.id}>{t.kind}: {t.title}</option>{/each}</select><button type="button" disabled={!choice} onclick={()=>{draft.targets=[...draft.targets,choice];choice='';}}>Link case</button></div>
   {#if error}<p role="alert">{error}</p>{/if}
   <footer><button class="save" type="submit" disabled={blocked}>Save note</button>{#if existing}{#if confirmDelete}<span>Delete this note only?</span><button type="button" disabled={blocked} onclick={remove}>Confirm delete</button><button type="button" onclick={()=>confirmDelete=false}>Cancel</button>{:else}<button type="button" disabled={blocked} onclick={()=>confirmDelete=true}>Delete note</button>{/if}{/if}</footer>
  </form>
 </div>
</div>
<style>
 .note-overlay{position:fixed;inset:0;background:#21191170;z-index:50;display:grid;place-items:center;padding:14px}
 .note-editor{width:min(620px,100%);max-height:94vh;overflow:auto;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-top:5px solid var(--accent);border-radius:12px;padding:20px;box-shadow:var(--shadow)}
 header,footer,.switch,.target-picker{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header{justify-content:space-between;border-bottom:1px solid var(--line);margin-bottom:14px;padding-bottom:8px}h2{font:700 25px Georgia,serif;margin:0}form{display:grid;gap:10px}label{font-weight:650;font-size:13px;display:grid;gap:5px}.pin{display:flex;align-items:center;gap:8px}
 input,select,textarea,button{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px;min-width:0}textarea{resize:vertical;min-height:150px;line-height:1.55;width:100%;box-sizing:border-box}select{flex:1}button{cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}button[aria-pressed=true]{background:var(--soft);font-weight:700}.save{background:var(--accent);color:var(--bg);font-weight:700}.preview{min-height:168px;border:1px solid var(--line);border-radius:6px;padding:12px}.switch small{margin-left:auto;color:var(--muted)}.target-list{display:flex;gap:5px;flex-wrap:wrap}.target-list span{background:var(--soft);padding:3px 6px;border-radius:5px}.target-list button{padding:1px 5px;margin-left:4px}p[role=alert]{color:var(--red)}
</style>
