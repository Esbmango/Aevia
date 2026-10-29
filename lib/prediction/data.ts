import {z} from 'zod';
import {eventSchema,userIdSchema,type BehavioralEvent,type Snapshot} from '../behavior/schema';
import {digest} from '../behavior/audit';

export const FEATURE_SCHEMA='task-outcome-features-v1' as const;
export const LABEL_SCHEMA='task-outcome-labels-v1' as const;
export const WINDOWS=Object.freeze({start:24*60*60_000,conditional_completion:7*24*60*60_000});
export type Target=keyof typeof WINDOWS;
const coverageSchema=z.object({userId:userIdSchema,taskId:z.string(),cycleId:z.string(),start:z.string().datetime(),end:z.string().datetime(),recordedAt:z.string().datetime(),scope:z.literal('all_task_actions'),evidence:z.literal('synthetic')}).strict();
export const datasetSchema=z.object({version:z.literal(1),kind:z.enum(['synthetic','local_action_export']),userId:userIdSchema,
 dataEpoch:z.number().int().nonnegative(),consentRevision:z.number().int().nonnegative(),asOf:z.string().datetime(),
 events:z.array(eventSchema).max(5000),coverage:z.array(coverageSchema).max(5000),
}).strict().superRefine((d,ctx)=>{
 if(d.events.some(e=>e.userId!==d.userId)||d.coverage.some(c=>c.userId!==d.userId))ctx.addIssue({code:'custom',message:'Cross-account dataset'});
 if(new Set(d.events.map(e=>e.eventId)).size!==d.events.length)ctx.addIssue({code:'custom',message:'Duplicate event identity'});
 if(d.events.some(e=>d.kind==='synthetic'?e.source!=='synthetic':e.source==='synthetic'))ctx.addIssue({code:'custom',message:'Mixed synthetic / real evidence'});
 if(d.kind!=='synthetic'&&d.coverage.length)ctx.addIssue({code:'custom',message:'Real continuous coverage is not implemented'});
 if(d.coverage.some(c=>Date.parse(c.start)>Date.parse(c.end)||Date.parse(c.end)>Date.parse(c.recordedAt)||Date.parse(c.recordedAt)>Date.parse(d.asOf)))ctx.addIssue({code:'custom',message:'Invalid or future coverage'});
 if(d.events.some(e=>Date.parse(e.recordedAt)>Date.parse(d.asOf)))ctx.addIssue({code:'custom',message:'Dataset cutoff precedes ingestion'});
});
export type Dataset=z.infer<typeof datasetSchema>;
export type CensorReason='immature_window'|'unknown_coverage'|'missing_cycle'|'duplicate_anchor'|'reopened'|'late_observation';
export interface OutcomeRow {
 target:Target;userId:string;taskId:string;cycleId:string;anchorId:string;asOf:number;windowEnd:number;labelReadyAt:number;
 features:number[];featureEventIds:string[];outcomeEventIds:string[];label:0|1|null;censorReason:CensorReason|null;
 coverage:'observed_positive'|'complete_synthetic_window'|'incomplete';
}
export const FEATURE_NAMES=['log_estimated_minutes','estimate_missing','hour_sin','hour_cos','hour_missing','complexity','complexity_missing','prior_starts_log','prior_completions_log','prior_blocks_log'] as const;
/** Only anchor metadata and OTHER tasks' events available at the anchor cutoff. */
export function featuresAt(events:readonly BehavioralEvent[],anchor:BehavioralEvent) {
 const cutoff=Date.parse(anchor.timestamp);
 const history=events.filter(e=>e.userId===anchor.userId&&e.taskId!==anchor.taskId&&['task_started','task_completed','step_blocked'].includes(e.type)&&Date.parse(e.timestamp)<=cutoff&&Date.parse(e.recordedAt)<=cutoff);
 const c=anchor.context,h=c.localHour;
 return {values:[Math.log1p(c.estimatedMinutes??0),c.estimatedMinutes===undefined?1:0,h===undefined?0:Math.sin(h*Math.PI/12),h===undefined?0:Math.cos(h*Math.PI/12),h===undefined?1:0,({low:0,medium:1,high:2} as const)[c.complexity??'low'],c.complexity===undefined?1:0,
  ...(['task_started','task_completed','step_blocked'] as const).map(type=>Math.log1p(history.filter(e=>e.type===type).length))],
  eventIds:history.map(e=>e.eventId).sort()};
}
function fullyCovered(d:Dataset,taskId:string,cycleId:string,start:number,end:number) {
 let through=start;
 for(const c of d.coverage.filter(c=>c.taskId===taskId&&c.cycleId===cycleId).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))) {
  if(Date.parse(c.start)>through)break;
  if(Date.parse(c.end)>=through)through=Date.parse(c.end);
  if(through>=end)return true;
 }
 return false;
}
/** A deadline passing, silence, a hidden tab or a locked vault never supplies a negative label. */
export function buildOutcomeRows(input:unknown,target:Target):OutcomeRow[] {
 const d=datasetSchema.parse(input),cutoff=Date.parse(d.asOf);
 const anchors=d.events.filter(e=>target==='start'?e.type==='task_created'||e.type==='task_reopened':e.type==='task_started');
 return anchors.map(anchor=>{
  const taskId=anchor.taskId!,cycleId=anchor.observation?.cycleId??'',asOf=Date.parse(anchor.timestamp),end=asOf+WINDOWS[target];
  const f=featuresAt(d.events,anchor);
  const row:OutcomeRow={target,userId:d.userId,taskId,cycleId,anchorId:anchor.eventId,asOf,windowEnd:end,labelReadyAt:end,features:f.values,featureEventIds:f.eventIds,outcomeEventIds:[],label:null,censorReason:null,coverage:'incomplete'};
  const censored=(why:CensorReason)=>({...row,censorReason:why});
  if(!cycleId)return censored('missing_cycle');
  if(anchors.filter(e=>e.taskId===taskId&&e.observation?.cycleId===cycleId).length!==1)return censored('duplicate_anchor');
  if(end>cutoff)return censored('immature_window');
  if(Date.parse(anchor.recordedAt)-asOf>60_000)return censored('late_observation');
  // A later undo within the target horizon invalidates the earlier cycle's apparent success.
  if(d.events.some(e=>e.type==='task_reopened'&&e.taskId===taskId&&e.eventId!==anchor.eventId&&Date.parse(e.timestamp)>=asOf&&Date.parse(e.timestamp)<=end))return censored('reopened');
  const outcomes=d.events.filter(e=>e.taskId===taskId&&e.observation?.cycleId===cycleId&&e.type===(target==='start'?'task_started':'task_completed')&&Date.parse(e.timestamp)>=asOf&&Date.parse(e.timestamp)<=end).sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
  const outcome=outcomes[0];
  if(outcome){
   // Positive endpoints are observed, but not evidence of continuous observation or representative sampling.
   if(Date.parse(outcome.recordedAt)-Date.parse(outcome.timestamp)>60_000||Date.parse(anchor.recordedAt)-asOf>60_000)return censored('late_observation');
   return {...row,label:1 as const,coverage:'observed_positive' as const,outcomeEventIds:[outcome.eventId],labelReadyAt:Math.max(end,Date.parse(outcome.recordedAt))};
  }
  if(!fullyCovered(d,taskId,cycleId,asOf,end))return censored('unknown_coverage');
  const evidence=d.coverage.filter(c=>c.taskId===taskId&&c.cycleId===cycleId);
  return {...row,label:0 as const,coverage:'complete_synthetic_window' as const,labelReadyAt:Math.max(end,...evidence.map(c=>Date.parse(c.recordedAt)))};
 }).sort((a,b)=>a.asOf-b.asOf||a.anchorId.localeCompare(b.anchorId));
}
/** Explicit caller export only; no collection, transport or training side effects. */
export function localDataset(snapshot:Snapshot,asOf:string):Dataset {
 return datasetSchema.parse({version:1,kind:'local_action_export',userId:snapshot.userId,dataEpoch:snapshot.dataEpoch,consentRevision:snapshot.consentRevision,asOf,events:snapshot.events.filter(e=>e.source!=='synthetic'),coverage:[]});
}
export async function datasetLineage(d:Dataset){const data=datasetSchema.parse(d);return {userId:data.userId,dataEpoch:data.dataEpoch,consentRevision:data.consentRevision,digest:await digest(data),eventIds:data.events.map(e=>e.eventId).sort()};}
