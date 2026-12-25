<script lang="ts">
  import AgencyIcon from "./AgencyIcon.svelte";
  import { onMount } from 'svelte';
  import {deadlineLabel,type Task, type Dependency} from './tasks';
  import type {Note} from './notes';
  import { campaignLayout, dependencyThread, fitCampaigns, groupDragOrigins, translateGroup, toggleThread, hasLink, BASKET_NODE, worldPoint, zoomCamera, placeCard, pinVisible, CARD_WIDTH, CARD_HEIGHT, type Placements, type VisualLink, type Point, type BoardGroup } from './board';

  let { tasks, scope, example = false, crumbParents = {}, selected = null, onSelect, onToggle, onCapture, onCaptureAt, initialOffsets, initialLinks, initialHidden = [], rootId = BASKET_NODE, rootTitle, groups, filter = "", onRootSelect, dependencies = [], blockedIds = [], readOnly = false, immersive = false, lastPoint, onRemember, onCreateLoafAt, onRecipeAt, notes=[], onNoteAt, onPositions, onLinks }: {
    immersive?:boolean; lastPoint?:Point; onRemember?:(p:Point)=>void;
    onCreateLoafAt?:(p:Point,positions:Placements)=>void; onRecipeAt?:(p:Point,positions:Placements)=>void;
    tasks: Task[]; notes?:Note[]; onNoteAt?:(p:Point,positions:Placements)=>void;
    scope: 'today' | 'all';
    example?: boolean;
    crumbParents?: Record<string, string>;
    selected?: string | null;
    onSelect: (id: string) => void;
    onToggle: (task: Task) => void;
    onCapture: () => void;
    onCaptureAt: (point:Point, positions:Placements) => void;
    initialOffsets: Placements; initialLinks: VisualLink[];
    initialHidden?: VisualLink[]; rootId?:string; rootTitle?:string; groups?:BoardGroup[]; filter?:string; onRootSelect?:(id:string)=>void; dependencies?:Dependency[]; blockedIds?:string[]; readOnly?:boolean;
    onPositions: (positions:Placements) => Promise<boolean>; onLinks: (links:VisualLink[],hidden:VisualLink[]) => Promise<boolean>;
  } = $props();

  let width = $state(860);
  let windowHeight = $state(900);
  let viewHeight = $derived(immersive ? windowHeight : Math.max(360, windowHeight - (example ? 425 : 375)));
  let offsets: Placements = $state({});
  let storageError = $state('');
  let dragging = $state<{id: string; pointer: number; x: number; y: number; startX: number; startY: number} | null>(null);
  let rootDrag = $state<{id:string;pointer:number;x:number;y:number;origins:Placements;before:Placements}|null>(null);
  let rootMoved = false;
  let front = $state('');
  let viewport: HTMLDivElement;
  let zoom = $state(1);
  let camera = $state<Point>({x:0,y:0});
  let links: VisualLink[] = $state([]);
  let hidden: VisualLink[] = $state([]);
  let linkMode = $state(false);
  let linkStart: string | null = $state(null);
  let linkMessage = $state('');
  let menu = $state<{x:number;y:number;point:Point}|null>(null);


  let panning = $state<{pointer: number; x: number; y: number; left: number; top: number} | null>(null);
  let allGroups = $derived(groups ?? [{id:rootId,title:rootTitle??(example?'Operation: Finals':'The Bread Basket'),taskIds:tasks.map(t=>t.id)}]);
  let shownGroups = $derived(allGroups.filter(g=>!filter||g.id===filter));
  let layout = $derived(campaignLayout(width, allGroups, offsets, viewHeight, dependencies));
  let visiblePositions = $derived(Object.fromEntries([...tasks,...notes].filter(t=>layout.positions[t.id]).map(t=>[t.id,layout.positions[t.id]])));
  let roots = $derived(shownGroups.filter(g=>layout.roots[g.id]).map(g=>({...g,point:layout.roots[g.id],count:g.total??g.taskIds.length,completed:g.completed??tasks.filter(t=>g.taskIds.includes(t.id)&&t.completed).length,closed:g.closed??(example&&g.taskIds.length>0&&tasks.every(t=>t.completed))})));
  
  let nodes = $derived(tasks.filter(t=>layout.positions[t.id]).map((task, index) => {
    const p = layout.positions[task.id];
    const parentId = crumbParents[task.id] ?? task.parentId;
    const parent = parentId ? visiblePositions[parentId] : undefined;
    const groupId = shownGroups.find(g=>g.taskIds.includes(task.id))?.id ?? rootId;
    const crumb = Boolean(parentId);
    // A visible in-campaign prerequisite supplies the incoming thread. Keep
    // parent/crumb links, and fall back to the folder when a prerequisite is
    // outside the current Today projection.
    const skipRoot=!parent&&groupId!==BASKET_NODE&&dependencies.some(([a,b])=>b===task.id&&shownGroups.some(g=>g.id===groupId&&g.taskIds.includes(a))&&visiblePositions[a]);
    const origin = parent ? {x:parent.x + CARD_WIDTH/2,y:parent.y+CARD_HEIGHT/2} : layout.roots[groupId];
    const end = {x:p.x+CARD_WIDTH/2,y:p.y+(crumb?22:2)};
    return {task, index, p, crumb, skipRoot, baseId:parent && parentId ? parentId : groupId, origin, end, dx:end.x-origin.x, dy:end.y-origin.y};
  }));
  let noteNodes=$derived(notes.filter(n=>layout.positions[n.id]).map(note=>({note,p:layout.positions[note.id]})));
  let noteBaseLinks:VisualLink[]=$derived(noteNodes.flatMap(({note})=>note.targets.filter(id=>Boolean(endpoint(id))).map(id=>[id,note.id] as VisualLink)));
  let baseLinks: VisualLink[] = $derived([...nodes.filter(n=>!n.skipRoot).map(n=>[n.baseId,n.task.id] as VisualLink),...noteBaseLinks]);
  let noteThreads=$derived(noteBaseLinks.flatMap(([a,b])=>{const from=endpoint(a),to=endpoint(b);return from&&to&&!hasLink(hidden,a,b)?[{a,b,from,to}]:[];}));
  function endpoint(id:string) { return roots.find(r=>r.id===id)?.point??nodes.find(n=>n.task.id===id)?.end??(visiblePositions[id]?{x:visiblePositions[id].x+CARD_WIDTH/2,y:visiblePositions[id].y+8}:undefined); }
  let directedLinks = $derived(dependencies.flatMap(([a,b])=>{const from=nodes.find(n=>n.task.id===a),to=nodes.find(n=>n.task.id===b);return from&&to?[{a,b,...dependencyThread(from.p,to.p,from.crumb,to.crumb)}]:[];}));
  let visibleLinks = $derived(links.flatMap(([a,b]) => {
    const from=endpoint(a), to=endpoint(b);
    return from && to && (!hasLink(baseLinks,a,b)||hasLink(hidden,a,b)) ? [{a,b,from,to}] : [];
  }));

  
  $effect(() => { offsets = {...initialOffsets}; });
  $effect(() => { links = [...initialLinks]; hidden = [...initialHidden]; });
  onMount(() => {
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit=e.deltaMode===1?16:e.deltaMode===2?viewHeight:1;
      if(e.shiftKey) {camera={x:camera.x-e.deltaY*unit,y:camera.y}; return;}
      const rect=viewport.getBoundingClientRect();
      setZoom(zoom*Math.exp(-e.deltaY*unit*.002),{x:e.clientX-rect.left,y:e.clientY-rect.top});
    };
    viewport.addEventListener('wheel',wheel,{passive:false});
    const fitFrame=immersive||allGroups.length>1?requestAnimationFrame(()=>fitBoard()):undefined;
    return () => {if(fitFrame!==undefined)cancelAnimationFrame(fitFrame);viewport.removeEventListener('wheel',wheel);};
  });

  async function persist() {
    if (!await onPositions(offsets)) { offsets = {...initialOffsets}; storageError = 'Could not save card positions.'; }
    else storageError = '';
  }
  function move(id: string, x: number, y: number) {
    if (!layout.defaults[id]) return;
    offsets = placeCard(offsets,id,{x,y});
  }
  function start(e: PointerEvent, id: string) {
    if (e.button !== 0 || readOnly) return;
    e.preventDefault();
    (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
    const p = layout.positions[id];
    dragging = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, startX: p.x, startY: p.y };
    front = id;
  }
  function slide(e: PointerEvent) {
    if (!dragging || dragging.pointer !== e.pointerId) return;
    move(dragging.id, dragging.startX + (e.clientX - dragging.x)/zoom, dragging.startY + (e.clientY - dragging.y)/zoom);
  }
  function stop(e: PointerEvent) {
    if (dragging?.pointer !== e.pointerId) return;
    const position=layout.positions[dragging.id];
    const changed=position.x!==dragging.startX || position.y!==dragging.startY;
    rememberId(dragging.id);
    dragging = null;
    if (changed) persist();
  }
  function nudge(e: KeyboardEvent, id: string) {
    const delta: Record<string, [number, number]> = {ArrowLeft: [-12,0], ArrowRight:[12,0], ArrowUp:[0,-12], ArrowDown:[0,12]};
    if (!delta[e.key] || readOnly) return;
    e.preventDefault();
    front = id;
    const p = layout.positions[id];
    move(id, p.x + delta[e.key][0], p.y + delta[e.key][1]);
    rememberId(id);persist();
  }
  function startRoot(e:PointerEvent,id:string) {
    rootMoved=false;
    if(e.button!==0||readOnly||linkMode)return;
    const group=allGroups.find(g=>g.id===id);
    if(!group)return;
    e.preventDefault();
    (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
    rootDrag={id,pointer:e.pointerId,x:e.clientX,y:e.clientY,origins:groupDragOrigins(group,layout,offsets),before:{...offsets}};
  }
  function slideRoot(e:PointerEvent) {
    if(!rootDrag||rootDrag.pointer!==e.pointerId)return;
    const dx=e.clientX-rootDrag.x,dy=e.clientY-rootDrag.y;
    if(!rootMoved&&Math.hypot(dx,dy)<4)return;
    rootMoved=true;
    offsets=translateGroup(rootDrag.before,rootDrag.origins,dx/zoom,dy/zoom);
  }
  function stopRoot(e:PointerEvent) {
    if(!rootDrag||rootDrag.pointer!==e.pointerId)return;
    const before=rootDrag.before;
    const id=rootDrag.id;
    rootDrag=null;
    if(e.type==='pointercancel'){offsets=before;return;}
    if(rootMoved){rememberId(id);void persist();}
  }
  function rootClick(id:string) {
    if(rootMoved){rootMoved=false;return;}
    if(linkMode)selectCard(id);else {rememberId(id);onRootSelect?.(id);}
  }
  function nudgeRoot(e:KeyboardEvent,id:string) {
    const delta:Record<string,[number,number]>={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};
    const group=allGroups.find(g=>g.id===id);
    if(!delta[e.key]||readOnly||linkMode||!group)return;
    e.preventDefault();rootMoved=false;
    offsets=translateGroup(offsets,groupDragOrigins(group,layout,offsets),...delta[e.key]);rememberId(id);void persist();
  }
  function tidy() {
    const ids=new Set(shownGroups.flatMap(g=>[g.id,...(g.allTaskIds??g.taskIds)]));
    offsets=Object.fromEntries(Object.entries(offsets).filter(([id])=>!ids.has(id)));
    front='';fitBoard();void persist();
  }
  function setZoom(value: number, anchor: Point = {x:width/2,y:viewHeight/2}) {
    const next = Math.max(.0001, Math.min(1.6, value));
    camera=zoomCamera(camera,anchor,zoom,next);
    zoom=next;
  }
  function fitBoard() {
    const fit=fitCampaigns(width,viewHeight,roots.map(r=>r.point),!tasks.length&&!notes.length&&roots.length===1?{"@empty":{x:roots[0].point.x-122,y:roots[0].point.y+100}}:visiblePositions);
    zoom=fit.zoom; camera=fit.camera;
  }
  function panStart(e: PointerEvent) {
    if(e.button===0 && !(e.target instanceof Element && e.target.closest(".context-menu")))menu=null;
    const blank=e.target instanceof HTMLElement && e.target.matches('.viewport,.stage,.cork');
    if (e.button !== 1 && (e.button !== 0 || !blank)) return;
    e.preventDefault();
    viewport.setPointerCapture(e.pointerId);
    panning = {pointer:e.pointerId,x:e.clientX,y:e.clientY,left:camera.x,top:camera.y};
  }
  function panMove(e: PointerEvent) {
    if (panning?.pointer !== e.pointerId) return;
    camera = {x:panning.left+e.clientX-panning.x,y:panning.top+e.clientY-panning.y};
  }
  function panStop(e: PointerEvent) { if (panning?.pointer === e.pointerId) panning = null; }
  function captureAt(e: MouseEvent) {
    e.preventDefault();
    const rect=viewport.getBoundingClientRect();
    const p=worldPoint({x:e.clientX-rect.left,y:e.clientY-rect.top},camera,zoom);
    if(readOnly)return;
    onRemember?.(p);
    menu={x:Math.max(0,Math.min(width-190,e.clientX-rect.left)),y:Math.max(0,Math.min(viewHeight-180,e.clientY-rect.top)),point:p};
  }
  function menuAction(kind:'slice'|'loaf'|'recipe'|'note') {
    if(!menu)return;
    const p=menu.point;menu=null;
    const pins=pinVisible(offsets,{...visiblePositions,...Object.fromEntries(roots.map(r=>[r.id,r.point]))});
    if(kind==='slice')onCaptureAt({x:p.x-CARD_WIDTH/2,y:p.y,absolute:true},pins);
    else if(kind==='loaf')onCreateLoafAt?.(p,pins);
    else if(kind==='note')onNoteAt?.({x:p.x-CARD_WIDTH/2,y:p.y,absolute:true},pins);
    else onRecipeAt?.(p,pins);
  }
  function rememberId(id:string) {
    const root=roots.find(r=>r.id===id);
    const p=visiblePositions[id];
    if(root)onRemember?.({...root.point});
    else if(p)onRemember?.({x:p.x+CARD_WIDTH/2,y:p.y+CARD_HEIGHT/2});
  }
  function recenter() {
    if(!lastPoint){fitBoard();return;}
    camera={x:width/2-lastPoint.x*zoom,y:viewHeight/2-lastPoint.y*zoom};
  }
  function panKeys(e: KeyboardEvent) {
    if(e.key==='Escape'){menu=null;linkMode=false;linkStart=null;linkMessage='';return;}
    if(e.target!==viewport) return;
    const delta:Record<string,Point>={ArrowLeft:{x:80,y:0},ArrowRight:{x:-80,y:0},ArrowUp:{x:0,y:80},ArrowDown:{x:0,y:-80}};
    if(!delta[e.key]) return;
    e.preventDefault();
    camera={x:camera.x+delta[e.key].x,y:camera.y+delta[e.key].y};
  }
  export function beginLink(id:string) {
    if(readOnly||tasks.length+notes.length+roots.length<2)return;
    linkMode=true;linkStart=id;linkMessage='Select another card to link or unlink.';
  }
  function selectCard(id: string) {
    rememberId(id);
    if (!linkMode) { onSelect(id); linkMessage=""; return; }
    if (!linkStart) { linkStart = id; linkMessage = 'Select another card to add or remove its visual thread.'; return; }
    if (linkStart === id) { linkMode=false;linkStart=null;linkMessage="";return; }
    const result = toggleThread(links, hidden, baseLinks, linkStart, id);
    links=result.links; hidden=result.hidden;
    linkStart = null; linkMode=false;
    linkMessage = result.shown ? 'Visual thread added.' : 'Visual thread removed.';
    void onLinks(links,hidden).then(ok => { if (!ok) { links = [...initialLinks]; hidden=[...initialHidden]; linkMessage = ""; storageError = "Could not save visual threads."; } });
  }
</script>

<svelte:window bind:innerHeight={windowHeight}/>
<div class={["board-shell",{immersive}]}>
  {#if !immersive}<div class="board-toolbar"><div class="board-label"><span class="board-dot"></span>{example ? 'Example case board' : scope === 'today' ? 'On the board today' : 'All investigations'}</div></div>{/if}
  <div class="board-frame">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (The canvas is keyboard-focusable and supports arrow-key pan.) -->
    <div class={["viewport", {panning: Boolean(panning)}]} bind:this={viewport} bind:clientWidth={width} style:height={viewHeight + 'px'} style:--pan-x={camera.x+'px'} style:--pan-y={camera.y+'px'} role="region" aria-label="Investigation canvas" tabindex="0"
      onpointerdown={panStart} onpointermove={panMove} onpointerup={panStop} onpointercancel={panStop} onlostpointercapture={panStop} oncontextmenu={captureAt} onauxclick={(e) => {if(e.button===1) e.preventDefault()}} onkeydown={panKeys}
>
      <div class="stage">
      <div class="cork" style:height={layout.height + 'px'} style:width={layout.width + 'px'} style:transform={'translate('+camera.x+'px,'+camera.y+'px) scale('+zoom+')'}>
        {#each roots as root (root.id)}
        <button type="button" class={["root-folder",{"basket-root":root.id===BASKET_NODE&&!example,selected:linkStart===root.id||selected===root.id, "closed-loaf":root.closed, "dragging-root":rootDrag?.id===root.id}]} style:left={root.point.x+'px'} style:top={(root.point.y-80)+'px'} onclick={() => rootClick(root.id)} onpointerdown={(e)=>startRoot(e,root.id)} onpointermove={slideRoot} onpointerup={stopRoot} onpointercancel={stopRoot} onlostpointercapture={stopRoot} onkeydown={(e)=>nudgeRoot(e,root.id)} title="Drag the folder and its campaign; click for actions" aria-label={root.title}>
          {#if root.id!==BASKET_NODE||example}<span class="folder-tab">{example ? 'SAMPLE LOAF' : root.id===BASKET_NODE ? 'BREAD BASKET' : 'LOAF'}</span>
          <span class="root-pin" aria-hidden="true"></span>
          <div class="root-portrait"><img draggable="false" src={root.id!==BASKET_NODE ? '/assets/characters/doughfather/default-256.webp' : '/assets/characters/detective-loaf/default-256.webp'} alt=""/></div>{:else}<div class="basket-art"><AgencyIcon name="basket"/></div>{/if}
          <div class="root-copy">
            <span class="file-label">{example ? 'Personal campaign · preview' : root.id===BASKET_NODE ? 'Unassigned slices' : 'Personal campaign'}</span>
            <h2>{root.title}</h2>
            <span>{root.id===BASKET_NODE&&!example?`${root.count} active items`:`${root.completed} of ${root.count} apprehended`}</span>{#if root.closed}<strong class="loaf-closed-stamp">CASE CLOSED</strong>{/if}
            <div class="progress" aria-label={root.completed + ' of ' + root.count + ' completed'}><span style:width={root.count ? 100 * root.completed / root.count + '%' : '0%'}></span></div>
          </div>
        </button>
        {/each}
        {#each nodes as {task, origin, dx, dy, crumb, baseId, skipRoot} (task.id)}
          {#if !skipRoot && !hasLink(hidden,baseId,task.id)}<div aria-hidden="true" data-from={baseId} data-to={task.id} class={["thread","generated-thread", {"closed-thread": task.completed, "crumb-thread":crumb}]} style:left={origin.x + 'px'} style:top={origin.y + 'px'} style:width={Math.hypot(dx,dy) + 'px'} style:transform={'rotate(' + Math.atan2(dy,dx) + 'rad)'}></div>{/if}
        {/each}
        {#each noteThreads as link (JSON.stringify([link.a,link.b]))}
          <div aria-hidden="true" class="thread note-thread" style:left={link.from.x+'px'} style:top={link.from.y+'px'} style:width={Math.hypot(link.to.x-link.from.x,link.to.y-link.from.y)+'px'} style:transform={'rotate('+Math.atan2(link.to.y-link.from.y,link.to.x-link.from.x)+'rad)'}></div>
        {/each}
        {#each visibleLinks as link (JSON.stringify([link.a,link.b]))}
          <div aria-hidden="true" class="thread visual-thread" style:left={link.from.x+'px'} style:top={link.from.y+'px'} style:width={Math.hypot(link.to.x-link.from.x,link.to.y-link.from.y)+'px'} style:transform={'rotate('+Math.atan2(link.to.y-link.from.y,link.to.x-link.from.x)+'rad)'}></div>
        {/each}
        {#each directedLinks as link (JSON.stringify([link.a,link.b]))}
          <div aria-hidden="true" class="thread dependency-thread" data-from={link.a} data-to={link.b} style:left={link.from.x+'px'} style:top={link.from.y+'px'} style:width={Math.hypot(link.to.x-link.from.x,link.to.y-link.from.y)+'px'} style:transform={'rotate('+Math.atan2(link.to.y-link.from.y,link.to.x-link.from.x)+'rad)'}></div>
        {/each}
        {#each nodes as {task, index, p, crumb} (task.id)}
          <article class={["evidence", {done: task.completed, selected: selected === task.id || linkStart === task.id, crumb, dragging: dragging?.id === task.id}]}
            style:left={(p.x+(crumb?17:0)) + 'px'} style:top={(p.y+(crumb?20:0)) + 'px'} style:width={(CARD_WIDTH-(crumb?34:0)) + 'px'} style:height={(CARD_HEIGHT-(crumb?40:0)) + 'px'}
            style:z-index={dragging?.id === task.id ? 8 : front === task.id ? 6 : selected === task.id ? 5 : 2}
            style:--tilt={index % 3 === 0 ? '-1deg' : index % 3 === 1 ? '0.7deg' : '-0.4deg'}>
            <button class="pin-handle" aria-label={'Move ' + task.title + ' (drag or arrow keys)'} title="Drag pin or card header; arrow keys also move"
              onpointerdown={(e) => start(e, task.id)} onpointermove={slide} onpointerup={stop} onpointercancel={stop} onlostpointercapture={stop} onkeydown={(e) => nudge(e, task.id)}></button>
            <div class="case-header"><span>{crumb ? 'CRUMB' : task.repeat ? (task.repeat==='daily'?'DAILY SLICE':'WEEKLY SLICE') : 'SLICE'}</span><span class={{"complete-label":task.completed}}>{task.completed ? 'CASE CLOSED' : blockedIds.includes(task.id)?'BLOCKED':'OPEN CASE'}</span></div>
            <button class="evidence-body" onclick={() => selectCard(task.id)} aria-label={(linkMode ? 'Link ' : 'View ') + task.title} title={task.title}>
              <span class="mugshot"><img src={crumb ? '/assets/characters/rookie-crumb/default-128.webp' : '/assets/characters/crusty-tony/' + (task.completed ? 'shocked' : 'default') + '-128.webp'} alt=""/></span>
              <span class="case-title">{task.title}</span>
            </button>
            {#if task.completed}<span class="stamp" aria-hidden="true">APPREHENDED</span>{/if}
            <div class="case-footer">
              <span class="metadata">{task.due ? 'Due ' + deadlineLabel(task) : 'No deadline'}{#if task.minutes}<br/>{task.minutes} min{/if}</span>
              <button class={["case-check", {checked: task.completed}]} disabled={readOnly || blockedIds.includes(task.id)} onclick={() => {rememberId(task.id);onToggle(task)}} aria-label={(task.completed ? 'Reopen ' : 'Complete ') + task.title} title={task.completed ? 'Reopen slice' : 'Complete slice'}>{task.completed ? '✓' : '○'}<span>{task.completed ? 'Reopen' : 'Complete'}</span></button>
            </div>
          </article>
        {/each}
        {#each noteNodes as {note,p} (note.id)}
          <article class={["note-card",{selected:selected===note.id||linkStart===note.id}]} style:left={p.x+'px'} style:top={p.y+'px'} style:width={CARD_WIDTH+'px'} style:z-index={front===note.id?10:4}>
            <button class="note-handle" aria-label={'Move note '+note.title} title="Drag note" onpointerdown={e=>start(e,note.id)} onpointermove={slide} onpointerup={stop} onpointercancel={stop} onlostpointercapture={stop} onkeydown={e=>nudge(e,note.id)}><span>●</span> FIELD NOTE</button>
            <button class="note-card-body" aria-label={(linkMode?'Link ':'View note ')+note.title} onclick={()=>selectCard(note.id)}><strong>{note.title}</strong><span>{note.body||'Empty note'}</span><small>{note.targets.length?note.targets.length+' linked case'+(note.targets.length===1?'':'s'):'Unlinked'}</small></button>
          </article>
        {/each}
        {#if !tasks.length && !notes.length && roots.length===1}
          <div class="empty-note" style:left={(roots[0]?.point.x??width/2)+"px"} style:top={((roots[0]?.point.y??119)+100)+"px"}>
            <span class="tape" aria-hidden="true"></span>
            <h3>No leads on the board.</h3>
            <p>Capture a slice and it will be pinned here automatically.</p>
            <button onclick={onCapture}>+ Add a slice</button>
          </div>
        {/if}
      </div>
      </div>
      <div class="board-controls">
        <button class="tidy" onclick={tidy} disabled={readOnly || !shownGroups.some(g=>[g.id,...(g.allTaskIds??g.taskIds)].some(id=>Object.hasOwn(offsets,id)))}>Arrange</button>
        <div class="zoom-controls" aria-label="Board zoom">
          <button aria-label="Zoom out" onclick={() => setZoom(zoom/1.25)} disabled={zoom<=.0001}>-</button>
          <button class="zoom-value" aria-label="Reset zoom to 100 percent" onclick={() => setZoom(1)}>{zoom<.01?(zoom*100).toFixed(2):Math.round(zoom*100)}%</button>
          <button aria-label="Zoom in" onclick={() => setZoom(zoom*1.25)} disabled={zoom>=1.6}>+</button>
          <button aria-label="Fit board to view" onclick={fitBoard}>Fit</button>
          <button aria-label="Center on last interaction" title="Return to last interaction (fits board if none)" onclick={recenter}>◎ Return</button>
        </div>
      </div>
      {#if linkMessage||storageError}<div class="board-status" role="status">{storageError||linkMessage}{#if linkMode}<button class="tidy" onclick={()=>{linkMode=false;linkStart=null;linkMessage=''}}>Cancel</button>{/if}</div>{/if}
      {#if directedLinks.length}<div class="board-legend">Blue arrows: prerequisites</div>{/if}
      {#if menu}<div class="context-menu" style:left={menu.x+'px'} style:top={menu.y+'px'}><button onclick={()=>menuAction('slice')}>+ New Slice</button>{#if !example}<button onclick={()=>menuAction('loaf')}>+ New Loaf</button><button onclick={()=>menuAction('recipe')}>Apply Recipe</button>{#if onNoteAt}<button onclick={()=>menuAction('note')}>+ New Note</button>{/if}{/if}<button onclick={()=>menu=null}>Cancel</button></div>{/if}
    </div>
  </div>
</div>

<style>
 .note-card{position:absolute;box-sizing:border-box;background:#f1dfab;color:#503821;border:1px solid #b19161;border-radius:3px;box-shadow:4px 6px 12px #21150755;overflow:hidden;height:192px}
 .note-card.selected{outline:3px solid #b66541}.note-handle,.note-card-body{font:inherit;color:inherit;background:none;border:none;width:100%;text-align:left;display:block}
 .note-handle{cursor:grab;touch-action:none;padding:7px 10px;font-size:10px;letter-spacing:.09em;font-weight:800;border-bottom:1px solid #a3845260}.note-handle span{color:#9a3425;font-size:14px;margin-right:5px}
 .note-card-body{cursor:pointer;padding:10px;display:grid;gap:7px}.note-card-body strong{font:700 16px Georgia,serif;overflow-wrap:anywhere;display:-webkit-box;line-clamp:2;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.note-card-body span{font-size:12px;line-height:1.4;white-space:pre-wrap;display:-webkit-box;line-clamp:3;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.note-card-body small{font-size:10px;color:#765f43}
 .note-thread{background:transparent;border-top:2px dashed #b7944e;height:1px;opacity:.85}

  .board-shell{min-width:0}
  .board-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}
  .board-label{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  .board-label{font-weight:700;font-size:14px}
  .board-dot{width:9px;height:9px;border-radius:50%;background:#a34d3e;box-shadow:0 0 0 3px #a34d3e24}
  
  .tidy{font:inherit;font-size:12px;border:1px solid var(--line);color:var(--ink);border-radius:7px;background:var(--surface);padding:7px 11px;cursor:pointer}
  .tidy:disabled{opacity:.45;cursor:default}
  
  .board-frame{border:7px solid #684936;border-radius:14px;overflow:hidden;box-shadow:0 0 0 1px #432d22,inset 0 0 0 1px #af8354,0 12px 28px #35231330;background:#9a6e47}
  .viewport{position:relative;overflow:clip;max-width:100%;min-height:300px;scrollbar-color:#a07951 #765639;scrollbar-gutter:stable;touch-action:none;user-select:none;background:#6e5039}.viewport.panning,.viewport.panning .cork{cursor:grabbing}.stage{position:absolute;inset:0;overflow:visible;cursor:grab}
  .cork{position:absolute;top:0;left:0;transform-origin:top left;cursor:grab;overflow:visible;isolation:isolate}.viewport{background-color:#bc946a;background-image:radial-gradient(ellipse at 14% 33%,#4e2d1c38 .7px,transparent 1.2px),radial-gradient(ellipse at 71% 69%,#f8dcaa66 .8px,transparent 1.5px),radial-gradient(ellipse at 44% 48%,#6f442b30 1px,transparent 1.8px),radial-gradient(ellipse at 61% 17%,#f4d7a13a 1px,transparent 2px),linear-gradient(110deg,#d3ac7d,#b0865f 85%);background-size:7px 9px,11px 7px,13px 11px,17px 19px,100% 100%;background-position:var(--pan-x) var(--pan-y),var(--pan-x) var(--pan-y),var(--pan-x) var(--pan-y),var(--pan-x) var(--pan-y),center;box-shadow:inset 0 0 35px #50321b6b,inset 0 0 5px #4028179c}
  :global(.dark) .board-frame{border-color:#413023}
  .root-folder{touch-action:none;cursor:grab}.root-folder.dragging-root{cursor:grabbing;z-index:9}.loaf-closed-stamp{display:block;color:#526e42;font:bold 12px ui-monospace,monospace;border:2px solid #526e42;transform:rotate(-5deg);width:max-content;padding:2px 5px;margin-top:3px}.closed-loaf{outline:2px solid #6a7846;outline-offset:2px}
  .basket-root.root-folder,:global(.dark) .basket-root.root-folder{background:#f2dca9;border:2px solid #845b37;border-radius:20px 20px 32px 32px;box-shadow:2px 5px 9px #38241765}
  .basket-art{width:92px;flex:none;color:#69452b}
  .root-folder.selected{outline:3px solid #ffde98;outline-offset:3px}
  .root-folder{text-align:left;cursor:grab;position:absolute;z-index:3;left:50%;top:39px;transform:translateX(-50%) rotate(-.8deg);width:272px;min-height:119px;background:#e8cc92;color:#3f2b20;display:flex;align-items:center;gap:10px;padding:14px 12px;border:1px solid #ad8048;border-radius:3px 7px 5px 5px;box-shadow:2px 7px 12px #3d281d50,inset 0 1px 1px #ffe9bb}
  .folder-tab{position:absolute;top:-20px;left:-1px;border:1px solid #ad8048;border-bottom:0;border-radius:6px 8px 0 0;background:#e8cc92;padding:5px 15px 3px;font:bold 10px ui-monospace,monospace;letter-spacing:1.1px}
  .root-pin,.pin-handle{position:absolute;left:50%;border:0;background:radial-gradient(circle at 34% 28%,#f9ac80 0,#be5f43 30%,#8e3028 72%);border-radius:50%;box-shadow:2px 4px 3px #41251d70,inset 0 0 1px #79372a;transform:translateX(-50%);z-index:3}
  .root-pin{width:14px;height:14px;top:-6px}
  .root-portrait{width:76px;height:82px;flex:none;background:#fff6db;border:1px solid #a87b4f;padding:4px;transform:rotate(-4deg);box-shadow:1px 2px 3px #56351e33}
  .root-portrait img{width:100%;height:100%;object-fit:contain}
  .root-copy{min-width:0;flex:1}
  .file-label{display:block;font-size:9px;font-weight:700;letter-spacing:.5px;color:#845b36;text-transform:uppercase}
  .root-copy h2{font:700 20px/1.15 Georgia,serif;margin:4px 0 5px;letter-spacing:-.4px}
  .root-copy>span:not(.file-label){font-size:11px}
  .progress{margin-top:7px;height:5px;background:#b9926177;border-radius:6px;overflow:hidden}.progress span{display:block;background:#69774c;height:100%}
  .thread{position:absolute;z-index:1;height:2px;background:#9d382a;box-shadow:0px 2px 2px #4c201e65;transform-origin:left center;pointer-events:none}.thread.closed-thread{background:#6c704c}:global(.dark) .thread{background:#bd5e4c}:global(.dark) .thread.closed-thread{background:#a2a36c}
  .evidence{position:absolute;padding:16px 13px 10px;background:linear-gradient(166deg,#fff3d9,#f3e1bd);border:1px solid #ae895e;border-radius:2px;color:#402d21;box-shadow:2px 6px 10px #4a2e1e55,inset 0 1px #fff8e7;transform:rotate(var(--tilt));display:flex;flex-direction:column;gap:7px}
  .evidence.selected{outline:3px solid #ffde98;outline-offset:3px}
  .evidence.dragging{transform:none;box-shadow:5px 12px 20px #36251b90}
  .pin-handle{left:0;right:0;width:100%;height:44px;top:-12px;cursor:grab;touch-action:none;padding:0;border:0;border-radius:4px;background:transparent;box-shadow:none;transform:none}.pin-handle::after{content:"";position:absolute;top:4px;left:50%;width:20px;height:20px;transform:translateX(-50%);border:2px solid #b55843;border-radius:50%;background:radial-gradient(circle at 34% 28%,#f9ac80 0,#be5f43 30%,#8e3028 72%);box-shadow:2px 4px 3px #41251d70,inset 0 0 1px #79372a;box-sizing:border-box}
  .pin-handle:active{cursor:grabbing}
  .pin-handle:focus-visible{outline:3px solid #fce4a2;outline-offset:3px}
  .case-header{display:flex;justify-content:space-between;align-items:center;gap:5px;font: bold 10px ui-monospace,monospace;letter-spacing:.8px;color:#855e3e;border-bottom:1px solid #bc9b7180;padding-bottom:6px}
  .case-header .complete-label{color:#536744}
  .evidence-body{display:flex;align-items:center;gap:10px;border:0;background:transparent;padding:0;flex:1;min-height:0;text-align:left;color:#3f2c23;cursor:pointer}
  .mugshot{position:relative;flex:none;width:83px;height:89px;background:#fdf3dd;border:1px solid #c8a878;padding:3px 3px 9px;box-shadow:1px 2px 3px #613b2038;transform:rotate(-3deg)}
  .mugshot img{width:100%;height:100%;object-fit:contain;display:block}
  .case-title{font:700 16px/1.22 Georgia,serif;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;line-clamp:4;overflow-wrap:anywhere}
  .stamp{position:absolute;z-index:4;left:3%;right:3%;top:50%;transform:translateY(-50%) rotate(-20deg);display:flex;justify-content:center;align-items:center;height:65px;border:5px double #983b30;border-radius:5px;color:#983b30;background:#fff1d538;font:900 29px/1 Impact,"Arial Narrow",sans-serif;letter-spacing:.4px;opacity:.88;pointer-events:none;paint-order:stroke fill;-webkit-text-stroke:1.5px #f6e5c380;text-shadow:0 0 1px #913b3266}
  @media(prefers-reduced-motion:no-preference){.stamp{animation:stamp-in .16s ease-out}@keyframes stamp-in{from{transform:translateY(-50%) rotate(-20deg) scale(1.35);opacity:0}to{transform:translateY(-50%) rotate(-20deg) scale(1);opacity:.88}}}

  .case-footer{display:flex;align-items:center;justify-content:space-between;gap:4px;padding-top:6px;border-top:1px solid #bc9b7180}
  .metadata{font:11px/1.3 system-ui,sans-serif;color:#76563b}
  .case-check{display:flex;align-items:center;gap:4px;background:#e7d1a8;color:#5d412d;border:1px solid #bd9c6d;padding:5px 7px;border-radius:5px;font:600 12px system-ui;cursor:pointer;white-space:nowrap}
  .case-check.checked{color:#405b39;background:#d5d9b8;border-color:#a3ab77}.case-check span{font-size:10px}
  .empty-note{position:absolute;left:50%;top:219px;transform:translateX(-50%) rotate(1deg);width:min(255px,90%);background:#f6e7bb;color:#493320;box-shadow:3px 6px 12px #41271944;padding:25px 18px 18px;text-align:center}
  .tape{position:absolute;top:-10px;left:50%;width:80px;height:24px;background:#f4dc947b;transform:translateX(-50%) rotate(-4deg)}
  .empty-note h3{margin:0 0 7px;font:700 21px Georgia,serif}.empty-note p{font-size:13px;line-height:1.45}.empty-note button{font:600 13px system-ui;border:0;border-radius:5px;background:#7a4d31;color:#fff5df;cursor:pointer;padding:9px 15px}
  .zoom-controls{display:flex;gap:1px;align-items:center;border:1px solid var(--line);background:var(--surface);padding:2px;border-radius:8px}
  .zoom-controls button{border:0;background:transparent;border-radius:5px;padding:6px 9px;font:600 12px system-ui;color:var(--ink);cursor:pointer}
  .zoom-controls button:hover:not(:disabled){background:var(--soft)}.zoom-controls button:disabled{opacity:.4;cursor:default}.zoom-controls .zoom-value{min-width:54px}
  
  .dependency-thread{z-index:4;height:3px;background:repeating-linear-gradient(90deg,#437b8b 0 9px,transparent 9px 14px);box-shadow:none}.dependency-thread::after{content:"";position:absolute;right:0;top:-4px;border-left:10px solid #437b8b;border-top:5px solid transparent;border-bottom:5px solid transparent}:global(.dark) .dependency-thread{background:repeating-linear-gradient(90deg,#79b5c5 0 9px,transparent 9px 14px)}:global(.dark) .dependency-thread::after{border-left-color:#79b5c5}
  .visual-thread{height:3px;background:#a43b30;box-shadow:0 1px 2px #3d1b1466;opacity:.92}
  .crumb-thread{height:1.5px;background:#8a6942}
  .evidence.crumb{background:linear-gradient(140deg,#f6dfa1,#e8c77b);border-color:#ae8746;padding:12px 11px 8px;gap:4px}
  .crumb .case-header{padding-bottom:4px;font-size:9px}.crumb .mugshot{width:61px;height:65px;padding:2px 2px 6px;background:#f9eccb}.crumb .case-title{font-size:14px;line-height:1.18;line-clamp:3;-webkit-line-clamp:3;line-clamp:3}.crumb .case-footer{padding-top:4px}.crumb .metadata{font-size:10px}.crumb .stamp{font-size:25px;height:55px}
  
  :global(.dark) .viewport{background-color:#503725;background-image:radial-gradient(ellipse at 48% 38%,#b47b4266,transparent 75%),radial-gradient(ellipse at 14% 33%,#21150d88 .7px,transparent 1.2px),radial-gradient(ellipse at 71% 69%,#b9955b44 .8px,transparent 1.5px),radial-gradient(ellipse at 44% 48%,#30211666 1px,transparent 1.8px),linear-gradient(110deg,#695034,#322315 88%);background-size:100% 100%,7px 9px,11px 7px,13px 11px,100% 100%;background-position:center,var(--pan-x) var(--pan-y),var(--pan-x) var(--pan-y),var(--pan-x) var(--pan-y),center;background-repeat:no-repeat,repeat,repeat,repeat,no-repeat;box-shadow:inset 0 0 90px #140d09a0,inset 0 0 5px #1a100a}
  :global(.dark) .board-frame{border-color:#4d3523;box-shadow:0 0 0 1px #b57e4433,0 12px 35px #0008}
  :global(.dark) .evidence{background:linear-gradient(145deg,#fbe9c7,#dfbc85);box-shadow:2px 8px 17px #0d0906aa,inset 0 1px #ffe9bc}
  :global(.dark) .evidence.crumb{background:linear-gradient(145deg,#f0ce85,#d3aa61)}
  :global(.dark) .root-folder{background:#dcb36c;border-color:#a8773e;box-shadow:2px 8px 18px #0c0806b0,inset 0 1px #f7dda3}
  :global(.dark) .folder-tab{background:#dcb36c;border-color:#a8773e}
  :global(.dark) .visual-thread{background:#e28166}
  
  @media(max-width:840px){.viewport{max-height:none}}
  .immersive{position:absolute;inset:0}.immersive .board-frame{border:0;border-radius:0;height:100%;box-shadow:none}
  .board-controls{position:absolute;right:16px;bottom:16px;display:flex;gap:6px;z-index:12;filter:drop-shadow(0 3px 6px #21191155)}
  .board-status,.board-legend{position:absolute;left:50%;transform:translateX(-50%);z-index:11;background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:7px 12px;font-size:12px;box-shadow:0 3px 8px #21191133}
  .board-status{bottom:66px;display:flex;align-items:center;gap:8px}.board-legend{bottom:16px;left:90px;transform:none}
  .context-menu{position:absolute;z-index:20;width:180px;display:grid;gap:2px;background:var(--surface);padding:5px;border-radius:9px;border:1px solid var(--line);box-shadow:0 5px 18px #21191177}.context-menu button{font:inherit;text-align:left;padding:8px 10px;background:transparent;color:var(--ink);border:0;border-radius:5px;cursor:pointer}.context-menu button:hover{background:var(--soft)}
</style>
