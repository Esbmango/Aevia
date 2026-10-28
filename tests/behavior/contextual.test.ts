import test from 'node:test';
import assert from 'node:assert/strict';
import {createRuleCandidate,enforceDecisionGate,auditCandidate,TASK_RULE_VERSION} from '../../lib/behavior/audit';
import {snapshotSchema} from '../../lib/behavior/schema';
import {BehavioralEventStore} from '../../lib/behavior/store';
import {syntheticStorage} from '../../lib/behavior/storage';
import {USER_A,USER_B,NOW,ENABLED,iso,uuid,syntheticEvent} from './fixtures';
const scope={taskId:'task-1',cycleId:'cycle-1'};
const make=()=>snapshotSchema.parse({schemaVersion:1,userId:USER_A,createdAt:iso(-10000),historyTruncated:false,preferences:{...ENABLED,personalizationEnabled:true,interventionsEnabled:true},events:[1,2,3,4].map(n=>syntheticEvent(n,'step_blocked',{source:'user_action',timestamp:iso(-1000),recordedAt:iso(-500),taskId:n===3?'task-2':'task-1',observation:{scope:'action_only',actionId:uuid(100+n),cycleId:n===4?'old-cycle':'cycle-1',taskRevision:n}}))});
test('contextual rule counts only this task and execution cycle, with mechanism-derived explanation',async()=>{
 const state=make(),trace=await createRuleCandidate(state,NOW,scope);
 assert.equal(trace.version,TASK_RULE_VERSION);assert.equal(trace.featureInputs.blockedCount,2);assert.match(trace.explanation.text,/这项任务当前执行周期/);
 assert.deepEqual(await auditCandidate(trace,state,NOW),[]);assert.equal((await enforceDecisionGate(trace,state,NOW)).output.action,'smaller_step');
});
test('scope, explanation, reliability and provenance forgeries fail before presentation',async()=>{
 const state=make(),trace=await createRuleCandidate(state,NOW,scope);
 for(const change of [{scope:{...scope,taskId:'task-2'}},{userId:USER_B},{reliability:{status:'evaluated',calibration:'validated'}},{explanation:{code:'repeated_blockage',text:'Definitely successful'}},{provenance:{...trace.provenance,windowEnd:iso(1)}}]) {
  const checked=await enforceDecisionGate({...trace,...change},state,NOW);assert.equal(checked.output.action,'none');assert.equal(checked.audit.status,'fallback');
 }
});
test('no, small or old-cycle history never becomes invented confidence',async()=>{
 const state=make();state.events=state.events.slice(0,1);
 const trace=await enforceDecisionGate(await createRuleCandidate(state,NOW,scope),state,NOW);
 assert.equal(trace.output.action,'none');assert.equal(trace.output.startProbability,undefined);assert.equal(trace.reliability.calibration,'not_applicable');
 assert.equal((await createRuleCandidate(state,NOW,{...scope,cycleId:'new-cycle'})).featureInputs.blockedCount,0);
});
test('stored contextual trace is automatically revalidated after consent/deletion and overrides have no reward effect',async()=>{
 const memory=syntheticStorage(),store=new BehavioralEventStore(USER_A,memory.backend,()=>NOW);memory.storage.setItem(store.key,JSON.stringify(make()));
 const result=await store.decideForTask(scope);assert.ok(result.ok);if(!result.ok)return;
 const overridden=await store.overrideDecision(result.value.decisionId,{action:'none',correction:'wrong_context',timestamp:iso()});assert.ok(overridden.ok&&overridden.value?.userOverride);
 await store.deleteTask(scope.taskId);const read=await store.read();assert.ok(read.ok);if(!read.ok)return;
 assert.equal(read.value.decisions.length,0);assert.equal((await enforceDecisionGate(result.value,read.value,NOW)).audit.status,'fallback');
 await store.revoke();const fallback=await store.decideForTask(scope);assert.ok(fallback.ok&&fallback.value.output.action==='none');
});
