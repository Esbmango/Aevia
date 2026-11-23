import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,itemSchema,completeTodo} from '../../lib/life';
import {
  startTask,pauseTask,resumeTask,completeStep,completeTask,cancelTask,newStep,setStepDone,
  getRecoveryCheckpoint,identifyLegacySteps,validExecutionState,executionStatus,
} from '../../lib/execution-loop';
import {flowPresentation} from '../../lib/adaptive-execution';
import {generateBreakdownPreview,createDecompositionTrace,applyApprovedPlan,undoApprovedPlan} from '../../lib/task-decomposition';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {committedActionId,taskActionEvents} from '../../lib/behavior/lifecycle';
import {eventInputSchema,executionObservationSchema} from '../../lib/behavior/schema';
import {restoredState} from '../../lib/recovery-poc/backup';
import {USER_A,USER_B,uuid,iso,NOW} from './fixtures';

const scope={userId:USER_A,accountEpoch:1};
function task(){
  return itemSchema.parse({kind:'todo',id:'SYNTHETIC-loop',title:'SYNTHETIC private goal',points:7,
    subtasks:[newStep('SYNTHETIC identical'),newStep('SYNTHETIC identical'),newStep('SYNTHETIC finish')]});
}
const stateWith=(item:ReturnType<typeof task>)=>({...initialState(),items:[item]});

test('legacy identities are reproducible per account with duplicate titles and do not mutate the stored source',async()=>{
  const raw=stateWith(task());
  raw.items[0].subtasks.forEach(s=>{delete s.id;});raw.items[0].subtasks[0].done=true;
  const a=await identifyLegacySteps(raw,USER_A),b=await identifyLegacySteps(raw,USER_B);
  assert.deepEqual(a,await identifyLegacySteps(structuredClone(raw),USER_A));
  const steps=a.items[0].subtasks;
  assert.equal(new Set(steps.map(s=>s.id)).size,3);assert.ok(steps.every(s=>s.id));
  assert.notEqual(steps[0].id,b.items[0].subtasks[0].id);
  const reloaded=structuredClone(a);reloaded.items[0].subtasks.reverse();
  assert.deepEqual(await identifyLegacySteps(reloaded,USER_A),reloaded);
  assert.deepEqual(raw.items[0].subtasks,steps.map(({id,...rest})=>rest));
});

test('explicit intervals survive serialization; pause, backwards clocks and restart never double count',()=>{
  const source=task(),id=source.subtasks[1].id!;
  const run=startTask(source,id,NOW),frozen=pauseTask(run,NOW+3_000);
  assert.equal(startTask(run,id,NOW+1_000),run);
  assert.equal(frozen.executionClock?.accumulatedDuration,3000);
  assert.equal(frozen.executionClock?.activeSessionId,null);
  const restored=itemSchema.parse(JSON.parse(JSON.stringify(frozen)));
  const resume=resumeTask(restored,undefined,NOW+90_000);
  assert.notEqual(resume.executionClock!.activeSessionId,run.executionClock!.activeSessionId);
  assert.equal(resume.executionClock!.currentStepId,id);
  assert.equal(flowPresentation(resume,scope,null).index,1);
  assert.equal(flowPresentation(resume,scope,null).active,true);
  const done=completeStep(resume,id,NOW+91_000);
  const check=getRecoveryCheckpoint(done);
  assert.equal(check.accumulatedDuration,4000);assert.equal(check.lastActivityAt,iso(91_000));
  assert.deepEqual(check.completedStepIds,[id]);assert.equal(check.currentStepId,null);
  assert.equal(check.suggestionSource,'first_unfinished');
  assert.equal(done.done,false);assert.equal(done.points,7);
  assert.throws(()=>completeStep(done,id));assert.equal(pauseTask(done,NOW).executionClock!.accumulatedDuration,4000);
});

test('user recovery text wins only for its saved revision and terminal tasks have no suggested action',()=>{
  const item=task(),blocked=pauseTask(startTask(item,item.subtasks[0].id!,NOW),NOW+2);
  const note=saveRecoveryPoint(blocked,{doneSummary:'SYNTHETIC saved',blockingReason:'',nextPhysicalAction:'SYNTHETIC chosen action'},uuid(912),iso());
  assert.equal(getRecoveryCheckpoint(note).suggestionSource,'user_checkpoint');
  assert.equal(getRecoveryCheckpoint(note).suggestedNextAction,note.recoveryCheckpoint!.nextPhysicalAction);
  const resumed=resumeTask(note,undefined,NOW+10);
  assert.equal(getRecoveryCheckpoint(resumed).suggestionSource,'current_step');
  for(const terminal of [completeTask(resumed,'2026-10-28',NOW+100),cancelTask(resumed,NOW+100)]){
    assert.equal(getRecoveryCheckpoint(terminal).suggestedNextAction,null);
    assert.equal(terminal.executionClock!.activeSessionId,null);
    assert.deepEqual(terminal.recoveryCheckpoint,note.recoveryCheckpoint);assert.throws(()=>startTask(terminal));
  }
  assert.deepEqual([item,resumed,note,completeTask(resumed,'2026-10-28'),cancelTask(resumed)].map(executionStatus),
    ['not_started','in_progress','paused','completed','cancelled']);
});

test('approved regeneration and exact undo preserve the completed and current IDs, despite equal titles',async()=>{
  const source=task();source.subtasks[0].done=true;
  const current=startTask(source,source.subtasks[1].id!,NOW);
  const preview=await generateBreakdownPreview(current,scope),plan=preview.candidates[1];
  const trace=await createDecompositionTrace(preview,plan,current,scope,uuid(910),iso());
  const applied=await applyApprovedPlan(current,scope,preview,plan,trace,true,NOW);
  assert.deepEqual(applied.task.subtasks.slice(0,2),current.subtasks.slice(0,2));
  assert.deepEqual(applied.task.executionClock,current.executionClock);
  assert.deepEqual(getRecoveryCheckpoint(applied.task).completedStepIds,[current.subtasks[0].id]);
  const undo=undoApprovedPlan(applied.task,scope,applied.undo);
  assert.deepEqual(undo.subtasks,current.subtasks);assert.deepEqual(undo.executionClock,current.executionClock);
  assert.throws(()=>undoApprovedPlan(completeStep(applied.task,current.subtasks[1].id!),scope,applied.undo));
});

test('restore pauses historical execution; stale device time is never credited on backup replay',()=>{
  const item=task(),running=startTask(item,item.subtasks[0].id!,NOW);
  const switched=startTask(running,item.subtasks[1].id!,NOW+60_000),saved=stateWith(switched);
  const restored=restoredState(initialState(),saved).items[0];
  assert.equal(executionStatus(restored),'paused');assert.equal(restored.executionClock!.currentStepId,item.subtasks[1].id);
  assert.equal(restored.executionClock!.accumulatedDuration,60_000);assert.equal(restored.executionClock!.activeSessionId,null);
  assert.equal(restored.executionRevision,switched.executionRevision+1);
  assert.equal(resumeTask(restored,undefined,NOW+90*86400000).executionClock!.accumulatedDuration,60_000);
  assert.deepEqual(saved.items[0],switched);
});

test('invalid pointers, duplicate identities, active sessions on paused tasks and terminal contradictions fail integrity',()=>{
  const item=task(),running=startTask(item,item.subtasks[1].id!,NOW);
  const broken=[{...running,executionClock:{...running.executionClock!,currentStepId:uuid(589)}},
    {...running,subtasks:[item.subtasks[0],item.subtasks[0]]},
    {...running,execution:'blocked' as const},{...cancelTask(running),done:true}];
  for(const candidate of broken)assert.equal(validExecutionState(stateWith(candidate)),false);
  assert.equal(validExecutionState({...initialState(),items:[item,{...item,id:'other'}]}),false);
});

test('recurring tasks get fresh steps and no running clock, timer mutation or inherited completion',()=>{
  const item=task();item.repeat='daily';item.date='2026-10-28';item.subtasks[0].done=true;
  const before=stateWith(startTask(item,item.subtasks[1].id!,NOW)),next=completeTodo(before,item.id,item.date);
  assert.equal(next.items[0].done,true);assert.deepEqual(next.timeTracking,before.timeTracking);
  const occurrence=next.items[1];
  assert.equal(occurrence.executionClock,undefined);assert.equal(occurrence.done,false);
  assert.ok(occurrence.subtasks.every(s=>s.id&&!s.done&&!item.subtasks.some(old=>old.id===s.id)));
  assert.deepEqual(next.items[0].subtasks,item.subtasks);assert.deepEqual(next.growth,before.growth);
});

test('committed events use account-scoped, replayable IDs; no prose, assumed blockage or inferred failure',async()=>{
  const item=task(),id=item.subtasks[1].id!,running=startTask(item,id,NOW);
  const actionId=await committedActionId(USER_A,42,item.id);
  assert.notEqual(actionId,await committedActionId(USER_B,42,item.id));
  assert.notEqual(actionId,await committedActionId(USER_A,43,item.id));
  const receipt={actionId,userId:USER_A,timestamp:iso(30),before:running,after:completeStep(running,id,NOW+30)};
  const events=await taskActionEvents(receipt);
  assert.deepEqual(events,await taskActionEvents(structuredClone(receipt)));
  assert.deepEqual(events.map(e=>[e.type,e.stepId]),[['step_completed',id]]);
  assert.ok(events.every(e=>eventInputSchema.safeParse(e).success));
  assert.ok(!JSON.stringify(events).includes('identical'));
  assert.deepEqual((await taskActionEvents({...receipt,after:pauseTask(running)})).map(e=>e.type),['task_paused']);
  const stuck=pauseTask(running,NOW+30,'stuck');
  assert.deepEqual((await taskActionEvents({...receipt,after:stuck})).map(e=>e.type),['task_paused','step_blocked']);
  assert.deepEqual((await taskActionEvents({...receipt,before:stuck,after:resumeTask(stuck,undefined,NOW+50)})).map(e=>e.type),['task_resumed','step_resumed']);
});


test('manual checklist edits preserve identity and record the explicit activity without starting a task',()=>{
  const item=task(),first=item.subtasks[0].id!;
  const checked=setStepDone(item,first,true,NOW);
  assert.equal(executionStatus(checked),'not_started');assert.equal(checked.done,false);
  assert.equal(checked.executionClock!.lastActivityAt,iso());assert.equal(checked.executionClock!.activeSessionId,null);
  assert.ok(validExecutionState(stateWith(checked)));assert.equal(setStepDone(checked,first,true),checked);
  const current=startTask(checked,item.subtasks[1].id!,NOW+100);
  const done=setStepDone(current,item.subtasks[1].id!,true,NOW+5100);
  assert.equal(done.executionClock!.currentStepId,null);assert.equal(done.executionClock!.accumulatedDuration,5000);
  assert.deepEqual(done.subtasks.map(s=>s.done),[true,true,false]);
});

test('prospective intervention contract requires task scope, validated-decision reference and privacy-safe fields',()=>{
  const base={schemaVersion:1,eventId:uuid(607),userId:USER_A,taskId:'SYNTHETIC-id',type:'intervention_shown',
    timestamp:iso(),recordedAt:iso(),source:'synthetic',interventionId:uuid(608),decisionTraceId:uuid(608),
    policyVersion:'blocked-task-v2',interventionType:'smaller_step',context:{localHour:3},
    observation:{scope:'action_only',actionId:uuid(609),cycleId:'SYNTHETIC-cycle',taskRevision:2}};
  for(const type of ['intervention_shown','intervention_dismissed','intervention_accepted'])
    assert.ok(executionObservationSchema.safeParse({...base,type}).success);
  for(const change of [{decisionTraceId:undefined},{decisionTraceId:uuid(610)},{taskId:undefined},{context:{title:'SYNTHETIC private'}}])
    assert.equal(executionObservationSchema.safeParse({...base,...change}).success,false);
});

test('a current account CAS cannot legitimize stale step progress on a task without an execution clock',async()=>{
  const {createTaskStateAPI}=await import('../../lib/task-state-api');
  const {behavioralAccountId}=await import('../../lib/behavior/account');
  const accountId=await behavioralAccountId('SYNTHETIC pre-start'),source=task();source.executionRevision=4;
  let row={data:JSON.stringify(stateWith(source)),revision:9};
  const api=createTaskStateAPI(async()=>'SYNTHETIC pre-start',{initialize:async()=>{},read:async()=>row,
    compareAndSwap:async(_s,r,data)=>{if(r!==row.revision)return false;row={revision:r+1,data};return true;}});
  const put=(item:typeof source)=>api.PUT(new Request('https://synthetic.invalid/api/state',{method:'PUT',
    body:JSON.stringify({accountId,revision:row.revision,taskWriteVersion:2,state:stateWith(item)})}));
  const edited=structuredClone(source);edited.subtasks[0].done=true;
  assert.equal((await put(edited)).status,409);assert.equal(row.revision,9);
  assert.equal((await put({...source,executionRevision:3})).status,409);assert.equal(row.revision,9);
  assert.equal((await put({...edited,executionRevision:5})).status,200);
  assert.equal(JSON.parse(row.data).items[0].subtasks[0].done,true);
});

test('clockless revision check permits deterministic legacy materialization but rejects fresh IDs at the same revision',async()=>{
  const {createTaskStateAPI}=await import('../../lib/task-state-api');
  const raw=task();for(const step of raw.subtasks)delete step.id;
  let row={revision:0,data:JSON.stringify(stateWith(raw))};
  const api=createTaskStateAPI(async()=>'SYNTHETIC legacy',{initialize:async()=>{},read:async()=>row,
    compareAndSwap:async(_s,r,data)=>{if(r!==row.revision)return false;row={revision:r+1,data};return true;}});
  const snapshot=await (await api.GET()).json() as {state:ReturnType<typeof initialState>;accountId:string;revision:number;taskWriteVersion:number};
  const put=(state:unknown)=>api.PUT(new Request('https://synthetic.invalid/api/state',{method:'PUT',
    body:JSON.stringify({...snapshot,state})}));
  const changed=structuredClone(snapshot.state);changed.items[0].subtasks[0].id=crypto.randomUUID();
  assert.equal((await put(changed)).status,409);assert.equal(row.revision,0);
  assert.equal((await put(snapshot.state)).status,200);assert.deepEqual(JSON.parse(row.data),snapshot.state);
});
