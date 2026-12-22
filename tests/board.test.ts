import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boardLayout, campaignLayout, sequenceLayout, dependencyThread, fitCampaigns, groupDragOrigins, translateGroup, readPlacements, readLinks, toggleVisualLink, toggleThread, BASKET_NODE, fitZoom, stageGeometry, placeCard, pinVisible, worldPoint, zoomCamera, fitCamera, CARD_WIDTH, CARD_HEIGHT} from '../src/lib/board.ts';

test('auto-layout centers a row, uses stable task ids and avoids initial overlap', () => {
  const layout = boardLayout(900, ['a','b','c','d']);
  assert.equal(layout.columns,3);
  assert.ok(layout.positions.b.x - layout.positions.a.x > CARD_WIDTH);
  assert.ok(layout.positions.d.y - layout.positions.a.y > CARD_HEIGHT);
  assert.equal(layout.positions.d.x, (900-CARD_WIDTH)/2);
});
test('manual offsets respect bounds and resize into a single column', () => {
  const layout = boardLayout(320, ['one','two'], {one:{x:-900,y:-900}, two:{x:999,y:999}});
  assert.equal(layout.columns,1);
  assert.equal(layout.positions.one.x,12);
  assert.equal(layout.positions.one.y,186);
  assert.equal(layout.positions.two.x,320-CARD_WIDTH-12);
  assert.equal(layout.positions.two.y,layout.height-CARD_HEIGHT-12);
});
test('saved board positions round trip independently of workspace data', () => {
  assert.deepEqual(readPlacements('{"a":{"x":42,"y":-12},"bad":{"x":"no","y":0}}'), {a:{x:42,y:-12}});
  assert.deepEqual(readPlacements(null), {});
  assert.throws(() => readPlacements('[]'));
  assert.throws(() => readPlacements('bad json'));
});
test('wide investigation board fans six cases around a centered folder', () => {
 const l = boardLayout(1800, ['a','b','c','d','e','f'], {}, 850);
 assert.equal(l.radial,true);
 assert.ok(l.positions.a.x + CARD_WIDTH < l.root.x - 136);
 assert.ok(l.positions.d.x > l.root.x + 136);
 assert.ok(l.positions.b.y - l.positions.a.y > CARD_HEIGHT);
 assert.equal(l.height,850);
});

test('decorative visual links are unordered, toggleable and never self links', () => {
  const links = toggleVisualLink([], 'b', 'a');
  assert.deepEqual(links,[['a','b']]);
  assert.deepEqual(toggleVisualLink(links,'a','a'),links);
  assert.deepEqual(toggleVisualLink(links,'a','b'),[]);
  assert.deepEqual(readLinks('[["a","b"],["b","a"],["c","c"],[2,"z"]]'),links);
  assert.throws(()=>readLinks('{}'));
});
test('fit and stage geometry center zoomed-out worlds and allow scrolling when enlarged', () => {
  assert.equal(fitZoom(800,400,1600,800),.5);
  assert.equal(fitZoom(800,400,600,300),1);
  assert.deepEqual(stageGeometry(800,400,800,400,0.5),{width:800,height:400,x:200,y:100});
  assert.deepEqual(stageGeometry(800,400,800,400,1.5),{width:1200,height:600,x:0,y:0});
});
test('absolute placement survives resize, other task insertion and negative coordinates',()=>{
  const saved=placeCard({},'a',{x:-1600,y:2600});
  assert.deepEqual(boardLayout(1800,['a'],saved).positions.a,{x:-1600,y:2600});
  assert.deepEqual(boardLayout(320,['b','a'],saved).positions.a,{x:-1600,y:2600});
  assert.deepEqual(readPlacements(JSON.stringify(saved)),saved);
  const old=boardLayout(800,['a','b'],{a:{x:25,y:12}});
  const pinned=pinVisible({},old.positions);
  assert.deepEqual(boardLayout(400,['c','b','a'],pinned).positions.a,old.positions.a);
});
test('camera zoom preserves anchor and fit includes distant positions in all directions',()=>{
  const camera={x:830,y:-270}, screen={x:280,y:155};
  const world=worldPoint(screen,camera,1.25);
  const after=zoomCamera(camera,screen,1.25,.7);
  assert.ok(Math.abs(worldPoint(screen,after,.7).x-world.x)<1e-9);
  assert.ok(Math.abs(worldPoint(screen,after,.7).y-world.y)<1e-9);
  const points={a:{x:-3800,y:2200},b:{x:5000,y:-1000}};
  const fit=fitCamera(1200,600,{x:400,y:80},points);
  for(const p of Object.values(points)){
    assert.ok(p.x*fit.zoom+fit.camera.x>=0);
    assert.ok((p.x+CARD_WIDTH)*fit.zoom+fit.camera.x<=1200);
    assert.ok(p.y*fit.zoom+fit.camera.y>=0);
    assert.ok((p.y+CARD_HEIGHT)*fit.zoom+fit.camera.y<=600);
  }
});

test('generated root and parent threads toggle persistently without changing hierarchy',()=>{
  const base:[string,string][]=[[BASKET_NODE,'slice'],['slice','crumb']];
  const off=toggleThread([],[],base,BASKET_NODE,'slice');
  assert.equal(off.shown,false);
  assert.deepEqual(off.hidden,[[BASKET_NODE,'slice']]);
  const on=toggleThread(off.links,off.hidden,base,'slice',BASKET_NODE);
  assert.equal(on.shown,true); assert.deepEqual(on.hidden,[]);
  const both=toggleThread([['crumb','slice']],[],base,'slice','crumb');
  assert.deepEqual(both.links,[]); assert.deepEqual(both.hidden,[['crumb','slice']]);
  const custom=toggleThread([],both.hidden,base,'crumb','other');
  assert.deepEqual(custom.links,[['crumb','other']]); assert.deepEqual(custom.hidden,both.hidden);
});

test('all campaigns including empty loaves receive distinct roots and independent default regions',()=>{
  const groups=[{id:'@basket',title:'Basket',taskIds:['unassigned']},{id:'a',title:'Alpha',taskIds:['slice-a','crumb-a']},{id:'b',title:'Beta',taskIds:['slice-b']},{id:'c',title:'Empty',taskIds:[]}];
  const layout=campaignLayout(1240,groups,{});
  assert.equal(Object.keys(layout.roots).length,4);
  assert.equal(new Set(Object.values(layout.roots).map(p=>JSON.stringify(p))).size,4);
  assert.ok(layout.positions['slice-a'].x>layout.positions.unassigned.x);
  assert.ok(layout.positions['slice-b'].y>layout.positions.unassigned.y);
  const saved=campaignLayout(1240,groups,{'slice-a':{x:-900,y:1500,absolute:true}});
  assert.deepEqual(saved.positions['slice-a'],{x:-900,y:1500});
  const fit=fitCampaigns(1240,500,Object.values(saved.roots),saved.positions);
  for(const p of Object.values(saved.roots)) {
    assert.ok(p.x*fit.zoom+fit.camera.x>=0 && p.x*fit.zoom+fit.camera.x<=1240);
    assert.ok(p.y*fit.zoom+fit.camera.y>=0 && p.y*fit.zoom+fit.camera.y<=500);
  }
});

test('moving a campaign translates root and all members without moving other campaigns',()=>{
  const group={id:'a',title:'Alpha',taskIds:['one','crumb'],allTaskIds:['one','crumb','hidden']};
  const groups=[group,{id:'b',title:'Beta',taskIds:['two']}];
  const offsets={one:{x:100,y:200,absolute:true},hidden:{x:50,y:60,absolute:true},two:{x:800,y:100,absolute:true}};
  const before=campaignLayout(1200,groups,offsets);
  const moved=translateGroup(offsets,groupDragOrigins(group,before,offsets),125,-90);
  const after=campaignLayout(1200,groups,moved);
  for(const id of group.taskIds)assert.deepEqual(after.positions[id],{x:before.positions[id].x+125,y:before.positions[id].y-90});
  assert.deepEqual(after.roots.a,{x:before.roots.a.x+125,y:before.roots.a.y-90});
  assert.deepEqual(after.roots.b,before.roots.b);
  assert.deepEqual(after.positions.two,before.positions.two);
  assert.deepEqual(moved.hidden,{x:175,y:-30,absolute:true});
});

test('dependency layout snakes in prerequisite order, with standalone tasks in their own column',()=>{
 const ids=['d','side','c','b','a','e'];
 const edges=[['a','b'],['b','c'],['c','d'],['d','e']] as const;
 const layout=sequenceLayout(940,ids,edges);
 const p=layout.defaults;
 assert.ok(p.a.x<p.b.x&&p.a.y===p.b.y);
 assert.equal(p.b.x,p.c.x);assert.ok(p.c.y>p.b.y);
 assert.ok(p.d.x<p.c.x&&p.d.y===p.c.y);
 assert.equal(p.d.x,p.e.x);assert.ok(p.e.y>p.d.y);
 assert.ok(p.side.x>Math.max(p.a.x,p.b.x));
 const points=Object.values(p);
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)assert.ok(Math.abs(points[i].x-points[j].x)>=CARD_WIDTH||Math.abs(points[i].y-points[j].y)>=CARD_HEIGHT);
 const chain={id:'loaf',title:'Chain',taskIds:ids};
 const groups=[{id:BASKET_NODE,title:'Basket',taskIds:['external']},chain];
 const pinned=campaignLayout(1440,groups,{loaf:{x:-200,y:500,absolute:true},b:{x:400,y:-100,absolute:true}},800,[...edges,['external','side']]);
 assert.deepEqual(pinned.positions.b,{x:400,y:-100});
 assert.deepEqual(pinned.roots.loaf,{x:-200,y:500});
 assert.ok(pinned.positions.a.x<pinned.positions.side.x);
 const horizontal=dependencyThread(p.a,p.b),vertical=dependencyThread(p.b,p.c);
 assert.ok(horizontal.from.x>p.a.x+CARD_WIDTH&&horizontal.to.x<p.b.x);
 assert.ok(vertical.from.y>p.b.y+CARD_HEIGHT&&vertical.to.y<p.c.y);
});

test('multiple prerequisite chains have separate top-aligned lanes and a standalone lane',()=>{
 const p=sequenceLayout(940,['a','b','side','c','d'],[['a','b'],['c','d']]).defaults;
 assert.equal(p.a.y,p.c.y);
 assert.equal(p.a.x,p.b.x);assert.equal(p.c.x,p.d.x);
 assert.ok(p.a.x<p.c.x&&p.c.x<p.side.x);
 assert.ok(p.b.y>p.a.y&&p.d.y>p.c.y);
});
