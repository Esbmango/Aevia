// SYNTHETIC subjects, notes, tasks, tokens and temporary SQLite only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantFixture,contracts,createAssistantAdapter,selectedTask,siri,accessOwnerIdentity,boundCredentialVerifier,IntegrationRepository,StagingRepository} from './assistant-fixture.mjs';
import {token} from './fixtures.mjs';
import {SUB_A,SUB_B,createStagingHandler,contracts as v1} from './integration-fixture.mjs';
import {createRequire} from 'node:module';
import path from 'node:path';
const {credentialMutationResult}=createRequire(import.meta.url)(path.join(process.env.AETIVA_STAGING_MODULES,'lib/integrations/credential-response.js'));
const key=()=>crypto.randomUUID();
const all=['tasks:create','tasks:read_today','tasks:update'];
const request={title:'SYNTHETIC EC414',date:'today'};
function seed(f,edit){const s=f.db.sql.prepare('SELECT data FROM life_states WHERE user_id=?').get(f.identities[SUB_A].subject);const state=JSON.parse(s.data);edit(state);f.db.sql.prepare('UPDATE life_states SET data=? WHERE user_id=?').run(JSON.stringify(state),f.identities[SUB_A].subject);}

test('advanced issuance rejects a stale create-only UI before writing any credential or grant',async t=>{
  const f=await assistantFixture(t);
  for(const extra of [{},{scopes:all}]){
    const result=await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body:{confirmed:true,label:'Laurentina',timeZone:'America/New_York',expiresInDays:30,...extra}});
    assert.equal(result.status,409);assert.equal(result.body.code,'credential_client_upgrade_required');
  }
  assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_credentials').get().n,0);
  assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_grants').get().n,0);
});
test('30-day advanced issuance matches the shared UI parser; a legacy ct1-only parser cannot display it',async t=>{
  const f=await assistantFixture(t),result=await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body:{confirmed:true,label:'SYNTHETIC Laurentina',timeZone:'America/New_York',expiresInDays:30,scopes:all,requestId:key()}});
  assert.equal(result.status,201);assert.equal(/^aetiva_ct1\.[a-f0-9-]{36}\.[A-Za-z0-9_-]{43}$/.test(result.body.token),false);
  const parsed=credentialMutationResult(result.body,true);assert.equal(parsed.credential.id,result.body.credential.id);assert.deepEqual(parsed.credential.scopes,all);
  const list=await f.user(v1.INTEGRATION_CREDENTIALS);assert.equal('token' in list.body,false);assert.equal(list.body.credentials.length,1);
  assert.deepEqual(list.body.availableScopes,all);assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_grants').get().n,1);
});
test('UI credential parser refuses missing/malformed/wrong-ID secrets without returning a partial token',async t=>{
  const f=await assistantFixture(t),c=await f.grant(all);
  for(const invalid of [{credential:c.credential},{...c,token:'SYNTHETIC-not-a-token'},{...c,credential:{...c.credential,id:'i2_'+key()}}])assert.throws(()=>credentialMutationResult(invalid,true));
  assert.equal(credentialMutationResult({credential:c.credential},false).token,undefined);
});
test('credential request ID fences concurrent/replayed issuance, including revoked credentials and another account',async t=>{
  const f=await assistantFixture(t),body={confirmed:true,label:'SYNTHETIC idempotent grant',timeZone:'America/New_York',expiresInDays:30,scopes:all,requestId:key().toUpperCase()};
  const replies=await Promise.all([f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body}),f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body})]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[201,409]);const made=replies.find(r=>r.status===201).body;
  assert.equal(made.credential.id,'i2_'+body.requestId.toLowerCase());
  assert.equal((await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body:{...body,requestId:body.requestId.toLowerCase()}})).status,409);
  assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_credentials').get().n,1);assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_grants').get().n,1);
  for(const options of [{},{subject:SUB_B}]){
    const r=await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body,...options});assert.equal(r.status,409);assert.equal(r.body.code,'credential_request_already_used');assert.equal('token' in r.body,false);
  }
  assert.equal((await f.user(v1.INTEGRATION_CREDENTIALS+'/'+made.credential.id+'/revoke',{method:'POST',body:{confirmed:true}})).status,200);
  const retry=await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body});assert.equal(retry.status,409);assert.equal('token' in retry.body,false);
  assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_credentials').get().n,1);
});
for(const at of [0,1,2])test('credential issuance batch failure rolls back both metadata rows and permits an explicit same-ID retry at '+at,async t=>{
  const f=await assistantFixture(t),body={confirmed:true,label:'SYNTHETIC storage failure',timeZone:'America/New_York',expiresInDays:30,scopes:all,requestId:key()};f.db.failBatchAt=at;
  const failed=await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body});assert.equal(failed.status,503);assert.equal('token' in failed.body,false);
  for(const table of ['integration_credentials','integration_grants'])assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
  f.db.failBatchAt=-1;assert.equal((await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body})).status,201);
});
test('an ignored grant insertion cannot commit a credential without its required scope evidence',async t=>{
  const f=await assistantFixture(t);f.db.sql.exec('CREATE TRIGGER SYNTHETIC_ignore_grant BEFORE INSERT ON integration_grants BEGIN SELECT RAISE(IGNORE); END');
  const r=await f.user(v1.INTEGRATION_CREDENTIALS,{method:'POST',body:{confirmed:true,label:'SYNTHETIC ignored grant',timeZone:'UTC',scopes:all,requestId:key()}});
  assert.equal(r.status,503);assert.equal('token' in r.body,false);assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_credentials').get().n,0);
});

test('assistant scopes are independently granted; read-only cannot create/update or read complete State',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:read_today']),client=f.client(c);assert.deepEqual(c.credential.scopes,['tasks:read_today']);
  await assert.rejects(client.createTask(request,key()),/insufficient_scope/);await assert.rejects(client.updateTask('SYNTHETIC-task',1,{date:'2026-11-09'},key()),/insufficient_scope/);
  assert.equal((await f.external(c,request,{path:'/api/state',method:'GET'})).status,401);assert.equal((await client.listToday()).tasks.length,0);
});
test('today uses owner zone, returns bounded todo fields, excludes unscheduled/other dates/modules and preserves repeat instances',async t=>{
  const f=await assistantFixture(t),c=await f.grant(all),client=f.client(c);
  const a=await client.createTask(request,key());const b=await client.createTask({title:'SYNTHETIC unscheduled'},key());
  seed(f,s=>{s.items.find(x=>x.id===a.task.id).repeat='daily';s.items.push({...s.items.find(x=>x.id===a.task.id),id:'SYNTHETIC-repeated@2026-11-07',done:true});});
  const result=await client.listToday();assert.equal(result.date,'2026-11-07');assert.equal(result.tasks.length,2);assert.equal(result.unscheduledExcluded,true);
  assert.ok(!result.tasks.some(x=>x.id===b.task.id));for(const task of result.tasks)assert.deepEqual(Object.keys(task).sort(),['date','done','execution','id','priority','repeat','time','title']);
  assert.equal(JSON.stringify(result).includes('SYNTHETIC progress'),false);
});
test('today result is capped at 50 and explicitly reports truncation',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:read_today']);seed(f,s=>{const template=s.items[0];for(let i=0;i<60;i++)s.items.push({...template,subtasks:[],id:'SYNTHETIC-day-'+i,date:'2026-11-07',recoveryCheckpoint:null});});
  const result=await f.client(c).listToday();assert.equal(result.tasks.length,50);assert.equal(result.truncated,true);
});
test('create-only legacy capability never acquires read/update; advanced paths default closed',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:create']);await assert.rejects(f.client(c).listToday(),/insufficient_scope/);
  const closed=createStagingHandler(f.config,f.db,f.auth,f.key,()=>f.clock.time,true,false);
  assert.equal((await closed(new Request(f.config.origin+contracts.TODAY_PATH,{headers:{authorization:'Bearer '+c.token}}))).status,404);
});
test('rollback cannot treat a v2 read-only token as legacy create or rotate it into a create token',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:read_today']),closed=createStagingHandler(f.config,f.db,f.auth,f.key,()=>f.clock.time,true,false);
  assert.ok(c.token.startsWith('aetiva_at2.i2_'));
  const post=new Request(f.config.origin+v1.INTEGRATION_TASKS,{method:'POST',headers:{authorization:'Bearer '+c.token,'content-type':'application/json','Idempotency-Key':key()},body:JSON.stringify({apiVersion:v1.INTEGRATION_VERSION,task:request})});
  assert.equal((await closed(post)).status,401);
  assert.equal((await closed(new Request(f.config.origin+v1.INTEGRATION_CREDENTIALS+'/'+c.credential.id+'/rotate',{method:'POST'}))).status,404);
});
test('missing/malformed scope evidence fails closed, never adds implicit create permission',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:read_today']);f.db.sql.prepare('DELETE FROM integration_grants WHERE credential_id=?').run(c.credential.id); // Disposable fault injection only.
  assert.equal((await f.external(c,request)).status,503);await assert.rejects(f.client(c).listToday(),/integration_grant_missing/);
});
test('exact-ID update preserves completion, execution, points, recovery, history, timer and other tasks',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:update']),before=await f.snapshot(),client=f.client(c);
  const r=await client.updateTask('SYNTHETIC-task',before.revision,{date:'2026-11-09',title:'SYNTHETIC revised'},key());assert.equal(r.replayed,false);
  const after=await f.snapshot();const expected=structuredClone(before.state);Object.assign(expected.items[0],{date:'2026-11-09',title:'SYNTHETIC revised'});assert.deepEqual(after.state,expected);
  const evidence=JSON.stringify(f.db.sql.prepare('SELECT result_json FROM integration_requests').get());assert.equal(evidence.includes('SYNTHETIC revised'),false);assert.equal(evidence.includes('SYNTHETIC progress'),false);
  assert.equal(r.task.changes.find(x=>x.field==='date').after,'2026-11-09');assert.ok(r.task.changes.find(x=>x.field==='title').after.sha256);
});
test('updates are revision-bound and idempotent; disallowed fields, nonexistent IDs and cross-account writes fail',async t=>{
  const f=await assistantFixture(t),a=await f.grant(all),b=await f.grant(['tasks:update'],SUB_B),client=f.client(a),s=await f.snapshot(),k=key();
  const made=await client.createTask(request,key()),now=await f.snapshot();const one=await client.updateTask(made.task.id,now.revision,{date:'2026-11-08'},k);
  const retry=await client.updateTask(made.task.id,now.revision,{date:'2026-11-08'},k);assert.deepEqual(retry.task,one.task);assert.equal(retry.replayed,true);
  await assert.rejects(client.updateTask('SYNTHETIC-task',s.revision,{date:'2026-11-10'},key()),/revision_conflict/);
  await assert.rejects(f.client(b).updateTask(made.task.id,(await f.snapshot(SUB_B)).revision,{date:'2026-11-10'},key()),/task_not_found/);
  for(const changes of [{done:true},{points:90},{recoveryCheckpoint:null},{date:'2026-02-30'},{}])await assert.rejects(client.updateTask(made.task.id,(await f.snapshot()).revision,changes,key()));
});
test('updates reject overlapping CAS changes and retry preserves edits',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:update']),before=await f.snapshot(),batch=f.db.batch.bind(f.db);let injected=false;
  f.db.batch=async statements=>{if(!injected){injected=true;f.db.sql.prepare('UPDATE life_states SET revision=revision+1 WHERE user_id=?').run(f.identities[SUB_A].subject);}return batch(statements);};
  await assert.rejects(f.client(c).updateTask('SYNTHETIC-task',before.revision,{priority:'high'},key()),/revision_conflict/);assert.deepEqual((await f.snapshot()).state,before.state);
});
for(const at of [0,1,2])test('update transaction failure rolls back both state and receipt at '+at,async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:update']),before=await f.snapshot();f.db.failBatchAt=at;
  await assert.rejects(f.client(c).updateTask('SYNTHETIC-task',before.revision,{priority:'high'},key()));assert.deepEqual((await f.snapshot()).state,before.state);assert.equal(f.requests(),0);
});
test('one tool call creates three tasks with stable child keys; retry is explicit and never duplicates',async t=>{
  const f=await assistantFixture(t),c=await f.grant(all),client=f.client(c),before=await f.snapshot(),audit=[];
  const adapter=createAssistantAdapter(client,{scopes:all,authorize:async()=>{},before:async(tool,k)=>audit.push({tool,k}),after:async()=>{}});
  const input={requestId:key(),tasks:[request,{title:'SYNTHETIC 健身',date:'2026-11-08',estimatedMinutes:60},{title:'SYNTHETIC EK307',date:'2026-11-13'}]};
  const first=await adapter.execute('aetiva.create_tasks',input),retry=await adapter.execute('aetiva.create_tasks',input);assert.equal(first.succeeded,3);assert.equal(first.atomic,false);assert.equal(retry.succeeded,3);assert.ok(retry.results.every(x=>x.status==='replayed'));
  assert.equal((await f.snapshot()).state.items.length,before.state.items.length+3);assert.equal(audit.length,2);
});
test('batch reports partial/unconfirmed work and prevalidates all tasks before any write',async t=>{
  const f=await assistantFixture(t),c=await f.grant(['tasks:create']);let n=0;
  const {createAssistantClient}=await import('./assistant-fixture.mjs');const client=createAssistantClient({token:c.token,transport:async(i,init)=>{if(++n===2)throw Error('SYNTHETIC network loss');return f.handle(new Request(i,init));}});
  const result=await client.createTasks([request,{title:'SYNTHETIC two'},{title:'SYNTHETIC three'}],key());assert.equal(result.succeeded,2);assert.equal(result.unconfirmed,1);assert.equal(f.requests(),2);
  await assert.rejects(client.createTasks([request,{title:''}],key()));assert.equal(f.requests(),2);
});
test('host gate/audit failure prevents calls; names cannot select a write target and injected arguments cannot enlarge scope',async t=>{
  const f=await assistantFixture(t),c=await f.grant(all),client=f.client(c);
  assert.throws(()=>selectedTask([{id:'a',title:'SYNTHETIC same'},{id:'b',title:'SYNTHETIC same'}]),/explicit_task_selection_required/);
  for(const failure of ['authorize','before']){
    const host={scopes:all,authorize:async()=>{},before:async()=>{},after:async()=>{}};host[failure]=async()=>{throw Error('SYNTHETIC gate refused');};
    await assert.rejects(createAssistantAdapter(client,host).execute('aetiva.create_task',{task:request,requestId:key()}));assert.equal(f.requests(),0);
  }
  await assert.rejects(createAssistantAdapter(client,{scopes:['tasks:read_today'],authorize:async()=>{},before:async()=>{},after:async()=>{}}).execute('aetiva.create_task',{task:request,requestId:key(),scopes:all}),/insufficient_scope/);
});
test('Siri handoff has no credentials, rejects empty/ambiguous date, preserves nonce on explicit retry and never infers a time',()=>{
  const draft={id:key(),title:'SYNTHETIC 明天完成 EC414 HW8'},url=siri.siriURL(draft),parsed=siri.readSiriFragment(new URL(url).hash);
  assert.equal(new URL(url).search,'');assert.equal(parsed.title,draft.title);assert.equal(siri.siriTask(parsed).date,'');assert.equal(siri.siriTask(parsed).time,'');assert.equal(siri.siriTask(parsed).id,siri.siriTask(parsed).id);
  assert.throws(()=>siri.siriURL({...draft,title:' '}));assert.throws(()=>siri.siriURL({...draft,date:'明天'}));assert.throws(()=>siri.siriURL({...draft,user_id:'SYNTHETIC'}));assert.equal(url.includes('token'),false);
  const nativeURL=siri.siriShortcutURL('SYNTHETIC "quotes" & 笔记 + 100%',draft.id);assert.equal(siri.readSiriFragment(new URL(nativeURL).hash).title,'SYNTHETIC "quotes" & 笔记 + 100%');
  assert.throws(()=>siri.readSiriFragment(new URL(nativeURL).hash+'&request='+key()),/invalid_siri_draft/);
  // Native Shortcuts can combine 32 random digits, then Replace Text (regex).
  // This verifies the documented UUID shape, not a physical Siri workflow.
  const nativeId='01234567890123456789012345678901'.replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/,'$1-$2-4$3-8$4-$5');
  assert.equal(siri.readSiriFragment(new URL(siri.siriShortcutURL('SYNTHETIC native actions',nativeId)).hash).id,nativeId);
});
test('gateway consent uses actual Access verifier and server binding; forged identity and another owner cannot select credentials',async t=>{
  const f=await assistantFixture(t),c=await f.grant(all),tasks=new StagingRepository(f.db,f.config),credentials=new IntegrationRepository(tasks,true);
  const identity=accessOwnerIdentity({auth:f.auth,credentials,tasks,now:()=>f.clock.time,bindingForSubject:async sub=>sub===f.identities[SUB_A].subject?{credentialId:c.credential.id,credentialRef:'SYNTHETIC-ref'}:null});
  await assert.rejects(identity(new Request('https://assistant.synthetic.invalid/oauth/authorize',{headers:{'X-User-Id':f.identities[SUB_A].subject}})));
  await assert.rejects(identity(new Request('https://assistant.synthetic.invalid/oauth/authorize',{headers:{'Cf-Access-Jwt-Assertion':await token(SUB_B)}})));
  const owner=await identity(new Request('https://assistant.synthetic.invalid/oauth/authorize',{headers:{'Cf-Access-Jwt-Assertion':await token(SUB_A)}}));assert.equal(owner.accountBinding,f.identities[SUB_A].accountId);assert.deepEqual(owner.scopes,all);
});
test('gateway rejects accidental cross-account secret mappings using the actual stored token hash and generation',async t=>{
  const f=await assistantFixture(t),a=await f.grant(all),b=await f.grant(all,SUB_B),tasks=new StagingRepository(f.db,f.config),credentials=new IntegrationRepository(tasks,true);
  const verify=boundCredentialVerifier({tasks,credentials,now:()=>f.clock.time});
  await verify({accountBinding:f.identities[SUB_A].accountId},{token:a.token});
  await assert.rejects(verify({accountBinding:f.identities[SUB_A].accountId},{token:b.token}),/credential_binding_mismatch/);
  f.db.sql.prepare('UPDATE recovery_guards SET generation=? WHERE subject=?').run(crypto.randomUUID(),f.identities[SUB_A].subject);
  await assert.rejects(verify({accountBinding:f.identities[SUB_A].accountId},{token:a.token}),/credential_binding_mismatch/);
});
