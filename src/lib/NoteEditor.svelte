<script lang="ts">
 import {untrack} from 'svelte';
 import {MAX_ATTACHMENT_BYTES,noteUrl,type Note,type NoteTarget,type AttachmentPayload} from './notes';
 import NoteAttachments from './NoteAttachments.svelte';
 import NoteContent from './NoteContent.svelte';
 let {initial,targets,blocked,onSave,readAttachment,onDelete,onClose,existing}:{initial:Note;targets:NoteTarget[];blocked:boolean;existing:boolean;onSave:(note:Note,payloads:AttachmentPayload[])=>Promise<boolean>;readAttachment:(id:string)=>Promise<string>;onDelete:(id:string)=>Promise<boolean>;onClose:()=>void}=$props();
 let draft=$state<Note>(untrack(()=>({...initial,targets:[...initial.targets],attachments:[...(initial.attachments??[])]})));
 let choice=$state(''),preview=$state(false),confirmDelete=$state(false),error=$state('');
 let availableTargets=$derived(targets.filter(t=>t.active&&!draft.targets.includes(t.id)));
 let canLink=$derived(availableTargets.some(t=>t.id===choice));
 function linkCase(){if(!canLink)return;draft.targets=[...draft.targets,choice];choice='';}
 let payloads=$state<AttachmentPayload[]>([]),busy=$state(false),menu=$state(false),linkField=$state(false),linkInput=$state(''),linkText=$state('');
 let editor=$state<HTMLTextAreaElement>(), picker:HTMLInputElement;
 async function addFiles(files:File[]){
  if(busy)return;
  busy=true;error='';menu=false;
  try{for(const file of files){
    if((draft.attachments?.length??0)>=20)throw new Error('Maximum 20 attachments per note.');
    if(file.size>MAX_ATTACHMENT_BYTES)throw new Error(file.name+' exceeds the 20 MiB attachment limit.');
    const bytes=new Uint8Array(await file.arrayBuffer());let binary='';
    for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    const id=crypto.randomUUID();
    draft.attachments=[...(draft.attachments??[]),{id,name:(file.name||'Clipboard image').replace(/[\\/]/g,'_').slice(0,255),mime:file.type||'application/octet-stream',size:file.size}];
    payloads=[...payloads,{id,data:btoa(binary)}];
  }}catch(e){error=e instanceof Error?e.message:String(e)}finally{busy=false}
 }
 function appendLink(raw:string,label=''){
  const url=noteUrl(raw);
  if(!url){error='Enter a valid http:// or https:// link.';return false}
  const safeUrl=url.replace(/\)/g,'%29'),safeLabel=(label.trim()||url).replace(/[\[\]\r\n]/g,' ');
  const text='['+safeLabel+']('+safeUrl+')';
  const start=preview?draft.body.length:editor?.selectionStart??draft.body.length,end=preview?start:editor?.selectionEnd??start;
  if(draft.body.length-(end-start)+text.length>12000){error='Note text exceeds 12,000 characters.';return false}
  draft.body=draft.body.slice(0,start)+text+draft.body.slice(end);menu=false;linkField=false;error='';return true
 }
 async function pasteLink(){
  menu=false;linkField=true;linkInput='';linkText='';
  try{linkInput=await navigator.clipboard.readText()}catch{/* manual input remains available */}
 }
 async function pasteFile(){
  menu=false;
  try{
   const files:File[]=[];
   const native=(window as Window & {__TAURI__?:{core:{invoke:<T>(cmd:string)=>Promise<T>}}}).__TAURI__;
   if(native){
    const copied=await native.core.invoke<{name:string;mime:string;data:string}[]>('paste_note_files');
    for(const file of copied){const bytes=Uint8Array.from(atob(file.data),c=>c.charCodeAt(0));files.push(new File([bytes],file.name,{type:file.mime}));}
    if(files.length){await addFiles(files);return}
   }
   for(const item of await navigator.clipboard.read())for(const type of item.types){
    if(type.startsWith('image/')||type==='application/pdf'||type==='application/octet-stream'){
     const blob=await item.getType(type);files.push(new File([blob],'Clipboard-'+Date.now()+'.'+(type.split('/')[1]||'bin'),{type}));
    }
   }
   if(!files.length)throw new Error('No supported file in clipboard');
   await addFiles(files);
  }catch{error='Clipboard files unavailable. Use Ctrl+V in the note, or Attach files to choose the original file.'}
 }
 function handlePaste(e:ClipboardEvent){
  const files=Array.from(e.clipboardData?.files??[]);
  if(files.length){e.preventDefault();void addFiles(files);return}
  const value=e.clipboardData?.getData('text/plain')??'';
  if(noteUrl(value)&&!/[\r\n]/.test(value)){e.preventDefault();appendLink(value)}
 }
 async function read(id:string){return payloads.find(a=>a.id===id)?.data??await readAttachment(id)}
 function removeAttachment(id:string){draft.attachments=draft.attachments?.filter(a=>a.id!==id);payloads=payloads.filter(a=>a.id!==id)}
 async function save(){
  if(busy)return;
  if(!draft.title.trim()){error='Enter a note title.';return;}
  if(await onSave({...draft,title:draft.title.trim(),updatedAt:new Date().toISOString()},$state.snapshot(payloads)))onClose();else error='Could not save the note.';
 }
 async function remove(){if(await onDelete(draft.id))onClose();else error='Could not delete the note.';}
</script>
<div class="note-overlay" role="presentation" onclick={e=>{if(e.target===e.currentTarget)onClose()}}>
 <div class="note-editor" role="dialog" aria-modal="true" aria-label={existing?'Edit note':'New note'}>
  <header><h2>{existing?'Edit note':'New note'}</h2><button aria-label="Close note editor" onclick={onClose}>×</button></header>
  <form onsubmit={e=>{e.preventDefault();void save();}}>
   <label>Title<input aria-label="Note title" maxlength="120" required bind:value={draft.title} placeholder="Case observations"/></label>
   <div class="switch"><button type="button" aria-pressed={!preview} onclick={()=>preview=false}>Write</button><button type="button" aria-pressed={preview} onclick={()=>preview=true}>Preview</button><small>{draft.body.length}/12000</small></div>
   <div class="body-area" role="group" aria-label="Note content and attachments" oncontextmenu={e=>{e.preventDefault();menu=!menu}} onpaste={handlePaste}>
   {#if preview}<div class="preview"><NoteContent body={draft.body||'No note text yet.'}/></div>{:else}<textarea bind:this={editor} aria-label="Note body" maxlength="12000" rows="9" bind:value={draft.body} placeholder="# Observations&#10;- Key points&#10;**Important** or [reference](https://...)"></textarea>{/if}
   {#if menu}<div class="note-menu"><button type="button" onclick={pasteLink}>Paste hyperlink</button><button type="button" onclick={pasteFile}>Paste clipboard image / file</button><button type="button" onclick={()=>{menu=false;picker.click()}}>Attach files…</button><button type="button" onclick={()=>menu=false}>Cancel</button></div>{/if}
   </div>
   {#if linkField}<div class="link-fields"><input aria-label="Link URL" placeholder="https://…" bind:value={linkInput}/><input aria-label="Link text" placeholder="Display text (optional)" bind:value={linkText}/><button type="button" onclick={()=>appendLink(linkInput,linkText)}>Insert link</button><button type="button" onclick={()=>linkField=false}>Cancel</button></div>{/if}
   <div class="switch"><button type="button" disabled={busy} onclick={()=>picker.click()}>Attach files</button><button type="button" onclick={pasteLink}>Insert hyperlink</button><small>{busy?'Adding files…':'Local files · up to 20 MiB each'}</small></div>
   <input type="file" multiple hidden bind:this={picker} onchange={e=>{void addFiles(Array.from(e.currentTarget.files??[]));e.currentTarget.value=''}}/>
   <NoteAttachments attachments={draft.attachments??[]} {read} remove={removeAttachment}/>
   <label class="pin"><input type="checkbox" bind:checked={draft.pinned}/> Pin on Investigation Board</label>
   <div class="linked-label">Linked cases</div>
   <div class="target-list">{#each draft.targets as id}<span>{targets.find(t=>t.id===id)?.title??'Unknown case'}<button aria-label={'Unlink '+(targets.find(t=>t.id===id)?.title??id)} type="button" onclick={()=>draft.targets=draft.targets.filter(t=>t!==id)}>×</button></span>{/each}</div>
   <div class="target-picker"><select aria-label="Link to case" bind:value={choice}><option value="">{availableTargets.length?'Choose an active Loaf, Slice or Crumb':'No active cases available'}</option>{#each availableTargets as t}<option value={t.id}>{t.kind}: {t.title}</option>{/each}</select><button type="button" disabled={!canLink} onclick={linkCase}>Link case</button></div>
   {#if error}<p role="alert">{error}</p>{/if}
   <footer><button class="save" type="submit" disabled={blocked||busy}>Save note</button>{#if existing}{#if confirmDelete}<span>Delete this note only?</span><button type="button" disabled={blocked} onclick={remove}>Confirm delete</button><button type="button" onclick={()=>confirmDelete=false}>Cancel</button>{:else}<button type="button" disabled={blocked} onclick={()=>confirmDelete=true}>Delete note</button>{/if}{/if}</footer>
  </form>
 </div>
</div>
<style>
 .body-area{position:relative}.note-menu{position:absolute;z-index:2;top:12px;left:12px;display:grid;gap:4px;padding:6px;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow)}.note-menu button{text-align:left}.link-fields{display:grid;gap:5px}
 .note-overlay{position:fixed;inset:0;background:#21191170;z-index:50;display:grid;place-items:center;padding:14px}
 .note-editor{width:min(620px,100%);max-height:94vh;overflow:auto;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-top:5px solid var(--accent);border-radius:12px;padding:20px;box-shadow:var(--shadow)}
 header,footer,.switch,.target-picker{display:flex;align-items:center;gap:8px;flex-wrap:wrap}header{justify-content:space-between;border-bottom:1px solid var(--line);margin-bottom:14px;padding-bottom:8px}h2{font:700 25px Georgia,serif;margin:0}form{display:grid;gap:10px}label{font-weight:650;font-size:13px;display:grid;gap:5px}.pin{display:flex;align-items:center;gap:8px}
 input,select,textarea,button{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px;min-width:0}textarea{resize:vertical;min-height:150px;line-height:1.55;width:100%;box-sizing:border-box}select{flex:1}button{cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}button[aria-pressed=true]{background:var(--soft);font-weight:700}.save{background:var(--accent);color:var(--bg);font-weight:700}.preview{min-height:168px;border:1px solid var(--line);border-radius:6px;padding:12px}.switch small{margin-left:auto;color:var(--muted)}.target-list{display:flex;gap:5px;flex-wrap:wrap}.target-list span{background:var(--soft);padding:3px 6px;border-radius:5px}.target-list button{padding:1px 5px;margin-left:4px}p[role=alert]{color:var(--red)}
</style>
