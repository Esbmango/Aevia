import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const require = createRequire(import.meta.url);
const base = process.env.AETIVA_COMPAT_MODULES;
assert.ok(base,'Run npm run test:release to compile the actual historical sources first');
const load = (version,file) => require(path.join(base,version,'lib',file+'.js'));
const old = load('v14','life'), current = load('current','life');
const oldSchema = load('v14','behavior/schema'), schema = load('current','behavior/schema');
const {BehavioralEventStore: OldStore} = load('v14','behavior/store');
const {BehavioralEventStore: Store} = load('current','behavior/store');
const {EncryptedVault: OldVault} = load('v14','behavior/vault');
const {EncryptedVault: Vault,vaultKey} = load('current','behavior/vault');
const {syntheticStorage} = load('current','behavior/storage');
const {createTaskStateAPI} = load('current','task-state-api');
const {behavioralAccountId} = load('current','behavior/account');
const {saveRecoveryPoint} = load('current','task-recovery');
const {createRecoveryCandidate} = load('current','recovery-policy');

// Disposable SYNTHETIC data only. Never read a browser store or remote DB.
const subject='SYNTHETIC-release-account', user='u_'+'c'.repeat(64);
const now=Date.parse('2026-11-02T12:00:00.000Z'), iso=new Date(now).toISOString();
const password='SYNTHETIC-release-test-only';
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const take=result=>{assert.equal(result.ok,true,JSON.stringify(result));return result.value;};
function task() {
  return saveRecoveryPoint(current.itemSchema.parse({id:'SYNTHETIC-task',kind:'todo',title:'SYNTHETIC title',execution:'blocked',points:9}),
    {doneSummary:'SYNTHETIC progress',blockingReason:'SYNTHETIC blocker',nextPhysicalAction:'SYNTHETIC next'},uuid(1),iso);
}
function state() {
  const value=current.initialState();value.items=[task()];
  value.days={'2026-11-02':{missions:[],claims:{'SYNTHETIC-claim':{level:2,points:4}}}};
  return value;
}
function repository(initial=state()) {
  let row={data:JSON.stringify(initial),revision:0};
  return {initialize:async()=>{},read:async id=>id===subject?structuredClone(row):null,
    compareAndSwap:async(id,revision,data)=>{if(id!==subject||revision!==row.revision)return false;row={data,revision:revision+1};return true;},
    raw:()=>structuredClone(row)};
}
const request=body=>new Request('https://synthetic.invalid/api/state',{method:'PUT',body:JSON.stringify(body)});

test('release: actual v14 task state upgrades without changing tasks, claims or settings',()=>{
  const legacy=old.stateSchema.parse(state()), upgraded=current.stateSchema.parse(legacy);
  assert.equal(upgraded.items[0].recoveryCheckpoint,null);
  assert.deepEqual(old.stateSchema.parse(upgraded),legacy);
  assert.deepEqual(upgraded.days,legacy.days);assert.deepEqual(upgraded.settings,legacy.settings);
});

test('release: raw v14 serializer demonstrably strips v15 recovery data (unsafe downgrade)',()=>{
  const modern=state(), result=old.stateSchema.parse(modern);
  assert.ok(modern.items[0].recoveryCheckpoint);
  assert.equal(Object.hasOwn(result.items[0],'recoveryCheckpoint'),false);
  assert.equal(current.stateSchema.parse(JSON.parse(JSON.stringify(result))).items[0].recoveryCheckpoint,null);
});

test('release: actual legacy serialization is rejected by v15 without a persistence write',async()=>{
  const repo=repository(), api=createTaskStateAPI(async()=>subject,repo), before=repo.raw();
  const body={state:old.stateSchema.parse(state()),revision:0,accountId:await behavioralAccountId(subject)};
  const response=await api.PUT(request(body));
  assert.equal(response.status,409);assert.equal((await response.json()).code,'client_upgrade_required');
  assert.equal((await api.PUT(request({...body,taskWriteVersion:2}))).status,400);
  assert.deepEqual(repo.raw(),before);
});

test('release: explicit deletion is durable; legacy and stale current clients cannot resurrect it',async()=>{
  const repo=repository(), api=createTaskStateAPI(async()=>subject,repo), saved=await (await api.GET()).json();
  const deletion=structuredClone(saved);deletion.state.items[0].recoveryCheckpoint=null;
  assert.equal((await api.PUT(request(deletion))).status,200);
  assert.equal((await api.PUT(request(saved))).status,409);
  assert.equal((await api.PUT(request({state:old.stateSchema.parse(saved.state),revision:1,accountId:saved.accountId}))).status,409);
  const restored=await (await api.GET()).json();
  assert.equal(restored.state.items[0].recoveryCheckpoint,null);
  assert.equal(restored.state.items[0].done,false);assert.deepEqual(restored.state.days,saved.state.days);
});

test('release: encrypted v14 events, consent and decision history survive forward upgrade',async()=>{
  const p=syntheticStorage(), vault=await OldVault.unlock(p.storage,p.locks,user,password), store=new OldStore(user,vault,()=>now);
  take(await store.configure(oldSchema.preferencesSchema.parse({collectionEnabled:true,personalizationEnabled:true,interventionsEnabled:true})));
  take(await store.record({eventId:uuid(2),type:'task_created',timestamp:iso,source:'synthetic',taskId:'SYNTHETIC-task',context:{}}));
  take(await store.decide());const before=take(await store.read());vault.lock();
  const modern=await Vault.unlock(p.storage,p.locks,user,password), after=take(await new Store(user,modern,()=>now).read());
  assert.deepEqual(after.events,before.events);assert.deepEqual(after.decisions,before.decisions);
  assert.deepEqual(oldSchema.preferencesSchema.parse(Object.fromEntries(Object.entries(after.preferences).filter(([k])=>k!=='recoveryHistoryEnabled'))),before.preferences);
  assert.equal(after.consentRevision,before.consentRevision);assert.equal(after.dataEpoch,before.dataEpoch);
  assert.equal(after.preferences.recoveryHistoryEnabled,false);assert.deepEqual(after.recoveryHistory,[]);
  assert.equal(after.preferences.trainingEnabled,false);assert.equal(after.preferences.externalTransferEnabled,false);
});

test('release: actual v14 vault reader fails closed; returning to v15 restores history without clearing data',async()=>{
  const p=syntheticStorage(), vault=await Vault.unlock(p.storage,p.locks,user,password), store=new Store(user,vault,()=>now);
  take(await store.configure(schema.preferencesSchema.parse({personalizationEnabled:true,recoveryHistoryEnabled:true})));
  const snapshot=take(await store.read()), input={task:task(),userId:user,accountEpoch:1,requested:true};
  const trace=createRecoveryCandidate(input,{decisionId:uuid(3),timestamp:iso});
  const lease={userId:user,consentRevision:snapshot.consentRevision,recoveryHistoryEpoch:snapshot.recoveryHistoryEpoch};
  assert.equal(take(await store.recordRecovery(trace,input,lease)),true);
  assert.equal(take(await store.recoveryChoice(uuid(3),{choice:'dismissed',timestamp:iso},lease)),true);
  const before=take(await store.read());vault.lock();const ciphertext=p.storage.getItem(vaultKey(user));
  const oldVault=await OldVault.unlock(p.storage,p.locks,user,password), oldStore=new OldStore(user,oldVault,()=>now);
  assert.deepEqual(await oldStore.read(),{ok:false,code:'corrupt_or_unsupported'});
  assert.deepEqual(await oldStore.configure(oldSchema.preferencesSchema.parse({})),{ok:false,code:'corrupt_or_unsupported'});
  assert.equal(p.storage.getItem(vaultKey(user)),ciphertext,'unsupported reads/configuration must not replace ciphertext');oldVault.lock();
  const reopened=await Vault.unlock(p.storage,p.locks,user,password), after=take(await new Store(user,reopened,()=>now).read());
  assert.deepEqual(after,before);assert.equal(after.recoveryHistory[0].userAction.choice,'dismissed');
});

test('release: old and new decoders reject unknown future vault fields without rewriting ciphertext',async()=>{
  const p=syntheticStorage(), vault=await Vault.unlock(p.storage,p.locks,user,password), store=new Store(user,vault,()=>now);
  take(await store.read());
  await vault.transaction(store.key,raw=>({value:null,next:JSON.stringify({...JSON.parse(raw),futureFormat:2})}));
  const ciphertext=p.storage.getItem(vaultKey(user));
  assert.deepEqual(await store.read(),{ok:false,code:'corrupt_or_unsupported'});
  assert.deepEqual(await new OldStore(user,vault,()=>now).read(),{ok:false,code:'corrupt_or_unsupported'});
  assert.equal(p.storage.getItem(vaultKey(user)),ciphertext);
});

test('release: default-disabled consent stays disabled across v14 → v15 and no transfer is attempted',async()=>{
  const original=globalThis.fetch;globalThis.fetch=()=>{assert.fail('No network is authorized in compatibility tests');};
  try {
    const p=syntheticStorage(), vault=await OldVault.unlock(p.storage,p.locks,user,password);
    take(await new OldStore(user,vault,()=>now).read());vault.lock();
    const currentVault=await Vault.unlock(p.storage,p.locks,user,password), store=new Store(user,currentVault,()=>now);
    const snapshot=take(await store.read());
    for(const [key,value] of Object.entries(snapshot.preferences))if(key.endsWith('Enabled'))assert.equal(value,false);
    const result=take(await store.record({eventId:uuid(4),type:'task_created',timestamp:iso,source:'synthetic',taskId:'SYNTHETIC-task',context:{}}));
    assert.equal(result.status,'disabled');assert.equal(take(await store.read()).events.length,0);
  } finally {globalThis.fetch=original;}
});
test('protocol-2 pause/resume observations survive a v15 Vault reader and an explicitly reopened current Vault',async()=>{
  const p=syntheticStorage(),vault=await Vault.unlock(p.storage,p.locks,user,password);
  const store=new Store(user,vault,()=>now);
  take(await store.configure(schema.preferencesSchema.parse({collectionEnabled:true})));
  const s=take(await store.read()),lease={userId:user,consentRevision:s.consentRevision,dataEpoch:s.dataEpoch};
  for(const [i,type] of ['task_paused','task_resumed'].entries()){
    const event={type,eventId:uuid(30+i),timestamp:iso,source:'user_action',taskId:'SYNTHETIC-loop',context:{},
      observation:{cycleId:'SYNTHETIC-cycle',scope:'action_only',taskRevision:5+i,actionId:uuid(50+i)}};
    assert.equal(take(await store.recordAction([event],lease))[0].status,'recorded');
  }
  vault.lock();const encrypted=p.storage.getItem(vaultKey(user));
  const v15=load('v15','behavior/vault'),v15Store=load('v15','behavior/store').BehavioralEventStore;
  const prior=await v15.EncryptedVault.unlock(p.storage,p.locks,user,password);
  assert.deepEqual(await new v15Store(user,prior,()=>now).read(),{ok:false,code:'corrupt_or_unsupported'});
  assert.equal(p.storage.getItem(vaultKey(user)),encrypted);prior.lock();
  const reopened=await Vault.unlock(p.storage,p.locks,user,password);
  assert.deepEqual(take(await new Store(user,reopened,()=>now).read()).events.map(e=>e.type),['task_paused','task_resumed']);
});
test('FINAL-001 reads actual pre-final Vault; pre-final reader refuses enriched choices without damaging ciphertext',async()=>{
  const earlier=load('pre-final','behavior/store').BehavioralEventStore, prior=load('pre-final','behavior/vault').EncryptedVault;
  const p=syntheticStorage(),oldVault=await prior.unlock(p.storage,p.locks,user,password),oldStore=new earlier(user,oldVault,()=>now);
  const preferences=schema.preferencesSchema.parse({collectionEnabled:true,personalizationEnabled:true,interventionsEnabled:true});
  take(await oldStore.configure(preferences));take(await oldStore.record({eventId:uuid(90),timestamp:iso,type:'task_created',taskId:'synthetic',source:'synthetic',context:{}}));
  oldVault.lock();
  const v=await Vault.unlock(p.storage,p.locks,user,password),st=new Store(user,v,()=>now),s=take(await st.read());
  assert.equal(s.events[0].eventId,uuid(90));assert.equal(s.events[0].lineage,undefined);
  const choice={decisionId:uuid(91),userId:user,taskId:'synthetic',cycleId:'cycle',taskRevision:0,policyVersion:'local-decomposition-v2.4',
    offer:{area:'granularity',offered:'balanced',candidates:['micro','balanced','coarse'],decidedAt:iso}};
  assert.equal(take(await st.observeChoice(choice,{userId:user,dataEpoch:s.dataEpoch,consentRevision:s.consentRevision},iso)),true);
  v.lock();const bytes=p.storage.getItem(vaultKey(user)),v0=await prior.unlock(p.storage,p.locks,user,password);
  const rollback=new earlier(user,v0,()=>now);
  for(const result of [await rollback.read(),await rollback.configure(preferences)])assert.deepEqual(result,{ok:false,code:'corrupt_or_unsupported'});
  assert.equal(p.storage.getItem(vaultKey(user)),bytes);v0.lock();
  const forward=new Store(user,await Vault.unlock(p.storage,p.locks,user,password),()=>now);
  assert.deepEqual(take(await forward.read()).events.find(e=>e.offer)?.offer,choice.offer);
});
