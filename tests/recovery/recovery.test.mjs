import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {LocalDatabase} from './sqlite.mjs';
import {fixture,backup,RecoveryRepository,RecoveryService,taskState,request,apiBody,behavioralAccountId,recoveryStatus,A,B,SITE,SOURCE,TARGET,PASS} from './fixtures.mjs';
const clone=structuredClone;
async function setup(t){const f=await fixture();t.after(()=>f.cleanup());return f;}
async function prepared(f){const b=await f.exporter.export(true),p=await f.restorer.preview(b);return {b,p};}
const confirm=(f,b,p)=>f.restorer.restore(b,p.intent,p.signature,true);
async function owner(){return {site:SITE,account:await behavioralAccountId(A)};}

test('export requires explicit consent, trusted identity and existing permission; never initializes missing rows',async t=>{
  const f=await setup(t),before=await f.source.read(A);
  await assert.rejects(f.exporter.export(false),/export_consent_required/);
  f.state.subject=null;await assert.rejects(f.exporter.export(true),/auth_required/);
  f.state.subject='SYNTHETIC-uninvited';await assert.rejects(f.exporter.export(true),/account_not_allowed/);
  assert.deepEqual(await f.source.read(A),before);
  f.state.subject=A;f.sourceDB.sql.prepare('DELETE FROM life_states WHERE user_id=?').run(A);
  await assert.rejects(f.exporter.export(true),/state_missing/);assert.equal(await f.source.read(A),null);
});

test('encrypted backup survives file round-trip; wrong passphrase and ciphertext tampering fail',async t=>{
  const f=await setup(t),b=await f.exporter.export(true),text=await backup.sealBackup(b,PASS);
  const file=path.join(f.directory,'SYNTHETIC.taskbackup');writeFileSync(file,text,{mode:0o600});
  assert.ok(!text.includes('SYNTHETIC progress'));assert.ok(!text.includes('SYNTHETIC-task'));
  assert.deepEqual(await backup.openBackup(readFileSync(file,'utf8'),PASS,await owner(),f.state.time),b);
  await assert.rejects(backup.openBackup(text,'SYNTHETIC-wrong-passphrase',await owner(),f.state.time),/cannot_decrypt_backup/);
  const corrupt=JSON.parse(text);corrupt.ciphertext=(corrupt.ciphertext.startsWith('00')?'ff':'00')+corrupt.ciphertext.slice(2);
  await assert.rejects(backup.openBackup(JSON.stringify(corrupt),PASS,await owner(),f.state.time),/cannot_decrypt_backup/);
});

test('strict version, checksum, future time and unknown-field checks reject without silently stripping data',async t=>{
  const f=await setup(t),b=await f.exporter.export(true),o=await owner();
  const corrupt=clone(b);corrupt.payload.state.items[0].title='SYNTHETIC altered';
  await assert.rejects(backup.validateBackup(corrupt,o,f.state.time),/integrity_failed/);
  const version=clone(b);version.payload.version=2;await assert.rejects(backup.validateBackup(version,o,f.state.time));
  const future=clone(b);future.payload.createdAt=new Date(f.state.time+1).toISOString();await assert.rejects(backup.validateBackup(future,o,f.state.time),/future_backup/);
  for(const altered of [s=>{s.futureField='SYNTHETIC';},s=>{delete s.items[0].recoveryCheckpoint;},s=>{s.items[0].recoveryCheckpoint.taskId='SYNTHETIC-other';},s=>{s.items.push(clone(s.items[0]));}]) {
    const x=clone(b);altered(x.payload.state);x.sha256=await backup.hash(x.payload);
    await assert.rejects(backup.validateBackup(x,o,f.state.time));
  }
  const rows=f.targetDB.sql.prepare('SELECT count(*) AS n FROM restore_receipts').get();assert.equal(rows.n,0);
});

test('preview is read-only and displays deletions, completion changes, rewards and full before/after',async t=>{
  const f=await setup(t),row=await f.target.read(A),s=JSON.parse(row.data);
  s.items.push({...clone(s.items[1]),id:'SYNTHETIC-target-only'});s.items[1].done=false;s.days={};
  await f.target.lease(A,row.generation).compareAndSwap(A,row.revision,JSON.stringify(s));
  const before=await f.target.read(A),{b,p}=await prepared(f);
  assert.deepEqual(await f.target.read(A),before);assert.ok(p.diff.sections.includes('days'));
  assert.equal(p.diff.items.find(x=>x.id==='SYNTHETIC-target-only').change,'removed');
  assert.equal(p.diff.items.find(x=>x.id==='SYNTHETIC-done').doneBefore,false);
  assert.deepEqual(p.before,s);assert.deepEqual(p.after.days,b.payload.state.days);
  await assert.rejects(f.restorer.restore(b,p.intent,p.signature,false),/restore_confirmation_required/);
  assert.deepEqual(await f.target.read(A),before);
});

test('full SYNTHETIC recovery preserves content, completion, checkpoints, rewards; fences revisions without awarding points',async t=>{
  const f=await setup(t),sourceBefore=await f.source.read(A),bBefore=await f.target.read(B),{b,p}=await prepared(f);
  const result=await confirm(f,b,p),row=await f.target.read(A),s=JSON.parse(row.data);
  assert.equal(result.revision,1);assert.notEqual(row.generation,p.intent.target.generation);
  assert.deepEqual(s,p.after);assert.deepEqual(s.days,b.payload.state.days);
  for(let i=0;i<s.items.length;i++){
    assert.deepEqual({...s.items[i],executionRevision:b.payload.state.items[i].executionRevision},b.payload.state.items[i]);
    assert.ok(s.items[i].executionRevision>b.payload.state.items[i].executionRevision);
  }
  assert.equal(recoveryStatus(s.items[0]),'stale');assert.equal(s.items[0].execution,'blocked');
  assert.deepEqual(await f.source.read(A),sourceBefore);assert.deepEqual(await f.target.read(B),bBefore);
  assert.equal(f.targetDB.sql.prepare('SELECT count(*) AS n FROM recovery_guards').get().n,2);
});

test('owner, site and destination binding reject cross-account/cross-resource restore and forged approvals',async t=>{
  const f=await setup(t),{b,p}=await prepared(f),before=await f.target.read(A);
  f.state.subject=B;await assert.rejects(f.restorer.preview(b),/backup_owner_mismatch/);
  await assert.rejects(confirm(f,b,p),/preview_target_mismatch/);f.state.subject=A;
  await assert.rejects(f.exporter.restore(b,p.intent,p.signature,true),/preview_target_mismatch/);
  const forged=clone(p.intent);forged.target.database=SOURCE;
  await assert.rejects(f.restorer.restore(b,forged,p.signature,true),/invalid_preview/);
  const crossSite=clone(b);crossSite.payload.source.site='SYNTHETIC-other-site';crossSite.sha256=await backup.hash(crossSite.payload);
  await assert.rejects(f.restorer.preview(crossSite),/backup_owner_mismatch/);
  assert.deepEqual(await f.target.read(A),before);
});

test('expired previews, changed backup and unsigned user-edited previews cannot authorize a write',async t=>{
  const f=await setup(t),{b,p}=await prepared(f),before=await f.target.read(A);
  const edited=clone(p.intent);edited.afterHash='0'.repeat(64);
  await assert.rejects(f.restorer.restore(b,edited,p.signature,true),/invalid_preview/);
  const newer=await f.exporter.export(true);await assert.rejects(confirm(f,newer,p),/preview_backup_changed/);
  f.state.time+=300_000;await assert.rejects(confirm(f,b,p),/preview_expired/);
  assert.deepEqual(await f.target.read(A),before);
});

test('account changes while exporting or previewing suppress A results; pending restores cannot write B',async t=>{
  const f=await setup(t),{b,p}=await prepared(f),before=await f.target.read(A),bBefore=await f.target.read(B);
  const original=f.target.read.bind(f.target);
  f.target.read=async subject=>{const r=await original(subject);f.state.subject=B;return r;};
  await assert.rejects(confirm(f,b,p),/account_changed/);
  assert.deepEqual(await original(A),before);assert.deepEqual(await original(B),bBefore);
  f.state.subject=A;await assert.rejects(f.restorer.preview(b),/account_changed/);
  const sourceRead=f.source.read.bind(f.source);f.source.read=async subject=>{const r=await sourceRead(subject);f.state.subject=B;return r;};
  f.state.subject=A;await assert.rejects(f.exporter.export(true),/account_changed/);
});

test('actual v15 state API rejects legacy writes and cross-account bodies; recovery wrapper rejects missing/stale generation',async t=>{
  const f=await setup(t),r=await f.target.read(A),api=await f.target.stateAPI(f.identity,r.generation),body=await apiBody(f.target);
  const legacy=clone(body);delete legacy.taskWriteVersion;delete legacy.state.items[0].recoveryCheckpoint;
  assert.equal((await api.PUT(request(legacy))).status,409);
  assert.equal((await api.PUT(request({...legacy,taskWriteVersion:1}))).status,400);
  assert.equal((await api.PUT(request(await apiBody(f.target,B)))).status,409);
  await assert.rejects(f.target.stateAPI(f.identity,undefined),/recovery_generation_required/);
  assert.deepEqual(await f.target.read(A),r);
  const {b,p}=await prepared(f);await confirm(f,b,p);
  await assert.rejects(f.target.stateAPI(f.identity,r.generation),/recovery_generation_required/);
  assert.equal((await api.PUT(request(body))).status,409);
});

test('a concurrent task write invalidates restore preview without losing the new edit',async t=>{
  const f=await setup(t),{b,p}=await prepared(f),row=await f.target.read(A),api=await f.target.stateAPI(f.identity,row.generation),body=await apiBody(f.target);
  body.state.items[0].notes='SYNTHETIC concurrent edit';assert.equal((await api.PUT(request(body))).status,200);
  await assert.rejects(confirm(f,b,p),/restore_conflict/);
  assert.equal(JSON.parse((await f.target.read(A)).data).items[0].notes,'SYNTHETIC concurrent edit');
  assert.equal(f.targetDB.sql.prepare('SELECT count(*) AS n FROM restore_receipts').get().n,0);
});

test('concurrent restorations and repeated backup restoration have one transaction winner',async t=>{
  const f=await setup(t),{b,p}=await prepared(f),p2=await f.restorer.preview(b);
  const results=await Promise.allSettled([confirm(f,b,p),confirm(f,b,p2)]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await f.target.read(A)).revision,1);
  await assert.rejects(confirm(f,b,p),/backup_already_restored/);
  await assert.rejects(f.restorer.preview(b),/backup_already_restored/);
});

test('restore SQL rechecks revision after service preflight, preventing a late writer race',async t=>{
  const f=await setup(t),{b,p}=await prepared(f),original=f.target.restore.bind(f.target);
  f.target.restore=async(...args)=>{
    const row=await f.target.read(A),data=JSON.parse(row.data);data.items[0].notes='SYNTHETIC late writer';
    assert.equal(await f.target.lease(A,row.generation).compareAndSwap(A,row.revision,JSON.stringify(data)),true);
    return original(...args);
  };
  await assert.rejects(confirm(f,b,p),/restore_conflict/);
  assert.equal(JSON.parse((await f.target.read(A)).data).items[0].notes,'SYNTHETIC late writer');
  assert.equal(f.targetDB.sql.prepare('SELECT count(*) AS n FROM restore_receipts').get().n,0);
});

test('old writer generation cannot overwrite after logical restore, even if numeric revision collides (ABA simulation)',async t=>{
  const f=await setup(t),before=await f.target.read(A),lease=f.target.lease(A,before.generation),{b,p}=await prepared(f);
  await confirm(f,b,p);
  // Fault injection ONLY in the disposable database, to demonstrate why revision alone is insufficient.
  f.targetDB.sql.prepare('UPDATE life_states SET revision=? WHERE user_id=?').run(before.revision,A);
  assert.equal(await lease.compareAndSwap(A,before.revision,before.data),false);
  assert.equal(await lease.compareAndSwap(B,before.revision,before.data),false);
  assert.equal((await f.target.read(A)).generation,p.intent.afterGeneration);
});

test('SQL failures roll back receipt/state/generation together; verified input survives and retry succeeds',async t=>{
  const f=await setup(t),{b,p}=await prepared(f),before=await f.target.read(A),original=clone(b);
  for(const stage of [0,1,2]){
    f.targetDB.failBatchAt=stage;await assert.rejects(confirm(f,b,p),/SYNTHETIC storage failure/);
    assert.deepEqual(await f.target.read(A),before);assert.equal(await f.target.used(A,b.sha256),false);assert.deepEqual(b,original);
  }
  f.targetDB.failBatchAt=-1;assert.equal((await confirm(f,b,p)).restored,true);
});

test('lost success response does not repeat restore; receipt and state resolve uncertainty',async t=>{
  const f=await setup(t),{b,p}=await prepared(f);f.targetDB.loseReceipt=true;
  await assert.rejects(confirm(f,b,p),/response lost after commit/);
  f.targetDB.loseReceipt=false;await assert.rejects(confirm(f,b,p),/backup_already_restored/);
  assert.equal((await f.target.read(A)).revision,1);assert.equal(await f.target.used(A,b.sha256),true);
});

test('restart restores persisted SQL state, resource identity, generation and replay receipt; new session invalidates old approval',async t=>{
  const f=await setup(t),{b,p}=await prepared(f);await confirm(f,b,p);
  const reopened=new LocalDatabase(f.targetDB.file,TARGET);t.after(()=>reopened.close());
  const repo=new RecoveryRepository(reopened,SITE,TARGET),service=new RecoveryService(repo,f.identity,await RecoveryService.newSigningKey(),()=>f.state.time);
  assert.deepEqual(await repo.read(A),await f.target.read(A));assert.equal(await repo.used(A,b.sha256),true);
  await assert.rejects(service.preview(b),/backup_already_restored/);
  await assert.rejects(service.restore(b,p.intent,p.signature,true),/invalid_preview/);
  assert.throws(()=>new LocalDatabase(f.targetDB.file,SOURCE),/local_resource_mismatch/);
  assert.notEqual(f.sourceDB.file,f.targetDB.file);assert.notEqual(f.sourceDB.resourceId,reopened.resourceId);
});

test('active timers and execution revision overflow fail closed instead of replaying or losing timer state',async t=>{
  const f=await setup(t),{b}=await prepared(f),current=taskState();
  current.timeTracking.sessions[0].end=null;
  assert.throws(()=>backup.restoredState(current,b.payload.state),/active_timer_requires_resolution/);
  assert.throws(()=>backup.restoredState(b.payload.state,current),/active_timer_requires_resolution/);
  current.timeTracking.sessions[0].end='2026-11-06T10:10:00.000Z';current.items[0].executionRevision=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>backup.restoredState(current,b.payload.state));
});

test('checkpoint deletion is explicit in preview; delayed old writes cannot resurrect it',async t=>{
  const f=await setup(t),before=await f.target.read(A),lease=f.target.lease(A,before.generation);
  const source=await f.source.read(A),s=JSON.parse(source.data);s.items[0].recoveryCheckpoint=null;
  await f.source.lease(A,source.generation).compareAndSwap(A,source.revision,JSON.stringify(s));
  const {b,p}=await prepared(f);assert.equal(p.diff.items.find(x=>x.id==='SYNTHETIC-task').checkpointChanged,true);
  await confirm(f,b,p);assert.equal(JSON.parse((await f.target.read(A)).data).items[0].recoveryCheckpoint,null);
  assert.equal(await lease.compareAndSwap(A,before.revision,before.data),false);
});

test('offline drill requires no behavioral consent/Vault access, network or task prose in replay metadata',async t=>{
  const f=await setup(t),originalFetch=globalThis.fetch,originalLog=console.error,logs=[];
  globalThis.fetch=()=>{throw Error('unexpected external transfer');};console.error=(...args)=>logs.push(args);
  try {
    const {b,p}=await prepared(f);await confirm(f,b,p);
    const rows=f.targetDB.sql.prepare('SELECT * FROM restore_receipts').all();
    assert.equal(rows.length,1);assert.ok(!JSON.stringify(rows).includes('SYNTHETIC progress'));
    assert.ok(!JSON.stringify(rows).includes('nextPhysicalAction'));assert.deepEqual(logs,[]);
    assert.deepEqual(f.targetDB.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map(x=>x.name),['life_states','poc_resource','recovery_guards','restore_receipts']);
  } finally {globalThis.fetch=originalFetch;console.error=originalLog;}
});
