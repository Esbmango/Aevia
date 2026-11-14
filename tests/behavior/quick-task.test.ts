import {z} from 'zod';
import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,itemSchema,stateSchema} from '../../lib/life';
import {createQuickTodo,quickTaskStatus} from '../../lib/quick-task';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {behavioralAccountId} from '../../lib/behavior/account';

test('Sprint02 title-only creation reuses task defaults without completion, rewards, notes or timer mutation',()=>{
  const task=createQuickTodo('  SYNTHETIC 读一页材料  ','SYNTHETIC-new');
  assert.deepEqual(task,itemSchema.parse({id:'SYNTHETIC-new',kind:'todo',title:'SYNTHETIC 读一页材料'}));
  assert.equal(task.done,false);assert.equal(task.execution,'ready');assert.equal(task.points,0);
  for(const title of ['','  ','x'.repeat(201),'SYNTHETIC\nsecond'])assert.throws(()=>createQuickTodo(title,'SYNTHETIC-new'));
});
test('Sprint02 retry acknowledges the same creation ID without overwriting subsequent progress or another item',()=>{
  const task=createQuickTodo('SYNTHETIC new','SYNTHETIC-id'),state=initialState();state.items=[];
  assert.equal(quickTaskStatus(state,task),'new');
  state.items=[{...task,done:true,points:9,executionRevision:8,subtasks:[{title:'SYNTHETIC progress',done:true}]}];
  const before=structuredClone(state);assert.equal(quickTaskStatus(state,task),'existing');assert.deepEqual(state,before);
  assert.throws(()=>quickTaskStatus(state,{...task,title:'SYNTHETIC other'}));
  assert.throws(()=>quickTaskStatus(state,{...task,kind:'note'}));
});
test('Sprint02 failed and ambiguous writes retain a stable ID; CAS rejects retry and reread avoids a duplicate',async()=>{
  const accountId=await behavioralAccountId('SYNTHETIC-quick'),state=initialState();state.items=[];
  const task=createQuickTodo('SYNTHETIC attempt','SYNTHETIC-stable');let row={data:JSON.stringify(state),revision:0};
  let fail=true,loseAck=false;
  const api=createTaskStateAPI(async()=>'SYNTHETIC-quick',{initialize:async()=>{},read:async()=>structuredClone(row),compareAndSwap:async(_u,r,data)=>{
    if(fail)throw Error('SYNTHETIC offline');if(row.revision!==r)return false;row={data,revision:r+1};if(loseAck)throw Error('SYNTHETIC lost response');return true;
  }});
  const next={...state,items:[task]},put=()=>api.PUT(new Request('https://synthetic.invalid/api/state',{method:'PUT',body:JSON.stringify({accountId,revision:0,taskWriteVersion:1,state:next})}));
  assert.equal((await put()).status,503);assert.deepEqual(JSON.parse(row.data).items,[]);
  fail=false;loseAck=true;assert.equal((await put()).status,503);assert.equal((await put()).status,409);
  const loaded=z.object({state:stateSchema}).parse(await (await api.GET()).json());assert.equal(quickTaskStatus(loaded.state,task),'existing');assert.equal(loaded.state.items.length,1);
});
