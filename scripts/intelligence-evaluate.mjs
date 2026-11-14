// SYNTHETIC evaluation only. Compile first: npm run test:behavior.
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const require=createRequire(import.meta.url),root='../work/behavior-build/';
const {DEVELOPMENT,HOLDOUT}=require(root+'tests/intelligence/scenarios.js');
const {itemSchema}=require(root+'lib/life.js');
const {prepareIntent,authorizeIntent,runIntent}=require(root+'lib/intelligence/engine.js');
const {localQwenProvider}=require(root+'lib/intelligence/local-provider.js');
const {QUALITY_GATE,qualityEvidence,betaQualityGate}=require(root+'lib/intelligence/evaluation.js');
const mode=process.argv[2]??'rules';
if(!['rules','qwen-development','qwen-holdout'].includes(mode))throw Error('invalid_mode');
const freezeArg=process.argv.find(a=>a.startsWith('--freeze='))?.split('=')[1];
if(!freezeArg||!/^[a-f0-9]{40}$/.test(freezeArg))throw Error('provide_full_frozen_commit');
const frozen=execFileSync('git',['rev-parse',`${freezeArg}^{commit}`],{encoding:'utf8'}).trim();
const paths=['lib/intelligence','lib/learning','lib/semantic-decomposition.ts','tests/intelligence','scripts/intelligence-evaluate.mjs'];
if(execFileSync('git',['diff','--name-only',frozen,'--',...paths],{encoding:'utf8'}).trim())throw Error('candidate_changed_since_freeze');
const scenarios=mode==='rules'?[...DEVELOPMENT,...HOLDOUT]:mode==='qwen-development'?DEVELOPMENT.slice(0,1):HOLDOUT.slice(0,2);
const model='qwen3.5:9b',digest='d63f830f28d515fefea546f213fca7a75e9dd5176ef51a6deabc952d1c99a911';
const adapter=mode==='rules'?null:localQwenProvider(model,digest);
const scope={userId:'u_'+'f'.repeat(64),accountEpoch:1},rows=[];
for(const scenario of scenarios){
  const task=itemSchema.parse({id:'SYNTHETIC-'+scenario.id,kind:'todo',title:scenario.goal});
  const request=await prepareIntent(task,scope,scenario.context,scenario.constraints);
  // This program's operator explicitly selects a SYNTHETIC-only loopback run. No UI grant inferred.
  const grant=adapter?authorizeIntent(request,adapter,true):null;
  const preview=await runIntent(request,task,scope,adapter,grant,()=>true);
  const evidence=qualityEvidence(preview);
  rows.push({scenario,trace:preview.trace,evidence,candidates:preview.candidates,clarification:preview.clarification,humanReview:'PENDING'});
  process.stderr.write(`${scenario.id}: ${preview.trace.reason}, ${preview.trace.elapsedMs}ms, tokens=${preview.trace.outputTokens??'unavailable'}\n`);
  if(adapter&&preview.trace.reason==='timeout')break; // resource-aware: stop instead of repeated 45s calls
}
const latency=rows.map(r=>r.trace.elapsedMs).sort((a,b)=>a-b),percentile=p=>latency[Math.max(0,Math.ceil(latency.length*p)-1)]??null;
const actual=rows.filter(r=>r.trace.transfer==='local_loopback');
const report={label:'SYNTHETIC ENGINEERING EVALUATION; NOT USER EFFECTIVENESS',mode,frozenCommit:frozen,gate:QUALITY_GATE,
  provider:adapter?{id:'local_qwen',model,digest,execution:'REAL_LOOPBACK_INFERENCE'}:{id:'local_rules',execution:'DETERMINISTIC_RULES'},
  counts:{requested:scenarios.length,evaluated:rows.length,structuredModelOutputs:actual.filter(r=>r.evidence.schemaPassed).length,modelPlans:actual.filter(r=>r.evidence.modelPlanAvailable).length,clarifications:rows.filter(r=>r.clarification).length,fallbacks:rows.filter(r=>r.evidence.fallback).length,humanApproved:0},
  latency:{min:latency[0]??null,median:percentile(.5),p95:percentile(.95),max:latency.at(-1)??null,unit:'milliseconds',interpretation:'descriptive only; tiny sample, cold/warm runs not comparable'},
  cost:{paidApiCalls:0,paidApiCost:0,localEnergyCost:'NOT MEASURED',outputTokens:actual.map(r=>r.trace.outputTokens)},
  otherProviders:{openai:'NOT TESTED — disabled; no paid call',doubao:'NOT TESTED — disabled; no paid call',claude:'NOT TESTED — disabled; no paid call',syntheticMock:'CONTRACT TESTS ONLY — excluded from quality comparison'},
  beta:betaQualityGate(mode==='qwen-holdout'?actual.map(r=>({schemaPassed:r.evidence.schemaPassed,planAvailable:r.evidence.modelPlanAvailable,humanApproved:false,majorUnsupportedRequirements:r.evidence.groundingRejected?1:0})):[]),rows};
console.log(JSON.stringify(report,null,2));
