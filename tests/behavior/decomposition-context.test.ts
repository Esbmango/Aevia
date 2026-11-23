import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSchema,initialState,stateSchema,TASK_WRITE_VERSION} from '../../lib/life';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {resolveTaskContext,suggestTaskType,contextSteps,legacyGeneral,taskContextSchema,DECOMPOSITION_VERSION,type TaskContextInput} from '../../lib/task-decomposition-context';
import {generateBreakdownPreview,createDecompositionTrace,validateDecompositionTrace,applyApprovedPlan,undoApprovedPlan,switchPreviewGranularity,hasPlanEdits,type CandidateGenerator} from '../../lib/task-decomposition';
import {taskActionEvents} from '../../lib/behavior/lifecycle';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {behavioralAccountId} from '../../lib/behavior/account';
import {NOW,USER_A,USER_B,uuid,iso} from './fixtures';

// Every task, note, user, contextual input and storage failure below is SYNTHETIC.
const scope={userId:USER_A,accountEpoch:1};
function task(title='SYNTHETIC Python 作业'){
  return saveRecoveryPoint(itemSchema.parse({id:'SYNTHETIC-context',kind:'todo',title,points:8,execution:'blocked',
    subtasks:[{id:uuid(1),title:'SYNTHETIC 已完成记录',done:true},{id:uuid(2),title:'SYNTHETIC 原计划',done:false}]}),
    {doneSummary:'SYNTHETIC private progress',blockingReason:'SYNTHETIC private recovery blocker',nextPhysicalAction:'SYNTHETIC private recovery next'},uuid(950),iso());
}
async function fixture(input:TaskContextInput={},title?:string){
  const before=task(title),preview=await generateBreakdownPreview(before,scope,undefined,undefined,input),plan=preview.candidates[1];
  const trace=await createDecompositionTrace(preview,plan,before,scope,uuid(951),iso());return {before,preview,plan,trace};
}

test('004.2 Python, English essay, exam and unknown titles use narrow, deterministic classification',()=>{
  for(const [title,type] of [['SYNTHETIC Python 作业','programming'],['SYNTHETIC 英文论文','writing'],['SYNTHETIC exam revision','studying'],['SYNTHETIC 整理东西','general'],['SYNTHETIC Python exam','general'],['SYNTHETIC rewrite a list','general']])assert.equal(suggestTaskType(title),type);
});
test('004.2 each recognized type has three actionable strategies without inventing assignment details',async()=>{
  for(const [title,first] of [['SYNTHETIC Python 作业','打开编程要求或当前代码，定位一处准备继续的位置'],['SYNTHETIC 英文论文','打开写作要求或新建一份草稿'],['SYNTHETIC 考试复习','打开复习材料，标出一个尚不熟悉的知识点']]){
    const f=await fixture({},title),repeat=await generateBreakdownPreview(f.before,scope);
    assert.deepEqual(f.preview,repeat);assert.deepEqual(f.preview.candidates.map(c=>c.steps.length),[6,3,2]);
    assert.equal(f.preview.candidates[0].steps[0],first);
    assert.ok(!JSON.stringify(f.preview.candidates).match(/第一题|\.py|今晚|截止|你的习惯/));
    assert.match(f.trace.explanation.text,/标题关键词规则/);assert.equal(f.trace.featureInputs.strategy,'context-v1');
  }
});
test('004.2 insufficient or ambiguous context reuses ML004.1 General; manual correction is authoritative',async()=>{
  const f=await fixture({},'SYNTHETIC 普通任务');assert.equal(f.preview.context.strategy,'legacy-v1');
  assert.deepEqual(f.plan.steps,legacyGeneral.balanced);assert.match(f.trace.explanation.text,/上下文不足/);
  const corrected=await fixture({taskType:'programming'},'SYNTHETIC 英文论文');
  assert.equal(corrected.trace.featureInputs.suggestedType,'writing');assert.equal(corrected.trace.featureInputs.template,'programming');
  assert.equal(corrected.trace.featureInputs.classification,'user_override');assert.match(corrected.trace.explanation.text,/由你指定/);
  assert.equal(corrected.before.title,'SYNTHETIC 英文论文');
  const general=resolveTaskContext('SYNTHETIC Python 作业',{taskType:'general'});assert.equal(general.type,'general');assert.equal(general.classification,'user_override');
});
test('004.2 available time narrows scope, remains optional and never claims a two-minute completion',async()=>{
  const cases=[[1,'short'],[10,'short'],[11,'session'],[30,'session'],[31,'open'],[480,'open']] as const;
  for(const [availableMinutes,band] of cases){
    const f=await fixture({availableMinutes});assert.equal(f.trace.featureInputs.timeScope,band);
    assert.match(f.trace.explanation.text,/约 2 分钟内开始，不承诺 2 分钟内完成/);
    assert.match(f.trace.explanation.text,/不要求本轮完成所有步骤/);
    if(band!=='open')assert.ok(f.plan.steps.some(s=>s.includes('停下时保存')));
  }
  const short=await fixture({availableMinutes:5}),full=await fixture();assert.notDeepEqual(short.plan.steps,full.plan.steps);
  assert.equal(full.preview.context.timeScope,'unspecified');
});
test('004.2 invalid optional context fails closed without mutating the task',async()=>{
  const before=task(),copy=structuredClone(before);
  for(const input of [{availableMinutes:0},{availableMinutes:-1},{availableMinutes:481},{availableMinutes:2.5},{availableMinutes:NaN},
    {availableMinutes:'5'},{expectedOutcome:'x'.repeat(161)},{blocker:'line\nbreak'},{blocker:'<script>x</script>'},{taskType:'medical'},{secret:'SYNTHETIC'}]){
    assert.equal(taskContextSchema.safeParse(input).success,false);
    await assert.rejects(generateBreakdownPreview(before,scope,undefined,undefined,input as TaskContextInput));
  }
  assert.deepEqual(before,copy);assert.equal(resolveTaskContext(before.title,{expectedOutcome:'   '}).input.expectedOutcome,'');
});
test('004.2 volunteered outcome and blocker affect steps, not hidden state or original task text',async()=>{
  const f=await fixture({expectedOutcome:'SYNTHETIC 形成开头一段',blocker:'SYNTHETIC 不确定证据',availableMinutes:8},'SYNTHETIC 英文论文');
  for(const candidate of f.preview.candidates){
    const text=candidate.steps.join(' ');assert.ok(text.includes('SYNTHETIC 形成开头一段'));assert.ok(text.includes('SYNTHETIC 不确定证据'));
    assert.ok(candidate.steps.every(s=>s.length<=300));
  }
  assert.equal(f.before.title,'SYNTHETIC 英文论文');assert.equal(f.before.subtasks.length,2);
  assert.equal(f.trace.featureInputs.outcomeProvided,true);assert.equal(f.trace.featureInputs.blockerProvided,true);
  assert.match(f.trace.explanation.text,/主动填写的预期成果、阻碍描述、可用时间/);
});
test('004.2 traces and feedback contain context flags/provenance, never contextual or recovery prose',async()=>{
  const f=await fixture({expectedOutcome:'SYNTHETIC outcome secret',blocker:'SYNTHETIC blocker secret'});
  const applied=await applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,true,NOW);
  const events=await taskActionEvents({actionId:uuid(952),userId:USER_A,timestamp:iso(),before:f.before,after:applied.task,planChange:{id:f.trace.decisionId,granularity:f.plan.granularity}});
  assert.equal(events.length,1);assert.equal(events[0].policyVersion,DECOMPOSITION_VERSION);
  for(const evidence of [JSON.stringify(f.trace),JSON.stringify(events)])for(const prose of ['SYNTHETIC outcome secret','SYNTHETIC blocker secret','SYNTHETIC private',f.before.title])assert.ok(!evidence.includes(prose));
  assert.ok(!JSON.stringify(events).includes('availableMinutes'));assert.ok(!JSON.stringify(events).includes('classification'));
});
test('004.2 validation rejects modified context, forged classification, old versions and dishonest explanations',async()=>{
  const f=await fixture({availableMinutes:10});
  assert.ok(await validateDecompositionTrace(f.trace,f.preview,f.plan,f.before,scope,NOW));
  for(const preview of [
    {...f.preview,context:{...f.preview.context,input:{...f.preview.context.input,availableMinutes:60}}},
    {...f.preview,context:{...f.preview.context,classification:'user_override' as const}},
    {...f.preview,contextDigest:'0'.repeat(64)},
  ])assert.equal(await validateDecompositionTrace(f.trace,preview,f.plan,f.before,scope,NOW),null);
  for(const trace of [{...f.trace,version:'local-decomposition-v1'},{...f.trace,featureInputs:{...f.trace.featureInputs,timeScope:'open'}},
    {...f.trace,explanation:{...f.trace.explanation,text:'AI learned your preference'}}])assert.equal(await validateDecompositionTrace(trace,f.preview,f.plan,f.before,scope,NOW),null);
});
test('004.2 grain switching requires affirmative discard of edits; cancellation retains even invalid drafts',async()=>{
  const f=await fixture(),edited={...f.plan,steps:['SYNTHETIC unsaved','']},copy=structuredClone(edited);
  assert.equal(hasPlanEdits(f.preview,edited),true);
  const asked=switchPreviewGranularity(f.preview,edited,'micro');assert.equal(asked.status,'confirmation_required');assert.deepEqual(asked.plan,copy);
  assert.deepEqual(edited,copy);assert.equal(switchPreviewGranularity(f.preview,edited,'balanced').plan,edited);
  const approved=switchPreviewGranularity(f.preview,edited,'micro',true);assert.equal(approved.status,'ready');assert.deepEqual(approved.plan,f.preview.candidates[0]);
  assert.equal(switchPreviewGranularity(f.preview,f.plan,'coarse').status,'ready');
});
test('004.2 contextual approval and undo retain completed steps, checkpoint and rewards without persisting context fields',async()=>{
  const f=await fixture({taskType:'writing',blocker:'SYNTHETIC optional context'}),before=structuredClone(f.before);
  const result=await applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,true,NOW);
  assert.deepEqual({...result.task,subtasks:before.subtasks,executionRevision:before.executionRevision},before);
  assert.equal(Object.hasOwn(result.task,'context'),false);assert.deepEqual(result.task.subtasks[0],before.subtasks[0]);
  const updated=structuredClone(result.task);updated.subtasks[1].done=true;
  assert.throws(()=>undoApprovedPlan(updated,scope,result.undo));
  const undone=undoApprovedPlan(result.task,scope,result.undo);assert.deepEqual(undone.subtasks,before.subtasks);
  assert.equal(undone.points,8);assert.equal(undone.done,false);assert.deepEqual(undone.recoveryCheckpoint,before.recoveryCheckpoint);assert.deepEqual(f.before,before);
});
test('004.2 changed task, recovery, completed step or account/epoch cannot apply old contextual output',async()=>{
  const f=await fixture({blocker:'SYNTHETIC sensitive draft'});
  for(const current of [{...f.before,title:'SYNTHETIC other title'},{...f.before,executionRevision:2},{...f.before,done:true},
    {...f.before,subtasks:f.before.subtasks.map(s=>({...s,done:true}))}])await assert.rejects(applyApprovedPlan(current,scope,f.preview,f.plan,f.trace,true,NOW));
  for(const nextScope of [{...scope,userId:USER_B},{...scope,accountEpoch:2}])await assert.rejects(applyApprovedPlan(f.before,nextScope,f.preview,f.plan,f.trace,true,NOW));
});
test('004.2 failed or dishonest local adapters and external adapters fall back without network generation',async()=>{
  const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Unexpected external generation');};
  try{
    for(const generator of [
      {kind:'llm',generate:async()=>{assert.fail('External model called');}},
      {kind:'local_rules',generate:async()=>{throw Error('SYNTHETIC unavailable');}},
      {kind:'local_rules',generate:async()=>['micro','balanced','coarse'].map(granularity=>({granularity,steps:['SYNTHETIC unverified strategy']}))},
      {kind:'local_rules',generate:async()=>new Promise(()=>{})},
    ] satisfies CandidateGenerator[]){
      const preview=await generateBreakdownPreview(task(),scope,generator,3,{availableMinutes:5});
      assert.equal(preview.generator,'rules_fallback');assert.deepEqual(preview.candidates[0].steps,contextSteps(preview.context,'micro'));
    }
    assert.equal(calls,0);
  }finally{globalThis.fetch=original;}
});
test('004.2 context edits invalidate an existing trace, including edits within the same time band',async()=>{
  const first=await fixture({availableMinutes:5}),changed=await generateBreakdownPreview(first.before,scope,undefined,undefined,{availableMinutes:6});
  assert.deepEqual(first.plan.steps,changed.candidates[1].steps);
  assert.equal(await validateDecompositionTrace(first.trace,changed,first.plan,first.before,scope,NOW),null);
});
test('004.2 contextual save failure/retry/reload/CAS and account rejection use the unchanged state API',async()=>{
  const accountId=await behavioralAccountId('SYNTHETIC-context-API'),accountScope={userId:accountId,accountEpoch:1};
  const before=task(),state=initialState();state.items=[before];state.days={'2026-11-03':{missions:[],claims:{synthetic:{level:2,points:5}}}};
  let row={data:JSON.stringify(state),revision:0},fail=true;
  const api=createTaskStateAPI(async()=>'SYNTHETIC-context-API',{initialize:async()=>{},read:async()=>({...row}),compareAndSwap:async(_id,revision,data)=>{
    if(fail)throw Error('SYNTHETIC storage failure');if(revision!==row.revision)return false;row={data,revision:revision+1};return true;
  }});
  const preview=await generateBreakdownPreview(before,accountScope,undefined,undefined,{availableMinutes:5,blocker:'SYNTHETIC user input'}),plan=preview.candidates[0];
  const trace=await createDecompositionTrace(preview,plan,before,accountScope,uuid(953),iso());
  const approved=await applyApprovedPlan(before,accountScope,preview,plan,trace,true,NOW),next={...state,items:[approved.task]};
  const body={accountId,revision:0,state:next,taskWriteVersion:TASK_WRITE_VERSION};
  const request=(payload:unknown)=>new Request('https://synthetic.test/api/state',{method:'PUT',body:JSON.stringify(payload)});
  assert.equal((await api.PUT(request(body))).status,503);assert.deepEqual(JSON.parse(row.data),state);assert.ok(plan.steps.some(s=>s.includes('SYNTHETIC user input')));
  fail=false;assert.equal((await api.PUT(request({...body,accountId:USER_B}))).status,409);assert.equal(row.revision,0);
  assert.equal((await api.PUT(request(body))).status,200);assert.equal((await api.PUT(request(body))).status,409);
  const restored=await (await api.GET()).json() as {state:unknown};assert.deepEqual(stateSchema.parse(restored.state),next);
  assert.equal((await api.PUT(request({...body,revision:1,taskWriteVersion:undefined}))).status,409);
});
