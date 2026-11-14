import test from 'node:test';
import assert from 'node:assert/strict';
import {itemSchema} from '../../lib/life';
import {makeRestartHint,validateRestartHint,RestartNavigationStore,RESTART_KEY,RESTART_TTL,type RestartContext,type RestartStorage} from '../../lib/restart-navigation';
import {USER_A,USER_B} from './fixtures';
const now=Date.parse('2026-11-13T12:00:00Z');
const task=()=>itemSchema.parse({id:'SYNTHETIC-restart',kind:'todo',title:'SYNTHETIC private title',notes:'SYNTHETIC private notes',execution:'running',executionRevision:8,subtasks:[{title:'SYNTHETIC same',done:true},{title:'SYNTHETIC same',done:false},{title:'SYNTHETIC last',done:false}]});
function setup(){
  const rows=new Map<string,string>();let context:RestartContext={ready:true,loaded:true,accountId:USER_A,accountEpoch:1,items:[task()]};let clock=now;
  const storage:RestartStorage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>{rows.set(k,v);},removeItem:k=>{rows.delete(k);}};
  return {rows,storage,store:new RestartNavigationStore(()=>storage,()=>context,()=>clock),setContext:(value:RestartContext)=>{context=value;},context:()=>context,setClock:(value:number)=>{clock=value;}};
}
test('Sprint03 hints contain only bounded references/hashes and restore the selected duplicate-title position',async()=>{
  const s=setup(),original=structuredClone(s.context().items[0]);assert.equal(await s.store.record(original,2),'saved');
  const raw=s.rows.get(RESTART_KEY)!;assert.ok(!raw.includes('SYNTHETIC private'));assert.ok(!raw.includes('SYNTHETIC same'));assert.equal(s.rows.size,1);assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),['version','accountId','taskId','cycleId','executionRevision','stepIndex','taskDigest','stepsDigest','savedAt'].sort());
  const result=await s.store.read();assert.equal(result.status,'valid');if(result.status==='valid')assert.equal(result.hint.stepIndex,2);
  assert.deepEqual(s.context().items[0],original);
});
test('Sprint03 no storage access/default writes before identity and server task hydration',async()=>{
  let touches=0;const store=new RestartNavigationStore(()=>{touches++;throw Error('SYNTHETIC forbidden');},()=>({ready:false,loaded:false,accountId:USER_A,accountEpoch:1,items:[task()]}));
  assert.equal((await store.read()).status,'none');assert.equal(await store.record(task(),1),'ignored');assert.equal(touches,0);
  const s=setup();s.setContext({...s.context(),loaded:false});assert.equal(await s.store.record(task(),1),'ignored');assert.equal(s.rows.size,0);
});
test('Sprint03 wrong account, cycles, revisions, ordering, completion, deletion and complete snapshot changes invalidate hints',async()=>{
  const source=task(),hint=await makeRestartHint(USER_A,source,1,now);
  for(const other of [{...source,executionCycle:'SYNTHETIC-new'},{...source,executionRevision:9},{...source,notes:'SYNTHETIC changed'},
    {...source,subtasks:[source.subtasks[1],source.subtasks[0],source.subtasks[2]]},{...source,subtasks:source.subtasks.map(s=>({...s,done:true}))},{...source,done:true}]){
    assert.equal(await validateRestartHint(hint,USER_A,[other],now),null);
  }
  assert.equal(await validateRestartHint(hint,USER_B,[source],now),null);assert.equal(await validateRestartHint(hint,USER_A,[],now),null);
});
test('Sprint03 expiration, future timestamps, malformed records and unknown schema fail closed with optional deletion',async()=>{
  const s=setup();await s.store.record(task(),1);s.setClock(now+RESTART_TTL);assert.equal((await s.store.read()).status,'none');assert.equal(s.rows.size,0);
  const hint=await makeRestartHint(USER_A,task(),1,now);assert.equal(await validateRestartHint(hint,USER_A,[task()],now-1),null);
  assert.equal(await validateRestartHint({...hint,version:2},USER_A,[task()],now),null);
  for(const raw of ['{bad',JSON.stringify({...hint,unexpected:'SYNTHETIC'})]){s.rows.set(RESTART_KEY,raw);assert.notEqual((await s.store.read()).status,'valid');assert.equal(s.rows.size,0);}
});
test('Sprint03 locked/unavailable storage and asynchronous account/epoch changes cannot affect tasks or write stale hints',async()=>{
  const context={ready:true,loaded:true,accountId:USER_A,accountEpoch:1,items:[task()]};
  const store=new RestartNavigationStore(()=>{throw Error('SYNTHETIC blocked');},()=>context);
  assert.equal(await store.record(task(),1),'unavailable');assert.equal((await store.read()).status,'unavailable');
  const s=setup(),pending=s.store.record(task(),1);s.setContext({...s.context(),accountId:USER_B,accountEpoch:2});assert.equal(await pending,'ignored');assert.equal(s.rows.size,0);
  s.setContext({...s.context(),accountId:USER_A,accountEpoch:3});assert.equal(await s.store.record(task(),1),'saved');
  const read=s.store.read();s.setContext({...s.context(),accountEpoch:4});assert.notEqual((await read).status,'valid');
});
test('Sprint03 concurrent hint replacement/dismissal does not remove another tab selection; fresh store restores after restart',async()=>{
  const s=setup();await s.store.record(task(),1);const prior=(await s.store.read());assert.equal(prior.status,'valid');
  const newer=await makeRestartHint(USER_A,task(),2,now+1),pending=s.store.record(task(),2);s.rows.set(RESTART_KEY,JSON.stringify(newer));assert.equal(await pending,'ignored');
  if(prior.status==='valid')s.store.dismiss(prior.hint);assert.equal(s.rows.get(RESTART_KEY),JSON.stringify(newer));
  s.setClock(now+2);const restarted=new RestartNavigationStore(()=>s.storage,s.context,()=>now+2);const result=await restarted.read();assert.equal(result.status,'valid');
  if(result.status==='valid')restarted.dismiss(result.hint);assert.equal(s.rows.size,0);
});

test('Sprint03 validated UI result is bound to the exact in-memory source, not a later action at the same index',async()=>{
  const s=setup();await s.store.record(task(),1);const result=await s.store.read();assert.equal(result.status,'valid');
  if(result.status==='valid')assert.deepEqual((result as unknown as {source:unknown}).source,task());
});
test('Sprint03 withdrawing/replacing a hint revokes an in-flight selection even if server task is unchanged',async()=>{
  const s=setup();await s.store.record(task(),1);const result=await s.store.read();if(result.status!=='valid')return assert.fail();
  const lease=s.store.lease(result.hint);assert.ok(lease);if(!lease)return;
  s.store.invalidateSelection();assert.equal(s.store.leaseCurrent(lease),false);
  s.rows.delete(RESTART_KEY);assert.equal(s.store.leaseCurrent(lease),false);
  s.rows.set(RESTART_KEY,JSON.stringify(await makeRestartHint(USER_A,task(),2,now)));
  assert.equal(s.store.leaseCurrent(lease),false);
});

test('Sprint03 asynchronous navigation persistence is not saved until validation finishes',async()=>{
  const s=setup(),pending=s.store.record(task(),1);assert.equal(s.rows.size,0);
  assert.equal(await pending,'saved');assert.equal(s.rows.size,1);
});
