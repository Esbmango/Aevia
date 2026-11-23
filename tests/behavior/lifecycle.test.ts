import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSchema, stateSchema, initialState, completeTodo} from '../../lib/life';
import {transitionTask, taskActionEvents} from '../../lib/behavior/lifecycle';
import {BehavioralEventStore, type Result} from '../../lib/behavior/store';
import {EncryptedVault} from '../../lib/behavior/vault';
import {syntheticStorage} from '../../lib/behavior/storage';
import {USER_A,USER_B,NOW,ENABLED,iso,uuid} from './fixtures';
function value<T>(r:Result<T>):T{if(!r.ok)assert.fail(r.code);return r.value;}
const ready=()=>itemSchema.parse({id:'synthetic-task',title:'SYNTHETIC task',kind:'todo'});
async function setup(){const p=syntheticStorage();const vault=await EncryptedVault.unlock(p.storage,p.locks,USER_A,'synthetic-only-password');const store=new BehavioralEventStore(USER_A,vault,()=>NOW);await store.configure(ENABLED);const s=value(await store.read());return {...p,vault,store,lease:{userId:USER_A,consentRevision:s.consentRevision,dataEpoch:s.dataEpoch}};}
const receipt=(before:ReturnType<typeof ready>|undefined,after:ReturnType<typeof ready>,n=1)=>({before,after,actionId:uuid(n),timestamp:iso(),userId:USER_A});
test('explicit lifecycle transitions survive ordinary state serialization without a vault',()=>{
 const first=ready(),running=transitionTask(first,'start')!,blocked=transitionTask(running,'block')!,resumed=transitionTask(blocked,'resume')!;
 assert.equal(running.execution,'running');assert.equal(blocked.execution,'blocked');assert.equal(resumed.executionRevision,3);
 assert.equal(transitionTask(first,'resume'),null);assert.equal(transitionTask(blocked,'block'),null);
 const state=initialState();state.items.push(blocked);assert.equal(stateSchema.parse(JSON.parse(JSON.stringify(state))).items.at(-1)?.execution,'blocked');
 const done=completeTodo(state,first.id,'2026-10-28');const reopened=completeTodo(done,first.id,'2026-10-28').items.at(-1)!;
 assert.equal(reopened.execution,'ready');assert.ok(reopened.executionCycle);assert.equal(reopened.done,false);
});
test('only explicit committed changes generate events; no duration or inactivity inference',async()=>{
 const task=ready(),running=transitionTask(task,'start')!,blocked=transitionTask(running,'block')!;
 assert.deepEqual(await taskActionEvents(receipt(task,{...task,title:'Edited'})),[]);
 assert.deepEqual((await taskActionEvents(receipt(task,running))).map(e=>e.type),['task_started']);
 assert.deepEqual((await taskActionEvents(receipt(running,blocked))).map(e=>e.type),['task_paused']);
 assert.deepEqual((await taskActionEvents(receipt(blocked,transitionTask(blocked,'resume')!))).map(e=>e.type),['task_resumed']);
 assert.deepEqual((await taskActionEvents(receipt(running,{...running,done:true}))).map(e=>e.type),['task_completed']);
 const events=await taskActionEvents(receipt(undefined,task));assert.equal(events[0].observation?.scope,'action_only');assert.equal(events[0].context?.actualMinutes,undefined);assert.ok(!JSON.stringify(events).includes('SYNTHETIC task'));
});
test('encrypted action recording is idempotent, account scoped and restart persistent',async()=>{
 const {store,lease,storage,locks,vault}=await setup();const events=await taskActionEvents(receipt(undefined,ready()));
 assert.equal(value(await store.recordAction(events,lease))[0].status,'recorded');assert.equal(value(await store.recordAction(events,lease))[0].status,'duplicate');
 assert.equal((await store.recordAction(events,{...lease,userId:USER_B})).ok,false);
 assert.ok(!storage.getItem(store.key)!.includes('task_created'));vault.lock();assert.equal((await store.recordAction(events,lease)).ok,false);
 const reopened=await EncryptedVault.unlock(storage,locks,USER_A,'synthetic-only-password');const restored=new BehavioralEventStore(USER_A,reopened,()=>NOW);assert.equal(value(await restored.read()).events.length,1);
 assert.equal((await restored.recordAction([{...events[0],type:'task_started'}],lease)).ok,false);
});
test('action lease cannot survive revocation, re-consent, deletion or unavailable storage',async()=>{
 const {store,lease}=await setup();const events=await taskActionEvents(receipt(undefined,ready()));
 await store.revoke();await store.configure(ENABLED);assert.equal(value(await store.recordAction(events,lease))[0].status,'disabled');
 assert.equal(value(await store.read()).events.length,0);
 const unavailable=new BehavioralEventStore(USER_A,null,()=>NOW);assert.equal((await unavailable.recordAction(events,lease)).ok,false);
 await store.deleteAll();assert.equal((await store.recordAction(events,lease)).ok,false);
});
test('batch conflicts cannot leave partial lifecycle events behind',async()=>{
 const {store,lease}=await setup();const events=await taskActionEvents(receipt(undefined,{...ready(),done:true}));
 await store.recordAction([events[1]],lease);
 const changed=[events[0],{...events[1],context:{localHour:1}}];assert.equal((await store.recordAction(changed,lease)).ok,false);assert.equal(value(await store.read()).events.length,1);
});

test('acknowledged protocol-2 session writes are the boundary for encrypted learning observations',async()=>{
  const {createTaskStateAPI}=await import('../../lib/task-state-api');
  const {TaskAccountSession}=await import('../../lib/task-session');
  const {behavioralAccountId,behavioralIdentityResponse}=await import('../../lib/behavior/account');
  const {committedActionId}=await import('../../lib/behavior/lifecycle');
  const subject='SYNTHETIC-ack',userId=await behavioralAccountId(subject);
  const state=initialState();state.items=[ready()];
  let row={revision:0,data:JSON.stringify(state)},fail=true,lose=false;
  const api=createTaskStateAPI(async()=>subject,{initialize:async()=>{},read:async()=>row,compareAndSwap:async(_account,rev,data)=>{
    if(fail)throw Error('SYNTHETIC unavailable');
    if(rev!==row.revision)return false;
    row={revision:rev+1,data};return true;
  }});
  const session=new TaskAccountSession(async(path,init={})=>{
    if(path==='/api/behavior-identity')return behavioralIdentityResponse(subject);
    if(init.method!=='PUT')return api.GET();
    const response=await api.PUT(new Request('https://synthetic.invalid/api/state',init));
    if(lose&&response.ok)throw Error('SYNTHETIC lost ack');
    return response;
  });
  const storage=syntheticStorage(),vault=await EncryptedVault.unlock(storage.storage,storage.locks,userId,'synthetic-only-password');
  const store=new BehavioralEventStore(userId,vault,()=>NOW);await store.configure(ENABLED);
  const initial=value(await store.read()),ticket={userId,consentRevision:initial.consentRevision,dataEpoch:initial.dataEpoch};
  const snapshot=await session.read(0),active=transitionTask(snapshot.state.items[0],'start')!,lease=session.lease(userId,0)!;
  const save=async(before:typeof snapshot,after:typeof active)=>{
    const ack=await session.write('/api/state',{...before,state:{...before.state,items:[after]}},lease);
    assert.ok(session.live(lease));
    const actionId=await committedActionId(ack.accountId,ack.revision,after.id);
    const events=await taskActionEvents({actionId,userId,timestamp:iso(),before:before.state.items[0],after:ack.state.items[0]});
    return {ack,events,receipt:value(await store.recordAction(events,ticket))};
  };
  try{
    await assert.rejects(save(snapshot,active));assert.equal(value(await store.read()).events.length,0);
    fail=false;const result=await save(snapshot,active);
    assert.equal(result.receipt[0].status,'recorded');
    assert.equal(value(await store.recordAction(result.events,ticket))[0].status,'duplicate');
    await assert.rejects(save(snapshot,active));
    lose=true;await assert.rejects(save(result.ack,transitionTask(active,'block')!));
    const refreshed=await session.read(0);assert.equal(refreshed.state.items[0].execution,'blocked');
    assert.deepEqual(value(await store.read()).events.map(e=>e.type),['task_started']);
    // A committed change with a lost response is missing telemetry. A reread is not a confirmed pause receipt.
  }finally{session.dispose();vault.lock();}
});
