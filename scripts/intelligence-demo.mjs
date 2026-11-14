// Executable SYNTHETIC-only build proof. Never opens a user's Vault or exports real data.
import {createRequire} from 'node:module';import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),root='../work/behavior-build/';
const {syntheticScenario}=require(root+'lib/prediction/synthetic.js');
const {runSyntheticTraining,ShadowModels}=require(root+'lib/learning/pipeline.js');
const {buildOutcomeRows}=require(root+'lib/prediction/data.js');
const {itemSchema}=require(root+'lib/life.js');
const {prepareIntent,authorizeIntent,runIntent,approveIntelligencePlan}=require(root+'lib/intelligence/engine.js');
const {mockProvider}=require(root+'lib/intelligence/providers.js');
const d=syntheticScenario(),training=await runSyntheticTraining(d),models=new ShadowModels(),now=Date.parse(d.asOf);
const id=await models.register(training.artifact,d,now),row=buildOutcomeRows(d,'start').find(r=>r.label!==null);
const shadow=await models.shadowPredict(id,d,row.features,now);
const task=itemSchema.parse({id:'SYNTHETIC-demo',kind:'todo',title:'SYNTHETIC 完成 Python 编程任务',points:9,subtasks:[{title:'SYNTHETIC 已完成',done:true}]});
const before=structuredClone(task),scope={userId:d.userId,accountEpoch:1},request=await prepareIntent(task,scope),provider=mockProvider('local_qwen'),grant=authorizeIntent(request,provider,true);
const preview=await runIntent(request,task,scope,provider,grant,()=>true);
const candidate=preview.candidates.find(c=>c.granularity===preview.selection.granularity),approved=await approveIntelligencePlan(preview,candidate,task,scope,true,()=>true);
assert.deepEqual(task,before);assert.equal(approved.task.done,task.done);assert.equal(approved.task.points,task.points);assert.deepEqual(approved.task.subtasks[0],task.subtasks[0]);
models.erase(d.userId);const erased=await models.shadowPredict(id,d,row.features,now);assert.equal(erased.status,'abstain');
console.log(JSON.stringify({label:training.status,trainerVersion:training.artifact.trainerVersion,learningVersion:training.prequential.version,parameterUpdateL2:training.parameterUpdateL2,offline:training.artifact.report,prequential:{updates:training.prequential.updates,metrics:training.prequential.metrics,baseline:training.prequential.baseline},shadow,afterErase:erased.status,
  joint:{provider:'SYNTHETIC_MOCK_NOT_REAL_AI',trace:preview.trace,selection:preview.selection,userConfirmed:true,coreTransitionProposed:true,actualTaskWrite:false,parentCompletionUnchanged:true,rewardsUnchanged:true,completedStepPreserved:true},realTraining:'REAL TRAINING NOT YET RUN'},null,2));
