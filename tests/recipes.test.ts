import {test} from 'node:test';
import assert from 'node:assert/strict';
import {builtInRecipes,generateRecipe,instantiateRecipe,validateRecipe,detachRecipeStep} from '../src/lib/recipes.ts';
import {createTask,isToday,toggleRecurringTask} from '../src/lib/tasks.ts';
import {emptySnapshot,browserRepository} from '../src/lib/repository.ts';
test('all built-in recipes generate editable steps; exam topics are only supplied by user',()=>{
 for(const r of builtInRecipes){const recipe={...r,steps:generateRecipe(r.id,['Topic A','Topic B'])};validateRecipe(recipe);assert.ok(recipe.steps.length);}
 assert.throws(()=>generateRecipe('exam',[]),/topics/);
 const steps=generateRecipe('exam',['Circuits']);assert.deepEqual(steps.map(s=>s.title),['Review Circuits','Practice Circuits','Take a mock test','Final revision']);
 assert.throws(()=>validateRecipe({id:'r',title:'bad',steps:[{...steps[0],after:steps[1].id},...steps.slice(1)]}),/earlier/);
});
test('recipe instances use fresh identities and internal dependencies, deadline times persist, no fabricated calendar blocks',async()=>{
 const recipe={id:'r',title:'Exam',steps:generateRecipe('exam',['Circuits'])};
 const a=instantiateRecipe(recipe,'Physics','2026-12-28','2026-12-22','18:00');
 const b=instantiateRecipe(recipe,'Physics',null,'2026-12-22');
 assert.notEqual(a.loaf.id,b.loaf.id);assert.ok(a.tasks.every(t=>t.loafId===a.loaf.id&&t.dueTime==='18:00'));assert.ok(b.tasks.every(t=>t.due===null));
 const ids=new Set(a.tasks.map(t=>t.id));assert.ok(a.dependencies.every(([x,y])=>ids.has(x)&&ids.has(y)));assert.ok(b.tasks.every(t=>!ids.has(t.id)));
 const map=new Map<string,string>(),store={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}};
 const repo=browserRepository(store,()=>'');const old=await repo.load();const next={...emptySnapshot(),workspace:{...old.snapshot.workspace,tasks:a.tasks,loaves:[a.loaf]},dependencies:a.dependencies,recipes:[recipe]};await repo.save(old.revision,next);
 const loaded=(await repo.load()).snapshot;assert.deepEqual(loaded.recipes,[recipe]);assert.equal(loaded.workspace.tasks[0].dueTime,'18:00');
 const routine=instantiateRecipe({id:'r2',title:'Routine',steps:generateRecipe('daily',['Read'])},'Routine',null,'2026-12-22');assert.equal(routine.tasks[0].due,'2026-12-22');assert.equal(routine.tasks[0].repeat,'daily');
});
test('open undated work stays visible; recurrence retains time, invalid time rejected',()=>{
 const t=createTask('Unscheduled');assert.equal(isToday({...t,createdAt:'2026-01-01T00:00:00Z'},'2026-12-22'),true);
 assert.throws(()=>createTask('No date',null,30,'17:00'));
 assert.throws(()=>createTask('Bad time','2026-12-22',30,'25:00'));
 const repeat={...createTask('Daily','2026-12-22',30,'17:00'),repeat:'daily' as const};
 const next=toggleRecurringTask([repeat],[],repeat.id,'2026-12-22');assert.equal(next[0].dueTime,'17:00');assert.equal(next[0].due,'2026-12-23');
});
test('multiple sessions expand into independent slices with sequential prerequisites and persisted templates',async()=>{
 const recipe={id:'sessions',title:'Study sessions',steps:[{id:'a',title:'Review',minutes:25,sessions:3},{id:'b',title:'Practice',minutes:40,sessions:2,after:'a'}]};
 const instance=instantiateRecipe(recipe,'Circuits',null,'2026-12-22');
 assert.deepEqual(instance.tasks.map(t=>[t.title,t.minutes]),[['Review (session 1/3)',25],['Review (session 2/3)',25],['Review (session 3/3)',25],['Practice (session 1/2)',40],['Practice (session 2/2)',40]]);
 assert.deepEqual(instance.dependencies,instance.tasks.slice(1).map((t,i)=>[instance.tasks[i].id,t.id]));
 assert.throws(()=>validateRecipe({...recipe,steps:[{...recipe.steps[0],sessions:0}]}),/Sessions/);
 assert.throws(()=>validateRecipe({...recipe,steps:[{...recipe.steps[0],repeat:'daily'}]}),/Recurring/);
 assert.throws(()=>validateRecipe({...recipe,steps:Array.from({length:4},(_,i)=>({...recipe.steps[0],id:String(i),sessions:30}))}),/100 Slices/);
 const map=new Map<string,string>(),store={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v)}};
 const repo=browserRepository(store,()=>'');const old=await repo.load();await repo.save(old.revision,{...old.snapshot,recipes:[recipe]});
 assert.deepEqual((await repo.load()).snapshot.recipes,[recipe]);
});

test('number groups create their own chains and full-stop steps stay independent',()=>{
 const steps=generateRecipe('blank',['step 1-1','step 1-2','irrelevant step.','step 2-1','step 2-2']);
 assert.deepEqual(steps.map(s=>s.title),['step 1-1','step 1-2','irrelevant step','step 2-1','step 2-2']);
 assert.deepEqual(steps.map(s=>s.after),[undefined,steps[0].id,undefined,undefined,steps[3].id]);
 const result=instantiateRecipe({id:'r',title:'Snake',steps},'Sequence',null,'2026-12-22');
 const [a,b,side,c,d]=result.tasks;
 assert.deepEqual(result.dependencies,[[a.id,b.id],[c.id,d.id]]);
 assert.ok(!result.dependencies.some(e=>e.includes(side.id)));
 const preview=detachRecipeStep(steps,steps[1].id,'Independent now');
 assert.equal(preview[1].after,undefined);assert.equal(preview[3].after,undefined);
 const exam=generateRecipe('exam',['Circuits','Get calculator.','Signals']);
 assert.deepEqual(exam.map(s=>s.title),['Review Circuits','Practice Circuits','Get calculator','Review Signals','Practice Signals','Take a mock test','Final revision']);
 assert.equal(exam[2].after,undefined);assert.equal(exam[3].after,exam[1].id);
 const plain=generateRecipe('blank',['A','B','Independent.','C','D']);
 assert.deepEqual(plain.map(s=>s.after),[undefined,plain[0].id,undefined,undefined,plain[3].id]);
 const numbered=generateRecipe('blank',['1-1','2-1','1-2','2-2']);
 assert.deepEqual(numbered.map(s=>s.after),[undefined,undefined,numbered[0].id,numbered[1].id]);
 assert.throws(()=>generateRecipe('blank',['.']),/title/);
});
