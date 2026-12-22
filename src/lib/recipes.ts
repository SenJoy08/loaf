import {createTask,createLoaf,validatedFields,validateDependencies,validateRecurrence,type Dependency,type Repeat,type Task} from './tasks.ts';
export type RecipeStep={id:string;title:string;minutes:number;sessions?:number;after?:string;repeat?:Repeat};
export type Recipe={id:string;title:string;steps:RecipeStep[]};
export const builtInRecipes=[
 {id:'exam',title:'Exam preparation'}, {id:'assignment',title:'Assignment completion'},
 {id:'skill',title:'Learn a skill'}, {id:'project',title:'Personal project'},
 {id:'daily',title:'Daily routine'}, {id:'weekly',title:'Weekly revision'}, {id:'blank',title:'Blank recipe'}
] as const;
export function generateRecipe(kind:string,topics:string[]):RecipeStep[]{
 const clean=topics.map(x=>x.trim()).filter(Boolean);
 if(clean.length>30||clean.some(x=>x.length>150))throw new Error('Enter up to 30 topics of at most 150 characters.');
 const entries=clean.map(line=>({title:line.endsWith('.')?line.slice(0,-1).trim():line,independent:line.endsWith('.')}));
 if(entries.some(e=>!e.title))throw new Error('A standalone step needs a title before the full stop.');
 const steps:RecipeStep[]=[];
 let tail:string|undefined;
 const add=(title:string,minutes:number,chain=true,repeat?:Repeat)=>{
  const id=crypto.randomUUID();
  steps.push({id,title,minutes,...(chain&&tail?{after:tail}:{}),...(repeat?{repeat}:{})});
  if(chain)tail=id;
 };
 const addTopics=(minutes:number,render:(title:string)=>string=title=>title)=>{
  for(const {title,independent} of entries)add(independent?title:render(title),minutes,!independent);
 };
 switch(kind){
 case 'exam':if(!entries.length)throw new Error('Enter your exam topics, one per line.');for(const {title,independent} of entries){if(independent)add(title,30,false);else{add('Review '+title,45);add('Practice '+title,45);}}add('Take a mock test',60);add('Final revision',30);break;
 case 'assignment':add('Read assignment requirements',15);addTopics(30);if(!entries.length)add('Complete the assignment draft',60);add('Review and submit assignment',20);break;
 case 'skill':add('Define learning goal',15);addTopics(45,title=>'Study and practice '+title);if(!entries.length)add('Practice core technique',45);add('Review progress and next steps',15);break;
 case 'project':add('Define project scope',30);addTopics(45);if(!entries.length)add('Build first milestone',60);add('Test and review deliverable',30);break;
 case 'daily':for(const {title} of entries.length?entries:[{title:'Daily routine'}])add(title,20,false,'daily');break;
 case 'weekly':for(const {title} of entries.length?entries:[{title:'Review weekly work'}])add(title,45,false,'weekly');break;
 case 'blank':{
  // Explicit numbered groups, e.g. Step 1-1 and Step 1-2, have their
  // own tails; standalone lines also split ordinary unnumbered runs.
  const tails=new Map<string,string>();
  if(!entries.length){add('New Slice',30);break;}
  for(const {title,independent} of entries){
   if(independent){add(title,30,false);tails.delete('plain');continue;}
   const match=/^(?:step\s+)?(\d+)\s*[-.]\s*\d+(?=$|[\s:.)-])/i.exec(title);
   const group=match?'number:'+String(Number(match[1])):'plain';
   const id=crypto.randomUUID(),after=tails.get(group);
   steps.push({id,title,minutes:30,...(after?{after}:{})});
   tails.set(group,id);
  }
  break;
 }
 default:throw new Error('Unknown recipe.');
 }
 return steps;
}
export function detachRecipeStep(steps:RecipeStep[],id:string,title:string):RecipeStep[]{
 const target=steps.find(s=>s.id===id);
 if(!target)return steps;
 return steps.map(s=>{
  if(s.id===id){const {after,...rest}=s;return {...rest,title};}
  if(s.after===id){const {after,...rest}=s;return target.after?{...rest,after:target.after}:rest;}
  return s;
 });
}
export function validateRecipe(recipe:Recipe){
 if(!recipe||typeof recipe.id!=='string'||!recipe.id||typeof recipe.title!=='string'||!recipe.title.trim()||recipe.title.length>200||!Array.isArray(recipe.steps)||!recipe.steps.length||recipe.steps.length>100)throw new Error('Invalid recipe.');
 const prior=new Set<string>();
 let expanded=0;
 for(const step of recipe.steps){
  if(!step||typeof step.id!=='string'||!step.id||prior.has(step.id)||!Number.isInteger(step.minutes)||step.minutes<1||step.minutes>1440)throw new Error('Invalid recipe step.');
  const sessions=step.sessions===undefined?1:step.sessions;
  if(!Number.isInteger(sessions)||sessions<1||sessions>30)throw new Error('Sessions must be between 1 and 30.');
  if(step.repeat&&sessions!==1)throw new Error('Recurring steps must have one session.');
  expanded+=sessions;
  if(expanded>100)throw new Error('A recipe may create at most 100 Slices.');
  validatedFields(step.title,null,step.minutes);
  if(sessions>1)validatedFields(sessionTitle(step.title,sessions,sessions),null,step.minutes);
  if(step.after!==undefined&&!prior.has(step.after))throw new Error('Recipe prerequisites must be earlier steps.');
  if(step.repeat!==undefined&&(!['daily','weekly'].includes(step.repeat)||step.after))throw new Error('Repeating steps must be independent.');
  prior.add(step.id);
 }
 const repeating=new Set(recipe.steps.filter(s=>s.repeat).map(s=>s.id));
 if(recipe.steps.some(s=>s.after&&repeating.has(s.after)))throw new Error('Repeating steps must be independent.');
}
export function validateRecipes(recipes:Recipe[]){
 if(!Array.isArray(recipes))throw new Error('Invalid recipes.');
 const ids=new Set<string>();
 for(const r of recipes){validateRecipe(r);if(ids.has(r.id))throw new Error('Duplicate recipe.');ids.add(r.id);}
}
function sessionTitle(title:string,i:number,n:number){return n===1?title:title.trim()+' (session '+i+'/'+n+')';}
export function instantiateRecipe(recipe:Recipe,campaign:string,due:string|null,day:string,dueTime?:string){
 validateRecipe(recipe);const loaf=createLoaf(campaign);
 const byStep=new Map<string,Task>();
 const tasks:Task[]=[];
 const dependencies:Dependency[]=[];
 for(const step of recipe.steps){
  const n=step.sessions??1;
  let previous=step.after?byStep.get(step.after):undefined;
  for(let i=1;i<=n;i++){
   const task={...createTask(sessionTitle(step.title,i,n),due??(step.repeat?day:null),step.minutes,dueTime),loafId:loaf.id,...(step.repeat?{repeat:step.repeat}:{})};
   if(previous)dependencies.push([previous.id,task.id]);
   tasks.push(task);previous=task;
  }
  byStep.set(step.id,previous!);
 }
 validateDependencies(tasks,dependencies);validateRecurrence(tasks);return {loaf,tasks,dependencies};
}
