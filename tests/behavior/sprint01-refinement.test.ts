import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSchema} from '../../lib/life';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {stepCursor,refinementAction,refinementTask,approveRefinement} from '../../lib/adaptive-execution';
import {generateBreakdownPreview,createDecompositionTrace,type CandidateGenerator} from '../../lib/task-decomposition';
import {USER_A,USER_B} from './fixtures';

const scope={userId:USER_A,accountEpoch:3};
function source(action:string){return saveRecoveryPoint(itemSchema.parse({id:'SYNTHETIC-scoped',kind:'todo',execution:'blocked',title:'SYNTHETIC Python 完成整个项目',points:8,
  subtasks:[{title:'SYNTHETIC 同名',done:true},{title:action,done:false},{title:'SYNTHETIC 不得动',done:false}]}),
  {nextPhysicalAction:action,doneSummary:'SYNTHETIC private',blockingReason:'SYNTHETIC blocker'},crypto.randomUUID(),new Date().toISOString());}
async function proposal(action:string,generator?:CandidateGenerator){
  const task=source(action),cursor=stepCursor(task,scope,1),derived=refinementTask(cursor,'step');
  const preview=await generateBreakdownPreview(derived,scope,generator,10,{scopedAction:refinementAction(cursor,'step')});
  const candidate=preview.candidates[0],trace=await createDecompositionTrace(preview,candidate,derived,scope,crypto.randomUUID(),new Date().toISOString());
  return {task,cursor,derived,evidence:{preview,candidate,trace}};
}
test('Sprint01 300-character action preserves all trailing readonly and time constraints',async()=>{
  const tail='；只查看，不修改代码，不创建文件；本次最多5分钟';
  const action='SYNTHETIC '+ '核对材料'.repeat(80);
  const exact=action.slice(0,300-tail.length)+tail;
  assert.equal(exact.length,300);
  const p=await proposal(exact);
  assert.equal(refinementAction(p.cursor,'step'),exact);
  for(const plan of p.evidence.preview.candidates){
    assert.ok(plan.steps.includes(exact));assert.ok(plan.steps.every(s=>s.length<=300));
    assert.ok(!plan.steps.some(s=>s.includes('最小实现')||s.includes('完成整个项目')));
  }
  const updated=await approveRefinement(p.task,scope,p.cursor,'step',p.evidence,true);
  assert.deepEqual(updated.task.subtasks[0],p.task.subtasks[0]);
  assert.deepEqual(updated.task.subtasks.at(-1),p.task.subtasks[2]);
  assert.deepEqual({...updated.task,subtasks:p.task.subtasks,executionRevision:p.task.executionRevision},p.task);
  assert.ok(!JSON.stringify(p.evidence.trace).includes(exact));
});
test('Sprint01 oversized or multiline recovery action requires manual editing, never truncates',()=>{
  for(const action of ['SYNTHETIC '+ 'x'.repeat(310)+' 不要修改','SYNTHETIC first\n不要修改']){
    const original=source('SYNTHETIC safe');
    const task=saveRecoveryPoint(original,{nextPhysicalAction:action,doneSummary:'',blockingReason:''},crypto.randomUUID(),new Date().toISOString());
    const cursor=stepCursor(task,scope);
    assert.equal(refinementAction(cursor,'recovery'),action);
    assert.throws(()=>refinementTask(cursor,'recovery'),/未截断/);
    assert.equal(task.recoveryCheckpoint?.nextPhysicalAction,action);
  }
});
test('Sprint01 narrow action stays narrow even when parent is a programming project',async()=>{
  for(const action of ['SYNTHETIC 只定位现有报错，不修改代码','SYNTHETIC 读论文摘要，最多3分钟，不阅读全文']){
    const p=await proposal(action);
    assert.equal(p.evidence.preview.context.strategy,'scoped-v1');
    assert.ok(p.evidence.preview.candidates.every(c=>c.steps.includes(action)));
    assert.ok(p.evidence.preview.candidates.every(c=>!c.steps.some(s=>s.includes('编写')||s.includes('最小实现'))));
  }
});
test('Sprint01 incorrect model and dishonest rules fall back without invocation/transfer',async()=>{
  let called=false;
  const external:CandidateGenerator={kind:'llm',generate:async()=>{called=true;throw Error('never');}};
  const dishonest:CandidateGenerator={kind:'local_rules',generate:async()=>['micro','balanced','coarse'].map(granularity=>({granularity,steps:['SYNTHETIC rewrite whole project']}))};
  const previous=globalThis.fetch;globalThis.fetch=async()=>assert.fail('Unexpected transfer');
  try{
    for(const generator of [external,dishonest]){
      const p=await proposal('SYNTHETIC 只看，不修改，最多2分钟',generator);
      assert.equal(p.evidence.preview.generator,'rules_fallback');
      assert.ok(p.evidence.candidate.steps.includes('SYNTHETIC 只看，不修改，最多2分钟'));
    }
    assert.equal(called,false);
  }finally{globalThis.fetch=previous;}
});
test('Sprint01 approvals reject removed constraints, whole-task context, stale scopes and unconfirmed plans',async()=>{
  const p=await proposal('SYNTHETIC 找到函数，不修改');
  await assert.rejects(approveRefinement(p.task,scope,p.cursor,'step',p.evidence,false));
  for(const scopedAction of [undefined,'SYNTHETIC 找到函数']){
    const preview=await generateBreakdownPreview(p.derived,scope,undefined,undefined,{scopedAction});
    const candidate=preview.candidates[0],trace=await createDecompositionTrace(preview,candidate,p.derived,scope,crypto.randomUUID(),new Date().toISOString());
    await assert.rejects(approveRefinement(p.task,scope,p.cursor,'step',{preview,candidate,trace},true));
  }
  await assert.rejects(approveRefinement({...p.task,executionRevision:2},scope,p.cursor,'step',p.evidence,true));
  await assert.rejects(approveRefinement(p.task,{...scope,userId:USER_B},p.cursor,'step',p.evidence,true));
  assert.throws(()=>stepCursor(p.task,scope,0));
});
