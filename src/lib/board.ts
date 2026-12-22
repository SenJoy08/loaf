export type Point = { x: number; y: number; absolute?: boolean };
export type Placements = Record<string, Point>;

export const CARD_WIDTH = 244;
export const CARD_HEIGHT = 192;
export const BOARD_MIN_WIDTH = 300;
const GAP = 38;

export function boardLayout(width: number, ids: readonly string[], offsets: Placements = {}, minHeight = 460) {
  width = Math.max(BOARD_MIN_WIDTH, width);
  const columns = Math.max(1, Math.min(4, Math.floor((width - 36 + GAP) / (CARD_WIDTH + GAP))));
  const radial = width >= 1050 && ids.length >= 2 && ids.length <= 6;
  const rows = Math.ceil(ids.length / columns);
  const leftCount = Math.ceil(ids.length / 2);
  const rightCount = ids.length - leftCount;
  const radialHeight = leftCount * (CARD_HEIGHT + GAP) + 72;
  const height = Math.max(460, minHeight, radial ? radialHeight : 216 + rows * (CARD_HEIGHT + GAP) + 12);
  const rootY = radial ? Math.round(height / 2 - 65) : 39;
  const root = {x: width / 2, y: rootY + 80};
  const minY = radial ? 16 : 186;
  const positions: Placements = {};
  const defaults: Placements = {};
  ids.forEach((id, i) => {
    let base: Point;
    if (radial) {
      const isLeft = i < leftCount;
      const count = isLeft ? leftCount : rightCount;
      const index = isLeft ? i : i - leftCount;
      const distance = Math.min(width * .29, 600);
      const step = Math.min(280, (height - CARD_HEIGHT - 100) / Math.max(1, count - 1));
      base = {
        x: Math.round(width / 2 + (isLeft ? -distance : distance) - CARD_WIDTH / 2),
        y: Math.round((height - CARD_HEIGHT) / 2 + (index - (count - 1) / 2) * step)
      };
    } else {
      const row = Math.floor(i / columns);
      const count = Math.min(columns, ids.length - row * columns);
      const left = (width - (count * CARD_WIDTH + (count - 1) * GAP)) / 2;
      base = {x: Math.round(left + (i % columns) * (CARD_WIDTH + GAP)), y: 216 + row * (CARD_HEIGHT + GAP)};
    }
    defaults[id] = base;
    const offset = Object.hasOwn(offsets, id) ? offsets[id] : {x: 0, y: 0};
    positions[id] = offset.absolute ? {x: offset.x, y: offset.y} : {
      x: Math.max(12, Math.min(width - CARD_WIDTH - 12, base.x + offset.x)),
      y: Math.max(minY, Math.min(height - CARD_HEIGHT - 12, base.y + offset.y))
    };
  });
  return {width, height, positions, defaults, columns, rootY, root, minY, radial};
}

export function readPlacements(raw: string | null): Placements {
  if (!raw) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid board layout');
  return Object.fromEntries(Object.entries(parsed).filter(([, p]) =>
    p && typeof p === 'object' && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.absolute === undefined || typeof p.absolute === "boolean")
  ));
}

export type VisualLink = readonly [string, string];
export function readLinks(raw: string | null): VisualLink[] {
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Invalid visual links');
  const links: VisualLink[] = [];
  for (const item of parsed) {
    if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'string' || typeof item[1] !== 'string' || !item[0] || !item[1] || item[0] === item[1]) continue;
    const pair: VisualLink = item[0] < item[1] ? [item[0], item[1]] : [item[1], item[0]];
    if (!links.some(([a,b]) => a === pair[0] && b === pair[1])) links.push(pair);
  }
  return links;
}
export function toggleVisualLink(links: VisualLink[], a: string, b: string): VisualLink[] {
  if (!a || !b || a === b) return links;
  const pair: VisualLink = a < b ? [a,b] : [b,a];
  const existing = links.some(([x,y]) => x === pair[0] && y === pair[1]);
  return existing ? links.filter(([x,y]) => x !== pair[0] || y !== pair[1]) : [...links, pair];
}
export function fitZoom(width: number, height: number, worldWidth: number, worldHeight: number) {
  return Math.max(.25, Math.min(1, width/worldWidth, height/worldHeight));
}
export function stageGeometry(width: number, height: number, worldWidth: number, worldHeight: number, zoom: number) {
  return {
    width: Math.max(width, worldWidth*zoom),
    height: Math.max(height, worldHeight*zoom),
    x: Math.max(0, (width-worldWidth*zoom)/2),
    y: Math.max(0, (height-worldHeight*zoom)/2)
  };
}

// Absolute placements are world coordinates; legacy relative offsets still use the old layout.
export function placeCard(positions: Placements, id: string, point: Point): Placements {
  return {...positions, [id]: {x:point.x, y:point.y, absolute:true}};
}
export function pinVisible(placements: Placements, visible: Placements): Placements {
  return {...placements, ...Object.fromEntries(Object.entries(visible).map(([id,p]) => [id,{...p,absolute:true}]))};
}
export function worldPoint(screen: Point, camera: Point, zoom: number): Point {
  return {x:(screen.x-camera.x)/zoom, y:(screen.y-camera.y)/zoom};
}
export function zoomCamera(camera: Point, anchor: Point, oldZoom: number, newZoom: number): Point {
  const p=worldPoint(anchor,camera,oldZoom);
  return {x:anchor.x-p.x*newZoom,y:anchor.y-p.y*newZoom};
}
export function fitCamera(width: number, height: number, root: Point, positions: Placements) {
  const points=Object.values(positions);
  const left=Math.min(root.x-150,...points.map(p=>p.x))-35;
  const right=Math.max(root.x+150,...points.map(p=>p.x+CARD_WIDTH))+35;
  const top=Math.min(root.y-100,...points.map(p=>p.y))-35;
  const bottom=Math.max(root.y+80,...points.map(p=>p.y+CARD_HEIGHT),points.length?root.y+80:400)+35;
  const zoom=Math.min(1,width/(right-left),height/(bottom-top));
  return {zoom,camera:{x:width/2-(left+right)/2*zoom,y:height/2-(top+bottom)/2*zoom}};
}

export const BASKET_NODE = '@basket';
export const SAMPLE_NODE = '@example';
export function hasLink(links:VisualLink[],a:string,b:string):boolean {
  return links.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a));
}
export function toggleThread(links:VisualLink[],hidden:VisualLink[],base:VisualLink[],a:string,b:string) {
  const generated=hasLink(base,a,b);
  const shown=hasLink(links,a,b)||(generated&&!hasLink(hidden,a,b));
  let nextLinks=links, nextHidden=hidden;
  if(shown) {
    if(hasLink(links,a,b)) nextLinks=toggleVisualLink(links,a,b);
    if(generated&&!hasLink(hidden,a,b)) nextHidden=toggleVisualLink(hidden,a,b);
  } else if(generated) {
    if(hasLink(hidden,a,b)) nextHidden=toggleVisualLink(hidden,a,b);
  } else nextLinks=toggleVisualLink(links,a,b);
  return {links:nextLinks,hidden:nextHidden,shown:!shown};
}

// Each campaign occupies its own region on a shared world. Filtering is a
// projection of this layout, never a second set of card coordinates.
export type BoardGroup = {id:string;title:string;taskIds:string[]; allTaskIds?:string[]; total?:number; completed?:number; closed?:boolean};
// Only dependencies within a campaign shape its automatic layout. Cross-campaign
// prerequisites remain visible arrows but must not pull separate Loaves together.
export function localDependencies(ids:readonly string[],dependencies:readonly VisualLink[]):VisualLink[]{
  const members=new Set(ids);
  return dependencies.filter(([a,b])=>members.has(a)&&members.has(b));
}
export function sequenceLayout(width:number,ids:readonly string[],dependencies:readonly VisualLink[],minHeight=460){
  const edges=localDependencies(ids,dependencies);
  const incoming=new Map(ids.map(id=>[id,0]));
  const outgoing=new Map(ids.map(id=>[id,[] as string[]]));
  const connected=new Set<string>();
  for(const [a,b] of edges){incoming.set(b,incoming.get(b)!+1);outgoing.get(a)!.push(b);connected.add(a);connected.add(b);}
  // Stable topological order, prioritizing the next ready successor of the
  // previous node. Pure chains become consecutive grid cells.
  const pending=ids.filter(id=>connected.has(id));
  const order:string[]=[];
  while(pending.length){
    const last=order.at(-1);
    const preferred=last?outgoing.get(last)!.find(id=>incoming.get(id)===0&&pending.includes(id)):undefined;
    const next=preferred??pending.find(id=>incoming.get(id)===0);
    if(!next)break; // defensive fallback for malformed input, never loop.
    pending.splice(pending.indexOf(next),1);order.push(next);
    for(const to of outgoing.get(next)!)incoming.set(to,incoming.get(to)!-1);
  }
  order.push(...pending);
  const independent=ids.filter(id=>!connected.has(id));
  // Weakly connected prerequisite components should occupy separate lanes.
  const neighbors=new Map(ids.map(id=>[id,[] as string[]]));
  for(const [a,b] of edges){neighbors.get(a)!.push(b);neighbors.get(b)!.push(a);}
  const seen=new Set<string>(),components:string[][]=[];
  for(const id of order){
    if(seen.has(id))continue;
    const queue=[id],members=new Set([id]);seen.add(id);
    for(let i=0;i<queue.length;i++)for(const next of neighbors.get(queue[i])!){
      if(!seen.has(next)){seen.add(next);members.add(next);queue.push(next);}
    }
    components.push(order.filter(x=>members.has(x)));
  }
  const horizontal=64,vertical=70;
  const columns=Math.max(1,Math.min(4,Math.floor((width-36+horizontal)/(CARD_WIDTH+horizontal))));
  const separate=independent.length>0&&columns>=3;
  const chainColumns=separate?columns-1:columns;
  const totalWidth=columns*CARD_WIDTH+(columns-1)*horizontal;
  const left=(width-totalWidth)/2;
  const root={x:components.length>1?left+(chainColumns-1)*(CARD_WIDTH+horizontal)/2+CARD_WIDTH/2:left+CARD_WIDTH/2,y:119};
  const defaults:Placements={};
  const place=(id:string,column:number,row:number)=>defaults[id]={x:left+column*(CARD_WIDTH+horizontal),y:216+row*(CARD_HEIGHT+vertical)};
  let chainRows=0;
  if(components.length<=1){
    order.forEach((id,i)=>{
      const row=Math.floor(i/chainColumns),slot=i%chainColumns;
      place(id,row%2?chainColumns-1-slot:slot,row);
    });
    chainRows=Math.ceil(order.length/chainColumns);
  }else{
    // Small chains fit one vertical lane; longer ones snake within their own
    // two-column lane whenever room permits. Wrap whole components, not cards.
    let column=0,bandY=0,bandHeight=0;
    const laneWidth=chainColumns>=4?2:1;
    for(const component of components){
      const span=component.length>2?laneWidth:1;
      if(column+span>chainColumns){bandY+=bandHeight;column=0;bandHeight=0;}
      component.forEach((id,i)=>{
        const row=Math.floor(i/span),slot=i%span;
        place(id,column+(row%2?span-1-slot:slot),bandY+row);
      });
      bandHeight=Math.max(bandHeight,Math.ceil(component.length/span));column+=span;
    }
    chainRows=bandY+bandHeight;
  }
  independent.forEach((id,i)=>separate?place(id,columns-1,i):place(id,i%columns,chainRows+Math.floor(i/columns)));
  const rows=separate?Math.max(chainRows,independent.length):chainRows+Math.ceil(independent.length/columns);
  return {root,defaults,height:Math.max(minHeight,216+rows*(CARD_HEIGHT+vertical))};
}

// Terminate dependency arrows at the card edges rather than across artwork.
export function dependencyThread(from:Point,to:Point,fromCrumb=false,toCrumb=false){
  const a={x:from.x+CARD_WIDTH/2,y:from.y+CARD_HEIGHT/2},b={x:to.x+CARD_WIDTH/2,y:to.y+CARD_HEIGHT/2};
  const dx=b.x-a.x,dy=b.y-a.y;
  if(!dx&&!dy)return {from:a,to:b};
  const edge=(crumb:boolean)=>Math.min(dx?(CARD_WIDTH/2-(crumb?17:0)+4)/Math.abs(dx):Infinity,dy?(CARD_HEIGHT/2-(crumb?20:0)+4)/Math.abs(dy):Infinity);
  const start=edge(fromCrumb),end=edge(toCrumb);
  if(start+end>=1)return {from:{x:from.x+CARD_WIDTH/2,y:from.y+2},to:{x:to.x+CARD_WIDTH/2,y:to.y+2}};
  return {from:{x:a.x+dx*start,y:a.y+dy*start},to:{x:b.x-dx*end,y:b.y-dy*end}};
}
export function campaignLayout(width:number, groups:BoardGroup[], offsets:Placements={}, minHeight=460,dependencies:readonly VisualLink[]=[]) {
  const columns=groups.length>1?2:1;
  const hasSequence=groups.some(g=>g.id!==BASKET_NODE&&localDependencies(g.taskIds,dependencies).length);
  const minimum=hasSequence?940:540;
  const groupWidth=columns===1?Math.max(hasSequence?940:300,width):Math.max(minimum,(width-40)/2);
  const roots:Record<string,Point>={}, positions:Placements={}, defaults:Placements={};
  let y=0, rowHeight=0;
  groups.forEach((group,i)=>{
    const x=(i%columns)*(groupWidth+40);
    const edges=group.id===BASKET_NODE?[]:localDependencies(group.taskIds,dependencies);
    const local=edges.length?sequenceLayout(groupWidth,group.taskIds,edges,columns===1?minHeight:460):boardLayout(groupWidth,group.taskIds,{},columns===1?minHeight:460);
    const natural={x:x+local.root.x,y:y+local.root.y};
    const savedRoot=offsets[group.id];
    const root= savedRoot?.absolute?{x:savedRoot.x,y:savedRoot.y}:natural;
    roots[group.id]=root;
    const dx=root.x-natural.x,dy=root.y-natural.y;
    for(const id of group.taskIds){
      const base={x:x+local.defaults[id].x+dx,y:y+local.defaults[id].y+dy};
      defaults[id]=base;
      const saved=offsets[id];
      positions[id]=saved?.absolute?{x:saved.x,y:saved.y}:saved?{x:base.x+saved.x,y:base.y+saved.y}:base;
    }
    rowHeight=Math.max(rowHeight,local.height);
    if(i%columns===columns-1){y+=rowHeight+55;rowHeight=0;}
  });
  return {width:columns*groupWidth+(columns-1)*40,height:Math.max(minHeight,y+rowHeight),roots,positions,defaults};
}
export function fitCampaigns(width:number,height:number,roots:Point[],positions:Placements) {
  if(!roots.length)return {zoom:1,camera:{x:0,y:0}};
  const points=Object.values(positions);
  const left=Math.min(...roots.map(p=>p.x-150),...points.map(p=>p.x))-35;
  const right=Math.max(...roots.map(p=>p.x+150),...points.map(p=>p.x+CARD_WIDTH))+35;
  const top=Math.min(...roots.map(p=>p.y-110),...points.map(p=>p.y))-35;
  const bottom=Math.max(...roots.map(p=>p.y+80),...points.map(p=>p.y+CARD_HEIGHT))+35;
  const zoom=Math.min(1,width/(right-left),height/(bottom-top));
  return {zoom,camera:{x:width/2-(left+right)/2*zoom,y:height/2-(top+bottom)/2*zoom}};
}

// Translate the root and every campaign member with a single snapshot write.
// Previously pinned members outside this scope have their positions shifted as well.
export function groupDragOrigins(group:BoardGroup,layout:ReturnType<typeof campaignLayout>,offsets:Placements):Placements {
  const origins:Placements={[group.id]:layout.roots[group.id]};
  for(const id of group.allTaskIds??group.taskIds){
    if(layout.positions[id])origins[id]=layout.positions[id];
    else if(offsets[id]?.absolute)origins[id]=offsets[id];
  }
  return origins;
}
export function translateGroup(offsets:Placements,origins:Placements,dx:number,dy:number):Placements {
  return {...offsets,...Object.fromEntries(Object.entries(origins).map(([id,p])=>[id,{x:p.x+dx,y:p.y+dy,absolute:true}]))};
}
