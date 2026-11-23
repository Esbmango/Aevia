import {z} from 'zod';
import {digest} from '../behavior/audit';
import {fitLogistic, calibrateLogistic, probability, type LogisticModel} from '../prediction/offline';
import {evaluate} from '../prediction/metrics';
import {ACTIONS,AREAS,DEFAULTS,DATA_VERSION,actionFeatures,contextAt,executionDataset,
  type Area,type Action,type Source,type Example,type Trace} from './execution-dataset';

const VERSION='offline-execution-logistic-v1';
const DAY=86400_000;
export interface Request {
  userId:string; area:Area; decisionId:string; taskId:string; cycleId:string; revision:number;
  at:number; stepId:string|null; nextSource:Trace['nextSource'];
}
export interface Recommendation {
  decisionId:string;userId:string;area:Area;at:number;action:Action|null;fallback:Action|null;
  scope:Pick<Request,'taskId'|'cycleId'|'stepId'|'revision'>;policyVersion:string;reason:string;evidence:{source:string;observations:number;lineage?:string;context?:number[]};
}
export interface ExecutionPolicy {
  choose(request:Request):Recommendation|Promise<Recommendation>;
}
/** Project the execution-next-v1 pointer into these choice sets. User-written recovery stays first. */
export class RulesPolicy implements ExecutionPolicy {
  choose(q:Request):Recommendation {
    const action=q.nextSource==='none'||q.nextSource==='review_completion'?null:DEFAULTS[q.area];
    return {decisionId:q.decisionId,userId:q.userId,area:q.area,at:q.at,action,fallback:action,policyVersion:'execution-next-v1',
      scope:{taskId:q.taskId,cycleId:q.cycleId,stepId:q.stepId,revision:q.revision},
      reason:q.nextSource,evidence:{source:'operational_next_action',observations:0}};
  }
}
export class FallbackPolicy implements ExecutionPolicy {
  constructor(private readonly reason:string){}
  choose(q:Request):Recommendation {
    return {...new RulesPolicy().choose(q),policyVersion:'execution-fallback-v1',reason:this.reason};
  }
}
function best(model:LogisticModel,area:Area,context:number[]):Action {
  const choices:readonly Action[]=ACTIONS[area];
  let winner:Action=DEFAULTS[area],score=probability(model,actionFeatures(area,winner,context));
  for(const a of choices){
    const value=probability(model,actionFeatures(area,a,context));
    if(value>score){winner=a;score=value;}
  }
  return winner;
}
function rowsBefore(s:Source,cut:number){
  const before=(t:string)=>Date.parse(t)<cut;
  return {...s,asOf:new Date(cut-1).toISOString(),events:s.events.filter(e=>before(e.recordedAt)),traces:s.traces.filter(t=>before(t.recordedAt))};
}
const eligible=(r:Example,end:number)=>r.label!==null&&r.readyAt<end&&r.trace.nextSource!=='none'&&r.trace.nextSource!=='user_checkpoint'&&r.trace.nextSource!=='review_completion';
const samples=(rs:Example[])=>rs.map(r=>({label:r.label!,features:actionFeatures(r.trace.area,r.trace.action,r.context)}));

function fitArea(area:Area,train:Example[],cal:Example[],test:Example[],total:number) {
  if([train,cal,test].some(rs=>[0,1].some(label=>rs.filter(r=>r.label===label).length<5))||
     train.length<40||cal.length<20||test.length<20||
     ACTIONS[area].some(action=>train.filter(r=>r.trace.action===action).length<10))
    return null;
  const model=fitLogistic(samples(train));
  calibrateLogistic(model,samples(cal));
  const base=(train.filter(r=>r.label===1).length+1)/(train.length+2);
  const trainRates=new Map(ACTIONS[area].map(action=>{
    const group=train.filter(r=>r.trace.action===action);
    return [action,(group.filter(r=>r.label===1).length+1)/(group.length+2)] as const;
  }));
  const labels=test.map(r=>r.label!),inputs=samples(test);
  const metrics=evaluate(labels,inputs.map(r=>probability(model,r.features)));
  const uncalibrated=evaluate(labels,inputs.map(r=>probability(model,r.features,false)));
  const reference=evaluate(labels,labels.map(()=>base));
  const actionOnly=evaluate(labels,test.map(r=>trainRates.get(r.trace.action)!));
  const rules=new RulesPolicy();
  const matched=(fn:(r:Example)=>Action|null)=>{
    const logged=test.filter(r=>fn(r)===r.trace.action);
    return {matches:logged.length,observedSuccesses:logged.filter(r=>r.label===1).length,denominator:test.length};
  };
  const supported=metrics.brier<=reference.brier&&metrics.logLoss<=reference.logLoss&&metrics.calibrationError<=uncalibrated.calibrationError+.02;
  const report={area,train:train.length,calibration:cal.length,test:test.length,holdoutExposures:total,coverage:test.length/total,
    metrics,uncalibrated,reference,actionOnly,syntheticQualityGate:supported,
    matched:{executionNext:matched(r=>rules.choose({...r.trace,at:r.at}).action),fixed:matched(()=>DEFAULTS[area]),
      candidate:matched(r=>best(model,area,r.context))}};
  return {model,report};
}

export async function fitExecutionPolicy(source:Source,userId:string) {
  // Materialize each partition as it was known then. A late record cannot retrospectively change training.
  const all=await executionDataset(source,userId);
  if(all.rows.length<100)throw Error('Insufficient exposed decisions');
  source=all.source;
  const first=all.rows[Math.floor(.6*all.rows.length)].at,second=all.rows[Math.floor(.8*all.rows.length)].at;
  const training=await executionDataset(rowsBefore(source,first),userId);
  const validation=await executionDataset(rowsBefore(source,second),userId);
  const prior=new Set(training.rows.map(r=>r.trace.taskId));
  const beforeTest=new Set(validation.rows.map(r=>r.trace.taskId));
  const models=new Map<Area,LogisticModel>();
  const reports=AREAS.map(area=>{
    const train=training.rows.filter(r=>r.trace.area===area&&eligible(r,first));
    const cal=validation.rows.filter(r=>r.at>=first&&r.trace.area===area&&!prior.has(r.trace.taskId)&&eligible(r,second));
    const held=all.rows.filter(r=>r.at>=second&&r.trace.area===area);
    const test=held.filter(r=>!beforeTest.has(r.trace.taskId)&&eligible(r,all.asOf+1));
    const result=fitArea(area,train,cal,test,held.length);
    if(!result)return {area,status:'insufficient' as const,train:train.length,calibration:cal.length,test:test.length};
    if(result.report.syntheticQualityGate)models.set(area,result.model);
    return {status:'evaluated' as const,...result.report};
  });
  const lineage={userId,consentRevision:source.consentRevision,dataEpoch:source.dataEpoch,version:VERSION,
    features:'7d-scoped-action-counts-v1',labels:DATA_VERSION,cutoffs:[first,second],asOf:all.asOf,
    trainDigest:training.sourceDigest,calibrationDigest:validation.sourceDigest,sourceDigest:all.sourceDigest};
  const modelId=await digest([lineage,...models]);
  // Models are private to this closure; mutation of the report cannot change its guard or weights.
  const pinned={...lineage};
  const retainedUntil=Math.min(...source.events.map(e=>Date.parse(e.timestamp)),...source.traces.map(t=>Date.parse(t.timestamp)))+source.retentionDays*DAY;
  let erased=false;
  return {modelId,lineage,diagnostics:all.diagnostics,reports,productionEligible:false as const,
    erase(){erased=true;models.clear();},
    async predict(q:Request,current:Source):Promise<Recommendation>{
      if(erased||q.userId!==userId||current.userId!==userId||!current.personalization||!current.training||!current.collection||
         current.dataEpoch!==pinned.dataEpoch||current.consentRevision!==pinned.consentRevision||
         !Number.isFinite(q.at)||q.at<pinned.asOf||q.at>Math.min(retainedUntil,pinned.asOf+7*DAY))
        throw Error('Lineage or permissions unavailable');
      const input=await executionDataset(current,userId);
      const model=models.get(q.area);
      if(erased||!current.collection||!current.training||!current.personalization||current.userId!==userId||
         current.consentRevision!==pinned.consentRevision||current.dataEpoch!==pinned.dataEpoch||input.sourceDigest!==pinned.sourceDigest||!model)throw Error('Source or evaluation gate failed');
      const context=contextAt(input.events,q.taskId,q.cycleId,q.revision,q.at);
      const rule=new RulesPolicy().choose(q);
      if(!rule.action||q.nextSource==='user_checkpoint')return rule;
      return {...rule,action:best(model,q.area,context.values),policyVersion:VERSION,reason:'highest_calibrated_synthetic_score',
        evidence:{source:'synthetic_only',lineage:modelId,observations:context.ids.length,context:context.values}};
    }};
}
type Candidate=Awaited<ReturnType<typeof fitExecutionPolicy>>;
const modelEvidence=z.object({source:z.literal('synthetic_only'),lineage:z.string().regex(/^[a-f0-9]{64}$/),
  observations:z.number().int().min(0).max(5000),context:z.array(z.number().finite().min(0).max(1)).length(3)}).strict();
/** Optional shadow caller only. A timed-out operation yields a suggestion with no write capability. */
export class PersonalizedPolicy implements ExecutionPolicy {
  constructor(private readonly candidate:Pick<Candidate,'predict'>|null,private readonly current:()=>Source|null,
    private readonly timeoutMs=250){}
  async choose(q:Request):Promise<Recommendation>{
    const rule=new RulesPolicy().choose(q);
    if(!rule.action||q.nextSource==='user_checkpoint')return rule;
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const current=this.current();
      if(!this.candidate||!current||!current.training||!current.personalization||!current.collection||current.userId!==q.userId)
        return new FallbackPolicy('personalization_unavailable').choose(q);
      const lease=[current.consentRevision,current.dataEpoch];
      const limit=Math.max(1,Math.min(1000,this.timeoutMs)),started=performance.now();
      const result=await Promise.race([this.candidate.predict(q,current),new Promise<never>((_,reject)=>{
        timer=setTimeout(()=>reject(Error('timeout')),limit);
      })]);
      const now=this.current();
      if(performance.now()-started>limit||now!==current||!now.personalization||!now.collection||!now.training||now.userId!==q.userId||
         now.consentRevision!==lease[0]||now.dataEpoch!==lease[1])throw Error('Consent changed');
      const evidence=modelEvidence.safeParse(result.evidence);
      if(result.userId!==q.userId||result.decisionId!==q.decisionId||result.area!==q.area||result.at!==q.at||
         result.scope.taskId!==q.taskId||result.scope.cycleId!==q.cycleId||result.scope.stepId!==q.stepId||
         result.scope.revision!==q.revision||result.policyVersion!==VERSION||result.reason!=='highest_calibrated_synthetic_score'||
         !result.action||!(ACTIONS[q.area] as readonly Action[]).includes(result.action)||!evidence.success)
        throw Error('Invalid model decision');
      return {...rule,action:result.action,policyVersion:VERSION,reason:result.reason,evidence:evidence.data};
    }catch{return new FallbackPolicy('model_or_evidence_unavailable').choose(q);}
    finally{clearTimeout(timer);}
  }
}
