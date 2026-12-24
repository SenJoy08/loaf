// @ts-nocheck -- standalone smoke harness uses dynamic DevTools JSON protocol.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile, mkdtemp, writeFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
const profile=await mkdtemp(path.join(os.tmpdir(),'loaf-edge-qa-'));
const edge=process.env.EDGE_PATH??'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const root=path.resolve('build');
const server=createServer(async (req,res)=>{
 try{
 const url=new URL(req.url,'http://localhost');const file=path.join(root,url.pathname==='/'?'index.html':url.pathname);
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.json':'application/json'};
 const data=await readFile(file);res.setHeader('Content-Type',types[path.extname(file)]??'application/octet-stream');res.end(data);
 }catch{res.statusCode=404;res.end();}
});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
let browser,ws;
try{
 await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r)});
 browser=spawn(edge,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=1440,900','about:blank'],{windowsHide:true,stdio:'ignore'});
 let port;
 for(let i=0;i<80&&!port;i++){try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0].trim()}catch{await pause(250)}}
 assert.ok(port,'Edge debug port unavailable');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let serial=0;const pending=new Map(),errors=[];
 ws.onmessage=e=>{const d=JSON.parse(e.data);if(d.id){const p=pending.get(d.id);pending.delete(d.id);d.error?p.reject(Error(d.error.message)):p.resolve(d.result)}else if(d.method==='Runtime.exceptionThrown')errors.push(d.params.exceptionDetails.exception?.description??d.params.exceptionDetails.text)};
 function call(method,params={}){return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));})}
 async function js(expression){const out=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(out.exceptionDetails)throw Error(out.exceptionDetails.exception?.description??out.exceptionDetails.text);return out.result.value}
 async function wait(expression){for(let i=0;i<60;i++){if(await js(expression))return;await pause(100)}throw Error('Timeout: '+expression)}
 async function click(selector){await wait('!!document.querySelector('+JSON.stringify(selector)+')');await js('document.querySelector('+JSON.stringify(selector)+').click()')}
 async function textButton(label){await wait('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==='+JSON.stringify(label)+')');await js('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==='+JSON.stringify(label)+').click()')}
 async function input(selector,value){await js('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))})()')}
 async function contextAction(label){await js('(()=>{const r=document.querySelector(".viewport").getBoundingClientRect();document.querySelector(".viewport").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:r.x+r.width*(.4+document.querySelectorAll(".evidence").length*.08),clientY:r.y+r.height*.7,button:2}))})()');await wait('!!document.querySelector(".context-menu")');await textButton(label)}
 async function settled(){await wait('!document.querySelector(".saving")')}
 await call('Runtime.enable');await call('Page.enable');await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
 await wait('!!document.querySelector(".root-folder")');
 await textButton('+ New Loaf');await input('#task-title','Alpha');await textButton('Create Loaf');await settled();
 await contextAction('+ New Loaf');await input('#task-title','Beta');await textButton('Create Loaf');await settled();
 await input('.loaf-filter','');await wait('document.querySelectorAll(".root-folder").length===3');
 assert.deepEqual(await js('Array.from(document.querySelectorAll(".root-folder h2")).map(e=>e.textContent).sort()'),['Alpha','Beta','The Bread Basket']);
 const alphaId=await js('Array.from(document.querySelectorAll(".loaf-filter option")).find(e=>e.textContent==="Alpha").value');
 await input('.loaf-filter',alphaId);await wait('document.querySelectorAll(".root-folder").length===1');
 // Create two real slices in Alpha, add a dependency and test completion gating.
 for(const name of ['First','Second']){await contextAction('+ New Slice');await input('#task-title',name);await textButton('Create slice');await settled();await wait('!!document.querySelector("[aria-label=\\\"View '+name+'\\\"]")')}
 await click('[aria-label="View Second"]');await click('.dependency-disclosure summary');const firstId=await js('Array.from(document.querySelectorAll("#dependency-choice option")).find(e=>e.textContent==="First").value');
 await input('#dependency-choice',firstId);await textButton('Add prerequisite');await settled();
 await wait('document.querySelector("[aria-label=\\\"Complete Second\\\"]").disabled');
 await click('[aria-label="Close details"]');await click('[aria-label="Complete First"]');await settled();await wait('!document.querySelector("[aria-label=\\\"Complete Second\\\"]").disabled');
 await input('.loaf-filter','');await wait('document.querySelectorAll(".root-folder").length===3');
 await click('[aria-label="Beta"]');await textButton('Focus Loaf');await wait('document.querySelectorAll(".root-folder").length===1');
 const betaId=await js('document.querySelector(".loaf-filter").value');
 const captureSpot=await js('(()=>{const r=document.querySelector(".viewport").getBoundingClientRect();return {x:r.x+r.width*.55,y:r.y+r.height*.45}})()');
 await js('document.querySelector(".viewport").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true,clientX:'+captureSpot.x+',clientY:'+captureSpot.y+',button:2}))');
 await textButton('+ New Slice');await wait('!!document.querySelector("#task-title")');
 assert.equal(await js('document.querySelector(".capture select").value'),betaId);
 await input('#task-title','Beta task');await textButton('Create slice');await settled();
 await wait('Array.from(document.querySelectorAll(".evidence-body")).some(e=>e.getAttribute("aria-label")==="View Beta task")');
 await input('.loaf-filter','');await wait('document.querySelectorAll(".root-folder").length===3');
 assert.equal(await js('document.querySelectorAll(".evidence").length'),3);
 await click('[aria-label="Fit board to view"]');await pause(250);
 // Drag a folder by its body at current zoom; no filter change and all members move equally.
 const pos=()=>js('Object.fromEntries(Array.from(document.querySelectorAll(".root-folder,.evidence")).map(e=>[e.getAttribute("aria-label")??e.querySelector(".case-title").textContent,[parseFloat(e.style.left),parseFloat(e.style.top)]]))');
 const before=await pos();
 const folder=await js('(()=>{const r=document.querySelector("[aria-label=Alpha]").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
 await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...folder});
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:folder.x+64,y:folder.y+35});
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:folder.x+64,y:folder.y+35});
 await settled();
 const after=await pos();assert.equal(Object.keys(after).length,Object.keys(before).length);
 const dx=after.Alpha[0]-before.Alpha[0],dy=after.Alpha[1]-before.Alpha[1];
 assert.ok(dx>10&&dy>10,JSON.stringify({dx,dy,folder,before,after}));
 for(const k of ['First','Second']){assert.ok(Math.abs(after[k][0]-before[k][0]-dx)<.1);assert.ok(Math.abs(after[k][1]-before[k][1]-dy)<.1);}
 assert.deepEqual(after.Beta,before.Beta);assert.deepEqual(after['Beta task'],before['Beta task']);
 assert.equal(await js('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="Link / unlink")'),false);await click('[aria-label="Alpha"]');await textButton('Link / unlink');await click('[aria-label="Link First"]');await settled();await wait('document.querySelector(".board-status").textContent.includes("removed")');
 await click('[aria-label="Close details"]');
 await click('[aria-label="Toggle theme"]');await settled();
 const repeat=await js('getComputedStyle(document.querySelector(".viewport")).backgroundRepeat');assert.equal(repeat,'no-repeat, repeat, repeat, repeat, no-repeat');
 const panBefore=await js('document.querySelector(".viewport").style.getPropertyValue("--pan-x")');
 const box=await js('(()=>{const r=document.querySelector(".viewport").getBoundingClientRect();for(let y=100;y<r.height-100;y+=35)for(let x=100;x<r.width-100;x+=35){if(document.elementFromPoint(r.x+x,r.y+y)?.matches(".viewport,.stage,.cork"))return {x:r.x+x,y:r.y+y}}})()');
 await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:box.x,y:box.y});
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:box.x+260,y:box.y+110});
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:box.x+260,y:box.y+110});
 assert.equal(await js('getComputedStyle(document.querySelector(".viewport")).backgroundRepeat'),repeat);
 assert.notEqual(await js('document.querySelector(".viewport").style.getPropertyValue("--pan-x")'),panBefore);
 // A real pointer right-click opens the menu, and Escape dismisses it.
 const blank=await js('(()=>{const r=document.querySelector(".viewport").getBoundingClientRect();for(let y=110;y<r.height-150;y+=40)for(let x=100;x<r.width-200;x+=40)if(document.elementFromPoint(r.x+x,r.y+y)?.matches(".viewport,.stage,.cork"))return {x:r.x+x,y:r.y+y}})()');
 await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'right',clickCount:1,...blank});
 await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'right',clickCount:1,...blank});
 await wait('!!document.querySelector(".context-menu")');
 await click('.context-menu button:last-child');
 // Select the card again so Return targets its centre rather than the context-menu anchor.
 await click('[aria-label="View First"]');await click('[aria-label="Close details"]');
 await click('[aria-label="Center on last interaction"]');
 assert.equal(await js('(()=>{const v=document.querySelector(".viewport").getBoundingClientRect(),r=Array.from(document.querySelectorAll(".evidence-body")).find(e=>e.getAttribute("aria-label")==="View First").closest(".evidence").getBoundingClientRect();return Math.abs((r.x+r.width/2)-(v.x+v.width/2))<10&&Math.abs((r.y+r.height/2)-(v.y+v.height/2))<10})()'),true);
 assert.equal(await js('document.querySelector(".viewport").clientHeight===innerHeight'),true);
 await click('[aria-label="View First"]');
 const screen=await call('Page.captureScreenshot',{format:'png'});
 const shot=process.env.LOAF_QA_SCREENSHOT??path.join(os.tmpdir(),'loaf-dark-board-qa.png');await writeFile(shot,Buffer.from(screen.data,'base64'));console.log('QA screenshot: '+shot);
 await call('Page.reload');await wait('!!document.querySelector(".root-folder")');await click('[aria-label="Investigation Board"]');await wait('document.querySelectorAll(".root-folder").length===3');
 assert.ok(await js('document.querySelectorAll(".evidence").length===3'));
 assert.ok(await js('!!document.querySelector("[aria-label=\\\"View Second\\\"]")'));
 const alphaPlacement=await pos();assert.deepEqual(alphaPlacement.Alpha,after.Alpha);
 await click('[aria-label="Alpha"]');await textButton('Focus Loaf');await wait('document.querySelectorAll(".root-folder").length===1');
 await click('[aria-label="View Second"]');await textButton('+ Add Crumb');await input('#task-title','Small step');await textButton('Create Crumb');await settled();
 await click('[aria-label="Complete Second"]');await settled();assert.equal(await js('!!document.querySelector(".closed-loaf")'),false);
 await click('[aria-label="Complete Small step"]');await settled();await wait('!document.querySelector(\'[aria-label="Alpha"]\')');
 await click('[aria-label="Campaign archive"]');await input('.loaf-filter',alphaId);
 await wait('document.querySelector(".loaf-management").textContent.includes("Case closed")');
 await textButton('Keep on grid');await settled();await wait('!!document.querySelector(".closed-loaf")');
 await click('[aria-label="Alpha"]');await textButton('Archive Loaf');await settled();await wait('!!document.querySelector(".loaf-management")');
 await call('Page.reload');await wait('!!document.querySelector(".root-folder")');
 await click('[aria-label="Archive"]');await input('.loaf-filter',alphaId);await wait('!!document.querySelector(\'[aria-label="Reopen Small step"]\')');
 await click('[aria-label="Reopen Small step"]');await settled();await wait('!document.querySelector(\'[aria-label="Reopen Small step"]\')');
 await click('[aria-label="Investigation Board"]');await wait('!!document.querySelector(\'[aria-label="Alpha"]\')');
 assert.deepEqual((await pos()).Alpha,alphaPlacement.Alpha);
 await input('.loaf-filter','');await click('[aria-label="Beta"]');await textButton('Focus Loaf');await wait('document.querySelectorAll(".root-folder").length===1');
 await contextAction('+ New Slice');await input('#task-title','Daily review');await textButton('Add optional details');
 await wait('Array.from(document.querySelectorAll(".capture select")).some(e=>Array.from(e.options).some(o=>o.value==="daily"))');
 await js('(()=>{const e=Array.from(document.querySelectorAll(".capture select")).find(e=>Array.from(e.options).some(o=>o.value==="daily"));e.value="daily";e.dispatchEvent(new Event("change",{bubbles:true}));})()');
 await textButton('Create slice');await settled();await wait(`!!document.querySelector('[aria-label="Complete Daily review"]')`);
 await click('[aria-label="Complete Daily review"]');await settled();
 await wait('Array.from(document.querySelectorAll(".evidence-body")).filter(e=>e.textContent.includes("Daily review")).length===2');
 assert.equal(await js(`document.querySelectorAll('[aria-label="Complete Daily review"]').length`),1);
 assert.equal(await js(`document.querySelectorAll('[aria-label="Reopen Daily review"]').length`),1);
 // Rename and dissolve a non-empty campaign without deleting its work.
 await textButton('Rename Loaf');await input('#task-title','Beta renamed');await textButton('Save Loaf');await settled();
 await wait(`!!document.querySelector('[aria-label="Beta renamed"]')`);
 await textButton('Delete Loaf');await textButton('Remove folder');await settled();
 await wait('Array.from(document.querySelectorAll(".evidence-body")).some(e=>e.textContent.includes("Beta task"))');
 await click('[aria-label="Inbox"]');await wait('!!document.querySelector("#brain-dump")');
 await input('#brain-dump','Review notes @tomorrow 5pm 45m #Alpha\nSubmit next Friday\nBuy notebooks');
 await textButton('Capture batch');await settled();await wait('document.querySelectorAll(".inbox-row").length===1');
 await textButton('Undo batch');await settled();await wait('document.querySelectorAll(".inbox-row").length===0');
 await input('#brain-dump','Review notes @tomorrow 5pm 45m #Alpha\nSubmit next Friday\nBuy notebooks');
 await textButton('Capture batch');await settled();await wait('document.querySelectorAll(".inbox-row").length===1');
 await call('Page.reload');await wait('!!document.querySelector(".root-folder")');await click('[aria-label="Inbox"]');await wait('document.querySelectorAll(".inbox-row").length===1');
 await textButton('Review');await input('#task-title','Submit assignment');await textButton('Create slice from capture');await settled();await wait('document.querySelectorAll(".inbox-row").length===0');
 await click('[aria-label="Investigation Board"]');await wait('Array.from(document.querySelectorAll(".evidence-body")).some(e=>e.textContent.includes("Submit assignment"))');
 await wait('Array.from(document.querySelectorAll(".evidence-body")).some(e=>e.textContent.includes("Review notes"))');
 // Verify timed capture and a recipe preview/edited template/instance.
 await click('[aria-label="View Review notes"]');await wait('document.querySelector(".detail").textContent.includes("17:00")');
 await click('[aria-label="Close details"]');
 await contextAction('Apply Recipe');await wait('!!document.querySelector(".recipe-builder")');
 await input('.recipe-builder input','Exam recipe campaign');
 await input('.recipe-builder textarea','Circuits\nGet calculator.');
 await textButton('Preview recipe');await wait('document.querySelectorAll(".recipe-row").length===5');
 await input('.recipe-row input','Review actual circuits');
 await input('.recipe-row input[type=number]','3');
 await textButton('Save as recipe');await settled();await wait('document.body.textContent.includes("Saved reusable recipe")');
 await textButton('Create campaign');await settled();await wait('document.querySelectorAll(".root-folder").length===1');
 await wait('Array.from(document.querySelectorAll(".evidence-body")).some(e=>e.textContent.includes("Review actual circuits"))');
 assert.equal(await js('document.querySelectorAll(".dependency-thread").length'),5);
 assert.equal(await js('document.querySelectorAll(".generated-thread").length'),2);
 assert.equal(await js('document.querySelectorAll(".evidence").length'),7);
 assert.ok(await js('!Array.from(document.querySelectorAll(".case-check")).find(b=>b.getAttribute("aria-label")==="Complete Get calculator").disabled'));
 await contextAction('Apply Recipe');await wait('!!document.querySelector(".recipe-builder")');
 assert.equal(await js('document.querySelector(".recipe-builder input").value'),"");
 assert.equal(await js('document.querySelector(".recipe-builder textarea").value'),"");
 assert.equal(await js('document.querySelectorAll(".recipe-row").length'),0);
 assert.equal(await js('document.querySelector(".recipe-builder input[type=date]").value'),"");
 assert.equal(await js('document.querySelector(".recipe-builder input[type=time]").value'),"");
 await input('.recipe-builder select','blank');await input('.recipe-builder input','Exact Snake');
 await input('.recipe-builder textarea','Step 1-1\nStep 1-2\nIndependent.\nStep 2-1\nStep 2-2');
 await textButton('Preview recipe');await wait('document.querySelectorAll(".recipe-row").length===5');
 await textButton('Create campaign');await settled();await wait('document.querySelectorAll(".root-folder").length===1');
 await wait('document.querySelectorAll(".evidence").length===5');
 assert.equal(await js('document.querySelectorAll(".dependency-thread").length'),2);
 assert.equal(await js('document.querySelectorAll(".generated-thread").length'),3);
 const snake=await pos();
 assert.ok(snake['Step 1-1'][0]===snake['Step 1-2'][0]&&snake['Step 2-1'][0]===snake['Step 2-2'][0]&&snake['Step 1-1'][0]<snake['Step 2-1'][0]&&snake['Step 1-1'][1]===snake['Step 2-1'][1]&&snake['Step 1-2'][1]>snake['Step 1-1'][1]&&snake['Step 2-2'][1]>snake['Step 2-1'][1]);
 assert.ok(!await js('Array.from(document.querySelectorAll(".case-check")).find(b=>b.getAttribute("aria-label")==="Complete Step 2-1").disabled'));
 assert.ok(!await js('Array.from(document.querySelectorAll(".case-check")).find(b=>b.getAttribute("aria-label")==="Complete Independent").disabled'));
 await writeFile(process.env.LOAF_RECIPE_SCREENSHOT??path.join(os.tmpdir(),'loaf-snake-qa.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
 // XP and reopening use the same persisted task mutation. Restore the award
 // instead of farming XP, and verify the profile and restart.
 const xp=()=>js('Number(document.querySelector(".xp-chip").textContent.match(/(\\d+) XP/)[1])');
 const beforeXp=await xp();
 await click('[aria-label="Complete Step 2-1"]');await settled();assert.equal(await xp(),beforeXp+30);
 await click('[aria-label="Reopen Step 2-1"]');await settled();assert.equal(await xp(),beforeXp);
 await click('[aria-label="Complete Step 2-1"]');await settled();assert.equal(await xp(),beforeXp+30);
 await click('[aria-label="Agency profile"]');await wait('!!document.querySelector(".profile-panel")');
 assert.ok(await js('document.querySelector(".xp-total").textContent.includes("'+(beforeXp+30)+' XP")'));
 assert.ok(await js('Array.from(document.querySelectorAll(".reward-row")).some(r=>r.textContent.includes("Step 2-1")&&r.textContent.includes("-30 XP"))'));
 await writeFile(process.env.LOAF_PROFILE_SCREENSHOT??path.join(os.tmpdir(),'loaf-profile-qa.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));


 await call('Page.reload');await wait('!!document.querySelector(".root-folder")');assert.equal(await xp(),beforeXp+30);await click('[aria-label="Investigation Board"]');await contextAction('Apply Recipe');await wait('Array.from(document.querySelectorAll(".recipe-builder option")).some(e=>e.textContent.includes("(saved)"))');
 // Assisted calendar proposes from actual tasks without modifying persisted data.
 await click('[aria-label="Calendar"]');await wait('!!document.querySelector(".planner")');
 assert.ok(await js('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==="Preview plan").disabled'));
 // Pick an exact time with the shared wheels, and choose today's date on the mini calendar.
 await click('.planner .picker-trigger');
 await click('[aria-label="Hour"] [role="option"]:nth-child(13)');
 await click('[aria-label="Minute"] [role="option"]:nth-child(39)');
 await click('[aria-label="AM/PM"] [role="option"]:nth-child(3)');
 await click('.picker-popover .done');
 assert.equal(await js('document.querySelector(".planner input[type=time]").value'),'12:37');
 await click('.planner .picker-trigger');
 const wheelPoint=await js('(()=>{const r=document.querySelector(\'[aria-label="Minute"]\').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
 await call('Input.dispatchMouseEvent',{type:'mouseWheel',...wheelPoint,deltaX:0,deltaY:120});
 await wait('document.querySelector(\'[aria-label="Minute"] [aria-selected="true"]\').textContent!=="37"');
 await pause(250);
 const chosenMinute=await js('document.querySelector(\'[aria-label="Minute"] [aria-selected="true"]\').textContent');
 await click('.picker-popover .done');
 assert.equal(await js('document.querySelector(".planner input[type=time]").value'),'12:'+chosenMinute);

 await click('.planner .picker-field[aria-label="Date"] .picker-trigger');
 await click('[aria-label="Next month"]');await click('[aria-label="Previous month"]');await textButton('Today');
 assert.ok(await js('document.querySelector(".planner input[type=date]").value'));
 const beforeCalendar=await js('localStorage.getItem("loaf-repository-v1")');
 await input('.planner .sheet input[type=time]','00:00');
 await input('.planner .settings-grid section:first-child .fields > :nth-child(2) input','23:59');
 await input('.planner .settings-grid section:first-child input[type=number]','120');
 await input('.planner .settings-grid section:nth-child(2) label:first-child input','QA appointment');
 await input('.planner .settings-grid section:nth-child(2) .fields > :nth-child(4) input','09:00');
 await input('.planner .settings-grid section:nth-child(2) .fields > :nth-child(5) input','10:00');
 await textButton('Add commitment');await wait('document.querySelector(".commitment")?.textContent.includes("QA appointment")');
 await textButton('Preview plan');await wait('document.querySelectorAll(".calendar-day").length===7');
 assert.ok(await js('document.querySelectorAll(".calendar-block.work").length>0'));
 assert.ok(await js('Array.from(document.querySelectorAll(".calendar-block.reserved")).some(e=>e.textContent.includes("QA appointment"))'));
 assert.equal(await js('localStorage.getItem("loaf-repository-v1")'),beforeCalendar);
 await writeFile(process.env.LOAF_CALENDAR_SCREENSHOT??path.join(os.tmpdir(),'loaf-calendar-qa.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await textButton('Approve plan');await settled();await wait('!!JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar');
 const approvedCalendar=await js('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar');
 assert.ok(approvedCalendar.sessions.length>0);assert.equal(approvedCalendar.availability.dailyLimit,120);
 await textButton('Undo plan');await settled();await wait('!JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar');
 // Undo removed the first plan and restored its unconfigured availability. Configure and approve again.
 await input('.planner .sheet input[type=time]','00:00');
 await input('.planner .settings-grid section:first-child .fields > :nth-child(2) input','23:59');
 await input('.planner .settings-grid section:first-child input[type=number]','120');
 await textButton('Preview plan');await textButton('Approve plan');await settled();await wait('!!JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar');
 const lockId=await js('(()=>{const s=JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot;return s.calendar.sessions.find(x=>s.workspace.tasks.find(t=>t.id===x.taskId)?.title!=="Independent"&&!s.dependencies?.some(([a,b])=>b===x.taskId&&!s.workspace.tasks.find(t=>t.id===a)?.completed)).id})()');
 async function rightClickSession(id){
  const point=await js('(()=>{const e=document.querySelector(\'[data-session-id="'+id+'"]\');e.scrollIntoView({block:"center",inline:"nearest"});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'right',clickCount:1,...point});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'right',clickCount:1,...point});
  await wait('!!document.querySelector(".session-menu")');
 }
 assert.equal(await js('document.querySelectorAll(".calendar-day button.lock").length'),0);
 await rightClickSession(lockId);await textButton('Lock');await settled();await wait('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar.sessions.some(s=>s.id==="'+lockId+'"&&s.locked)');
 const lockedBefore=await js('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar.sessions.find(s=>s.id==="'+lockId+'")');
 await textButton('Fix My Day');await textButton('Approve plan');await settled();
 assert.deepEqual(await js('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar.sessions.find(s=>s.id==="'+lockId+'")'),lockedBefore);
 await call('Page.reload');await wait('!!document.querySelector(".root-folder")');await click('[aria-label="Calendar"]');await wait('!!document.querySelector("[data-session-id]")');
 assert.ok(await js('document.querySelector(\'[data-session-id="'+lockId+'"]\').textContent.includes("Locked")'));
 await rightClickSession(lockId);await wait('document.querySelector(".session-menu").textContent.includes("Unlock")');
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape'});
 const dragInfo=await js('(()=>{const s=JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot;const task=s.workspace.tasks.find(t=>t.title==="Independent"&&!t.completed);const block=s.calendar.sessions.find(x=>x.taskId===task?.id&&!x.locked);if(!block)return null;const d=new Date(block.start*60000),minute=d.getHours()*60+d.getMinutes();for(const track of Array.from(document.querySelectorAll(".calendar-day")).reverse()){const date=track.dataset.day;if(date===block.day)continue;const start=new Date(date+"T00:00:00").getTime()/60000+minute,end=start+block.end-block.start;const others=s.calendar.sessions.filter(x=>x.id!==block.id);if(start>Date.now()/60000&&others.filter(x=>x.day===date).reduce((n,x)=>n+x.end-x.start,0)+end-start<=120&&!others.some(x=>x.start<end+25&&x.end>start-25))return {id:block.id,date,start,minute};}return null})()');
 if(!dragInfo)console.log('Calendar drag fixture',await js('(()=>{const s=JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot;return {tasks:s.workspace.tasks.map(t=>({title:t.title,id:t.id,completed:t.completed,due:t.dueDate})),sessions:s.calendar.sessions,days:Array.from(document.querySelectorAll(".calendar-day")).map(t=>t.dataset.day)}})()'));
 assert.ok(dragInfo,'Need a free slot for an independent task');
 async function pointerDrag(points){
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...points.from});
  for(let i=1;i<=8;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:points.from.x+(points.to.x-points.from.x)*i/8,y:points.from.y+(points.to.y-points.from.y)*i/8});
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...points.to});
 }
 const agendaPoints=await js('(()=>{const b=document.querySelector(\'[data-session-id="'+dragInfo.id+'"]\');b.scrollIntoView({block:"center",inline:"nearest"});const r=b.getBoundingClientRect(),t=document.querySelector(\'.calendar-day[data-day="'+dragInfo.date+'"]\').getBoundingClientRect();return {from:{x:r.x+r.width/2,y:r.y+r.height/2},to:{x:t.x+t.width/2,y:t.y+55}}})()');
 await pointerDrag(agendaPoints);await settled();await wait('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar.sessions.some(s=>s.id==="'+dragInfo.id+'"&&s.start==='+dragInfo.start+')');
 await textButton('Hourly grid');await wait('document.querySelectorAll(".time-track").length===7');
 const newMinute=Math.max(15,Math.min(1410,Math.round(dragInfo.minute/15)*15+(dragInfo.minute<1200?60:-60)));
 const targetStart=dragInfo.start-dragInfo.minute+newMinute;
 const gridPoints=await js('(()=>{const b=document.querySelector(\'[data-session-id="'+dragInfo.id+'"]\');b.scrollIntoView({block:"center",inline:"nearest"});const r=b.getBoundingClientRect(),t=b.closest(".time-track").getBoundingClientRect();return {from:{x:r.x+r.width/2,y:r.y+5},to:{x:r.x+r.width/2,y:t.y+t.height*'+newMinute+'/1440+5}}})()');
 await pointerDrag(gridPoints);await settled();await wait('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar.sessions.some(s=>s.id==="'+dragInfo.id+'"&&s.start==='+targetStart+')');
 await call('Page.reload');await wait('!!document.querySelector(".root-folder")');
 assert.ok(await js('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.calendar.sessions.some(s=>s.id==="'+dragInfo.id+'"&&s.start==='+targetStart+')'));
 if(process.env.LOAF_GRID_SCREENSHOT)await writeFile(process.env.LOAF_GRID_SCREENSHOT,Buffer.from((await call("Page.captureScreenshot",{format:"png"})).data,"base64"));
 // Notes are independent of task progression and survive placement/restart.
 const readSnapshot=()=>js('JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot');
 const notesBefore=await readSnapshot();
 await click('[aria-label="Notes"]');await textButton('+ New note');
 await input('[aria-label="Note title"]','QA field research');
 await input('[aria-label="Note body"]','# Findings\n**Important** <img src=x onerror=alert(1)>\n[Reference](https://example.com)');
 const linkedId=notesBefore.workspace.tasks.find(t=>t.title==='Independent').id;
 await input('[aria-label="Link to case"]',linkedId);await textButton('Link case');
 await click('.note-editor input[type=checkbox]');await textButton('Preview');
 assert.equal(await js('document.querySelector(".preview strong").textContent'),'Important');
 assert.equal(await js('document.querySelectorAll(".preview img").length'),0);
 assert.ok(await js('document.querySelector(".preview").textContent.includes("https://example.com")'));
 await textButton('Save note');await settled();await wait('!!document.querySelector(".note-sheet")');
 const note= (await readSnapshot()).notes.find(n=>n.title==='QA field research');assert.ok(note.pinned);assert.deepEqual(note.targets,[linkedId]);
 assert.deepEqual((await readSnapshot()).workspace,notesBefore.workspace);
 await input('[aria-label="Search notes"]','no matching text');await wait('!document.querySelector(".note-sheet")');
 await input('[aria-label="Search notes"]','Independent');await wait('!!document.querySelector(".note-sheet")');
 await click('[aria-label="Investigation Board"]');await input('.loaf-filter','');await wait('!!document.querySelector(".note-card")');
 await click('[aria-label="Fit board to view"]');await wait('!!document.querySelector(".note-thread")');
 await writeFile(path.join(os.tmpdir(),'loaf-notes-board-qa.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
 const noteDrag=await js('(()=>{const r=document.querySelector(".note-handle").getBoundingClientRect();return {from:{x:r.x+r.width/2,y:r.y+r.height/2},to:{x:r.x+r.width/2+35,y:r.y+r.height/2+30}}})()');
 await pointerDrag(noteDrag);await settled();
 await wait('!!JSON.parse(localStorage.getItem("loaf-repository-v1")).snapshot.all['+JSON.stringify(note.id)+']');
 const notePosition=(await readSnapshot()).all[note.id];
 await contextAction('+ New Note');await input('[aria-label="Note title"]','QA board note');await textButton('Save note');await settled();
 await call('Page.reload');await wait('!!document.querySelector(".root-folder")');await click('[aria-label="Notes"]');
 await click('[aria-label="Open note QA field research"]');await click('[aria-label="Unlink Independent"]');await textButton('Save note');await settled();
 assert.deepEqual((await readSnapshot()).notes.find(n=>n.id===note.id).targets,[]);
 assert.deepEqual((await readSnapshot()).all[note.id],notePosition);
 await click('[aria-label="Open note QA board note"]');await textButton('Delete note');await textButton('Confirm delete');await settled();
 assert.equal((await readSnapshot()).notes.length,1);
 assert.deepEqual((await readSnapshot()).workspace,notesBefore.workspace);
 // Exercise island's separate query entry and read-only bridge via isolated mock.
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`window.__islandCalls=[];window.__TAURI__={core:{invoke:async(cmd,args)=>{window.__islandCalls.push({cmd,args});if(cmd==='island_read')return {theme:'dark',available:true,card:{id:'test-case',title:'Island test case',label:'In session',start:Math.floor(Date.now()/60000),end:Math.floor(Date.now()/60000)+25},next:{id:'next-case',title:'Next test case',label:'Next session',start:Math.floor(Date.now()/60000)+35,end:Math.floor(Date.now()/60000)+60}};if(cmd==='island_action')return;throw new Error('Unexpected island command '+cmd)}}};`});
 await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/?island=1'});await wait('document.querySelector(".island.dark")?.textContent.includes("Island test case")');
 assert.equal(await js('document.querySelectorAll(".app").length'),0);
 assert.equal(await js('document.querySelector(".island").getBoundingClientRect().width'),184);
 assert.equal(await js('document.querySelector(".island").getBoundingClientRect().x'),0);
 assert.equal(await js('getComputedStyle(document.querySelector(".island"),"::after").borderTopStyle'),'solid');
 assert.equal(await js('getComputedStyle(document.querySelector(".island"),"::after").borderTopWidth'),'3px');
 assert.equal(await js('getComputedStyle(document.querySelector(".island")).borderTopLeftRadius'),'6px');
 assert.equal(await js('getComputedStyle(document.body).backgroundColor'),'rgb(146, 119, 91)');
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:80,y:18});await wait('!!document.querySelector(".island.expanded")');
 assert.equal(await js('document.querySelector(".island").getBoundingClientRect().width'),312);
 assert.equal(await js('getComputedStyle(document.querySelector(".island")).borderTopLeftRadius'),'6px');
 assert.ok(await js('document.querySelector(".schedule").textContent.includes("Next test case")'));
 await writeFile(path.join(process.env.LOAF_ISLAND_QA_DIR??os.tmpdir(),'loaf-island-expanded-qa.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:312,height:150,scale:1}})).data,'base64'));
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:600,y:400});await wait('!document.querySelector(".island.expanded")');
 await writeFile(path.join(process.env.LOAF_ISLAND_QA_DIR??os.tmpdir(),'loaf-island-pill-qa.png'),Buffer.from((await call('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:184,height:36,scale:1}})).data,'base64'));
 await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:80,y:18});await wait('!!document.querySelector(".island.expanded")');
 await click('.view');await textButton('+ Slice');await click('[aria-label="Reset island position"]');await click('[aria-label="Hide island"]');
 await wait('window.__islandCalls.some(x=>x.cmd==="island_action"&&x.args.action==="hide")');
 assert.deepEqual(await js('window.__islandCalls.filter(x=>x.cmd==="island_action").map(x=>x.args.action)'),['expand','collapse','expand','inspect','capture','reset','collapse','hide']);
 assert.ok(await js('window.__islandCalls.every(x=>["island_read","island_action"].includes(x.cmd))'));
 assert.deepEqual(errors,[]);
 console.log('Edge smoke passed: all/individual Loaves, real capture, persisted dependency and blocked completion, dark viewport nonrepeating lighting, pan, group drag and restart, campaign closure/reopen, recurring occurrence, safe Loaf rename/delete, batch capture/undo/review/reload, deadline time, editable multi-session recipe and persisted template; full-screen canvas, contextual menu, selective link action, Return camera, assisted calendar approval/undo, context-menu lock/recovery/restart, date and wheel controls, real pointer Agenda and Hourly grid drag/reload; note creation, Markdown safety, links, search, pointer drag, restart and deletion.');
}catch(e){console.error(e);process.exitCode=1;}finally{try{ws?.close()}catch{};browser?.kill();server.close();}
