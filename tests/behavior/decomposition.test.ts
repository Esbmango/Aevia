import test from 'node:test';
import assert from 'node:assert/strict';
import {z} from 'zod';
import {readFileSync} from 'node:fs';
import {initialState,itemSchema,stateSchema,TASK_WRITE_VERSION} from '../../lib/life';
import {saveRecoveryPoint,recoveryStatus} from '../../lib/task-recovery';
import {applyApprovedPlan,createDecompositionTrace,generateBreakdownPreview,undoApprovedPlan,validateCandidates,validateDecompositionTrace,
  type BreakdownCandidate,type CandidateGenerator} from '../../lib/task-decomposition';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {behavioralAccountId} from '../../lib/behavior/account';
import {taskActionEvents} from '../../lib/behavior/lifecycle';
import {BehavioralEventStore} from '../../lib/behavior/store';
import {EncryptedVault} from '../../lib/behavior/vault';
import {syntheticStorage} from '../../lib/behavior/storage';
import {preferencesSchema} from '../../lib/behavior/schema';
import {NOW,USER_A,USER_B,uuid,iso} from './fixtures';

// SYNTHETIC fixtures only, including notes, identity, password, repository and generator failures.
const scope={userId:USER_A,accountEpoch:1};
const task=()=>saveRecoveryPoint(itemSchema.parse({id:'synthetic-plan',kind:'todo',title:'SYNTHETIC 编程作业',execution:'blocked',points:9,
  subtasks:[{id:uuid(1),title:'SYNTHETIC 已完成的阅读',done:true},{id:uuid(2),title:'SYNTHETIC 原有未完成步骤',done:false}]}),
  {doneSummary:'SYNTHETIC private progress',blockingReason:'SYNTHETIC private blocker',nextPhysicalAction:'SYNTHETIC private next'},uuid(910),iso());
async function fixture() {const before=task(),preview=await generateBreakdownPreview(before,scope),plan=preview.candidates[1];
  const trace=await createDecompositionTrace(preview,plan,before,scope,uuid(911),iso());return {before,preview,plan,trace};}

test('004.1 deterministic micro/balanced/coarse preview is distinct and does not write Task Core',async()=>{
  const before=task(),copy=structuredClone(before),first=await generateBreakdownPreview(before,scope),second=await generateBreakdownPreview(before,scope);
  assert.deepEqual(first,second);assert.deepEqual(first.candidates.map(c=>c.steps.length),[6,3,2]);
  assert.equal(first.selected,'balanced');assert.deepEqual(before,copy);assert.equal(first.candidates[0].steps[0],'打开编程要求或当前代码，定位一处准备继续的位置');
  const generic=await generateBreakdownPreview({...before,title:'SYNTHETIC 整理房间'},scope);assert.equal(generic.template,'general');
});
test('004.1 blank/oversized goals fail without mutating the task; short explicit tasks may stay unchanged',async()=>{
  const original=task(),copy=structuredClone(original);
  for(const title of ['', ' '.repeat(3), 'x'.repeat(201)])await assert.rejects(generateBreakdownPreview({...original,title},scope));
  const short={...original,title:'喝水'},preview=await generateBreakdownPreview(short,scope);
  assert.equal(preview.source.title,'喝水');assert.deepEqual(original,copy); // Preview is optional; no automatic apply.
});
test('004.1 unavailable, malformed, timed-out and disabled external generators all fall back locally',async()=>{
  for(const generator of [
    {kind:'local_rules',generate:async()=>{throw Error('synthetic failure');}},
    {kind:'local_rules',generate:async()=>[{granularity:'micro',steps:['']} ]},
    {kind:'local_rules',generate:()=>new Promise(()=>{})},
    {kind:'llm',generate:async()=>{assert.fail('external adapter must never be invoked');}},
  ] satisfies CandidateGenerator[]) {
    const p=await generateBreakdownPreview(task(),scope,generator,5);assert.equal(p.generator,'rules_fallback');assert.equal(p.candidates.length,3);
  }
});
test('004.1 candidate validation rejects empty, oversized, duplicate, markup and unknown structures',()=>{
  for(const steps of [[],[''],['a',' A '],['<script>run</script>'],['x'.repeat(301)],Array.from({length:13},(_,i)=>String(i))]) {
    assert.throws(()=>validateCandidates(['micro','balanced','coarse'].map(granularity=>({granularity,steps}))));
  }
  assert.throws(()=>validateCandidates(['micro','balanced','coarse'].map(granularity=>({granularity,steps:['one'],secret:'SYNTHETIC'}))));
});
test('004.1 explicit approval required; edits/reordering/add/delete change only the approved unfinished steps',async()=>{
  const f=await fixture(),copy=structuredClone(f.before);
  await assert.rejects(applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,false,NOW));
  const edited:BreakdownCandidate={granularity:'micro',steps:['SYNTHETIC edited second','SYNTHETIC added first']};
  const trace=await createDecompositionTrace(f.preview,edited,f.before,scope,uuid(912),iso());
  const result=await applyApprovedPlan(f.before,scope,f.preview,edited,trace,true,NOW);
  assert.equal(result.undo.granularity,'micro');
  assert.deepEqual(result.task.subtasks[0],copy.subtasks[0]);
  assert.deepEqual(result.task.subtasks.slice(1).map(({title,done})=>({title,done})),edited.steps.map(title=>({title,done:false})));
  assert.ok(result.task.subtasks.every(s=>s.id));
  assert.deepEqual({...result.task,subtasks:copy.subtasks,executionRevision:copy.executionRevision},copy);
  assert.deepEqual(f.before,copy);assert.equal(result.task.done,false);assert.equal(result.task.points,9);
  assert.equal(recoveryStatus(result.task),'stale');assert.deepEqual(result.task.recoveryCheckpoint,copy.recoveryCheckpoint);
});
test('004.1 completed task/steps, stale task text, checkpoint edits and account/epoch changes reject approval',async()=>{
  const f=await fixture();
  for(const changed of [{...f.before,done:true},{...f.before,executionRevision:2},{...f.before,title:'SYNTHETIC new title'},
    {...f.before,recoveryCheckpoint:{...f.before.recoveryCheckpoint!,nextPhysicalAction:'SYNTHETIC correction'}},
    {...f.before,subtasks:f.before.subtasks.map(s=>({...s,done:true}))}]) {
    await assert.rejects(applyApprovedPlan(changed,scope,f.preview,f.plan,f.trace,true,NOW));
  }
  for(const changed of [{...scope,userId:USER_B},{...scope,accountEpoch:2}])await assert.rejects(applyApprovedPlan(f.before,changed,f.preview,f.plan,f.trace,true,NOW));
  await assert.rejects(generateBreakdownPreview({...f.before,done:true},scope));
});
test('004.1 completed-step duplication and combined step overflow cannot overwrite history',async()=>{
  const f=await fixture();
  await assert.rejects(createDecompositionTrace(f.preview,{granularity:'coarse',steps:[f.before.subtasks[0].title]},f.before,scope,uuid(913),iso()));
  const many={...f.before,subtasks:Array.from({length:99},(_,i)=>({title:'SYNTHETIC done '+i,done:true}))};
  const p=await generateBreakdownPreview(many,scope);
  await assert.rejects(createDecompositionTrace(p,p.candidates[2],many,scope,uuid(914),iso()));
});
test('004.1 replanning removes already-completed template steps before presenting a valid preview',async()=>{
  const before=task();before.subtasks.push({title:'选一个小功能，写下输入和预期输出',done:true});
  const preview=await generateBreakdownPreview(before,scope),plan=preview.candidates[1];
  assert.equal(plan.steps.length,2);assert.ok(!plan.steps.includes('选一个小功能，写下输入和预期输出'));
  const trace=await createDecompositionTrace(preview,plan,before,scope,uuid(924),iso());
  assert.equal(trace.featureInputs.edited,false);assert.ok(await validateDecompositionTrace(trace,preview,plan,before,scope,NOW));
});
test('004.1 decision validation replays actual logic, scopes/digests/time and rejects fabricated explanations',async()=>{
  const f=await fixture();assert.ok(await validateDecompositionTrace(f.trace,f.preview,f.plan,f.before,scope,NOW));
  for(const raw of [{...f.trace,version:'fake'},{...f.trace,transfer:'attempted'},{...f.trace,notes:'SYNTHETIC private prose'},
    {...f.trace,explanation:{...f.trace.explanation,text:'Invented ML reasoning'}},
    {...f.trace,featureInputs:{...f.trace.featureInputs,completedSteps:99}},
    {...f.trace,output:{...f.trace.output,planDigest:'0'.repeat(64)}},
    {...f.trace,timestamp:iso(1)},{...f.trace,timestamp:iso(-16*60_000)}]) {
    assert.equal(await validateDecompositionTrace(raw,f.preview,f.plan,f.before,scope,NOW),null);
  }
  assert.equal(await validateDecompositionTrace(f.trace,f.preview,{...f.plan,steps:['SYNTHETIC changed after preview']},f.before,scope,NOW),null);
  for(const prose of [f.before.title,...Object.values(f.before.recoveryCheckpoint!).filter((v):v is string=>typeof v==='string'&&v.startsWith('SYNTHETIC'))])assert.ok(!JSON.stringify(f.trace).includes(prose));
});
test('004.1 undo restores exact snapshot and rejects any later progress',async()=>{
  const f=await fixture(),result=await applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,true,NOW);
  const progressed=structuredClone(result.task);progressed.subtasks[1].done=true;
  assert.throws(()=>undoApprovedPlan(progressed,scope,result.undo));
  const undone=undoApprovedPlan(result.task,scope,result.undo);
  assert.deepEqual(undone.subtasks,f.before.subtasks);
  assert.equal(undone.executionRevision,result.task.executionRevision+1);assert.equal(undone.done,false);assert.equal(undone.points,9);
  assert.deepEqual(undone.recoveryCheckpoint,f.before.recoveryCheckpoint);assert.equal(recoveryStatus(undone),'stale');
  assert.throws(()=>undoApprovedPlan(undone,scope,result.undo),'cannot replay undo');
});
test('004.1 undo cannot erase later task/recovery edits, completed task, other account or a different plan',async()=>{
  const f=await fixture(),r=await applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,true,NOW);
  for(const changed of [{...r.task,done:true},{...r.task,notes:'SYNTHETIC later note'},{...r.task,executionRevision:9},
    {...r.task,subtasks:[...r.task.subtasks].reverse()}])assert.throws(()=>undoApprovedPlan(changed,scope,r.undo));
  assert.throws(()=>undoApprovedPlan(r.task,{...scope,userId:USER_B},r.undo));
});
test('004.1 optional feedback contains only references and granularity; dismissal/preview are not failures',async()=>{
  const f=await fixture(),r=await applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,true,NOW);
  const receipt={actionId:uuid(920),userId:USER_A,timestamp:iso(),before:f.before,after:r.task,planChange:{id:f.trace.decisionId,granularity:f.plan.granularity}};
  const events=await taskActionEvents(receipt);assert.equal(events.length,1);assert.equal(events[0].type,'task_breakdown_modified');
  assert.equal(events[0].breakdownRevision,f.trace.decisionId);assert.equal(events[0].context?.granularity,'balanced');
  assert.ok(!JSON.stringify(events).includes('SYNTHETIC'));assert.ok(!JSON.stringify(events).includes('private'));
  assert.deepEqual(await taskActionEvents({...receipt,after:f.before}),[]);
  assert.deepEqual(await taskActionEvents({...receipt,planChange:undefined}),[]);
});
test('004.1 feedback uses existing encrypted consent gate; locked/off/revoked collection leaves task flow usable',async()=>{
  const f=await fixture(),r=await applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,true,NOW),p=syntheticStorage();
  const vault=await EncryptedVault.unlock(p.storage,p.locks,USER_A,'SYNTHETIC-only-passphrase'),store=new BehavioralEventStore(USER_A,vault,()=>NOW);
  const inputs=await taskActionEvents({actionId:uuid(921),userId:USER_A,timestamp:iso(),before:f.before,after:r.task,planChange:{id:f.trace.decisionId,granularity:'balanced'}});
  const initial=await store.read();assert.ok(initial.ok);if(!initial.ok)return;
  const lease={userId:USER_A,consentRevision:initial.value.consentRevision,dataEpoch:initial.value.dataEpoch};
  const off=await store.recordAction(inputs,lease);assert.ok(off.ok);if(off.ok)assert.equal(off.value[0].status,'disabled');
  await store.configure(preferencesSchema.parse({collectionEnabled:true}));const current=await store.read();assert.ok(current.ok);if(!current.ok)return;
  const allowed={...lease,consentRevision:current.value.consentRevision};assert.ok((await store.recordAction(inputs,allowed)).ok);
  const saved=await store.read();assert.ok(saved.ok);if(saved.ok)assert.equal(saved.value.events.length,1);
  await store.revoke();const revoked=await store.recordAction(inputs,allowed);assert.ok(revoked.ok);if(revoked.ok)assert.equal(revoked.value[0].status,'disabled');
  vault.lock();assert.equal((await store.recordAction(inputs,allowed)).ok,false);
  assert.deepEqual(undoApprovedPlan(r.task,scope,r.undo).subtasks,f.before.subtasks);
});
test('004.1 apply → API save → reload and undo use existing protocol/CAS, preserving claims and failed drafts',async()=>{
  const userId=await behavioralAccountId('synthetic-api'),sc={userId,accountEpoch:1},before=task(),state=initialState();state.items=[before];
  state.days={'2026-10-28':{missions:[],claims:{synthetic:{level:2,points:5}}}};
  let row={data:JSON.stringify(state),revision:0},fail=true;
  const repository={initialize:async()=>{},read:async()=>({...row}),compareAndSwap:async(_id:string,rev:number,data:string)=>{
    if(fail)throw Error('SYNTHETIC storage unavailable');if(row.revision!==rev)return false;row={data,revision:rev+1};return true;}};
  const api=createTaskStateAPI(async()=> 'synthetic-api',repository),preview=await generateBreakdownPreview(before,sc),plan=preview.candidates[1];
  const trace=await createDecompositionTrace(preview,plan,before,sc,uuid(923),iso()),applied=await applyApprovedPlan(before,sc,preview,plan,trace,true,NOW);
  const next=structuredClone(state);next.items=[applied.task];
  const body={state:next,revision:0,accountId:userId,taskWriteVersion:TASK_WRITE_VERSION};
  const request=(payload:unknown)=>new Request('https://synthetic.test/api/state',{method:'PUT',body:JSON.stringify(payload)});
  assert.equal((await api.PUT(request(body))).status,503);assert.deepEqual(JSON.parse(row.data),state);
  fail=false;assert.equal((await api.PUT(request(body))).status,200);assert.equal((await api.PUT(request(body))).status,409);
  const restored=z.object({state:stateSchema,accountId:z.string(),revision:z.number(),taskWriteVersion:z.literal(TASK_WRITE_VERSION)}).parse(await (await api.GET()).json());assert.deepEqual(restored.state.items[0],applied.task);assert.deepEqual(restored.state.days,state.days);
  const undone=undoApprovedPlan(restored.state.items[0],sc,applied.undo);restored.state.items[0]=undone;
  assert.equal((await api.PUT(request(restored))).status,200);assert.deepEqual(stateSchema.parse(JSON.parse(row.data)).items[0].subtasks,before.subtasks);
  const wrong={...restored,accountId:USER_B};assert.equal((await api.PUT(request(wrong))).status,409);
});
test('004.1 no external requests, local storage, model confidence or schema weakening added',async()=>{
  const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Unexpected network transfer');};
  try {const f=await fixture();const r=await applyApprovedPlan(f.before,scope,f.preview,f.plan,f.trace,true,NOW);undoApprovedPlan(r.task,scope,r.undo);}
  finally{globalThis.fetch=original;}
  const source=readFileSync('lib/task-decomposition.ts','utf8'),ui=readFileSync('components/task-decomposition.tsx','utf8');
  assert.ok(!source.includes('fetch('));assert.ok(!source.includes('localStorage'));assert.ok(!ui.includes('localStorage'));
  assert.ok(ui.includes('live.current'));assert.ok(ui.includes('accountEpoch'));
  assert.ok(readFileSync('scripts/check-release-compatibility.mjs','utf8').includes('compatibility_review_required'));
});
