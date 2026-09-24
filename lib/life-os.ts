import {Item,State,occurs} from './life';
import {shiftDay,midnight} from './time';

/** Progress credits are keyed by action, so undo/retry never double counts. */
export function progressOf(state:State,target:Item){
 return Math.min(100,Math.max(0,(target.done?100:target.progress)+state.growth.filter(g=>g.targetId===target.id).reduce((n,g)=>n+g.delta,0)));
}
export function creditAction(state:State,item:Item,key:string,date:string,completed:boolean){
 const next=structuredClone(state);next.growth=next.growth.filter(g=>g.id!==key);
 const target=next.items.find(t=>t.id===item.link&&['goal','project'].includes(t.kind)&&t.id!==item.id);
 if(completed&&target&&item.contribution>0)next.growth.push({id:key,sourceId:item.id,targetId:target.id,title:item.title,date,delta:item.contribution});
 return next;
}
export function completionMessage(before:State,after:State,item:Item){
 const increases=after.items.filter(t=>['goal','project'].includes(t.kind)).map(t=>({t,delta:progressOf(after,t)-progressOf(before,t)})).filter(x=>x.delta>0);
 return 'Objective Complete · '+item.title+(increases.length?' · '+increases.map(x=>`${x.t.title} +${Number(x.delta.toFixed(1))}%`).join(' / '):'');
}
export function isComplete(item:Item){return item.kind==='book'?item.status==='finished':item.done}
export function setMotto(state:State,text:string,now:string,id:string){
 const next=structuredClone(state);const value=text.trim();if(value===next.identity.motto)return next;
 if(next.identity.motto)next.identity.history.unshift({id,text:next.identity.motto,from:next.identity.since,until:now});
 next.identity.motto=value;next.identity.since=now;return next;
}
export type LifeEntry={id:string;date:string;time:string;title:string;detail:string;kind:string;itemId?:string;done?:boolean};
export const kindLabels:Record<string,string>={todo:'任务',event:'事件',goal:'目标',project:'项目',book:'阅读',plan:'训练计划',workout:'健身',transaction:'财务',note:'笔记',mission:'每日行动',focus:'Focus',growth:'目标推进'};
export function entriesForDay(state:State,date:string,now=Date.now()):LifeEntry[]{
 const result:LifeEntry[]=[];
 for(const item of state.items){
  if(item.kind==='mission')continue;
  const isDeadline=['goal','project','book'].includes(item.kind)&&item.endDate===date;
  const completed=item.completedAt===date&&isComplete(item);
  if((item.kind==='event'?occurs(item,date):item.date===date)||isDeadline||completed){
   const details=[kindLabels[item.kind],isDeadline?'目标日期':'',completed?'已完成':'',item.kind==='transaction'?`${item.direction==='income'?'+':'−'}${item.amount.toFixed(2)} ${item.currency}`:'',item.link?state.items.find(t=>t.id===item.link)?.title??'关联已移除':''].filter(Boolean);
   result.push({id:item.id,date,time:item.time,title:item.title,detail:details.join(' · '),kind:item.kind,itemId:item.id,done:isComplete(item)});
  }
 }
 const day=state.days[date];for(const mission of day?.missions??[]){const c=day.claims[mission.id];if(c)result.push({id:'mission-'+mission.id,date,time:'',title:mission.title,detail:`每日行动 · ${['未完成','部分完成','完成','Bonus'][c.level]} · ${c.points} PT`,kind:'mission',done:c.level>0});}
 for(const g of state.growth.filter(g=>g.date===date))result.push({id:g.id+'-growth',date,time:'',title:g.title,detail:`→ ${state.items.find(i=>i.id===g.targetId)?.title??'已删除目标'} · 贡献 ${g.delta}%`,kind:'growth'});
 const start=midnight(date,state.timeTracking.timezone),end=midnight(shiftDay(date,1),state.timeTracking.timezone);
 for(const s of state.timeTracking.sessions){const a=Math.max(start,Date.parse(s.start)),b=Math.min(end,s.end?Date.parse(s.end):now);if(b<=a)continue;result.push({id:s.id,date,time:new Intl.DateTimeFormat('en-GB',{timeZone:state.timeTracking.timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(a),title:s.name,detail:`Focus · ${Math.round((b-a)/60000)} 分钟${s.end?'':' · 正在计时'}`,kind:'focus',done:!!s.end});}
 return result.sort((a,b)=>(a.time||'99').localeCompare(b.time||'99'));
}
export function momentum(state:State,today:string){
 // Fourteen completed calendar days avoid comparing a partial day to full days.
 const days=Array.from({length:14},(_,i)=>shiftDay(today,i-14));
 const series=days.map(date=>({date,actions:Object.values(state.days[date]?.claims??{}).filter(c=>c.level>0).length+state.items.filter(i=>['todo','workout','goal','project','book'].includes(i.kind)&&isComplete(i)&&i.completedAt===date).length}));
 const previous=series.slice(0,7).reduce((n,d)=>n+d.actions,0),current=series.slice(7).reduce((n,d)=>n+d.actions,0);
 const start=midnight(days[7],state.timeTracking.timezone),end=midnight(today,state.timeTracking.timezone);
 const focusMs=state.timeTracking.sessions.reduce((n,s)=>n+Math.max(0,Math.min(end,s.end?Date.parse(s.end):end)-Math.max(start,Date.parse(s.start))),0);
 return {series,previous,current,delta:current-previous,focusMs,label:current===0&&previous===0?'等待第一段轨迹':current>previous?'行动正在增加':current<previous?'最近放慢了一些':'保持自己的节奏'};
}
