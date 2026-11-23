import {uuid} from './fixtures';
import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSchema,initialState,completeTodo} from '../../lib/life';
import {creditAction} from '../../lib/life-os';
import {flowPresentation,stepCursor,executeStep} from '../../lib/adaptive-execution';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {behavioralAccountId} from '../../lib/behavior/account';
import {USER_A,USER_B} from './fixtures';
const scope={userId:USER_A,accountEpoch:1};
test('Sprint02 restored running task requires explicit step selection and never claims a guessed current action',()=>{
  const task=itemSchema.parse({id:'SYNTHETIC-flow',kind:'todo',title:'SYNTHETIC',execution:'running',subtasks:[{id:uuid(1),title:'SYNTHETIC same',done:true},{id:uuid(2),title:'SYNTHETIC same',done:false},{id:uuid(3),title:'SYNTHETIC third',done:false}]});
  const restored=flowPresentation(task,scope,null);assert.equal(restored.needsSelection,true);assert.equal(restored.active,false);
  const selected=stepCursor(task,scope,2),picked=flowPresentation(task,scope,selected);assert.equal(picked.needsSelection,false);assert.equal(picked.index,2);assert.equal(picked.active,false);
  assert.equal(flowPresentation(task,{...scope,userId:USER_B},selected).needsSelection,true);
  assert.equal(flowPresentation({...task,executionRevision:1},scope,selected).needsSelection,true);
  assert.equal(flowPresentation({...task,execution:'blocked'},scope,null).needsSelection,false);
});
test('Sprint02 explicit completion suggests but does not start next step; standalone tasks require no step cursor',()=>{
  const task=itemSchema.parse({id:'SYNTHETIC-flow',kind:'todo',title:'SYNTHETIC',subtasks:[{id:uuid(4),title:'SYNTHETIC one',done:false},{id:uuid(5),title:'SYNTHETIC two',done:false}]});
  const started=executeStep(task,scope,stepCursor(task,scope),'start');
  const done=executeStep(started,scope,stepCursor(started,scope,0,true),'complete');
  assert.deepEqual(done.subtasks.map(s=>s.done),[true,false]);assert.equal(done.done,false);assert.equal(done.points,0);
  const next=flowPresentation(done,scope,stepCursor(done,scope,1));assert.equal(next.active,false);assert.equal(next.needsSelection,false);
  const single=flowPresentation({...task,subtasks:[]},scope,null);assert.equal(single.index,-1);assert.equal(single.needsSelection,false);
});
test('Sprint02 task start/flow/pause preserve active timestamp timer, while repeated stale completion cannot duplicate rewards',async()=>{
  const subject='SYNTHETIC-sprint02',accountId=await behavioralAccountId(subject),sc={userId:accountId,accountEpoch:1};
  const state=initialState(),task=itemSchema.parse({id:'SYNTHETIC-task',kind:'todo',title:'SYNTHETIC',points:9,subtasks:[{id:uuid(6),title:'SYNTHETIC first',done:false},{id:uuid(7),title:'SYNTHETIC next',done:false}]});
  state.items=[task];const activity=state.timeTracking.activities[0];state.timeTracking.sessions=[{id:'SYNTHETIC-timer',activityId:activity.id,name:activity.name,color:activity.color,start:'2026-11-13T12:00:00.000Z',end:null}];
  const tracking=structuredClone(state.timeTracking);let row={data:JSON.stringify(state),revision:0};
  const api=createTaskStateAPI(async()=>subject,{initialize:async()=>{},read:async()=>structuredClone(row),compareAndSwap:async(_u,r,data)=>{if(r!==row.revision)return false;row={data,revision:r+1};return true;}});
  const put=(next:typeof state,revision:number)=>api.PUT(new Request('https://synthetic.invalid/api/state',{method:'PUT',body:JSON.stringify({state:next,revision,accountId,taskWriteVersion:2})}));
  let current=task;
  for(const kind of ['start','complete','start','block'] as const){
    const index=current.subtasks[0].done?1:0;
    current=executeStep(current,sc,stepCursor(current,sc,index,kind!=='start'),kind);
    const next={...state,items:[current]};assert.equal((await put(next,row.revision)).status,200);
    assert.deepEqual(JSON.parse(row.data).timeTracking,tracking);assert.equal(current.done,false);assert.equal(current.points,9);
  }
  const snapshot=JSON.parse(row.data),revision=row.revision;
  const completed=creditAction(completeTodo(snapshot,task.id,'2026-11-13'),current,'item:'+task.id,'2026-11-13',true);
  assert.equal((await put(completed,revision)).status,200);assert.equal((await put(completed,revision)).status,409);
  assert.deepEqual(JSON.parse(row.data),completed);assert.deepEqual(completed.timeTracking,tracking);
});
