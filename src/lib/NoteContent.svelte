<script lang="ts">
 import {noteLines} from './notes';
 let {body}:{body:string}=$props();
 let lines=$derived(noteLines(body));
</script>
<div class="note-content">
 {#each lines as line}
  <div class={['line',line.kind]}>
   {#if line.kind==='bullet'}<span aria-hidden="true">• </span>{/if}
   {#each line.tokens as token}
    {#if token.kind==='bold'}<strong>{token.text}</strong>{:else if token.kind==='italic'}<em>{token.text}</em>{:else if token.kind==='code'}<code>{token.text}</code>{:else if token.kind==='link'}<span class="url">{token.text} ({token.url})</span>{:else}{token.text}{/if}
   {/each}
  </div>
 {/each}
</div>
<style>
 .note-content{line-height:1.55;overflow-wrap:anywhere;white-space:pre-wrap;user-select:text}
 .line{min-height:1em}.heading{font:700 1.15em Georgia,serif;margin:.5em 0 .25em}.bullet{padding-left:.75em}.url{color:var(--accent);text-decoration:underline}code{background:var(--soft);padding:1px 4px;border-radius:4px}
</style>
