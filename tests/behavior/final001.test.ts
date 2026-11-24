import test from 'node:test';
import assert from 'node:assert/strict';
import {BehavioralEventStore,type Result} from '../../lib/behavior/store';
import {syntheticStorage} from '../../lib/behavior/storage';
import {EncryptedVault,vaultKey} from '../../lib/behavior/vault';
import {localReadiness} from '../../lib/behavior/readiness';
import {eventInputSchema,executionObservationSchema} from '../../lib/behavior/schema';
import {taskActionEvents} from '../../lib/behavior/lifecycle';
import {startTask,pauseTask,resumeTask,completeStep} from '../../lib/execution-loop';
import {itemSchema} from '../../lib/life';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {createRecoveryCandidate} from '../../lib/recovery-policy';
import {type ChoiceScope} from '../../lib/behavior/choice-contract';
import {USER_A,USER_B,NOW,iso,uuid,ENABLED} from './fixtures';
const take=<T>(r:Result<T>)=>{if(!r.ok)assert.fail(r.code);return r.value;};
const password='SYNTHETIC-local-backup-only';
async function setup(){
  const device=syntheticStorage(),vault=await EncryptedVault.unlock(device.storage,device.locks,USER_A,password);
  const store=new BehavioralEventStore(USER_A,vault,()=>NOW+10000);
  await store.configure({...ENABLED,interventionsEnabled:true,personalizationEnabled:true,recoveryHistoryEnabled:true});
  const s=take(await store.read());
  return {device,vault,store,lease:{userId:USER_A,dataEpoch:s.dataEpoch,consentRevision:s.consentRevision}};
}
const task=()=>itemSchema.parse({kind:'todo',id:'SYNTHETIC',executionCycle:'cycle',title:'SYNTHETIC private title',
  subtasks:[{id:uuid(1),title:'same',done:true},{id:uuid(2),title:'same',done:false},{id:uuid(3),title:'same',done:false}]});
const scope:ChoiceScope={decisionId:uuid(10),userId:USER_A,taskId:'SYNTHETIC',cycleId:'cycle',taskRevision:0,
  policyVersion:'local-decomposition-v2.4',offer:{area:'granularity',offered:'balanced',candidates:['micro','balanced','coarse'],decidedAt:iso(-1000)}};
const receipt=(before:ReturnType<typeof task>,after:ReturnType<typeof task>,n:number)=>({userId:USER_A,actionId:uuid(n),timestamp:iso(n),before,after});
test('SYNTHETIC step start, same-step resume and closed-window restart preserve distinct identities',async()=>{
  const t=task(),started=startTask(t,uuid(3),NOW),paused=pauseTask(started,NOW+10,'stuck'),resumed=resumeTask(paused,undefined,NOW+20);
  const {store,lease}=await setup();
  const inputs=await taskActionEvents(receipt(t,started,31));assert.deepEqual(inputs.map(e=>e.type),['task_started','step_started']);
  await store.recordAction(inputs,lease);await store.recordAction(inputs,lease);
  const resumedEvents=await taskActionEvents(receipt(paused,resumed,32));assert.deepEqual(resumedEvents.map(e=>e.type),['task_resumed','step_resumed']);
  assert.ok(resumedEvents.every(e=>e.stepId===uuid(3)));
  const changed=await taskActionEvents(receipt(resumed,startTask(resumed,uuid(2),NOW+30),33));assert.deepEqual(changed.map(e=>e.type),['step_started']);
  const state=take(await store.read());assert.equal(state.events.length,2);assert.ok(state.events.every(e=>executionObservationSchema.safeParse(e).success));
  assert.ok(!eventInputSchema.safeParse({...inputs[0],lineage:{version:1,consentRevision:0,dataEpoch:0}}).success);
});
test('SYNTHETIC seen, responded and acknowledged step completion are independent; silence is missing',async()=>{
  const {store,lease}=await setup();
  assert.equal(take(await store.observeChoice(scope,lease,iso(1),{kind:'dismissed'})),false);
  assert.equal(take(await store.observeChoice(scope,lease,iso(1))),true);
  assert.equal(take(await store.observeChoice(scope,lease,iso(2))),false);
  const applied={kind:'applied' as const,approvalId:uuid(50),selected:'balanced' as const};
  assert.equal(take(await store.observeChoice(scope,lease,iso(400),applied)),true);
  const mature=NOW+86400010;
  const report=async(at=mature)=>{const r=localReadiness(take(await store.read()),USER_A,at);assert.equal(r.status,'available');return r.rows.granularity;};
  assert.equal((await report()).missing,1);assert.equal((await report()).matureSuccess,0);
  const t=task(),planned={...t,executionRevision:1,subtasks:[t.subtasks[0],{id:uuid(58),title:'SYNTHETIC new',done:false}]};
  const planEvents=await taskActionEvents({...receipt(t,planned,100),planChange:{id:applied.approvalId,granularity:'balanced'}});
  assert.equal(planEvents[0].stepId,uuid(58));await store.recordAction(planEvents,lease);
  const run=startTask(planned,uuid(58),NOW+200),done=completeStep(run,uuid(58),NOW+300);
  await store.recordAction(await taskActionEvents(receipt(run,done,300)),lease);
  assert.equal((await report(NOW+20000)).censored,1);assert.equal((await report()).matureSuccess,1);
  await store.observeChoice({...scope,decisionId:uuid(20)},lease,iso(150));
  assert.equal((await report()).matureSuccess,0);
  assert.equal(take(await store.observeChoice(scope,lease,iso(500),{kind:'dismissed'})),false);
});
test('SYNTHETIC consent, account, retention, choice and erasure fence prospective records',async()=>{
  const {store,lease,vault}=await setup();
  assert.equal(take(await store.observeChoice({...scope,userId:USER_B},lease,iso())),false);
  assert.equal(take(await store.observeChoice(scope,lease,iso())),true);
  await store.observeChoice(scope,lease,iso(2),{kind:'applied',selected:'micro',approvalId:uuid(22)});
  const snap=take(await store.read());const r=localReadiness(snap,USER_A,NOW+2*86400000);
  assert.equal(r.status,'available');assert.equal(r.rows.granularity.overridden,1);assert.equal(r.rows.granularity.censored,1);
  assert.equal(r.rows.start.eligible,0);assert.equal(localReadiness(snap,USER_B,NOW).status,'locked');
  const expired=localReadiness(snap,USER_A,NOW+91*86400000);assert.equal(expired.status,'available');assert.equal(expired.rows.granularity.eligible,0);
  await store.revoke();assert.equal(localReadiness(take(await store.read()),USER_A,NOW).status,'consent_required');
  await store.deleteTask(scope.taskId);assert.equal(take(await store.read()).events.length,0);
  assert.equal(take(await store.observeChoice(scope,lease,iso())),false);
  vault.lock();assert.equal((await store.observeChoice(scope,lease,iso())).ok,false);
});
test('SYNTHETIC visible handwritten decision, verified resume and isolated ciphertext recovery',async()=>{
  const {store,lease,device}=await setup();
  const paused=pauseTask(startTask(task(),uuid(3),NOW-2000),NOW-1000);
  const saved=saveRecoveryPoint(paused,{doneSummary:'',blockingReason:'',nextPhysicalAction:'SYNTHETIC private note'},uuid(66),iso(-800));
  const ctx={task:saved,userId:USER_A,accountEpoch:1,requested:true},trace=createRecoveryCandidate(ctx,{decisionId:uuid(67),timestamp:iso(-100)});
  const h={userId:USER_A,consentRevision:lease.consentRevision,recoveryHistoryEpoch:0};
  assert.equal(take(await store.recordRecovery(trace,ctx,h,{at:iso(),lease})),true);
  await store.recoveryChoice(trace.decisionId,{choice:'accepted',timestamp:iso(100)},h);
  const resume=await taskActionEvents(receipt(saved,resumeTask(saved,undefined,NOW+50),50));await store.recordAction(resume,lease);
  const snap=take(await store.read()),report=localReadiness(snap,USER_A,NOW+3*3600000);
  assert.equal(report.status,'available');assert.equal(report.rows.recovery.matureSuccess,1);assert.equal(report.rows.recovery.accepted,1);
  assert.ok(!JSON.stringify(snap).includes('SYNTHETIC private'));
  const raw=device.storage.getItem(store.key)!,target=syntheticStorage();target.storage.setItem(store.key,raw);
  await assert.rejects(EncryptedVault.unlock(target.storage,target.locks,USER_A,'SYNTHETIC-wrong-password'));
  target.storage.setItem(vaultKey(USER_B),raw);await assert.rejects(EncryptedVault.unlock(target.storage,target.locks,USER_B,password));
  const copy=await EncryptedVault.unlock(target.storage,target.locks,USER_A,password);
  assert.deepEqual(take(await new BehavioralEventStore(USER_A,copy,()=>NOW+10000).read()),snap);
  assert.equal(device.storage.getItem(store.key),raw);
  await store.clearRecoveryHistory();const erased=localReadiness(take(await store.read()),USER_A,NOW+3*3600000);
  assert.equal(erased.status,'available');assert.equal(erased.rows.recovery.eligible,0);
});
test('SYNTHETIC deletion while locked is reconciled against fresh same-account task inventory before reporting',async()=>{
  const {store,lease}=await setup();await store.observeChoice(scope,lease,iso());
  const inventory={account:USER_B,taskIds:[],asOf:NOW+20000};
  assert.equal((await store.reconcileRecovery([],inventory)).ok,false);assert.equal(take(await store.read()).events.length,1);
  await store.reconcileRecovery([],{...inventory,account:USER_A,asOf:NOW});assert.equal(take(await store.read()).events.length,1);
  await store.reconcileRecovery([],{...inventory,account:USER_A});
  assert.equal(take(await store.read()).events.length,0);
  assert.equal(take(await store.observeChoice(scope,lease,iso(2))),false);
});

test('SYNTHETIC smaller-step exposure requires actual scoped rule evidence; dismissal does not become a failed resume',async()=>{
  const {store,lease}=await setup(),t=task(),running=startTask(t,uuid(3),NOW-1000),stuck=pauseTask(running,NOW-900,'stuck');
  const refs={...scope,taskRevision:stuck.executionRevision,stepId:uuid(3),policyVersion:'blocked-task-v2',
    offer:{area:'recovery' as const,offered:'smaller_step' as const,candidates:['smaller_step'] as ['smaller_step'],decidedAt:iso()}};
  assert.equal(take(await store.observeChoice(refs,lease,iso())),false);
  for(const n of [11,12])await store.recordAction(await taskActionEvents(receipt(running,stuck,n)),lease);
  const trace=take(await store.decideForTask({taskId:t.id,cycleId:'cycle'}));
  assert.equal(trace.output.action,'smaller_step');const actual={...refs,decisionId:trace.decisionId,offer:{...refs.offer,decidedAt:trace.timestamp}};
  assert.equal(take(await store.observeChoice(actual,lease,trace.timestamp)),true);
  await store.observeChoice(actual,lease,trace.timestamp,{kind:'dismissed'});
  const r=localReadiness(take(await store.read()),USER_A,NOW+4*3600000);assert.equal(r.status,'available');
  assert.equal(r.rows.recovery.coverage.smaller_step,1);assert.equal(r.rows.recovery.missing,1);
  assert.equal(r.rows.recovery.matureUnsuccessful,0);
});
