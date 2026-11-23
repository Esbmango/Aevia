import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture,recoveryPlan,token,createStagingHandler,StagingRepository,worker,backup,SUB_A,SUB_B} from './fixtures.mjs';
const post=(f,path,s,body,extra={})=>f.call(path,{method:'POST',session:s,body:{accountId:s.accountId,revision:s.revision,...body},...extra});
const taskWrite=(f,s,state,extra={})=>f.call('/api/state',{method:'PUT',session:s,body:{accountId:s.accountId,revision:s.revision,taskWriteVersion:2,state},...extra});
const row=f=>f.db.sql.prepare('SELECT * FROM life_states WHERE user_id=?').get(f.identities[SUB_A].subject);
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}

test('session and GET are read-only; initialization is explicit, generation-bound and cannot reset an existing account',async t=>{
  const f=await fixture(t),s=await f.session();assert.equal(s.initialized,false);assert.equal(s.revision,null);
  assert.equal((await f.call('/api/state',{session:s})).status,409);assert.equal(row(f),undefined);
  assert.equal((await post(f,'/api/state/initialize',s,{confirmed:false})).status,400);assert.equal(row(f),undefined);
  const initialized=await f.initialize();assert.equal(initialized.status,201);assert.equal(initialized.body.revision,0);
  const before=row(f);assert.equal((await post(f,'/api/state/initialize',s,{confirmed:true})).status,409);assert.deepEqual(row(f),before);
  assert.equal((await f.call('/api/state',{session:await f.session()})).status,200);
});
test('cross-origin requests, missing staging handshake, forged account and arbitrary fallback paths are refused',async t=>{
  const f=await fixture(t);await f.seed();const s=await f.session(),before=row(f);
  assert.equal((await post(f,'/api/backup/export',s,{consented:true},{headers:{origin:'https://attacker.invalid'}})).status,403);
  assert.equal((await post(f,'/api/backup/export',s,{consented:true},{headers:{origin:null}})).status,403);
  assert.equal((await post(f,'/api/backup/export',s,{consented:true},{headers:{'sec-fetch-site':'cross-site'}})).status,403);
  assert.equal((await post(f,'/api/backup/export',s,{consented:true},{headers:{'X-Aetiva-Staging-Protocol':null}})).status,409);
  assert.equal((await post(f,'/api/backup/export',s,{consented:true},{headers:{'X-Aetiva-Generation':null}})).status,409);
  assert.equal((await post(f,'/api/backup/export',s,{consented:true,accountId:f.identities[SUB_B].accountId})).status,409);
  assert.equal((await f.call('/api/sql',{method:'POST',body:{sql:'SYNTHETIC'}})).status,404);
  assert.equal((await f.call('/api/state',{method:'DELETE'})).status,405);assert.deepEqual(row(f),before);
});
test('A→B cannot read, write, preview, confirm or initialize using A session/body; B data and permissions remain unchanged',async t=>{
  const f=await fixture(t);await f.seed();await f.seed(SUB_B);const a=await f.session(),plan=await recoveryPlan(f),before=row(f);
  const bRow=f.db.sql.prepare('SELECT * FROM life_states WHERE user_id=?').get(f.identities[SUB_B].subject);
  for(const route of ['/api/state','/api/backup/export','/api/backup/preview','/api/backup/restore','/api/state/initialize']){
    const r=await f.call(route,{subject:SUB_B,session:a,method:route==='/api/state'?'GET':'POST',body:route==='/api/state'?undefined:plan.body});assert.equal(r.status,409);
  }
  const b=await f.session(SUB_B);
  assert.equal((await post(f,'/api/backup/preview',b,{backup:plan.backup},{subject:SUB_B})).status,403);
  const crossRestore=await post(f,'/api/backup/restore',b,{...plan.body,accountId:b.accountId,revision:b.revision},{subject:SUB_B});
  assert.equal(crossRestore.status,409);assert.equal(crossRestore.body.code,'restore_conflict'); // A's generation cannot authorize B.
  assert.deepEqual(row(f),before);assert.deepEqual(f.db.sql.prepare('SELECT * FROM life_states WHERE user_id=?').get(f.identities[SUB_B].subject),bRow);
});
test('unprovisioned users and misbound resource metadata fail closed even with a valid signed JWT',async t=>{
  const f=await fixture(t);f.db.sql.prepare('DELETE FROM recovery_guards WHERE subject=?').run(f.identities[SUB_A].subject);
  assert.equal((await f.call('/api/session')).status,403);
  f.db.sql.prepare("UPDATE staging_resource SET database_id='SYNTHETIC-wrong-binding'").run();
  assert.equal((await f.call('/api/session',{subject:SUB_B})).status,503);assert.equal(row(f),undefined);
  assert.equal((await worker.fetch(new Request(f.config.origin+'/api/session'),{})).status,503);
});
test('actual v15 state API retains timer state, completed subtasks/rewards/checkpoints and rejects omissions/unknown fields',async t=>{
  const f=await fixture(t);await f.seed();let s=await f.session(),current=(await f.call('/api/state',{session:s})).body.state;
  const before=structuredClone(current);current.items[0].notes='SYNTHETIC edit';current.timeTracking.sessions=[];
  assert.equal((await taskWrite(f,s,current)).status,200);s=await f.session();current=JSON.parse(row(f).data);
  assert.deepEqual(current.items[0].recoveryCheckpoint,before.items[0].recoveryCheckpoint);assert.deepEqual(current.days,before.days);
  assert.deepEqual(current.items[0].subtasks,before.items[0].subtasks);assert.equal(current.items[1].done,true);
  for(const edit of [x=>delete x.items[0].recoveryCheckpoint,x=>x.futureField='SYNTHETIC']){const invalid=structuredClone(current);edit(invalid);assert.equal((await taskWrite(f,s,invalid)).status,400);}
  const apiBody={accountId:s.accountId,revision:s.revision,state:current};
  assert.equal((await f.call('/api/state',{method:'PUT',session:s,body:apiBody})).status,400);
});
test('timer start/stop/activity writers use the shared fence/CAS and never change checkpoint or rewards',async t=>{
  const f=await fixture(t);await f.seed();const saved=JSON.parse(row(f).data);
  let s=await f.session();let r=await post(f,'/api/timer',s,{taskWriteVersion:2,action:'start',activityId:'study'});assert.equal(r.status,200);
  const sessionId=r.body.state.timeTracking.sessions[0].id;
  assert.equal((await post(f,'/api/timer',s,{taskWriteVersion:2,action:'stop',sessionId})).status,409);
  s=await f.session();const data=JSON.parse(row(f).data);data.timeTracking.sessions=[];
  assert.equal((await taskWrite(f,s,data)).status,200);assert.equal(JSON.parse(row(f).data).timeTracking.sessions.length,1);
  s=await f.session();r=await post(f,'/api/timer',s,{taskWriteVersion:2,action:'stop',sessionId});assert.equal(r.status,200);
  s=await f.session();r=await post(f,'/api/timer',s,{taskWriteVersion:2,action:'activity',activity:{id:'SYNTHETIC-activity',name:'SYNTHETIC activity',color:'#205fdf',archived:false}});assert.equal(r.status,200);
  const after=JSON.parse(row(f).data);assert.deepEqual(after.items,saved.items);assert.deepEqual(after.days,saved.days);
});
test('encrypted file workflow does PBKDF on caller device; worker export/preview/restore never accepts a passphrase',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f),password='SYNTHETIC-device-only-passphrase';
  const encrypted=await backup.sealBackup(plan.backup,password);
  const verified=await backup.openBackup(encrypted,password,{site:plan.backup.payload.source.site,account:plan.session.accountId},f.clock.time);
  assert.deepEqual(verified,plan.backup);assert.ok(!encrypted.includes('SYNTHETIC progress'));
  const original=crypto.subtle.deriveKey;crypto.subtle.deriveKey=()=>{throw Error('PBKDF must not run at the edge');};
  t.after(()=>{crypto.subtle.deriveKey=original;});
  assert.equal((await post(f,'/api/backup/export',plan.session,{consented:false})).status,400);
  assert.equal((await post(f,'/api/backup/export',plan.session,{consented:true,password})).status,400);
  assert.equal((await post(f,'/api/backup/restore',plan.session,{...plan.body,confirmed:false})).status,400);
  const restored=await post(f,'/api/backup/restore',plan.session,plan.body);assert.equal(restored.status,200);
  assert.deepEqual(JSON.parse(row(f).data),plan.preview.after);
  assert.ok(f.network.calls.every(c=>c.init.body===undefined&&!JSON.stringify(c).includes(password)));
});
test('all old writer routes reject pre-restore generation, including initialize and all timer actions',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f);assert.equal((await post(f,'/api/backup/restore',plan.session,plan.body)).status,200);
  const before=row(f),s=plan.session,old=JSON.parse(before.data);
  assert.equal((await taskWrite(f,s,old)).status,409);
  for(const body of [{action:'start',activityId:'study'},{action:'stop',sessionId:'SYNTHETIC-old'},{action:'activity',activity:{id:'SYNTHETIC-id',name:'SYNTHETIC',color:'#205fdf',archived:false}}]){
    assert.equal((await post(f,'/api/timer',s,{...body,taskWriteVersion:2})).body.code,'recovery_generation_required');
  }
  assert.equal((await post(f,'/api/state/initialize',s,{revision:null,confirmed:true})).body.code,'recovery_generation_required');
  assert.equal((await post(f,'/api/backup/restore',s,plan.body)).body.code,'recovery_generation_required');
  assert.deepEqual(row(f),before);
  const repo=new StagingRepository(f.db,f.config),oldLease=repo.lease(f.identities[SUB_A].subject,s.generation);
  // Only disposable data: simulate missing row after a recovery, so INSERT must recheck its generation too.
  f.db.sql.prepare('DELETE FROM life_states WHERE user_id=?').run(f.identities[SUB_A].subject);
  await oldLease.initialize(f.identities[SUB_A].subject,before.data);assert.equal(row(f),undefined);
});
for(const kind of ['state','timer'])test(`pending ${kind} SQL write loses to restore even under numeric revision ABA`,async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f),ready=deferred(),release=deferred(),original=f.db.prepare.bind(f.db);
  let paused=false;
  f.db.prepare=sql=>{const statement=original(sql),run=statement.run.bind(statement);if(sql.startsWith('UPDATE life_states'))statement.run=async()=>{if(!paused){paused=true;ready.resolve();await release.promise;}return run();};return statement;};
  const pending=kind==='state'?taskWrite(f,plan.session,JSON.parse(row(f).data)):post(f,'/api/timer',plan.session,{taskWriteVersion:2,action:'start',activityId:'study'});
  await ready.promise;assert.equal((await post(f,'/api/backup/restore',plan.session,plan.body)).status,200);
  f.db.sql.prepare('UPDATE life_states SET revision=? WHERE user_id=?').run(plan.session.revision,f.identities[SUB_A].subject);
  const recovered=row(f);release.resolve();assert.equal((await pending).status,409);assert.deepEqual(row(f),recovered);
});
test('restore and concurrent state writes produce one winner; new plan is required after conflict',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f),state=JSON.parse(row(f).data);state.items[0].notes='SYNTHETIC competing write';
  const results=await Promise.all([post(f,'/api/backup/restore',plan.session,plan.body),taskWrite(f,plan.session,state)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(row(f).revision,plan.session.revision+1);
});
test('restore failures roll back all three statements; retry/repeated restore/lost acknowledgement are safe',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f),before=row(f);
  for(const at of [0,1,2]){f.db.failBatchAt=at;assert.equal((await post(f,'/api/backup/restore',plan.session,plan.body)).status,503);assert.deepEqual(row(f),before);assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM restore_receipts').get().n,0);}
  f.db.failBatchAt=-1;f.db.loseReceipt=true;
  assert.equal((await post(f,'/api/backup/restore',plan.session,plan.body)).status,503);f.db.loseReceipt=false;
  const s=await f.session();assert.notEqual(s.generation,plan.session.generation);
  assert.equal((await post(f,'/api/backup/status',s,{digest:plan.backup.sha256})).body.restored,true);
  assert.equal((await post(f,'/api/backup/preview',s,{backup:plan.backup})).body.code,'backup_already_restored');
  assert.equal(row(f).revision,before.revision+1);
});
test('previews require valid signatures, same resource, fresh snapshot and explicit consent; they do not persist prose',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f),before=row(f);
  assert.equal((await post(f,'/api/backup/restore',plan.session,{...plan.body,signature:'0'.repeat(64)})).status,400);
  const wrong=structuredClone(plan.backup);wrong.payload.source.account=f.identities[SUB_B].accountId;
  assert.equal((await post(f,'/api/backup/preview',plan.session,{backup:wrong})).status,403);
  assert.deepEqual(row(f),before);assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM restore_receipts').get().n,0);
  f.clock.time+=300001;assert.equal((await post(f,'/api/backup/restore',plan.session,plan.body)).body.code,'preview_expired');
});
test('multi-isolate restart shares signed approval secret; rotation invalidates previews without deleting data',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f);
  const again=createStagingHandler(f.config,f.db,f.auth,f.key,()=>f.clock.time);
  const request=new Request(f.config.origin+'/api/backup/restore',{method:'POST',headers:{origin:f.config.origin,'content-type':'application/json','Cf-Access-Jwt-Assertion':await token(),
    'X-Aetiva-Account':plan.session.accountId,'X-Aetiva-Generation':plan.session.generation,'X-Aetiva-Staging-Protocol':plan.session.stagingProtocol},body:JSON.stringify(plan.body)});
  const newKey=await crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  assert.equal((await createStagingHandler(f.config,f.db,f.auth,newKey,()=>f.clock.time)(request.clone())).status,400);
  assert.equal((await again(request)).status,200);
});
test('active Focus state blocks restore; timer failures and malformed/large inputs preserve state and hide raw errors',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f);
  assert.equal((await post(f,'/api/timer',plan.session,{taskWriteVersion:2,action:'start',activityId:'study'})).status,200);
  let s=await f.session();assert.equal((await post(f,'/api/backup/preview',s,{backup:plan.backup})).body.code,'active_timer_requires_resolution');
  const before=row(f);
  assert.equal((await post(f,'/api/timer',s,{taskWriteVersion:2,action:'stop',sessionId:'SYNTHETIC-missing'})).status,409);
  assert.equal((await post(f,'/api/backup/export',s,{consented:true,padding:'x'.repeat(1_048_576)})).status,413);
  const original=f.db.prepare.bind(f.db),logs=[],old=console.error;console.error=(...args)=>logs.push(args);
  try{f.db.prepare=()=>{throw Error('SYNTHETIC checkpoint prose must never escape');};const r=await f.call('/api/session');assert.equal(r.status,503);assert.ok(!JSON.stringify(r.body).includes('checkpoint prose'));assert.deepEqual(logs,[]);}finally{f.db.prepare=original;console.error=old;}
  assert.deepEqual(row(f),before);
});
test('privacy/protocol boundary: no Vault, behavioral writes, external AI or unfenced production route delegation',async t=>{
  const f=await fixture(t);await f.seed();const plan=await recoveryPlan(f);await post(f,'/api/backup/restore',plan.session,plan.body);
  const receipt=JSON.stringify(f.db.sql.prepare('SELECT * FROM restore_receipts').all());assert.ok(!receipt.includes('SYNTHETIC progress'));assert.ok(!receipt.includes('nextPhysicalAction'));
  for(const r of f.network.calls){assert.equal(r.url,f.config.access.issuer+'/cdn-cgi/access/certs');assert.equal(r.init.body,undefined);}
  const source=readFileSync('staging/handler.ts','utf8');assert.ok(!source.includes('app/api/'));assert.ok(!source.includes('EncryptedVault'));
  assert.equal((await f.call('/api/state',{session:await f.session()})).headers.get('cache-control'),'private, no-store, max-age=0');
});

test('two independent SQL resources restore the same verified owner while preserving source/B and separate Access audiences',async t=>{
  const source=await fixture(t),target=await fixture(t,{environment:'aetiva-recovery-drill',namespace:source.config.namespace,
    origin:'https://aetiva-recovery-drill.synthetic.workers.dev',access:{...source.config.access,audience:'b'.repeat(64)}});
  await source.seed();await target.seed();await target.seed(SUB_B);
  assert.notEqual(source.db.file,target.db.file);assert.notEqual(source.config.databaseId,target.config.databaseId);
  const original=row(source),targetB=target.db.sql.prepare('SELECT * FROM life_states WHERE user_id=?').get(target.identities[SUB_B].subject);
  const plan=await recoveryPlan(source),s=await target.session();
  assert.equal((await target.call('/api/session',{jwt:await token()})).status,401);
  const preview=await post(target,'/api/backup/preview',s,{backup:plan.backup});assert.equal(preview.status,200);
  const result=await post(target,'/api/backup/restore',s,{backup:plan.backup,intent:preview.body.intent,signature:preview.body.signature,confirmed:true});assert.equal(result.status,200);
  assert.deepEqual(JSON.parse(row(target).data),preview.body.after);assert.deepEqual(row(source),original);
  assert.deepEqual(target.db.sql.prepare('SELECT * FROM life_states WHERE user_id=?').get(target.identities[SUB_B].subject),targetB);
});

test('actual Worker fetch entry validates config, binds repository and verifies SYNTHETIC JWT through pinned JWKS transport',async t=>{
  const f=await fixture(t),oldFetch=globalThis.fetch;globalThis.fetch=f.transport;t.after(()=>{globalThis.fetch=oldFetch;});
  const env={DB:f.db,ENVIRONMENT:f.config.environment,DATABASE_ID:f.config.databaseId,RECOVERY_NAMESPACE:f.config.namespace,STAGING_ORIGIN:f.config.origin,
    ACCESS_ISSUER:f.config.access.issuer,ACCESS_AUDIENCE:f.config.access.audience,ACCESS_SUBJECTS_JSON:JSON.stringify(f.config.access.subjects),RECOVERY_SIGNING_KEY:'d'.repeat(64)};
  // Worker uses the real clock; still entirely synthetic key/claims, with short valid lifetime.
  const now=Math.floor(Date.now()/1000),jwt=await token(SUB_A,{iat:now-1,exp:now+300});
  const r=await worker.fetch(new Request(f.config.origin+'/api/session',{headers:{'Cf-Access-Jwt-Assertion':jwt}}),env);
  assert.equal(r.status,200);assert.equal((await r.json()).accountId,f.identities[SUB_A].accountId);
  assert.equal(row(f),undefined);assert.equal(f.network.calls.length,1);
});


test('P1 two authenticated sessions restore the exact step, reject stale writes and keep the other account isolated',async t=>{
  const modules=createRequire(import.meta.url);
  const {resumeTask,pauseTask,completeStep,getRecoveryCheckpoint}=modules(path.join(process.env.AETIVA_STAGING_MODULES,'lib/execution-loop.js'));
  const f=await fixture(t);
  await f.seed(SUB_A);await f.seed(SUB_B);
  const a=await f.session(),b=await f.session(SUB_B);
  const read=async(subject,session)=>(await f.call('/api/state',{subject,session})).body.state;
  const initial=await read(SUB_A,a),privateB=await read(SUB_B,b);
  const task=initial.items[0],id=task.subtasks[1].id;
  assert.notEqual(id,privateB.items[0].subtasks[1].id);
  const withTask=(state,updated)=>({...state,items:[updated,...state.items.slice(1)]});
  const running=resumeTask(task,id,f.clock.time);
  const start=await taskWrite(f,a,withTask(initial,running));assert.equal(start.status,200);
  const fresh=await f.session(),restored=await read(SUB_A,fresh);
  assert.deepEqual(getRecoveryCheckpoint(restored.items[0]),getRecoveryCheckpoint(running));
  const done=completeStep(running,id,f.clock.time+3000),paused=pauseTask(running,f.clock.time+4000);
  const attempts=await Promise.all([done,paused].map(item=>taskWrite(f,fresh,withTask(restored,item))));
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const winner=attempts[0].status===200?done:paused;
  const latest=await f.session(),final=await read(SUB_A,latest);
  assert.deepEqual(final.items[0],winner);
  assert.deepEqual(final.items[0].recoveryCheckpoint,task.recoveryCheckpoint);
  assert.deepEqual(final.timeTracking,initial.timeTracking);assert.deepEqual(final.growth,initial.growth);
  const stripped=structuredClone(final);delete stripped.items[0].executionClock;
  assert.equal((await taskWrite(f,latest,stripped)).status,400);
  // Even with the latest account revision, an older execution snapshot cannot replace the winner.
  assert.equal((await taskWrite(f,latest,withTask(final,running))).status,409);
  const forged={...running,executionRevision:winner.executionRevision};
  assert.equal((await taskWrite(f,latest,withTask(final,forged))).status,409);
  assert.equal((await taskWrite(f,fresh,final)).status,409);
  assert.equal((await taskWrite(f,latest,final,{subject:SUB_B})).status,409);
  assert.deepEqual(await read(SUB_B,b),privateB);
  assert.deepEqual(await read(SUB_A,latest),final);
});
