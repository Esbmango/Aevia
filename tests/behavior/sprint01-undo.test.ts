import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSchema} from '../../lib/life';
import {generateBreakdownPreview,createDecompositionTrace,applyApprovedPlan,undoApprovedPlan} from '../../lib/task-decomposition';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {USER_A,USER_B} from './fixtures';

// SYNTHETIC only. Equal titles are deliberately distinct array elements.
const scope={userId:USER_A,accountEpoch:7};
async function fixture(){
  const before=saveRecoveryPoint(itemSchema.parse({id:'SYNTHETIC-undo',kind:'todo',execution:'blocked',title:'SYNTHETIC task',points:9,
    subtasks:[{title:'SYNTHETIC 同名',done:true},{title:'SYNTHETIC 同名',done:false},{title:'SYNTHETIC last',done:false}]}),
    {doneSummary:'SYNTHETIC progress',blockingReason:'SYNTHETIC blocker',nextPhysicalAction:'SYNTHETIC next'},crypto.randomUUID(),new Date().toISOString());
  const preview=await generateBreakdownPreview(before,scope),candidate=preview.candidates[1];
  const trace=await createDecompositionTrace(preview,candidate,before,scope,crypto.randomUUID(),new Date().toISOString());
  return {before,...await applyApprovedPlan(before,scope,preview,candidate,trace,true)};
}
test('Sprint01 undo preserves [true,false,false] for identical titles without title identity',async()=>{
  const f=await fixture(),restored=undoApprovedPlan(f.task,scope,f.undo);
  assert.deepEqual(restored.subtasks.map(s=>s.done),[true,false,false]);
  assert.deepEqual(restored.subtasks,f.before.subtasks);
  assert.deepEqual({...restored,subtasks:f.before.subtasks,executionRevision:f.before.executionRevision},f.before);
  assert.throws(()=>undoApprovedPlan(restored,scope,f.undo));
});
test('Sprint01 undo rejects progress, start, revision-only concurrency, reorder and account epochs',async()=>{
  const f=await fixture(),copy=structuredClone(f.task);
  const progress=structuredClone(f.task);progress.subtasks[1].done=true;
  const changes=[progress,{...f.task,execution:'running' as const},{...f.task,executionRevision:f.task.executionRevision+1},
    {...f.task,subtasks:[...f.task.subtasks].reverse()},{...f.task,recoveryCheckpoint:null},
    {...f.task,title:'SYNTHETIC concurrent edit'},{...f.task,done:true},{...f.task,id:'SYNTHETIC other'}];
  for(const changed of changes)assert.throws(()=>undoApprovedPlan(changed,scope,f.undo));
  for(const changed of [{...scope,userId:USER_B},{...scope,accountEpoch:8}])assert.throws(()=>undoApprovedPlan(f.task,changed,f.undo));
  assert.deepEqual(f.task,copy);
});
