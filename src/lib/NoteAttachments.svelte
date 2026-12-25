<script lang="ts">
 import type {NoteAttachment} from './notes';
 let {attachments,read,remove}:{attachments:NoteAttachment[];read:(id:string)=>Promise<string>;remove?:(id:string)=>void}=$props();
 let previews=$state<Record<string,string>>({}),error=$state('');
 const raster=(mime:string)=>['image/png','image/jpeg','image/gif','image/webp','image/bmp'].includes(mime);
 async function preview(a:NoteAttachment){
  try{previews={...previews,[a.id]:'data:'+a.mime+';base64,'+await read(a.id)}}catch(e){error=String(e)}
 }
 async function download(a:NoteAttachment){
  try{
   const binary=atob(await read(a.id));const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
   const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
   const link=document.createElement('a');link.href=url;link.download=a.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){error=String(e)}
 }
</script>
{#if attachments.length}
 <div class="files">
 {#each attachments as a (a.id)}
  <div class="file">
   <div class="file-title"><span class="file-icon" aria-hidden="true">▤</span><div><strong>{a.name}</strong><small>{a.mime||'File'} · {a.size<1024? a.size+' B':(a.size/1024).toFixed(1)+' KB'}</small></div></div>
   {#if previews[a.id]}<img src={previews[a.id]} alt={a.name}/>{/if}
   <div class="file-actions">{#if raster(a.mime)}<button type="button" onclick={()=>previews[a.id]?delete previews[a.id]:preview(a)}>{previews[a.id]?'Hide image':'View image'}</button>{/if}<button type="button" onclick={()=>download(a)}>Save copy</button>{#if remove}<button type="button" aria-label={'Remove '+a.name} onclick={()=>remove?.(a.id)}>Remove</button>{/if}</div>
  </div>
 {/each}
 {#if error}<p role="alert">{error}</p>{/if}
 </div>
{/if}
<style>
 .files{display:grid;gap:6px}.file{border:1px solid var(--line);background:var(--bg);border-radius:7px;padding:8px;display:grid;gap:6px}.file-title,.file-actions{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.file-title>div{min-width:0;flex:1;overflow-wrap:anywhere}.file-title small{display:block;font-size:11px;color:var(--muted)}.file-icon{color:var(--accent);font-size:22px}.file-actions button{font:inherit;font-size:12px;border:1px solid var(--line);border-radius:5px;color:var(--ink);background:var(--surface);padding:5px 8px;cursor:pointer}img{max-width:100%;max-height:240px;object-fit:contain;border-radius:5px}
</style>
