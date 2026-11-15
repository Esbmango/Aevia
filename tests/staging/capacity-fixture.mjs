// Entirely SYNTHETIC. Only public aggregate counts inform this shape; no real export is read/copied.
import {createRequire} from 'node:module';import path from 'node:path';
const require=createRequire(import.meta.url),{initialState,itemSchema}=require(path.join(process.env.AETIVA_RECOVERY_MODULES,'lib/life.js'));
const {saveRecoveryPoint}=require(path.join(process.env.AETIVA_RECOVERY_MODULES,'lib/task-recovery.js'));
const encoder=new TextEncoder();
export function capacityState(minimum=600000){
 const state=initialState(),counts={mission:9,todo:55,goal:3,book:19,plan:8,workout:3,note:3,transaction:8,project:4};state.items=[];
 for(const [kind,count] of Object.entries(counts))for(let i=0;i<count;i++)state.items.push(itemSchema.parse({id:`SYNTHETIC-${kind}-${i}`,kind,title:'SYNTHETIC '+kind+' '+i,notes:'SYNTHETIC capacity fixture',done:kind==='todo'&&i<51,points:kind==='todo'?3:0}));
 const todos=state.items.filter(t=>t.kind==='todo');
 for(let i=0;i<89;i++)todos[i%todos.length].subtasks.push({title:'SYNTHETIC step '+i,done:i<45});
 const pending=todos[51];pending.execution='blocked';pending.executionCycle='SYNTHETIC-capacity-cycle';pending.executionRevision=4;
 const checkpoint=saveRecoveryPoint(pending,{doneSummary:'SYNTHETIC saved progress',blockingReason:'SYNTHETIC blocker',nextPhysicalAction:'SYNTHETIC next action'},'00000000-0000-4000-8000-000000003104','2026-11-01T10:00:00.000Z');
 Object.assign(pending,checkpoint);
 for(let d=0;d<55;d++){const date=new Date(Date.UTC(2026,0,1+d)).toISOString().slice(0,10),missions=state.items.filter(t=>t.kind==='mission').map(t=>structuredClone(t));
  if(d<10)missions.push(itemSchema.parse({id:'SYNTHETIC-retired-mission',kind:'mission',title:'SYNTHETIC historical mission'}));
  state.days[date]={missions,claims:d<52?{[missions[0].id]:{level:2,points:1}}:{}};
 }
 state.identity.history=[0,1,2].map(i=>({id:'SYNTHETIC-motto-'+i,text:'SYNTHETIC historical motto',from:'2026-01-01',until:'2026-02-01'}));
 state.growth=[{id:'SYNTHETIC-growth',sourceId:todos[0].id,targetId:'SYNTHETIC-goal-0',title:'SYNTHETIC growth',date:'2026-01-01',delta:1}];
 state.timeTracking.sessions=Array.from({length:93},(_,i)=>({id:'SYNTHETIC-time-'+i,activityId:'study',name:'SYNTHETIC activity',color:'#205fdf',start:new Date(Date.UTC(2026,0,1,10,i*10)).toISOString(),end:new Date(Date.UTC(2026,0,1,10,i*10+5)).toISOString()}));
 let bytes=encoder.encode(JSON.stringify(state)).length;
 for(const item of todos){if(bytes>=minimum)break;const n=Math.min(8000,Math.ceil((minimum-bytes)/3));item.notes+='界'.repeat(n);bytes=encoder.encode(JSON.stringify(state)).length;}
 if(bytes<minimum)throw Error('SYNTHETIC fixture capacity');return state;
}
