import type {BehavioralEvent,Snapshot} from './schema';
import {validRecoveryHistory} from './recovery-history';
import {DECOMPOSITION_VERSION} from '../task-decomposition-context';
import {RECOVERY_RULE_VERSION} from '../recovery-policy';
import {TASK_RULE_VERSION} from './audit';
import type {ChoiceResponse} from './choice-contract';

type Area='start'|'granularity'|'recovery';
type Seen={id:string;area:Area;at:number;task:string;cycle:string;revision:number;step?:string;strategy:string;
  response?:ChoiceResponse|'accepted';version:string};
const hours=3600000;
const windows={start:hours/2,granularity:24*hours,recovery:2*hours};
const empty=()=>({eligible:0,accepted:0,overridden:0,dismissed:0,matureSuccess:0,matureUnsuccessful:0,
  missing:0,censored:0,coverage:{} as Record<string,number>});

/** Pure projection. No storage, networking, training, or reconstruction from today's task list. */
export function localReadiness(state:Snapshot|null,account:string|undefined,now:number) {
  if(!state || !account || account!==state.userId)return {status:'locked' as const};
  const p=state.preferences;
  if(!p.collectionEnabled || !p.personalizationEnabled || !p.interventionsEnabled)return {status:'consent_required' as const};
  const rows={start:empty(),granularity:empty(),recovery:empty()};
  const excluded={legacy:0,synthetic:0,stale:0,unscoped:0,unmatched:0};
  const events:BehavioralEvent[]=[], offers:Seen[]=[], byDecision=new Map<string,BehavioralEvent>();
  for(const e of state.events){
    if(e.userId!==account || Date.parse(e.timestamp)>now || Date.parse(e.recordedAt)>now ||
       Date.parse(e.timestamp)<now-p.retentionDays*24*hours){excluded.stale++;continue;}
    if(e.source==='synthetic'){excluded.synthetic++;continue;}
    if(!e.lineage){excluded.legacy++;continue;}
    if(e.lineage.consentRevision!==state.consentRevision || e.lineage.dataEpoch!==state.dataEpoch){excluded.stale++;continue;}
    if(!e.observation || !e.taskId){excluded.unscoped++;continue;}
    if(e.offer && e.decisionTraceId && e.source==='system' &&
       e.policyVersion===(e.offer.area==='granularity'?DECOMPOSITION_VERSION:TASK_RULE_VERSION)){
      offers.push({id:e.decisionTraceId,area:e.offer.area,at:Date.parse(e.timestamp),task:e.taskId,cycle:e.observation.cycleId,
        revision:e.observation.taskRevision,step:e.stepId,strategy:e.offer.offered,version:e.policyVersion});
    }else if(e.response && e.decisionTraceId && e.source==='user_action')byDecision.set(e.decisionTraceId,e);
    else if(e.source==='user_action' && !e.type.startsWith('intervention_'))events.push(e);
    else excluded.unmatched++;
  }
  for(const r of state.recoveryHistory){
    const x=r.exposure;
    if(!x){excluded.legacy++;continue;}
    if(!validRecoveryHistory(r,state,now) || r.version!==RECOVERY_RULE_VERSION || r.output.action!=='use_saved_next_action' ||
       x.lineage.consentRevision!==state.consentRevision || x.lineage.dataEpoch!==state.dataEpoch ||
       !(Date.parse(r.timestamp)<=Date.parse(x.shownAt)&&Date.parse(x.shownAt)<=Date.parse(r.capturedAt))){excluded.stale++;continue;}
    offers.push({id:r.decisionId,area:'recovery',at:Date.parse(x.shownAt),task:r.scope.taskId,cycle:r.scope.cycleId,
      revision:r.scope.taskRevision,step:x.stepId,strategy:x.offered,version:r.version,response:r.userAction.choice==='viewed'?undefined:
        r.userAction.choice==='accepted'?'accepted':{kind:r.userAction.choice==='dismissed'?'dismissed':'overridden'}});
  }
  const group=(task:string,cycle:string)=>JSON.stringify([task,cycle]);
  const actions=new Map<string,BehavioralEvent[]>();
  for(const e of events){const k=group(e.taskId!,e.observation!.cycleId);const list=actions.get(k)??[];list.push(e);actions.set(k,list);}
  const nextExposure=new Map<string,number>();
  for(const o of offers.sort((a,b)=>b.at-a.at)){
    const row=rows[o.area],k=group(o.task,o.cycle),windowEnd=o.at+windows[o.area];
    const repeatKey=JSON.stringify([k,o.area]),repeat=nextExposure.get(repeatKey)??Infinity;
    nextExposure.set(repeatKey,o.at);
    const answer=byDecision.get(o.id);
    if(answer && answer.taskId===o.task && answer.observation?.cycleId===o.cycle && answer.observation.taskRevision===o.revision &&
       answer.policyVersion===o.version && Date.parse(answer.timestamp)>=o.at){o.response=answer.response;byDecision.delete(o.id);}
    row.eligible++;row.coverage[o.strategy]=(row.coverage[o.strategy]??0)+1;
    const response=o.response==='accepted'?undefined:o.response;
    const override=response?.kind==='overridden'||response?.kind==='applied'&&response.selected!==o.strategy;
    if(override)row.overridden++;
    else if(o.response==='accepted'||response?.kind==='applied')row.accepted++;
    else if(response?.kind==='dismissed')row.dismissed++;
    if(now<windowEnd || override){row.censored++;continue;}
    const observed=(actions.get(k)??[]).filter(e=>e.observation!.taskRevision>o.revision &&
      Date.parse(e.timestamp)>=o.at && Date.parse(e.timestamp)<=windowEnd).sort((a,b)=>a.observation!.taskRevision-b.observation!.taskRevision);
    let firstStep=o.step,revision=o.revision;
    if(o.area==='granularity'){
      const approval=response?.kind==='applied'?response.approvalId:null;
      const applied=observed.find(e=>e.type==='task_breakdown_modified' && e.breakdownRevision===approval &&
        e.observation!.taskRevision===o.revision+1 && e.context.granularity===o.strategy && e.policyVersion===o.version);
      if(!applied?.stepId){if(repeat<=windowEnd)row.censored++;else row.missing++;continue;}
      firstStep=applied.stepId;revision=applied.observation!.taskRevision;
    }
    const boundary=observed.find(e=>e.observation!.taskRevision>revision &&
      (e.type==='task_reopened'||e.type==='task_completed'||e.type==='task_breakdown_modified'));
    const matches=observed.filter(e=>e.observation!.taskRevision>revision && (
      o.area==='granularity'&&e.stepId===firstStep&&e.type==='step_completed' ||
      o.area==='recovery'&&e.type==='task_resumed'&&(!firstStep || firstStep===e.stepId) ||
      e.type==='step_blocked'&&firstStep!==undefined&&e.stepId===firstStep));
    const endpoint=matches[0];
    if(repeat<=Math.min(windowEnd,endpoint?Date.parse(endpoint.timestamp):Infinity) ||
       boundary&&(!endpoint||boundary.observation!.taskRevision<=endpoint.observation!.taskRevision) ||
       endpoint&&matches.some(e=>e.observation!.taskRevision===endpoint.observation!.taskRevision&&e.type!==endpoint.type)){
      row.censored++;continue;
    }
    if(!endpoint)row.missing++;else if(endpoint.type==='step_blocked')row.matureUnsuccessful++;else row.matureSuccess++;
  }
  excluded.unmatched+=byDecision.size;
  return {status:'available' as const,rows,excluded};
}
