import {getRecoveryCheckpoint,pauseTask,startTask} from '../../lib/execution-loop';
import {itemSchema} from '../../lib/life';
import {ACTIONS,AREAS,ASSIGNMENT,DATA_VERSION,interventionFor,type Source,type Trace} from '../../lib/learning/execution-dataset';
import type {BehavioralEvent} from '../../lib/behavior/schema';

export const uid=(i:number)=>'50000000-0000-4000-8000-'+i.toString(16).padStart(12,'0');
export const iso=(n:number)=>new Date(n).toISOString();
export function syntheticExecutionSource(account:1|2=1,epochs=210):Source {
  const base=Date.UTC(2024,0,1),userId='u_'+String(account).repeat(64);
  const events:BehavioralEvent[]=[],traces:Trace[]=[];
  let nextId=0,seed=account*19937;
  const next=()=>uid(++nextId);
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<epochs;i++)for(const [j,area] of AREAS.entries()){
    const at=base+i*6*3600000+j*60000,action=ACTIONS[area][i%ACTIONS[area].length];
    const taskId=next(),cycleId=next(),stepId=next(),decisionId=next(),prior=Boolean(Math.floor(i/5)%2);
    const task=itemSchema.parse({kind:'todo',id:taskId,title:'SYNTHETIC',subtasks:[{id:stepId,title:'SYNTHETIC step',done:false}]});
    const op=area==='recovery'?pauseTask(startTask(task,stepId,at-6000),at-5000):task;
    const t:Trace={schemaVersion:1,userId,decisionId,taskId,cycleId,revision:5,timestamp:iso(at),recordedAt:iso(at),
      stepId:area==='start'?null:stepId,consentRevision:1,dataEpoch:2,area,slot:i,action,policyVersion:ASSIGNMENT,
      nextSource:getRecoveryCheckpoint(op).suggestionSource as Trace['nextSource']};
    traces.push(t);
    function event(type:BehavioralEvent['type'],when:number,rev:number,step?:string){
      const link=type.startsWith('intervention_');
      events.push({schemaVersion:1,userId,taskId,eventId:next(),type,source:'synthetic',timestamp:iso(when),recordedAt:iso(when+1),context:{},
        observation:{scope:'action_only',actionId:next(),cycleId,taskRevision:rev},...(step?{stepId:step}:{}),
        ...(link?{decisionTraceId:decisionId,interventionId:decisionId,interventionType:interventionFor(action),policyVersion:ASSIGNMENT}:{})});
    }
    if(prior)event('step_completed',at-7000,1,next());
    if(area==='recovery')event('task_paused',at-5000,4);
    event('intervention_shown',at,5,t.stepId??undefined);
    if(i%5!==0)event(i%7===0?'intervention_dismissed':'intervention_accepted',at+2000,5,t.stepId??undefined);
    if(i%13===0||i===epochs-1)continue;
    const choices=ACTIONS[area],target=choices[(Number(prior)+account-1)%choices.length];
    const success=random()<(action===target?0.84:0.26);
    const type=success?({start:'task_started',granularity:'step_completed',recovery:'task_resumed'} as const)[area]:
      area==='granularity'?'step_blocked':'task_abandoned';
    event(type,at+60000,6,type.startsWith('step_')?stepId:undefined);
  }
  return {version:DATA_VERSION,kind:'synthetic',userId,consentRevision:1,dataEpoch:2,collection:true,training:true,
    personalization:true,retentionDays:90,asOf:iso(base+(epochs-1)*6*3600000+600000),events,traces};
}
