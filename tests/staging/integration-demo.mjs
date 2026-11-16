import assert from 'node:assert/strict';
import {integrationFixture,createIntegrationClient,SUB_B} from './integration-fixture.mjs';
const cleanups=[];
try{
  const f=await integrationFixture({after:fn=>cleanups.push(fn)}),ownerB=await f.snapshot(SUB_B),before=await f.snapshot();
  const grant=await f.issue(); // Verified SYNTHETIC Access JWT, explicit confirmed scope/timezone.
  const client=createIntegrationClient({token:grant.token,transport:async(input,init)=>f.handle(new Request(input,init))});
  const key=crypto.randomUUID(),task={title:'SYNTHETIC 今天完成 EC414 HW8',date:'today',estimatedMinutes:120};
  const first=await client.createTask(task,key),retry=await client.createTask(task,key),after=await f.snapshot();
  assert.equal(after.state.items.length,before.state.items.length+1);assert.equal(first.task.id,retry.task.id);assert.equal(retry.replayed,true);
  assert.deepEqual((await f.snapshot(SUB_B)).state,ownerB.state);
  for(const section of ['days','identity','growth','timeTracking','settings'])assert.deepEqual(after.state[section],before.state[section]);
  const persisted=after.state.items.find(t=>t.id===first.task.id);assert.equal(persisted.done,false);assert.equal(persisted.points,0);assert.ok(persisted.notes.includes('120 分钟'));
  console.log(JSON.stringify({scenario:'SYNTHETIC only',transport:'in-process HTTP Request/Response, not the public internet',
    authentication:'verified synthetic Access owner JWT + hashed scoped integration token',storage:'temporary SQLite using D1-compatible repository and real Task Core',
    tasksAdded:1,idempotentReplay:true,taskCoreReadback:true,otherAccountUnchanged:true,historyAndTimersUnchanged:true,completionAndRewardsUnchanged:true,
    liveCloudflare:false,tokenPrinted:false},null,2));
}finally{for(const cleanup of cleanups.reverse())await cleanup();}
