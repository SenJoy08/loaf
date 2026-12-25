export type Task = {id:string; title:string; createdAt:string; due:string|null; dueTime?:string; minutes:number|null; completed:boolean; loafId?:string; parentId?:string; repeat?:Repeat; difficulty?:number; xpOverride?:number};

export type Loaf = {id:string; title:string; createdAt:string; keepOnBoard?:boolean};

export type Workspace = {version:1; tasks:Task[]; theme:'light'|'dark'; pinned:boolean; loaves?:Loaf[]};

export const emptyWorkspace = ():Workspace => ({version:1,tasks:[],theme:'light',pinned:true});

export function validatedFields(title:string, due:string|null, minutes:number|null) {

  const clean=title.trim();

  if(!clean || clean.length>200) throw new Error('Enter a title between 1 and 200 characters.');

  if(minutes!==null && (!Number.isInteger(minutes)||minutes<1||minutes>1440)) throw new Error('Duration must be between 1 and 1440 minutes.');

  if(due!==null && !validDate(due)) throw new Error('Invalid due date.');

  return {title:clean,due,minutes};

}

export function createTask(title:string, due:string|null=null, minutes:number|null=null,dueTime?:string):Task {

  return {id:crypto.randomUUID(),createdAt:new Date().toISOString(),completed:false,...validatedFields(title,due,minutes),...(dueTime?{dueTime:validatedTime(due,dueTime)}:{})};

}

export function editTask(task:Task,title:string,due:string|null,minutes:number|null,dueTime?:string):Task {

  const {dueTime:oldTime,...rest}=task;

  const time=dueTime===undefined?oldTime:dueTime;

  return {...rest,...validatedFields(title,due,minutes),...(time?{dueTime:validatedTime(due,time)}:{})};

}

export function parseWorkspace(raw:string|null):Workspace {

  if(raw===null) return emptyWorkspace();

  const value=JSON.parse(raw);

  if(value?.version!==1||!Array.isArray(value.tasks)||!['light','dark'].includes(value.theme)||typeof value.pinned!=='boolean') throw new Error('Workspace could not be read.');

  for(const t of value.tasks) if(!t || typeof t.id!=='string' || typeof t.title!=='string' || typeof t.completed!=='boolean'|| typeof t.createdAt!=='string'|| !(t.due===null||typeof t.due==='string') || !(t.minutes===null||typeof t.minutes==='number')) throw new Error('Task data could not be read.');

  return value;

}

export function localDay(now=new Date()):string {

  return [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');

}

export function isToday(t:Task,day=localDay()):boolean {return t.due===day || (t.due===null&&(!t.completed||localDay(new Date(t.createdAt))===day)) || (!t.completed&&t.due!==null&&t.due<day);}



export function createLoaf(title:string):Loaf {

  return {id:crypto.randomUUID(),title:validatedFields(title,null,null).title,createdAt:new Date().toISOString()};

}

export function loafOf(task:Task,tasks:Task[]):string|undefined {

  return task.parentId?tasks.find(t=>t.id===task.parentId)?.loafId:task.loafId;

}

// Cleared unassigned Slices leave the active views together with their Crumbs.
export function isClearedBasketTask(task:Task,tasks:Task[]):boolean {
  return !loafOf(task,tasks) && (task.parentId ? !!tasks.find(t=>t.id===task.parentId)?.completed : task.completed);
}
export function validateHierarchy(w:Workspace) {

  const loaves=w.loaves??[];

  if(!Array.isArray(loaves)) throw new Error('Invalid Loaves');

  const ids=new Set<string>();

  for(const l of loaves) {

    if(!l||typeof l.id!=='string'||!l.id||ids.has(l.id)||typeof l.title!=='string'||!l.title.trim()||l.title.length>200||typeof l.createdAt!=='string'||!l.createdAt||(l.keepOnBoard!==undefined&&typeof l.keepOnBoard!=='boolean')) throw new Error('Invalid or duplicate Loaf');

    ids.add(l.id);

  }

  const byId=new Map(w.tasks.map(t=>[t.id,t]));

  for(const t of w.tasks) {

    if(ids.has(t.id)) throw new Error('Duplicate entity identity');

    if(t.parentId!==undefined) {

      const parent=byId.get(t.parentId);

      if(!parent||parent.id===t.id||parent.parentId!==undefined||t.loafId!==undefined) throw new Error('Invalid Crumb parent');

    }

    if(t.loafId!==undefined&&!ids.has(t.loafId)) throw new Error('Unknown Loaf');

  }

}



// Directed edge: prerequisite -> dependent. Decoration never participates.

export type Dependency = readonly [string,string];

export function validateDependencies(tasks:Task[], edges:Dependency[]) {

  if(!Array.isArray(edges)) throw new Error('Invalid dependencies');

  const byId=new Map(tasks.map(t=>[t.id,t]));

  const outgoing=new Map(tasks.map(t=>[t.id,[] as string[]]));

  const degree=new Map(tasks.map(t=>[t.id,0]));

  const seen=new Set<string>();

  for(const edge of edges) {

    if(!Array.isArray(edge)||edge.length!==2) throw new Error('Invalid dependency');

    const [a,b]=edge, key=JSON.stringify(edge);

    if(a===b||!byId.has(a)||!byId.has(b)||seen.has(key)) throw new Error('Invalid or duplicate dependency');

    seen.add(key);outgoing.get(a)!.push(b);degree.set(b,degree.get(b)!+1);

    if(byId.get(b)!.completed&&!byId.get(a)!.completed) throw new Error('A completed task cannot depend on an open task.');

  }

  const queue=tasks.filter(t=>degree.get(t.id)===0).map(t=>t.id);

  for(let i=0;i<queue.length;i++) for(const b of outgoing.get(queue[i])!) {

    const d=degree.get(b)!-1;degree.set(b,d);if(d===0)queue.push(b);

  }

  if(queue.length!==tasks.length) throw new Error('Dependency would create a cycle.');

}

export function unmetPrerequisites(taskId:string,tasks:Task[],edges:Dependency[]) {

  return tasks.filter(t=>!t.completed&&edges.some(([a,b])=>a===t.id&&b===taskId));

}

export function toggleTask(tasks:Task[],edges:Dependency[],id:string):Task[] {

  const target=tasks.find(t=>t.id===id);

  if(!target)throw new Error('Task not found.');

  if(!target.completed&&unmetPrerequisites(id,tasks,edges).length)throw new Error('Complete the prerequisites first.');

  if(target.completed&&tasks.some(t=>t.completed&&edges.some(([a,b])=>a===id&&b===t.id)))throw new Error('Reopen completed dependent tasks first.');

  return tasks.map(t=>t.id===id?{...t,completed:!t.completed}:t);

}



export function isArchivedLoaf(loaf:Loaf,tasks:Task[]):boolean {
  return !loaf.keepOnBoard&&campaignProgress(tasks,loaf.id).closed;
}

export function campaignProgress(tasks:Task[],loafId:string) {

  const members=tasks.filter(t=>loafOf(t,tasks)===loafId);

  const completed=members.filter(t=>t.completed).length;

  return {total:members.length,completed,closed:members.length>0&&completed===members.length};

}

export type Repeat = 'daily'|'weekly';

export function validDate(day:string) {

  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day.startsWith('0000'))return false;

  const date=new Date(day+'T00:00:00Z');return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===day;

}

export function validateRecurrence(tasks:Task[]) {

  for(const t of tasks)if(t.repeat!==undefined){

    if(!['daily','weekly'].includes(t.repeat)||t.completed||t.parentId||tasks.some(c=>c.parentId===t.id)||!t.due||!validDate(t.due))throw new Error('Repeating slices must be open, dated and have no Crumbs.');

  }

}

export function nextRepeatDate(due:string,repeat:Repeat,today:string) {

  if(!validDate(due)||!validDate(today))throw new Error('Invalid recurrence date.');

  const start=Date.parse(due+'T00:00:00Z'), now=Date.parse(today+'T00:00:00Z');

  const step=(repeat==='daily'?1:7)*86400000;

  const periods=Math.max(1,Math.floor((now-start)/step)+1);

  const next=new Date(start+periods*step).toISOString().slice(0,10);

  if(!validDate(next))throw new Error('Next recurrence is outside supported dates.');

  return next;

}

// Missed work stays as one overdue occurrence. Completing it transfers the

// repeat rule to exactly one next occurrence; reopening history never spawns it again.

export function toggleRecurringTask(tasks:Task[],edges:Dependency[],id:string,today:string):Task[] {

  const task=tasks.find(t=>t.id===id);

  const changed=toggleTask(tasks,edges,id);

  if(!task?.repeat||task.completed)return changed;

  validateRecurrence(tasks);

  const next={...createTask(task.title,nextRepeatDate(task.due!,task.repeat,today),task.minutes,task.dueTime),repeat:task.repeat,...(task.loafId?{loafId:task.loafId}:{}),...(task.difficulty!==undefined?{difficulty:task.difficulty}:{}),...(task.xpOverride!==undefined?{xpOverride:task.xpOverride}:{})};

  return [next,...changed.map(t=>{if(t.id!==id)return t;const {repeat,...historical}=t;return historical;})];

}



export function renameLoaf(loaf:Loaf,title:string):Loaf {

  return {...loaf,title:validatedFields(title,null,null).title};

}



export function validTime(time:string):boolean {return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);}

export function validatedTime(due:string|null,time:string):string {

  if(!due||!validDate(due)||!validTime(time))throw new Error('A deadline time requires a valid date and time.');

  return time;

}

export function validateDeadlineTimes(tasks:Task[]) {

  for(const t of tasks)if(t.dueTime!==undefined)validatedTime(t.due,t.dueTime);

}

export function deadlineLabel(task:Task):string {

  return task.due?task.due+(task.dueTime?' · '+task.dueTime:''):'No deadline';

}

