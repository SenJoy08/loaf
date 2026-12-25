<script lang="ts">
 let {name}:{name:'island'|'xp'|'sun'|'moon'|'slice'|'archive'|'basket'}=$props();
</script>
{#if name==='basket'}
 <svg viewBox="0 0 96 80" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
  <path d="M23 45C9 39 11 16 27 12c10-2 19 4 20 13l4 25" fill="#ba854e"/><path d="M27 43c-8-5-9-18 1-22 6-2 12 2 13 8l2 16" fill="#fff0cb"/>
  <path d="M48 48 48 25c-5-4-4-13 3-16 8-5 22-4 29 2 6 6 5 12-1 16l-2 23" fill="#bd8950"/><path d="M54 47V23c-5-4-2-9 4-10 8-2 18 0 18 5 1 3-2 5-4 6l-2 24" fill="#ffe6b5"/>
  <path d="M19 45c0-26 12-39 28-39 17 0 30 16 30 39" stroke="#84542e" stroke-width="5"/>
  <path d="M8 43h80L78 69Q48 82 18 69Z" fill="#d49b59"/><path d="M12 43h72v8H12Z" fill="#efbf7b"/>
  <path d="m22 52 5 20m10-20 2 24m10-24v24m12-24-2 24m15-24-5 20M16 59h64M19 66h58" stroke="#936036"/>
 </svg>
{:else}
 <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
 {#if name==='island'}<rect x="3" y="6" width="22" height="15" rx="3"/><path d="M6 10h16M8 17h12"/><circle cx="7" cy="13.5" r="1" fill="currentColor"/><path d="M11 13.5h8"/>
 {:else if name==='xp'}<path d="m14 2 4 4 5 .7.7 5 2.3 4.3-4 3.4-2 5-6-2-6 2-2-5-4-3.4 2.3-4.3.7-5L10 6Z"/><path d="m14 8 1.6 3.8 4.1.4-3.1 2.8.9 4-3.5-2.1-3.5 2.1.9-4-3.1-2.8 4.1-.4Z" fill="currentColor" stroke-width=".6"/>
 {:else if name==='sun'}<circle cx="14" cy="14" r="5"/><path d="M14 2v4m0 16v4M2 14h4m16 0h4M5.5 5.5l3 3m11 11 3 3m0-17-3 3m-11 11-3 3"/>
 {:else if name==='moon'}<path d="M19.8 3.8A10.6 10.6 0 1 0 24 19.4 10.1 10.1 0 0 1 19.8 3.8Z"/><path d="M22 4v5m-2.5-2.5h5m-1 5v3m-1.5-1.5h3"/>
 {:else if name==='slice'}<path d="M5 12C0 8 5 3 13 3s13 5 8 9v5m-2 6H7q-2 0-2-2Z"/><path d="M8 12C4 9 8 6 13 6s9 3 5 6v3M22 17v8m-4-4h8"/>
 {:else}<rect x="3" y="8" width="22" height="16" rx="2"/><path d="M2 4h24v5H2zm5 9h14m-11 3h8v4h-8z"/>{/if}
 </svg>
{/if}
<style>svg{display:block;width:100%;height:auto;max-height:100%;pointer-events:none}</style>
