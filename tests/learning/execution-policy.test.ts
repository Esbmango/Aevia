import test from 'node:test';
import assert from 'node:assert/strict';
import {executionDataset,DEFAULTS,WINDOWS, type Source} from '../../lib/learning/execution-dataset';
import {RulesPolicy,PersonalizedPolicy,fitExecutionPolicy,type Request} from '../../lib/learning/execution-policy';
import {syntheticExecutionSource,uid,iso} from './execution-fixture';
const build=(s:Source)=>executionDataset(s,s.userId);
const small=()=>syntheticExecutionSource(1,16);
const dataset=syntheticExecutionSource();
const query=(s:Source):Request=>({...s.traces.find(t=>t.area==='recovery')!,decisionId:uid(100000),at:Date.parse(s.asOf)+1});
let cached:ReturnType<typeof fitExecutionPolicy>|undefined;
const fit=()=>cached??=fitExecutionPolicy(dataset,dataset.userId);

test('eligible evidence distinguishes positive, observed unsuccessful attempt, missing and right-censored',async()=>{
  const s=small(),{rows}=await build(s);
  assert.deepEqual(new Set(rows.map(r=>r.status)),new Set(['success','failure','missing','censored']));
  for(const r of rows){
    assert.equal(r.label===null,r.status==='missing'||r.status==='censored');
    assert.equal(r.outcomeId===null,r.label===null);
    assert.ok(!r.featureIds.includes(r.exposureId));
  }
  const t=s.traces[0];
  s.events=s.events.filter(e=>e.taskId!==t.taskId||e.type==='intervention_shown');
  const shown=s.events.find(e=>e.taskId===t.taskId)!;
  s.events.push({...shown,type:'intervention_dismissed',eventId:uid(99999)});
  const row=(await build(s)).rows[0];
  assert.equal(row.response,'dismissed');assert.equal(row.status,'missing');assert.equal(row.label,null);
});
test('idempotent receipt replay deduplicates; conflicting IDs/operations and invalid decision provenance reject',async()=>{
  const s=small(),d=await build(s),first=s.events[0];
  s.events.push(structuredClone(first));
  assert.equal((await build(s)).sourceDigest,d.sourceDigest);assert.equal((await build(s)).diagnostics.duplicates,1);
  s.events[s.events.length-1].context={localHour:3};await assert.rejects(build(s),/Conflicting event/);
  s.events[s.events.length-1]={...first,eventId:uid(90000)};await assert.rejects(build(s),/Conflicting operation/);
  s.events.pop();s.traces[0].action='coarse';await assert.rejects(build(s),/provenance/);
  s.traces.shift();await assert.rejects(build(s),/reference/);
});
test('foreign, future, prose-bearing, expired and mixed synthetic/real evidence fail closed',async()=>{
  for(const edit of [
    (s:Source)=>{s.events[0].userId='u_'+'3'.repeat(64);},
    (s:Source)=>{s.events[0].source='user_action';},
    (s:Source)=>{s.events[0].recordedAt=iso(Date.parse(s.asOf)+1);},
    (s:Source)=>{Object.assign(s.events[0].context,{notes:'SYNTHETIC excluded prose'});},
    (s:Source)=>{s.retentionDays=1;},
    (s:Source)=>{s.traces[0].consentRevision++;},
  ]){const s=small();edit(s);await assert.rejects(build(s));}
  const s=small();await assert.rejects(executionDataset(s,'u_'+'f'.repeat(64)));
  await assert.rejects(build({...s,collection:false}));await assert.rejects(build({...s,training:false}));
  assert.ok((await build({...s,personalization:false})).rows.length);
  await assert.rejects(executionDataset({...s,kind:'real'},s.userId));
});
test('prior features use ingestion time, cycle, stable step and revision; no elapsed focus inference',async()=>{
  const s=small(),row=(await build(s)).rows.find(r=>r.trace.area==='granularity'&&r.status==='success')!, t=row.trace;
  const past={...s.events.find(e=>e.eventId===row.outcomeId)!,eventId:uid(99110),timestamp:iso(row.at-100),
    recordedAt:iso(row.at+1),observation:{scope:'action_only' as const,actionId:uid(99111),cycleId:t.cycleId,taskRevision:t.revision-1}};
  s.events.push(past);assert.deepEqual((await build(s)).rows.find(r=>r.trace.decisionId===t.decisionId)!.context,row.context);
  past.recordedAt=iso(row.at-1);assert.ok((await build(s)).rows.find(r=>r.trace.decisionId===t.decisionId)!.featureIds.includes(past.eventId));
  const actual=s.events.find(e=>e.eventId===row.outcomeId)!;actual.stepId=uid(98765);
  assert.equal((await build(s)).rows.find(r=>r.trace.decisionId===t.decisionId)!.label,null);
  actual.stepId=t.stepId!;actual.observation!.taskRevision=t.revision;
  assert.equal((await build(s)).rows.find(r=>r.trace.decisionId===t.decisionId)!.label,null);
});
test('overlapping recommendations censor attribution and legacy unscoped events stay readable but unused',async()=>{
  const s=small(),t=s.traces.find(t=>t.area==='start'&&t.slot===1)!;
  const shown=s.events.find(e=>e.decisionTraceId===t.decisionId&&e.type==='intervention_shown')!;
  const second={...t,decisionId:uid(99100),timestamp:iso(Date.parse(t.timestamp)+10),recordedAt:iso(Date.parse(t.timestamp)+10)};
  s.traces.push(second);
  s.events.push({...shown,eventId:uid(99101),observation:{...shown.observation!,actionId:uid(99102)},
    timestamp:second.timestamp,recordedAt:second.timestamp,decisionTraceId:second.decisionId,interventionId:second.decisionId});
  const legacy={...shown,eventId:uid(99105),type:'task_started' as const,observation:undefined,
    decisionTraceId:undefined,interventionId:undefined,interventionType:undefined,policyVersion:undefined};
  s.events.push(legacy);
  const d=await build(s);
  assert.equal(d.rows.find(r=>r.trace.decisionId===t.decisionId)!.status,'censored');assert.equal(d.diagnostics.legacy,1);
});
test('time-separated reproduction and holdout changes cannot influence fitted or calibration inputs',async()=>{
  const a=await fit(),s=structuredClone(dataset);
  s.events.reverse();s.traces.reverse();
  const b=await fitExecutionPolicy(s,s.userId);
  assert.equal(a.modelId,b.modelId);assert.deepEqual(a.reports,b.reports);
  assert.equal(a.productionEligible,false);
  for(const r of a.reports){
    assert.equal(r.status,'evaluated');if(r.status!=='evaluated')continue;
    assert.ok(r.coverage>0&&r.coverage<1);assert.equal(r.metrics.calibration.length,10);
    assert.equal(r.matched.executionNext.denominator,r.test);
  }
  const late=s.events.find(e=>e.type==='task_started'&&Date.parse(e.recordedAt)>a.lineage.cutoffs[1])!;
  late.type='task_abandoned';
  const c=await fitExecutionPolicy(s,s.userId);
  assert.equal(a.lineage.trainDigest,c.lineage.trainDigest);assert.equal(a.lineage.calibrationDigest,c.lineage.calibrationDigest);
  assert.notEqual(a.lineage.sourceDigest,c.lineage.sourceDigest);
});
test('synthetic model recommendations require current independent consents and intact source, epoch and retention',async()=>{
  const artifact=await fit(),q=query(dataset),first=await artifact.predict(q,dataset);
  assert.equal(first.policyVersion,'offline-execution-logistic-v1');assert.equal(first.evidence.lineage,artifact.modelId);
  for(const edit of [(s:Source)=>{s.events.pop();},(s:Source)=>{s.dataEpoch++;},(s:Source)=>{s.consentRevision++;},
    (s:Source)=>{s.personalization=false;},(s:Source)=>{s.training=false;},(s:Source)=>{s.collection=false;}]){
    const s=structuredClone(dataset);edit(s);await assert.rejects(artifact.predict(q,s));
  }
  await assert.rejects(artifact.predict({...q,userId:'u_'+'f'.repeat(64)},dataset));
  await assert.rejects(artifact.predict({...q,at:q.at+8*86400_000},dataset));
  const disposable=await fitExecutionPolicy(dataset,dataset.userId);disposable.erase();
  await assert.rejects(disposable.predict(q,dataset));
});
test('rules remain available on model timeout, missing history, rejected or revoked requests, and preserve manual recovery',async()=>{
  const q=query(dataset),rule=new RulesPolicy(),before=structuredClone(q);
  await assert.rejects(fitExecutionPolicy(small(),dataset.userId),/Insufficient/);
  for(const provider of [null,{predict:async()=>{throw Error('synthetic');}},{predict:()=>new Promise<never>(()=>{})}]){
    const result=await new PersonalizedPolicy(provider,()=>dataset,5).choose(q);
    assert.equal(result.action,DEFAULTS.recovery);assert.equal(result.policyVersion,'execution-fallback-v1');
  }
  const s=structuredClone(dataset);
  const revoking={predict:async()=>{s.personalization=false;return rule.choose(q);}};
  assert.equal((await new PersonalizedPolicy(revoking,()=>s).choose(q)).reason,'model_or_evidence_unavailable');
  assert.equal((await new PersonalizedPolicy(null,()=>null).choose({...q,nextSource:'user_checkpoint'})).reason,'user_checkpoint');
  assert.equal(rule.choose({...q,nextSource:'none'}).action,null);assert.deepEqual(q,before);
});
test('smallest positive window does not absorb later unrelated work',async()=>{
  const s=small(),r=(await build(s)).rows.find(r=>r.trace.area==='start'&&r.status==='success')!;
  const e=s.events.find(e=>e.eventId===r.outcomeId)!;
  e.timestamp=iso(r.at+WINDOWS.start+1);e.recordedAt=e.timestamp;
  assert.equal((await build(s)).rows.find(x=>x.trace.decisionId===r.trace.decisionId)!.status,'missing');
});

test('a replaceable policy must return an auditable in-scope result or the deterministic fallback',async()=>{
  const artifact=await fit(),q=query(dataset),ok=await artifact.predict(q,dataset);
  const run=(predict:typeof artifact.predict)=>new PersonalizedPolicy({predict},()=>dataset,1000).choose(q);
  assert.deepEqual(await run(artifact.predict),ok);
  assert.equal((await run(async()=>({...ok,scope:{...ok.scope,revision:q.revision+1}}))).policyVersion,'execution-fallback-v1');
  assert.equal((await run(async()=>({...ok,evidence:{...ok.evidence,source:'unverified'}}))).policyVersion,'execution-fallback-v1');
  assert.equal((await run(async()=>({...ok,action:'coarse'}))).policyVersion,'execution-fallback-v1');
  assert.equal(new RulesPolicy().choose({...q,nextSource:'review_completion'}).action,null);
});
test('newly exported logistic primitives reject missing calibration outcomes and malformed training inputs',async()=>{
  const {fitLogistic,calibrateLogistic}=await import('../../lib/prediction/offline');
  const rows=Array.from({length:40},(_,i)=>({features:[i/40],label:(i%2) as 0|1}));
  const model=fitLogistic(rows);
  assert.throws(()=>calibrateLogistic(model,[...rows,{features:[1],label:null}]));
  assert.throws(()=>fitLogistic([...rows,{features:[1,2],label:1}]));
});
