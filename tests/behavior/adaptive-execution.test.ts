import {uuid} from './fixtures';
import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSchema,initialState,TASK_WRITE_VERSION} from '../../lib/life';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {taskActionEvents} from '../../lib/behavior/lifecycle';
import {generateBreakdownPreview,createDecompositionTrace} from '../../lib/task-decomposition';
import {stepCursor,cursorCurrent,nextStepIndex,executeStep,refinementAction,refinementTask,approveRefinement,undoRefinement,validExecutionUpdate} from '../../lib/adaptive-execution';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {behavioralAccountId} from '../../lib/behavior/account';
import {USER_A,USER_B} from './fixtures';
const scope={userId:USER_A,accountEpoch:1};
const task=()=>saveRecoveryPoint(itemSchema.parse({id:'SYNTHETIC-flow',title:'SYNTHETIC Python 编程任务',kind:'todo',execution:'blocked',points:9,
  subtasks:[{id:uuid(1),title:'SYNTHETIC 同名步骤',done:true},{id:uuid(2),title:'SYNTHETIC 同名步骤',done:false},{id:uuid(3),title:'SYNTHETIC 最后一步',done:false}]}),
  {doneSummary:'SYNTHETIC saved progress',blockingReason:'SYNTHETIC saved blocker',nextPhysicalAction:'SYNTHETIC 写下函数输入'},crypto.randomUUID(),new Date().toISOString());
async function proposal(kind:'step'|'recovery'='step'){
  const source=task(),cursor=stepCursor(source,scope),derived=refinementTask(cursor,kind),preview=await generateBreakdownPreview(derived,scope,undefined,undefined,{scopedAction:refinementAction(cursor,kind)}),candidate=preview.candidates[0];
  const trace=await createDecompositionTrace(preview,candidate,derived,scope,crypto.randomUUID(),new Date().toISOString());
  return {source,cursor,derived,evidence:{preview,candidate,trace}};
}
test('004.4 recommends first unfinished position without matching duplicate titles',()=>{
  const source=task();assert.equal(nextStepIndex(source),1);assert.equal(nextStepIndex(source,1),2);assert.equal(nextStepIndex(source,2),1);
  assert.equal(stepCursor(source,scope).index,1);assert.throws(()=>stepCursor(source,scope,0));
});
test('004.4 explicit start uses Task Core and never completes or credits work',()=>{
  const source=task(),started=executeStep(source,scope,stepCursor(source,scope),'start');
  assert.equal(started.execution,'running');assert.equal(started.executionRevision,source.executionRevision+1);
  const {executionClock,...rest}=started;assert.equal(executionClock?.currentStepId,source.subtasks[1].id);assert.deepEqual({...rest,execution:source.execution,executionRevision:source.executionRevision},source);assert.ok(validExecutionUpdate(source,started));
});
test('004.4 complete requires explicit active step; Continue suggests but never starts/completes next task',()=>{
  const source=task();assert.throws(()=>executeStep(source,scope,stepCursor(source,scope),'complete'));
  const running=executeStep(source,scope,stepCursor(source,scope),'start'),completed=executeStep(running,scope,stepCursor(running,scope,1,true),'complete');
  assert.equal(completed.subtasks[1].done,true);assert.equal(completed.subtasks[0].done,true);assert.equal(completed.subtasks[2].done,false);
  assert.equal(completed.done,false);assert.equal(completed.points,9);assert.deepEqual(completed.recoveryCheckpoint,source.recoveryCheckpoint);
  const next=stepCursor(completed,scope,nextStepIndex(completed,1));assert.equal(next.started,false);assert.throws(()=>executeStep(completed,scope,next,'complete'));
});
test('004.4 finishing every step still does not complete task or alter reward fields',()=>{
  let current=task();for(const index of [1,2]){current=executeStep(current,scope,stepCursor(current,scope,index),'start');current=executeStep(current,scope,stepCursor(current,scope,index,true),'complete');}
  assert.equal(nextStepIndex(current),-1);assert.equal(current.done,false);assert.equal(current.completedAt,'');assert.equal(current.points,task().points);
});
test('004.4 stale index snapshot, reordered duplicate titles, account and epoch are rejected',()=>{
  const source=task(),cursor=stepCursor(source,scope);
  for(const other of [{...source,executionRevision:99},{...source,title:'SYNTHETIC changed'},
    {...source,subtasks:[source.subtasks[1],source.subtasks[0],source.subtasks[2]]},{...source,done:true}])assert.throws(()=>executeStep(other,scope,cursor,'start'));
  for(const sc of [{...scope,userId:USER_B},{...scope,accountEpoch:2}]){assert.equal(cursorCurrent(source,sc,cursor),false);assert.throws(()=>executeStep(source,sc,cursor,'start'));}
});
test('004.4 block is explicit, checkpoint and completed work survive; inactivity causes no mutation',()=>{
  const source=task(),running=executeStep(source,scope,stepCursor(source,scope),'start'),blocked=executeStep(running,scope,stepCursor(running,scope,1,true),'block');
  assert.equal(blocked.execution,'blocked');assert.deepEqual(blocked.recoveryCheckpoint,source.recoveryCheckpoint);assert.deepEqual(blocked.subtasks,source.subtasks);
  const copy=structuredClone(blocked);nextStepIndex(blocked);assert.deepEqual(blocked,copy);
});
test('004.4 small-step preview is read-only; explicit approval replaces only selected unfinished position',async()=>{
  const p=await proposal(),before=structuredClone(p.source);
  await assert.rejects(approveRefinement(p.source,scope,p.cursor,'step',p.evidence,false));assert.deepEqual(p.source,before);
  const result=await approveRefinement(p.source,scope,p.cursor,'step',p.evidence,true);
  assert.deepEqual(result.task.subtasks[0],before.subtasks[0]);assert.deepEqual(result.task.subtasks.at(-1),before.subtasks[2]);
  assert.deepEqual({...result.task,subtasks:before.subtasks,executionRevision:before.executionRevision},before);
  assert.equal(result.reference.stepIndex,1);assert.ok(!JSON.stringify(result.reference).includes('saved blocker'));
});
test('004.4 recovery-based local preview inserts before the existing action, never sends checkpoint prose',async()=>{
  const p=await proposal('recovery');assert.equal(p.derived.recoveryCheckpoint,null);assert.equal(p.derived.notes,'');
  const result=await approveRefinement(p.source,scope,p.cursor,'recovery',p.evidence,true);
  assert.deepEqual(result.task.subtasks.at(-2),p.source.subtasks[1]);assert.deepEqual(result.task.recoveryCheckpoint,p.source.recoveryCheckpoint);
  assert.ok(!JSON.stringify(p.evidence.trace).includes('写下函数输入'));
  await assert.rejects(approveRefinement(p.source,scope,p.cursor,'recovery',{...p.evidence,preview:{...p.evidence.preview,generator:'local_model' as never}},true));
});
test('004.4 stale or absent recovery notes cannot be represented as current progress',()=>{
  const source=task();for(const changed of [{...source,recoveryCheckpoint:null},{...source,executionRevision:1}])assert.throws(()=>refinementTask(stepCursor(changed,scope),'recovery'));
  assert.ok(refinementTask(stepCursor({...source,recoveryCheckpoint:null},scope),'step').title);
});
test('004.4 corrections are editable and validated, while stale evidence and expired trace are rejected',async()=>{
  const p=await proposal(),candidate={...p.evidence.candidate,steps:['SYNTHETIC corrected first action']};
  const trace=await createDecompositionTrace(p.evidence.preview,candidate,p.derived,scope,crypto.randomUUID(),new Date().toISOString());
  assert.equal((await approveRefinement(p.source,scope,p.cursor,'step',{...p.evidence,candidate,trace},true)).task.subtasks[1].title,candidate.steps[0]);
  await assert.rejects(approveRefinement({...p.source,executionRevision:4},scope,p.cursor,'step',p.evidence,true));
  await assert.rejects(approveRefinement(p.source,scope,p.cursor,'step',{...p.evidence,trace:{...p.evidence.trace,timestamp:new Date(Date.now()-901000).toISOString()}},true));
});
test('004.4 undo is snapshot-bound and cannot overwrite a completion or another account',async()=>{
  const p=await proposal(),result=await approveRefinement(p.source,scope,p.cursor,'step',p.evidence,true);
  assert.deepEqual(undoRefinement(result.task,scope,result.undo).subtasks,p.source.subtasks);
  const changed={...result.task,subtasks:result.task.subtasks.map((s,i)=>i===1?{...s,done:true}:s)};
  assert.throws(()=>undoRefinement(changed,scope,result.undo));assert.throws(()=>undoRefinement(result.task,{...scope,userId:USER_B},result.undo));
});
test('004.4 reload restores saved completion and checkpoint, not a guessed active cursor',()=>{
  const source=task(),running=executeStep(source,scope,stepCursor(source,scope),'start'),done=executeStep(running,scope,stepCursor(running,scope,1,true),'complete');
  const restored=itemSchema.parse(JSON.parse(JSON.stringify(done)));assert.deepEqual(restored,done);assert.equal(nextStepIndex(restored),2);assert.equal(stepCursor(restored,scope).started,false);
});
test('004.4 execution update boundary rejects hidden changes to task title, completion, checkpoint or rewards',()=>{
  const source=task(),valid=executeStep(source,scope,stepCursor(source,scope),'start');
  for(const changed of [{...valid,title:'changed'},{...valid,done:true},{...valid,points:99},{...valid,recoveryCheckpoint:null},{...valid,executionRevision:source.executionRevision}])assert.equal(validExecutionUpdate(source,changed),false);
});
test('004.4 real API handler preserves state on failed write; retry, legacy, account and CAS checks still apply',async()=>{
  const user=await behavioralAccountId('SYNTHETIC execution'),sc={userId:user,accountEpoch:1},source=task(),state=initialState();state.items=[source];
  let row={data:JSON.stringify(state),revision:0},fail=true;
  const api=createTaskStateAPI(async()=>'SYNTHETIC execution',{initialize:async()=>{},read:async()=>row,compareAndSwap:async(_a,rev,data)=>{if(fail)throw Error('SYNTHETIC offline');if(rev!==row.revision)return false;row={data,revision:rev+1};return true;}});
  const updated=executeStep(source,sc,stepCursor(source,sc),'start'),body={state:{...state,items:[updated]},revision:0,accountId:user,taskWriteVersion:TASK_WRITE_VERSION};
  const put=(data=body)=>api.PUT(new Request('https://synthetic.test/api/state',{method:'PUT',body:JSON.stringify(data)}));
  assert.equal((await put()).status,503);assert.deepEqual(JSON.parse(row.data),state);
  fail=false;assert.equal((await put({...body,accountId:USER_B})).status,409);const legacy=await put({...body,taskWriteVersion:0});assert.equal(legacy.status,409);assert.equal((await legacy.json() as {code:string}).code,'client_upgrade_required');
  assert.equal((await put()).status,200);assert.equal((await put()).status,409);assert.deepEqual(JSON.parse(row.data).items[0].recoveryCheckpoint,source.recoveryCheckpoint);
});
test('004.4 rejection and default local refinement have no network or task-failure feedback',async()=>{
  const previous=globalThis.fetch;globalThis.fetch=async()=>assert.fail('Unexpected generation transfer');
  try{const p=await proposal();assert.deepEqual(await taskActionEvents({actionId:crypto.randomUUID(),userId:USER_A,timestamp:new Date().toISOString(),before:p.source,after:p.source}),[]);
    await approveRefinement(p.source,scope,p.cursor,'step',p.evidence,true);
  }finally{globalThis.fetch=previous;}
});
