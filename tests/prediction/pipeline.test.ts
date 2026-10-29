import test from 'node:test';
import assert from 'node:assert/strict';
import {syntheticScenario} from '../../lib/prediction/synthetic';
import {buildOutcomeRows,featuresAt,datasetSchema,localDataset,WINDOWS} from '../../lib/prediction/data';
import {trainSynthetic,temporalSplit,validateOfflineLineage,probability} from '../../lib/prediction/offline';
import {evaluate} from '../../lib/prediction/metrics';
import {predictTaskStart,predictConditionalCompletion} from '../../lib/prediction/interface';
import {snapshotSchema} from '../../lib/behavior/schema';
import {auditCandidate,RELEASE_CAPABILITIES} from '../../lib/behavior/audit';
import {USER_A,USER_B,NOW,ENABLED,iso} from '../behavior/fixtures';
// Everything in this suite is SYNTHETIC engineering evidence, including live-shaped boundary tests.
function small(){const d=syntheticScenario(17,12);d.coverage=[];return d}
test('start and conditional completion have different anchors, horizons and denominators',()=>{
 const d=syntheticScenario(),a=buildOutcomeRows(d,'start'),b=buildOutcomeRows(d,'conditional_completion');
 assert.equal(a.length,360);assert.equal(b.length,d.events.filter(e=>e.type==='task_started').length);assert.ok(b.length<a.length);
 assert.ok(a.every(r=>r.windowEnd-r.asOf===WINDOWS.start));assert.ok(b.every(r=>r.windowEnd-r.asOf===WINDOWS.conditional_completion));
});
test('no history and tiny histories do not train fake models',async()=>{
 const empty=small();empty.events=[];assert.deepEqual(buildOutcomeRows(empty,'start'),[]);
 await assert.rejects(trainSynthetic(empty,'start'),/Insufficient/);await assert.rejects(trainSynthetic(small(),'start'),/Insufficient/);
});
test('unknown observation windows, unfinished tasks and synthetic coverage gaps are censored',()=>{
 const d=small(),rows=buildOutcomeRows(d,'start');assert.ok(rows.some(r=>r.label===null));assert.ok(rows.every(r=>r.label!==0));
 const gap=syntheticScenario();const negatives=buildOutcomeRows(gap,'start').filter(r=>r.label===0);assert.ok(negatives.length);const r=negatives[0];
 gap.coverage=gap.coverage.map(c=>c.taskId===r.taskId?{...c,start:new Date(r.asOf+1).toISOString()}:c);
 assert.equal(buildOutcomeRows(gap,'start').find(x=>x.anchorId===r.anchorId)?.censorReason,'unknown_coverage');
});
test('positive outcomes still wait for a mature horizon and late ingestion is not silently accepted',()=>{
 const d=small(),anchor=d.events.find(e=>e.type==='task_created')!;const cutoff=Date.parse(anchor.timestamp)+30_000;
 d.events=d.events.filter(e=>Date.parse(e.recordedAt)<=cutoff);d.asOf=new Date(cutoff).toISOString();assert.equal(buildOutcomeRows(d,'start')[0].censorReason,'immature_window');
 const late=small(),positive=buildOutcomeRows(late,'start').find(r=>r.label===1)!;const outcome=late.events.find(e=>e.eventId===positive.outcomeEventIds[0])!;outcome.recordedAt=new Date(Date.parse(outcome.timestamp)+120000).toISOString();
 assert.equal(buildOutcomeRows(late,'start').find(r=>r.anchorId===positive.anchorId)?.censorReason,'late_observation');
});
test('reopening, duplicate anchors and legacy missing cycles invalidate affected labels',()=>{
 const d=small(),anchor=d.events.find(e=>e.type==='task_created')!;
 d.events.push({...anchor,eventId:'22222222-2222-4222-a222-222222222222',type:'task_reopened',timestamp:new Date(Date.parse(anchor.timestamp)+1000).toISOString(),recordedAt:new Date(Date.parse(anchor.timestamp)+1010).toISOString(),observation:{...anchor.observation!,cycleId:'new-cycle'}});
 assert.equal(buildOutcomeRows(d,'start').find(r=>r.anchorId===anchor.eventId)?.censorReason,'reopened');
 d.events.pop();d.events.push({...anchor,eventId:'22222222-2222-4222-a222-222222222222'});assert.equal(buildOutcomeRows(d,'start')[0].censorReason,'duplicate_anchor');
 d.events.pop();delete anchor.observation;assert.equal(buildOutcomeRows(d,'start')[0].censorReason,'missing_cycle');
});
test('point-in-time features exclude future events, later ingestion and target outcome duration',()=>{
 const d=small(),anchor=d.events.find(e=>e.type==='task_started')!,first=featuresAt(d.events,anchor);
 const future={...anchor,eventId:'22222222-2222-4222-a222-222222222222',taskId:'other',type:'task_completed' as const,timestamp:iso(),recordedAt:iso(),context:{actualMinutes:100}};
 assert.deepEqual(featuresAt([...d.events,future],anchor),first);
 const backfilled={...future,timestamp:new Date(Date.parse(anchor.timestamp)-1000).toISOString()};assert.deepEqual(featuresAt([...d.events,backfilled],anchor),first);
 assert.deepEqual(featuresAt(d.events,{...anchor,context:{...anchor.context,actualMinutes:999}}),first);
});
test('cross-account, mixed synthetic, future cutoff and impossible coverage are rejected',()=>{
 const d=small();for(const changed of [{...d,userId:USER_B},{...d,kind:'local_action_export'},{...d,asOf:'2000-01-01T00:00:00Z'}])assert.equal(datasetSchema.safeParse(changed).success,false);
 const covered=syntheticScenario(17,12);covered.coverage[0].start=covered.asOf;assert.equal(datasetSchema.safeParse(covered).success,false);
});
test('public prediction interfaces return separately typed validated nonnumeric fallbacks',async()=>{
 const snapshot=snapshotSchema.parse({schemaVersion:1,userId:USER_A,createdAt:iso(),historyTruncated:false,preferences:ENABLED,events:[]});
 const request={userId:USER_A,snapshot,asOf:iso()};const a=await predictTaskStart(request,NOW),b=await predictConditionalCompletion(request,NOW);
 for(const r of [a,b]){assert.equal(r.probability,null);assert.equal(r.modelVersion,null);assert.equal(r.trace.type,'task_prediction');assert.equal(r.trace.audit.status,'fallback');assert.deepEqual(await auditCandidate(r.trace,snapshot,NOW),[]);assert.equal(r.trace.reliability.status,'unsupported')}
 assert.notEqual(a.target,b.target);assert.notEqual(a.trace.explanation.text,b.trace.explanation.text);
 await assert.rejects(predictTaskStart({...request,userId:USER_B},NOW),/Cross-account/);
 assert.ok((await predictTaskStart({...request,asOf:iso(100)},NOW)).trace.audit.codes.includes('temporal_leakage'));
 assert.equal(RELEASE_CAPABILITIES.personalizedML,false);
});
test('actual local export has point coverage only and cannot be trained',async()=>{
 const snapshot=snapshotSchema.parse({schemaVersion:1,userId:USER_A,createdAt:iso(),historyTruncated:false,preferences:ENABLED,events:[]});const dataset=localDataset(snapshot,iso());
 assert.deepEqual(dataset.coverage,[]);await assert.rejects(trainSynthetic(dataset,'start'),/release-disabled/);
});
test('temporal split purges overlapping labels and prevents the same task crossing partitions',()=>{
 const rows=buildOutcomeRows(syntheticScenario(),'start'),split=temporalSplit(rows);
 assert.ok(split.train.every(r=>r.labelReadyAt<split.cutoffs[0]));assert.ok(split.calibration.every(r=>r.labelReadyAt<split.cutoffs[1]));
 const altered=rows.map(r=>({...r,labelReadyAt:r.windowEnd+15*86400000}));assert.ok(temporalSplit(altered).purged>0);
 const ids=new Set(split.train.map(r=>r.taskId));assert.ok(split.test.every(r=>!ids.has(r.taskId)));
});
test('metrics have known exact results, tie-safe AUC and explicit single-class behavior',()=>{
 const perfect=evaluate([0,1],[0,1]);assert.equal(perfect.brier,0);assert.equal(perfect.rocAuc,1);assert.equal(perfect.calibrationError,0);
 const chance=evaluate([0,1],[.5,.5]);assert.equal(chance.brier,.25);assert.ok(Math.abs(chance.logLoss-Math.log(2))<1e-10);assert.equal(chance.rocAuc,.5);
 assert.equal(evaluate([1,1],[.9,.9]).rocAuc,null);assert.throws(()=>evaluate([0],[NaN]));
});
test('synthetic training/calibration/evaluation is reproducible and has deletion lineage',async()=>{
 const d=syntheticScenario();const a=await trainSynthetic(d,'start'),b=await trainSynthetic(d,'start');assert.deepEqual(a,b);
 assert.equal(a.productionEligible,false);assert.match(a.report.label,/SYNTHETIC/);assert.equal(a.report.reliability,'unvalidated_for_real_users');
 assert.ok(a.report.metrics.rocAuc!==null);assert.equal(a.report.metrics.calibration.length,10);assert.ok(await validateOfflineLineage(a,d));
 for(const changed of [{...d,dataEpoch:1},{...d,consentRevision:1},{...d,events:d.events.slice(1)}])assert.equal(await validateOfflineLineage(a,changed),false);
 assert.equal(await validateOfflineLineage({...a,trainerVersion:'obsolete'},d),false);
 assert.throws(()=>probability(a.model,[NaN]),/Feature integrity/);
});
test('all-success and all-negative histories do not train an unidentifiable classifier',async()=>{
 const d=syntheticScenario();d.events=d.events.filter(e=>e.type==='task_created');await assert.rejects(trainSynthetic(d,'start'),/both classes/);
 const positive=syntheticScenario();const started=new Set(positive.events.filter(e=>e.type==='task_started').map(e=>e.taskId));positive.events=positive.events.filter(e=>started.has(e.taskId));await assert.rejects(trainSynthetic(positive,'start'),/both classes/);
});

test('held-out test context cannot change fitted scaling, coefficients or calibration',async()=>{
 const d=syntheticScenario(),a=await trainSynthetic(d,'start');const changed=structuredClone(d);
 for(const e of changed.events)if(Date.parse(e.timestamp)>=a.report.cutoffs[1])e.context={...e.context,estimatedMinutes:500,localHour:4};
 const b=await trainSynthetic(changed,'start');assert.deepEqual(a.model,b.model);assert.notDeepEqual(a.report.metrics,b.report.metrics);
});
