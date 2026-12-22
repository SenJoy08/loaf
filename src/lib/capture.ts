import { createTask, validDate, type Task, type Loaf } from './tasks.ts';

export type InboxEntry = {id:string;raw:string;reason:string;createdAt:string};
export type ParsedLine = {kind:'clear';title:string;due:string|null;dueTime?:string;minutes:number|null;loafId?:string}|{kind:'review';raw:string;reason:string};
const review=(raw:string,reason:string):ParsedLine=>({kind:'review',raw,reason});
const normalize=(text:string)=>text.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export function parseLine(raw:string,day:string,loaves:Loaf[]):ParsedLine {
  let title=raw.trim().replace(/^(?:[-*•] |\d+[.)] )/,'').trim();
  let due:string|null=null, dueTime:string|undefined, minutes:number|null=null,loafId:string|undefined;
  // Only explicitly marked dates/tags and terminal duration tokens are interpreted.
  // Unrecognized markers are kept intact for human review rather than guessed.
  while(title) {
    const tag=title.match(/(?:^|\s)#(?:"([^"]+)"|([^\s#"]+))$/);
    if(tag) {
      if(loafId)return review(raw,'More than one Loaf tag.');
      const value=tag[1]??tag[2];
      const matches=loaves.filter(l=>l.title.toLowerCase()===value.toLowerCase()||(normalize(value)!==""&&normalize(l.title)===normalize(value)));
      if(matches.length!==1)return review(raw,matches.length?'Loaf tag matches multiple campaigns.':'Unknown Loaf tag.');
      loafId=matches[0].id;title=title.slice(0,tag.index).trim();continue;
    }
    const clock=title.match(/(?:^|\s)(?:at\s+|by\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i)??title.match(/(?:^|\s)(?:at\s+|by\s+)?(\d{1,2}):(\d{2})$/);
    if(clock) {
      if(dueTime)return review(raw,'More than one deadline time.');
      let hour=Number(clock[1]);const minute=Number(clock[2]??0),ampm=clock[3]?.toLowerCase();
      if(minute>59||(ampm?(hour<1||hour>12):hour>23))return review(raw,'Invalid deadline time.');
      if(ampm)hour=hour%12+(ampm==='pm'?12:0);
      dueTime=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
      title=title.slice(0,clock.index).trim();continue;
    }
    const date=title.match(/(?:^|\s)@([^\s]+)$/)??title.match(/(?:^|\s)(?:(?:by|due|on)\s+)?(today|tomorrow|\d{4}-\d{2}-\d{2})$/i);
    if(date) {
      if(due)return review(raw,'More than one date.');
      const token=date[1].toLowerCase();
      if(token==='today')due=day;
      else if(token==='tomorrow'){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);due=d.toISOString().slice(0,10);}
      else if(validDate(token))due=token;
      else return review(raw,'Use @today, @tomorrow or @YYYY-MM-DD.');
      title=title.slice(0,date.index).trim();continue;
    }
    const duration=title.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*(m|min|mins|minutes|h|hr|hrs|hours)$/i);
    if(duration) {
      if(minutes!==null)return review(raw,'More than one duration.');
      minutes=Number(duration[1])*(duration[2].toLowerCase().startsWith('h')?60:1);
      if(!Number.isInteger(minutes)||minutes<1||minutes>1440)return review(raw,'Duration must be 1 to 1440 whole minutes.');
      title=title.slice(0,duration.index).trim();continue;
    }
    break;
  }
  if(dueTime&&!due)return review(raw,'Deadline time needs a date; use today, tomorrow or @YYYY-MM-DD.');
  if(!title||title.length>200)return review(raw,'Enter a task title between 1 and 200 characters.');
  if(/(?:^|\s)[@#]/.test(title)||/\b(?:today|tomorrow|next\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|by\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d{1,2}[/-]\d{1,2}|\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2}|\d{1,2}\s*(?:am|pm))\b/i.test(title))return review(raw,'Possible date or tag needs review.');
  return {kind:'clear',title,due,minutes,...(dueTime?{dueTime}:{}),...(loafId?{loafId}:{})};
}
export function parseBatch(text:string,day:string,loaves:Loaf[],existing:Task[]=[]) {
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  if(!lines.length||lines.length>100||text.length>30000)throw new Error('Enter 1–100 nonempty lines (up to 30,000 characters).');
  const tasks:Task[]=[],inbox:InboxEntry[]=[];
  for(const raw of lines){
    const parsed=parseLine(raw,day,loaves);
    if(parsed.kind==='clear' && ![...existing,...tasks].some(t=>!t.completed&&t.title.toLowerCase()===parsed.title.toLowerCase()&&t.due===parsed.due&&t.dueTime===parsed.dueTime&&t.loafId===parsed.loafId)){
      const task=createTask(parsed.title,parsed.due,parsed.minutes,parsed.dueTime);
      tasks.push({...task,...(parsed.loafId?{loafId:parsed.loafId}:{})});
    }else inbox.push({id:crypto.randomUUID(),raw,reason:parsed.kind==='review'?parsed.reason:'Possible duplicate open Slice.',createdAt:new Date().toISOString()});
  }
  return {tasks,inbox};
}
export function validateInbox(inbox:InboxEntry[]){
  if(!Array.isArray(inbox))throw new Error('Invalid Inbox.');
  const ids=new Set<string>();
  for(const e of inbox){
    if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id)||typeof e.raw!=='string'||!e.raw.trim()||e.raw.length>30000||typeof e.reason!=='string'||!e.reason||e.reason.length>250||typeof e.createdAt!=='string'||!e.createdAt)throw new Error('Invalid Inbox entry.');
    ids.add(e.id);
  }
}
