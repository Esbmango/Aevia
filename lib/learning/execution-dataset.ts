/** Offline-only, per-account execution experiments. The Vault format stays at v1. */
import {z} from 'zod';
import {digest} from '../behavior/audit';
import {eventSchema, executionObservationSchema, userIdSchema, type BehavioralEvent} from '../behavior/schema';

export const AREAS = ['start','granularity','recovery'] as const;
export type Area = typeof AREAS[number];
export const ACTIONS = {
  start:['micro_start','normal_start'], granularity:['micro','balanced','coarse'], recovery:['direct_resume','smaller_step'],
} as const;
export type Action = typeof ACTIONS[Area][number];
export const DEFAULTS = {start:'normal_start',granularity:'balanced',recovery:'direct_resume'} as const;
export const WINDOWS = {start:30*60_000, granularity:24*3600_000, recovery:2*3600_000};
export const ASSIGNMENT = 'synthetic-rotation-v1';
export const DATA_VERSION = 'execution-choice-observation-v1';
const intervention:Record<Action,BehavioralEvent['interventionType']> = {
  micro_start:'short_session',normal_start:'direct_action',micro:'smaller_step',balanced:'neutral_reminder',
  coarse:'replanning',direct_resume:'direct_action',smaller_step:'smaller_step',
};
export function interventionFor(action:Action){return intervention[action]!;}
const uuid=z.string().uuid(), num=z.number().int().nonnegative(), instant=z.string().datetime();
const identifier=z.string().min(1).max(120).regex(/^[a-zA-Z0-9_:@.-]+$/);
const traceSchema = z.object({
  schemaVersion:z.literal(1), policyVersion:z.literal(ASSIGNMENT), userId:userIdSchema, decisionId:uuid,
  taskId:identifier, cycleId:identifier, stepId:uuid.nullable(), revision:num, timestamp:instant, recordedAt:instant,
  consentRevision:num,dataEpoch:num,area:z.enum(AREAS),slot:num,
  nextSource:z.enum(['none','user_checkpoint','current_step','first_unfinished','review_completion','task_title']),
  action:z.enum(['micro_start','normal_start','micro','balanced','coarse','direct_resume','smaller_step']),
}).strict();
const sourceSchema=z.object({
  version:z.literal(DATA_VERSION),kind:z.literal('synthetic'),userId:userIdSchema,consentRevision:num,dataEpoch:num,
  retentionDays:z.number().int().min(1).max(365),collection:z.boolean(),training:z.boolean(),personalization:z.boolean(),asOf:instant,
  events:z.array(eventSchema).max(5000),traces:z.array(traceSchema).max(1600),
}).strict();
export type Source=z.infer<typeof sourceSchema>;
export type Trace=z.infer<typeof traceSchema>;
type Event=BehavioralEvent;
export function contextAt(events:readonly Event[],taskId:string,cycleId:string,revision:number,at:number) {
  const history=events.filter(e=>e.taskId===taskId&&e.observation?.cycleId===cycleId&&
    Date.parse(e.recordedAt)<at&&e.observation.taskRevision<=revision&&
    Date.parse(e.timestamp)>=at-7*86400_000&&['task_paused','task_resumed','step_completed'].includes(e.type));
  return {values:['task_paused','task_resumed','step_completed'].map(type=>Math.min(3,history.filter(e=>e.type===type).length)/3),
    ids:history.map(e=>e.eventId).sort()};
}
const time=(s:string)=>Date.parse(s);
export interface Example {
  trace:Trace; exposureId:string; response:'accepted'|'dismissed'|null; responseId:string|null;
  at:number;readyAt:number;context:number[];featureIds:string[];outcomeId:string|null;
  label:0|1|null; status:'success'|'failure'|'missing'|'censored';
}
const strictTypes=new Set(['task_started','task_paused','task_resumed','step_completed','task_completed','intervention_shown','intervention_accepted','intervention_dismissed']);
export function actionFeatures(area:Area, action:Action, context:readonly number[]){
  const choices:readonly Action[]=ACTIONS[area];
  if(!choices.includes(action)||context.length!==3||context.some(x=>!Number.isFinite(x)||x<0||x>1))
    throw Error('Invalid decision input');
  const indicators=choices.map(a=>Number(a===action));
  return [...context,...indicators,...indicators.flatMap(a=>context.map(x=>a*x))];
}
export async function executionDataset(input:unknown, expectedUser:string) {
  // Reject denied or foreign envelopes before touching a single record.
  const header=z.object({kind:z.literal('synthetic'),userId:userIdSchema,collection:z.literal(true),training:z.literal(true)}).safeParse(input);
  if(!header.success||header.data.userId!==expectedUser)throw Error('Account or training consent unavailable');
  const checked=sourceSchema.safeParse(input);
  if(!checked.success)throw Error('Invalid synthetic source envelope');
  const s=checked.data, cutoff=time(s.asOf);
  if(s.userId!==expectedUser||!s.collection||!s.training)throw Error('Account or training consent unavailable');
  const oldest=cutoff-s.retentionDays*86400_000;
  const traces=new Map<string,Trace>(), unique=new Map<string,Event>(), operations=new Map<string,Event>();
  for(const t of s.traces){
    const choices:readonly Action[]=ACTIONS[t.area];
    if(t.userId!==s.userId||t.consentRevision!==s.consentRevision||t.dataEpoch!==s.dataEpoch||
       choices[t.slot%choices.length]!==t.action||t.area==='granularity'&&!t.stepId||
       time(t.timestamp)<oldest||time(t.timestamp)>time(t.recordedAt)||time(t.recordedAt)>cutoff||traces.has(t.decisionId))
      throw Error('Invalid decision provenance');
    traces.set(t.decisionId,t);
  }
  let duplicates=0,legacy=0;
  const exposures=new Map<string,Event>(),responses=new Map<string,Event>();
  for(const e of s.events){
    if(e.userId!==s.userId||e.source!=='synthetic'||time(e.timestamp)<oldest||time(e.recordedAt)>cutoff)throw Error('Invalid event provenance');
    const prior=unique.get(e.eventId);
    if(prior){
      if(JSON.stringify(e)!==JSON.stringify(prior))throw Error('Conflicting event identity');
      duplicates++;continue;
    }
    unique.set(e.eventId,e);
    if(!e.observation){legacy++;continue;}
    if(strictTypes.has(e.type)&&!executionObservationSchema.safeParse(e).success)throw Error('Invalid execution observation');
    const op=e.observation.actionId+'/'+e.type;
    if(operations.has(op))throw Error('Conflicting operation identity');
    operations.set(op,e);
    if(e.decisionTraceId||e.type.startsWith('intervention_')){
      const t=traces.get(e.decisionTraceId??'');
      if(!t||t.taskId!==e.taskId||t.cycleId!==e.observation.cycleId)throw Error('Invalid trace reference');
      if(!e.type.startsWith('intervention_')){
        if(time(e.timestamp)<time(t.recordedAt)||e.observation.taskRevision<t.revision||
          (e.stepId&&t.stepId&&e.stepId!==t.stepId))throw Error('Outcome has an ineligible trace reference');
        continue;
      }
      if(t.policyVersion!==e.policyVersion||interventionFor(t.action)!==e.interventionType||
        t.stepId!==(e.stepId??null)||e.observation.taskRevision!==t.revision||time(e.timestamp)<time(t.recordedAt))
        throw Error('Exposure does not match decision');
      const map=e.type==='intervention_shown'?exposures:responses;
      if(map.has(t.decisionId))throw Error('Ambiguous intervention observation');
      map.set(t.decisionId,e);
    }
  }
  for(const [id,response] of responses){
    const show=exposures.get(id);
    if(!show||time(response.timestamp)<time(show.timestamp)||time(response.recordedAt)<time(show.recordedAt))throw Error('Response without prior exposure');
  }
  const events=[...operations.values()].sort((a,b)=>time(a.timestamp)-time(b.timestamp)||a.eventId.localeCompare(b.eventId));
  const byCycle=new Map<string,Event[]>();
  for(const e of events){
    const key=JSON.stringify([e.taskId,e.observation!.cycleId]);
    if(!byCycle.has(key))byCycle.set(key,[]);
    byCycle.get(key)!.push(e);
  }
  const rows:Example[]=[];
  for(const [id,shown] of exposures){
    const t=traces.get(id)!,at=time(t.timestamp),start=time(shown.timestamp),end=start+WINDOWS[t.area];
    const same=byCycle.get(JSON.stringify([t.taskId,t.cycleId]))!;
    const history=contextAt(same,t.taskId,t.cycleId,t.revision,at);
    const relevant=same.filter(e=>time(e.timestamp)>start&&time(e.timestamp)<=end&&e.observation!.taskRevision>t.revision);
    const endpoint=t.area==='start'?'task_started':t.area==='granularity'?'step_completed':'task_resumed';
    const matches=(e:Event)=>e.type===endpoint&&(t.area!=='granularity'||e.stepId===t.stepId);
    const failed=(e:Event)=>e.type==='task_abandoned'||(t.stepId!==null&&e.stepId===t.stepId&&e.type==='step_blocked');
    const outcome=relevant.find(e=>matches(e)||failed(e));
    const until=outcome?time(outcome.timestamp):end;
    const competing=(outcome?.decisionTraceId!==undefined&&outcome.decisionTraceId!==id)||same.some(e=>e.eventId!==shown.eventId&&time(e.timestamp)>=start&&time(e.timestamp)<=until&&
      (e.type==='task_reopened'||e.type==='intervention_shown'));
    const ambiguous=outcome&&relevant.some(e=>time(e.timestamp)===until&&(matches(outcome)?failed(e):matches(e)));
    const status=competing||ambiguous||(!outcome&&cutoff<end)?'censored':!outcome?'missing':matches(outcome)?'success':'failure';
    const observed=status==='success'||status==='failure';
    const response=responses.get(id);
    rows.push({trace:t,exposureId:shown.eventId,response:response?(response.type==='intervention_accepted'?'accepted':'dismissed'):null,
      responseId:response?.eventId??null,at,readyAt:Math.max(end,time(shown.recordedAt),outcome?time(outcome.recordedAt):0),
      context:history.values,featureIds:history.ids,outcomeId:observed?outcome!.eventId:null,
      status,label:observed?(status==='success'?1:0):null});
  }
  rows.sort((a,b)=>a.at-b.at||a.trace.decisionId.localeCompare(b.trace.decisionId));
  const sourceDigest=await digest([DATA_VERSION,s.userId,s.consentRevision,s.dataEpoch,s.asOf,s.retentionDays,
    [...traces.values()].sort((a,b)=>a.decisionId.localeCompare(b.decisionId)),[...unique.values()].sort((a,b)=>a.eventId.localeCompare(b.eventId))]);
  return {source:s,events,rows,sourceDigest,asOf:cutoff,diagnostics:{duplicates,legacy,unshown:traces.size-exposures.size,
    missing:rows.filter(r=>r.status==='missing').length,censored:rows.filter(r=>r.status==='censored').length}};
}
