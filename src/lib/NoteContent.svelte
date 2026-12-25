<script lang="ts">
 import {noteLines,noteUrl} from './notes';
 let {body}:{body:string}=$props();
 let error=$state('');
 async function follow(e:MouseEvent,url:string){
  const native=(window as Window & {__TAURI__?:{core:{invoke:(cmd:string,args:Record<string,string>)=>Promise<unknown>}}}).__TAURI__;
  if(native){e.preventDefault();try{await native.core.invoke('open_note_link',{url})}catch(e){error=String(e)}}
 }
 let lines=$derived(noteLines(body));
</script>
<div class="note-content">
 {#each lines as line}
  <div class={['line',line.kind]}>
   {#if line.kind==='bullet'}<span aria-hidden="true">• </span>{/if}
   {#each line.tokens as token}
    {#if token.kind==='bold'}<strong>{token.text}</strong>{:else if token.kind==='italic'}<em>{token.text}</em>{:else if token.kind==='code'}<code>{token.text}</code>{:else if token.kind==='link'}{#if token.url&&noteUrl(token.url)}<a class="url" href={noteUrl(token.url)} target="_blank" rel="noopener noreferrer" onclick={e=>follow(e,token.url!)}>{token.text} ({token.url})</a>{:else}{token.text}{/if}{:else}{token.text}{/if}
   {/each}
  </div>
 {/each}
{#if error}<p role="alert">{error}</p>{/if}
</div>
<style>
 .note-content{line-height:1.55;overflow-wrap:anywhere;white-space:pre-wrap;user-select:text}
 .line{min-height:1em}.heading{font:700 1.15em Georgia,serif;margin:.5em 0 .25em}.bullet{padding-left:.75em}.url{color:var(--accent);text-decoration:underline}code{background:var(--soft);padding:1px 4px;border-radius:4px}
</style>
