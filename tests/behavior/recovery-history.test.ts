import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BehavioralEventStore, type Result} from '../../lib/behavior/store';
import {EncryptedVault, vaultKey} from '../../lib/behavior/vault';
import {syntheticStorage} from '../../lib/behavior/storage';
import {preferencesSchema, snapshotSchema} from '../../lib/behavior/schema';
import {recoveryHistorySchema} from '../../lib/behavior/decision-schema';
import {type RecoveryLease} from '../../lib/behavior/recovery-history';
import {createRecoveryCandidate, recoveryPresentation} from '../../lib/recovery-policy';
import {saveRecoveryPoint} from '../../lib/task-recovery';
import {itemSchema, stateSchema, initialState} from '../../lib/life';
import {transitionTask} from '../../lib/behavior/lifecycle';
import {NOW, USER_A, USER_B, uuid, iso} from './fixtures';

// Disposable synthetic fixtures only. Password never used in a real browser/account.
const PASSWORD = 'synthetic-history-test-only';
const prose = {doneSummary:'SYNTHETIC PRIVATE progress',blockingReason:'SYNTHETIC PRIVATE blocker',nextPhysicalAction:'SYNTHETIC PRIVATE next action'};
const task = () => saveRecoveryPoint(itemSchema.parse({id:'synthetic-history-task',kind:'todo',title:'SYNTHETIC PRIVATE title',execution:'blocked',executionRevision:2,points:7}),prose,uuid(700),iso(-1000));
const context = (item=task(), userId=USER_A, accountEpoch=1) => ({task:item,userId,accountEpoch,requested:true});
const candidate = (n=701, input=context(), at=iso()) => createRecoveryCandidate(input,{decisionId:uuid(n),timestamp:at});
const take = <T>(r: Result<T>):T => {if(!r.ok)throw Error(r.code);return r.value;};
async function setup(userId=USER_A) {
  const p=syntheticStorage(); let now=NOW;
  const vault=await EncryptedVault.unlock(p.storage,p.locks,userId,PASSWORD);
  const store=new BehavioralEventStore(userId,vault,()=>now);
  take(await store.configure(preferencesSchema.parse({personalizationEnabled:true,recoveryHistoryEnabled:true})));
  const lease=async():Promise<RecoveryLease>=>{const s=take(await store.read());return {userId,consentRevision:s.consentRevision,recoveryHistoryEpoch:s.recoveryHistoryEpoch};};
  return {p,vault,store,lease,setNow:(value:number)=>{now=value;}};
}

test('003.4 explicit history consent defaults off; old snapshots migrate without enabling it; plaintext is refused',async()=>{
  assert.equal(preferencesSchema.parse({}).recoveryHistoryEnabled,false);
  const p=syntheticStorage(), plain=new BehavioralEventStore(USER_A,p.backend,()=>NOW);
  const old=take(await plain.read());
  const raw=JSON.parse(JSON.stringify(old)); delete raw.recoveryHistory;delete raw.recoveryHistoryEpoch;delete raw.preferences.recoveryHistoryEnabled;
  const migrated=snapshotSchema.parse(raw);assert.deepEqual(migrated.recoveryHistory,[]);assert.equal(migrated.preferences.recoveryHistoryEnabled,false);
  assert.equal((await plain.recordRecovery(candidate(),context(),{userId:USER_A,consentRevision:0,recoveryHistoryEpoch:0})).ok,false);
  const f=await setup();const s=take(await f.store.read());
  take(await f.store.configure({...s.preferences,recoveryHistoryEnabled:false}));
  assert.equal(take(await f.store.recordRecovery(candidate(),context(),await f.lease())),false);
  assert.ok(recoveryPresentation(candidate(),context(),NOW)?.suggestedAction);
});

test('003.4 encrypted history survives restart/export without checkpoint prose, title or plaintext audit storage',async()=>{
  const f=await setup();assert.equal(take(await f.store.recordRecovery(candidate(),context(),await f.lease())),true);
  const ciphertext=f.p.storage.getItem(vaultKey(USER_A))!;
  assert.ok(!ciphertext.includes('manual-recovery'));assert.ok(!ciphertext.includes('synthetic-history-task'));
  f.vault.lock();
  const reopened=await EncryptedVault.unlock(f.p.storage,f.p.locks,USER_A,PASSWORD);
  const s=take(await new BehavioralEventStore(USER_A,reopened,()=>NOW+1000).read());
  assert.equal(s.recoveryHistory.length,1);assert.equal(s.recoveryHistory[0].validation,'validated_at_capture');
  assert.equal(s.recoveryHistory[0].provenance.checkpoint?.id,uuid(700));
  for(const text of [...Object.values(prose),'SYNTHETIC PRIVATE title'])assert.ok(!JSON.stringify(s).includes(text));
  assert.equal(s.events.length,0,'history consent does not enable lifecycle collection');
});

test('003.4 dismiss/correct/accept are bounded choices; only successful explicit task saves change tasks',async()=>{
  const f=await setup(), lease=await f.lease(), item=task(), before=structuredClone(item);
  take(await f.store.recordRecovery(candidate(702),context(item),lease));
  assert.equal(take(await f.store.recoveryChoice(uuid(702),{choice:'corrected',timestamp:iso()},lease)),false);
  assert.equal(take(await f.store.recoveryChoice(uuid(702),{choice:'correction_requested',timestamp:iso()},lease)),true);
  assert.equal(take(await f.store.recoveryChoice(uuid(702),{choice:'corrected',timestamp:iso()},lease)),true);
  take(await f.store.recordRecovery(candidate(703),context(item),lease));
  assert.equal(take(await f.store.recoveryChoice(uuid(703),{choice:'dismissed',timestamp:iso()},lease)),true);
  assert.equal(take(await f.store.recoveryChoice(uuid(703),{choice:'accepted',timestamp:iso()},lease)),false);
  assert.deepEqual(item,before);assert.equal(transitionTask(item,'resume')?.done,false);assert.equal(transitionTask(item,'resume')?.points,7);
  const s=take(await f.store.read());assert.equal(s.events.length,0);assert.equal(s.recoveryHistory[0].userAction.choice,'corrected');
});

test('003.4 stale candidates and forged explanations/versions/extra prose never enter history',async()=>{
  const f=await setup(), lease=await f.lease(), trace=candidate();
  for(const bad of [{...trace,version:'unknown'},{...trace,explanation:{...trace.explanation,text:'invented'}},{...trace,notes:prose.doneSummary},{...trace,transfer:'attempted'}]) {
    assert.equal(take(await f.store.recordRecovery(bad,context(),lease)),false);
  }
  assert.equal(take(await f.store.recordRecovery(trace,context({...task(),executionRevision:3}),lease)),false);
  assert.equal(take(await f.store.recordRecovery(trace,context(),lease)),true);
  assert.equal(take(await f.store.recordRecovery(trace,context(),lease)),false);
  const record=take(await f.store.read()).recoveryHistory[0];
  assert.equal(recoveryHistorySchema.safeParse({...record,checkpointText:prose.nextPhysicalAction}).success,false);
  await f.vault.transaction(f.store.key,raw=>{const s=JSON.parse(raw!);s.recoveryHistory[0].version='obsolete';return {value:null,next:JSON.stringify(s)};});
  assert.equal(take(await f.store.read()).recoveryHistory.length,0,'invalid stored rule evidence is removed before inspection/export');
});

test('003.4 50 shared records and seven-day/shorter retention are enforced, including after restart',async()=>{
  const f=await setup();take(await f.store.configure(preferencesSchema.parse({collectionEnabled:true,personalizationEnabled:true,recoveryHistoryEnabled:true})));
  const lease=await f.lease();
  for(let i=0;i<55;i++){f.setNow(NOW+i);take(await f.store.recordRecovery(candidate(710+i,context(),iso(i)),context(),lease));}
  take(await f.store.decide());let s=take(await f.store.read());assert.equal(s.decisions.length+s.recoveryHistory.length,50);
  f.setNow(NOW+8*86400000);s=take(await f.store.read());assert.equal(s.recoveryHistory.length,0);assert.equal(s.decisions.length,0);
  f.setNow(NOW);take(await f.store.configure({...s.preferences,retentionDays:1}));take(await f.store.recordRecovery(candidate(),context(),await f.lease()));
  f.setNow(NOW+2*86400000);assert.equal(take(await f.store.read()).recoveryHistory.length,0);
});

test('003.4 clear and revoke defeat queued writes/overrides, with no consent laundering after re-enable',async()=>{
  const f=await setup(), lease=await f.lease();take(await f.store.recordRecovery(candidate(),context(),lease));
  take(await f.store.clearRecoveryHistory());
  assert.equal(take(await f.store.recordRecovery(candidate(780),context(),lease)),false);
  assert.equal(take(await f.store.recoveryChoice(uuid(701),{choice:'dismissed',timestamp:iso()},lease)),false);
  const renewed=await f.lease();take(await f.store.revoke());
  take(await f.store.configure(preferencesSchema.parse({personalizationEnabled:true,recoveryHistoryEnabled:true})));
  assert.equal(take(await f.store.recordRecovery(candidate(781),context(),renewed)),false);
  assert.equal(take(await f.store.read()).recoveryHistory.length,0);
});

test('003.4 deleting task/checkpoint purges matching history; locked deletion is reconciled on unlock',async()=>{
  const f=await setup(), lease=await f.lease();take(await f.store.recordRecovery(candidate(),context(),lease));
  take(await f.store.deleteTask(task().id));assert.equal(take(await f.store.read()).recoveryHistory.length,0);
  assert.equal(take(await f.store.recordRecovery(candidate(790),context(),lease)),false);
  take(await f.store.recordRecovery(candidate(791),context(),await f.lease()));
  take(await f.store.clearRecoveryHistory(task().id));assert.equal(take(await f.store.read()).recoveryHistory.length,0);
  take(await f.store.recordRecovery(candidate(792),context(),await f.lease()));f.vault.lock();
  const reopened=await EncryptedVault.unlock(f.p.storage,f.p.locks,USER_A,PASSWORD), store=new BehavioralEventStore(USER_A,reopened,()=>NOW);
  take(await store.reconcileRecovery([]));assert.equal(take(await store.read()).recoveryHistory.length,0);
});

test('003.4 locked/unavailable storage fails gracefully; retry creates no duplicate and preserves task input',async()=>{
  const f=await setup(), lease=await f.lease(), input=context(), before=structuredClone(input);
  const set=f.p.storage.setItem;f.p.storage.setItem=()=>{throw Error('synthetic quota');};
  assert.equal((await f.store.recordRecovery(candidate(),input,lease)).ok,false);assert.deepEqual(input,before);
  f.p.storage.setItem=set;assert.equal(take(await f.store.recordRecovery(candidate(),input,lease)),true);
  assert.equal(take(await f.store.recordRecovery(candidate(),input,lease)),false);
  const raw=f.p.storage.getItem(f.store.key);f.vault.lock();
  assert.equal((await f.store.recoveryChoice(uuid(701),{choice:'accepted',timestamp:iso()},lease)).ok,false);
  assert.equal(f.p.storage.getItem(f.store.key),raw);assert.ok(recoveryPresentation(candidate(),input,NOW));
});

test('003.4 save/correct/reload preserves task text while historical audit retains only old references',async()=>{
  const f=await setup(), state=initialState();state.items.push(task());const restored=stateSchema.parse(JSON.parse(JSON.stringify(state))).items.at(-1)!;
  assert.deepEqual(restored.recoveryCheckpoint,task().recoveryCheckpoint);
  take(await f.store.recordRecovery(candidate(),context(restored),await f.lease()));
  const corrected=saveRecoveryPoint(restored,{...prose,nextPhysicalAction:'SYNTHETIC corrected text'},uuid(799),iso(100));
  const reloaded=itemSchema.parse(JSON.parse(JSON.stringify(corrected)));
  assert.equal(reloaded.recoveryCheckpoint?.nextPhysicalAction,'SYNTHETIC corrected text');
  f.setNow(NOW+200);take(await f.store.reconcileRecovery([{taskId:reloaded.id,checkpointId:reloaded.recoveryCheckpoint!.id}]));
  assert.equal(take(await f.store.read()).recoveryHistory.length,1,'historical metadata is not presented as the edited current recommendation');
  assert.equal(recoveryPresentation(candidate(),context(reloaded),NOW+200),null);
});

test('003.4 A → B → A sessions reject delayed old operations and isolate encrypted history (simulated identity)',async()=>{
  const {BehavioralSession}=await import('../../lib/behavior/browser-session');
  const p=syntheticStorage(), oldWindow=Object.getOwnPropertyDescriptor(globalThis,'window'), oldLocks=Object.getOwnPropertyDescriptor(navigator,'locks'), oldFetch=globalThis.fetch;
  let account=USER_A;
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:p.storage,isSecureContext:true}});
  Object.defineProperty(navigator,'locks',{configurable:true,value:{request:(key:string,operation:()=>unknown)=>p.locks.run(key,operation)}});
  globalThis.fetch=async(input,init)=>{assert.equal(input,'/api/behavior-identity');assert.equal(init?.body,undefined);return Response.json({userId:account});};
  try {
    const a=await BehavioralSession.unlock(PASSWORD);take(await a.run(s=>s.configure(preferencesSchema.parse({personalizationEnabled:true,recoveryHistoryEnabled:true}))));
    const snap=take(await a.run(s=>s.read())), lease={userId:USER_A,consentRevision:snap.consentRevision,recoveryHistoryEpoch:snap.recoveryHistoryEpoch};
    const now=new Date().toISOString(), input=context(saveRecoveryPoint(task(),prose,uuid(700),iso(-1000)));
    take(await a.run(s=>s.recordRecovery(candidate(800,input,now),input,lease)));
    account=USER_B;await assert.rejects(a.run(s=>s.read()));const b=await BehavioralSession.unlock(PASSWORD);assert.equal(take(await b.run(s=>s.read())).recoveryHistory.length,0);
    account=USER_A;await assert.rejects(a.run(s=>s.recordRecovery(candidate(801),context(),lease)));
    const again=await BehavioralSession.unlock(PASSWORD);assert.equal(take(await again.run(s=>s.read())).recoveryHistory.length,1);
    await assert.rejects(again.run(async s=>{const result=await s.read();account=USER_B;return result;}));
  } finally {globalThis.fetch=oldFetch;if(oldWindow)Object.defineProperty(globalThis,'window',oldWindow);else Reflect.deleteProperty(globalThis,'window');if(oldLocks)Object.defineProperty(navigator,'locks',oldLocks);else Reflect.deleteProperty(navigator,'locks');}
});

test('003.4 no unauthorized transport; UI saves acceptance/correction only after ordinary write success',async()=>{
  const f=await setup(), oldFetch=globalThis.fetch;let transfers=0;
  globalThis.fetch=async()=>{transfers++;throw Error('forbidden');};
  try {take(await f.store.recordRecovery(candidate(),context(),await f.lease()));take(await f.store.read());assert.equal(transfers,0);}finally{globalThis.fetch=oldFetch;}
  const ui=readFileSync('components/task-recovery.tsx','utf8'), provider=readFileSync('components/behavior-provider.tsx','utf8');
  assert.ok(ui.includes('if (!await onResume(task))') && ui.includes('!await onSave(base, updated)'));
  assert.ok(ui.indexOf('if (!await onResume(task))')<ui.indexOf("behavior.recoveryChoice(ticket(), 'accepted')"));
  assert.ok(ui.indexOf('!await onSave(base, updated)')<ui.indexOf("behavior.recoveryChoice(ticket(), 'corrected')"));
  assert.ok(provider.includes('generation.current !== ticket.generation'));
  assert.ok(provider.includes('store.reconcileRecovery(inventory.sources,inventory)'));
  assert.ok(provider.indexOf('store.reconcileRecovery(inventory.sources,inventory)')<provider.indexOf('setSnapshot(state)'));
});

test('003.4 concurrent histories serialize; clearing and locking win over queued writes',async()=>{
  const f=await setup(), lease=await f.lease();
  const results=await Promise.all([f.store.recordRecovery(candidate(810),context(),lease),f.store.recordRecovery(candidate(811),context(),lease),f.store.recordRecovery(candidate(810),context(),lease)]);
  assert.equal(results.filter(r=>take(r)).length,2);assert.equal(take(await f.store.read()).recoveryHistory.length,2);
  let release!:()=>void, entered!:()=>void;
  const ready=new Promise<void>(resolve=>{entered=resolve;});
  const held=f.p.locks.run(f.store.key,()=>new Promise<void>(resolve=>{release=resolve;entered();}));
  await ready;
  const clear=f.store.clearRecoveryHistory(), pending=f.store.recordRecovery(candidate(812),context(),lease);
  release();await held;take(await clear);assert.equal(take(await pending),false);
  const fresh=await f.lease();
  const readyAgain=new Promise<void>(resolve=>{entered=resolve;});
  const heldAgain=f.p.locks.run(f.store.key,()=>new Promise<void>(resolve=>{release=resolve;entered();}));
  await readyAgain;
  const lockedWrite=f.store.recordRecovery(candidate(813),context(),fresh);f.vault.lock();release();await heldAgain;
  assert.equal((await lockedWrite).ok,false);
});
