import {z} from 'zod';
import {stepSchema,executionClockSchema,completeTask,newStep} from './execution-loop';
export const TASK_WRITE_VERSION = 2;
import {trackingSchema,initialTracking} from './time';
import {recoveryCheckpointSchema} from './task-recovery';
export const itemSchema=z.object({id:z.string().max(100),kind:z.enum(['mission','todo','event','goal','book','plan','workout','note','transaction','project']),title:z.string().trim().min(1).max(200),notes:z.string().max(30000).default(''),date:z.string().max(10).default(''),time:z.string().max(5).default(''),endTime:z.string().max(5).default(''),endDate:z.string().max(10).default(''),category:z.string().max(100).default(''),tags:z.string().max(300).default(''),priority:z.enum(['none','low','medium','high']).default('none'),repeat:z.enum(['none','daily','weekly','monthly']).default('none'),weekdays:z.array(z.number().int().min(0).max(6)).max(7).default([]),done:z.boolean().default(false),completedAt:z.string().default(''),difficulty:z.number().int().min(1).max(5).default(3),points:z.number().min(0).max(1000000).default(0),partial:z.number().min(0).max(1000000).default(.5),bonus:z.number().min(0).max(1000000).default(1.1),standards:z.array(z.string().max(1000)).length(4).default(['未达到标准','部分达到','完成目标','超额完成']),enabled:z.boolean().default(true),author:z.string().max(200).default(''),status:z.string().max(50).default(''),progress:z.number().min(0).max(100).default(0),page:z.number().min(0).max(1000000).default(0),pages:z.number().min(0).max(1000000).default(0),amount:z.number().min(0).max(1000000000).default(0),currency:z.enum(['USD','CNY']).default('USD'),direction:z.enum(['expense','income']).default('expense'),color:z.string().regex(/^#[a-fA-F0-9]{6}$/).default('#94b9ff'),subtasks:z.array(stepSchema).max(100).default([]),exercises:z.array(z.object({name:z.string().min(1).max(200),weight:z.number().min(0).max(10000),reps:z.number().int().min(0).max(10000),sets:z.number().int().min(1).max(50),minutes:z.number().min(0).max(10000),distance:z.number().min(0).max(10000),checks:z.array(z.boolean()).max(50)})).max(50).default([]),link:z.string().max(200).default(''),contribution:z.number().min(0).max(100).default(5),recoveryCheckpoint:recoveryCheckpointSchema.nullable().default(null),executionClock:executionClockSchema.optional(),execution:z.enum(['ready','running','blocked','cancelled']).default('ready'),executionRevision:z.number().int().nonnegative().default(0),executionCycle:z.string().max(100).default(''),duration:z.number().min(0).default(0),startedAt:z.string().default('')});
export type Item=z.infer<typeof itemSchema>;
export const identitySchema=z.object({motto:z.string().max(300).default('每一步，都算数。'),since:z.string().default(''),history:z.array(z.object({id:z.string().max(100),text:z.string().max(300),from:z.string(),until:z.string()})).max(1000).default([])});
export const growthSchema=z.object({id:z.string().max(200),sourceId:z.string().max(100),targetId:z.string().max(100),title:z.string().max(200),date:z.string().max(10),delta:z.number().min(0).max(100)});
export const stateSchema=z.object({modelVersion:z.literal(2).default(2),identity:identitySchema.default({}),growth:z.array(growthSchema).max(10000).default([]),timeTracking:trackingSchema.default(initialTracking),items:z.array(itemSchema).max(5000),days:z.record(z.object({missions:z.array(itemSchema).max(100),claims:z.record(z.object({level:z.number().int().min(0).max(3),points:z.number().min(0).max(1000000)}))})),settings:z.object({theme:z.enum(['dark','light']),accent:z.string().regex(/^#[a-fA-F0-9]{6}$/),financeCategories:z.string().max(2000),eventCategories:z.string().max(2000),budgets:z.record(z.number().min(0).max(1000000000))})});
export type State=z.infer<typeof stateSchema>;
export function initialState():State{return {modelVersion:2,identity:identitySchema.parse({}),growth:[],timeTracking:initialTracking(),items:['Sleep / Wake Routine','Media / Creative Work','Duolingo / Daily Game','Classes / Eye Exercise','Workout','Morning Routine','Daily To-Do','Summary / Meditation','Extra Study','Reading / Words'].map((title,i)=>itemSchema.parse({id:'mission-'+i,kind:'mission',title,points:1,difficulty:[4,2,1,4,4,4,3,3,5,5][i],notes:'点击编辑，设置适合自己的完成标准。'})),days:{},settings:{theme:'dark',accent:'#205fdf',financeCategories:'Food,Shopping,Transportation,School,Entertainment,Bills,Other,Income',eventCategories:'Class,Exam,Quiz,Deadline,Important,Personal',budgets:{}}};}
export function todayKey(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
export function addDate(date:string,unit:string){const d=new Date(date+'T12:00:00');if(unit==='monthly'){const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+1);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));}else d.setDate(d.getDate()+(unit==='weekly'?7:1));return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
export function occurs(item:Item,date:string){if(!item.date||date<item.date||item.endDate&&date>item.endDate)return false;if(item.repeat==='none')return item.date===date;if(item.repeat==='daily')return true;const a=new Date(item.date+'T12:00'),b=new Date(date+'T12:00');if(item.repeat==='weekly')return (item.weekdays.length?item.weekdays:[a.getDay()]).includes(b.getDay());return b.getDate()===Math.min(a.getDate(),new Date(b.getFullYear(),b.getMonth()+1,0).getDate())}
export function totals(state:State,date:string){const day=state.days[date];const claims=Object.values(day?.claims??{});return {count:claims.filter(c=>c.level>0).length,total:day?.missions.length??state.items.filter(i=>i.kind==='mission'&&i.enabled).length,points:claims.reduce((n,c)=>n+c.points,0)}}
export function completeTodo(state:State,id:string,date:string){
  const next=structuredClone(state), index=next.items.findIndex(i=>i.id===id);
  const item=next.items[index];
  if(!item || item.kind!=='todo' || item.execution==='cancelled')return next;
  if(item.done){
    const reopened={...item,done:false,completedAt:'',execution:'ready' as const,executionCycle:crypto.randomUUID(),executionRevision:item.executionRevision+1};
    delete reopened.executionClock;
    next.items[index]=reopened;
  }else{
    next.items[index]=completeTask(item,date);
    if(item.repeat!=='none' && item.date){
      const nextDate=addDate(item.date,item.repeat), nextId=id.split('@')[0]+'@'+nextDate;
      if(!next.items.some(i=>i.id===nextId)){
        const occurrence={...item,id:nextId,date:nextDate,done:false,completedAt:'',execution:'ready' as const,executionRevision:0,executionCycle:'',recoveryCheckpoint:null,subtasks:item.subtasks.map(s=>newStep(s.title))};
        delete occurrence.executionClock;
        next.items.push(occurrence);
      }
    }
  }
  return next;
}
