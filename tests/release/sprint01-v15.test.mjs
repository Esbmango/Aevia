import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require=createRequire(import.meta.url),base=process.env.AETIVA_COMPAT_MODULES;
const load=(v,f)=>require(path.join(base,v,'lib',f+'.js'));
const v15=load('v15','life'),current=load('current','life');
const {createTaskStateAPI:oldAPI}=load('v15','task-state-api'),{createTaskStateAPI:newAPI}=load('current','task-state-api');
const {generateBreakdownPreview,createDecompositionTrace,applyApprovedPlan}=load('current','task-decomposition');
const {stepCursor,executeStep}=load('current','adaptive-execution');
const {saveRecoveryPoint}=load('current','task-recovery'),{behavioralAccountId}=load('current','behavior/account');
test('Sprint01 actual v15 and candidate bidirectionally preserve plan, checkpoint, completion and rewards',async()=>{
  const accountId=await behavioralAccountId('SYNTHETIC-v15'),scope={userId:accountId,accountEpoch:1};
  const task=saveRecoveryPoint(v15.itemSchema.parse({id:'SYNTHETIC-v15-task',kind:'todo',execution:'blocked',title:'SYNTHETIC scope',points:9,
    subtasks:[{title:'SYNTHETIC completed',done:true},{title:'SYNTHETIC original',done:false}]}),
    {doneSummary:'SYNTHETIC saved',blockingReason:'SYNTHETIC blocker',nextPhysicalAction:'SYNTHETIC next'},crypto.randomUUID(),new Date().toISOString());
  const state=v15.initialState();state.items=[task];state.days={'2026-11-13':{missions:[],claims:{synthetic:{level:2,points:5}}}};
  let row={data:JSON.stringify(state),revision:0};
  const repo={initialize:async()=>{},read:async()=>structuredClone(row),compareAndSwap:async(_s,r,d)=>{if(r!==row.revision)return false;row={data:d,revision:r+1};return true;}};
  const old=oldAPI(async()=>'SYNTHETIC-v15',repo),next=newAPI(async()=>'SYNTHETIC-v15',repo);
  const put=(api,s,r,version=1)=>api.PUT(new Request('https://synthetic.invalid/api/state',{method:'PUT',body:JSON.stringify({state:s,revision:r,accountId,taskWriteVersion:version})}));
  const preview=await generateBreakdownPreview(task,scope),candidate=preview.candidates[1];
  const trace=await createDecompositionTrace(preview,candidate,task,scope,crypto.randomUUID(),new Date().toISOString());
  const approved=await applyApprovedPlan(task,scope,preview,candidate,trace,true);
  state.items=[approved.task];assert.equal((await put(next,state,0)).status,200);
  const readOld=await (await old.GET()).json();assert.deepEqual(readOld.state,state);assert.equal(readOld.taskWriteVersion,1);
  assert.equal((await put(old,readOld.state,readOld.revision)).status,200);
  const afterOld=await (await next.GET()).json();assert.deepEqual(afterOld.state,state);
  const running=executeStep(afterOld.state.items[0],scope,stepCursor(afterOld.state.items[0],scope),'start');
  const completed=executeStep(running,scope,stepCursor(running,scope,1,true),'complete');
  state.items=[completed];assert.equal((await put(next,state,afterOld.revision)).status,200);
  const final=await (await old.GET()).json();assert.deepEqual(final.state.items[0],completed);
  assert.deepEqual(final.state.days,state.days);assert.deepEqual(completed.recoveryCheckpoint,task.recoveryCheckpoint);
  assert.equal(completed.done,false);assert.equal(completed.points,9);
  assert.equal((await put(old,state,0)).status,409);assert.equal((await put(next,state,final.revision,0)).status,409);
  assert.equal(current.TASK_WRITE_VERSION,v15.TASK_WRITE_VERSION);assert.equal(final.state.modelVersion,2);
});
