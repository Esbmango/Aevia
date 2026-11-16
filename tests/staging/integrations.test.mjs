import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {LocalDatabase} from '../recovery/sqlite.mjs';
import {integrationFixture,contracts,createIntegrationClient,createQuickTodo,SUB_A,SUB_B,createStagingHandler,createWebHandler} from './integration-fixture.mjs';
const {INTEGRATION_TASKS:TASKS,INTEGRATION_CREDENTIALS:CREDS,INTEGRATION_VERSION:VERSION}=contracts;
const task={title:'SYNTHETIC 完成 EC414 HW8',date:'today',estimatedMinutes:120,priority:'high'};
const receiptKey=()=>crypto.randomUUID();
const stateBody=s=>({state:s.state,accountId:s.accountId,revision:s.revision,taskWriteVersion:1});
const equalUnrelated=(before,after)=>{assert.deepEqual(after.items.slice(0,before.items.length),before.items);for(const k of ['days','identity','growth','timeTracking','settings'])assert.deepEqual(after[k],before[k],k);};

test('INT default-off routes never touch unprovisioned integration tables',async t=>{
  const f=await integrationFixture(t),closed=createStagingHandler(f.config,f.db,f.auth,f.key,()=>f.clock.time);
  f.db.sql.exec('DROP TABLE integration_credentials; DROP TABLE integration_requests; DROP TABLE integration_limits;'); // Disposable fixture only.
  const r=await closed(new Request(f.config.origin+TASKS,{method:'POST'}));assert.equal(r.status,404);
});
test('INT owner issues a hashed, create-only, explicitly confirmed credential; list never returns secrets',async t=>{
  const f=await integrationFixture(t),c=await f.issue();
  assert.equal(c.credential.scope,'tasks:create');assert.ok(c.token.startsWith('aetiva_ct1.'));
  const row=f.db.sql.prepare('SELECT * FROM integration_credentials WHERE id=?').get(c.credential.id);
  assert.equal(row.token_hash.length,64);assert.equal(JSON.stringify(row).includes(c.token),false);
  const list=await f.user(CREDS);assert.equal(list.status,200);assert.equal(list.body.credentials.length,1);
  assert.equal(JSON.stringify(list.body).includes('token_hash'),false);assert.equal(JSON.stringify(list.body).includes(c.token),false);
  const other=await f.user(CREDS,{subject:SUB_B});assert.equal(other.body.credentials.length,0);
});
test('INT owner routes require actual verified JWT, same-origin context and an explicit grant',async t=>{
  const f=await integrationFixture(t);
  for(const options of [{headers:{'Cf-Access-Jwt-Assertion':null}},{headers:{'Cf-Access-Jwt-Assertion':'forged'}},{headers:{origin:'https://outside.invalid'}},{body:{confirmed:false}},{body:{confirmed:true,timeZone:'not-a-time-zone'}},{body:{confirmed:true,user_id:'SYNTHETIC-B'}}]){
    const r=await f.user(CREDS,{method:'POST',body:{confirmed:true,label:'SYNTHETIC',timeZone:'UTC'},...options});assert.ok([400,401,403].includes(r.status));
  }
  assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM integration_credentials').get().n,0);
});
test('INT title-only creation uses Task Core defaults, changes no completion/reward/history/checkpoint/timer state',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot();
  const r=await f.external(c,{title:'  SYNTHETIC title only  '});assert.equal(r.status,201);
  const after=await f.snapshot(),created=after.state.items.find(x=>x.id===r.body.task.id);
  assert.equal(created.title,'SYNTHETIC title only');assert.equal(created.kind,'todo');
  assert.equal(created.done,false);assert.equal(created.points,0);assert.equal(created.execution,'ready');assert.equal(created.recoveryCheckpoint,null);
  assert.equal(created.date,'');assert.equal(created.time,'');assert.equal(created.duration,0);
  equalUnrelated(before.state,after.state);assert.equal(after.revision,before.revision+1);
  assert.ok(!('state' in r.body));assert.ok(!JSON.stringify(r.body).includes('SYNTHETIC progress'));
});
test('INT EC414 example resolves today in owner-confirmed timezone and preserves the two-hour estimate as notes',async t=>{
  const f=await integrationFixture(t),c=await f.issue();
  f.clock.time=Date.parse('2026-11-08T01:00:00Z');
  const r=await f.external(c,task);assert.equal(r.status,201);assert.equal(r.body.task.date,'2026-11-07');assert.equal(r.body.task.time,'');
  const state=(await f.snapshot()).state,item=state.items.find(i=>i.id===r.body.task.id);
  assert.ok(item.notes.includes('120 分钟'));assert.equal(item.duration,0);assert.equal(item.priority,'high');
});
test('INT same key replays across token rotation and midnight without creating or relabeling a task',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey();
  const first=await f.external(c,task,{key});assert.equal(first.status,201);
  f.clock.time+=86_400_000;
  const rotated=await f.user(`${CREDS}/${c.credential.id}/rotate`,{method:'POST',body:{confirmed:true}});assert.equal(rotated.status,200);
  const second=await f.external(rotated.body,task,{key});assert.equal(second.status,200);assert.equal(second.body.replayed,true);assert.deepEqual(second.body.task,first.body.task);
  assert.equal(f.requests(),1);assert.equal((await f.snapshot()).state.items.filter(x=>x.id===first.body.task.id).length,1);
  assert.equal((await f.external(rotated.body,{...task,title:'SYNTHETIC changed intent'},{key})).status,409);
});
test('INT deleted task remains deleted when an old successful request is retried',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey(),r=await f.external(c,task,{key});
  const current=await f.snapshot();current.state.items=current.state.items.filter(x=>x.id!==r.body.task.id);
  assert.equal((await f.user('/api/state',{method:'PUT',body:stateBody(current)})).status,200);
  const replay=await f.external(c,task,{key});assert.equal(replay.status,200);assert.equal(replay.body.replayed,true);
  assert.equal((await f.snapshot()).state.items.some(x=>x.id===r.body.task.id),false);
});
test('INT invalid, revoked, expired and rotated credentials cannot create tasks',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot();
  assert.equal((await f.external({token:'SYNTHETIC-invalid'},task)).status,401);
  const rotated=await f.user(`${CREDS}/${c.credential.id}/rotate`,{method:'POST',body:{confirmed:true,expiresInDays:1}});assert.equal(rotated.status,200);
  assert.equal((await f.external(c,task)).status,401);
  f.clock.time+=86_400_001;assert.equal((await f.external(rotated.body,task)).status,401);
  const renewed=await f.user(`${CREDS}/${c.credential.id}/rotate`,{method:'POST',body:{confirmed:true}});assert.equal(renewed.status,200);
  assert.equal((await f.user(`${CREDS}/${c.credential.id}/revoke`,{method:'POST',body:{confirmed:true}})).status,200);
  assert.equal((await f.external(renewed.body,task)).status,401);
  assert.deepEqual((await f.snapshot()).state,before.state);
});
test('INT token subjects and idempotency keys are isolated between A/B; client identity overrides are rejected',async t=>{
  const f=await integrationFixture(t),a=await f.issue(),b=await f.issue(SUB_B),key=receiptKey();
  const [ra,rb]=await Promise.all([f.external(a,{title:'SYNTHETIC A'},{key}),f.external(b,{title:'SYNTHETIC B'},{key})]);assert.equal(ra.status,201);assert.equal(rb.status,201);assert.notEqual(ra.body.task.id,rb.body.task.id);
  assert.equal((await f.snapshot(SUB_B)).state.items.some(x=>x.id===ra.body.task.id),false);
  assert.equal((await f.external(a,task,{headers:{'X-Aetiva-Account':f.identities[SUB_B].accountId}})).status,403);
  assert.equal((await f.external(a,task,{raw:JSON.stringify({apiVersion:VERSION,task,user_id:SUB_B})})).status,400);
  const swapped={token:a.token.replace(a.credential.id,b.credential.id)};assert.equal((await f.external(swapped,task)).status,401);
  assert.equal((await f.user(`${CREDS}/${a.credential.id}/revoke`,{subject:SUB_B,method:'POST',body:{confirmed:true}})).status,404);
});
test('INT create capability cannot read State, owner credentials, assets or unrelated routes',async t=>{
  const f=await integrationFixture(t),c=await f.issue();
  assert.equal((await f.external(c,task,{method:'GET'})).status,405);
  assert.equal((await f.external(c,task,{path:'/api/state',method:'GET'})).status,401);
  assert.equal((await f.external(c,task,{path:CREDS,method:'GET'})).status,401);
  assert.equal((await f.external(c,task,{path:TASKS+'/extra'})).status,404);
  assert.equal((await f.external(c,task,{path:TASKS+'?token=SYNTHETIC'})).status,400);
  assert.equal((await f.external(c,task,{headers:{origin:'https://outside.invalid'}})).status,403);
});
test('INT actual web entry delegates only exact integration API paths; bearer cannot open assets or State',async t=>{
  const f=await integrationFixture(t),c=await f.issue();let served=0;
  const web=createWebHandler(f.config.origin,f.auth,f.handle,{fetch:async()=>{served++;return new Response('SYNTHETIC static');}});
  const headers={authorization:'Bearer '+c.token,'content-type':'application/json','Idempotency-Key':receiptKey()};
  const created=await web(new Request(f.config.origin+TASKS,{method:'POST',headers,body:JSON.stringify({apiVersion:VERSION,task})}));assert.equal(created.status,201);
  for(const route of ['/','/api/state'])assert.equal((await web(new Request(f.config.origin+route,{headers}))).status,401);
  assert.equal((await web(new Request(f.config.origin+TASKS+'/unexpected',{headers}))).status,404);assert.equal(served,0);
});
test('INT strict request validation rejects unsupported fields, invalid dates/times/numbers, malformed JSON and byte overflow',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot();
  for(const bad of [{title:''},{title:'x'.repeat(201)},{title:'SYNTHETIC\nline'},{title:'SYNTHETIC',date:'2026-02-29'},
    {title:'SYNTHETIC',date:'2026-13-01'},{title:'SYNTHETIC',time:'20:00'},{title:'SYNTHETIC',date:'today',time:'24:00'},
    {title:'SYNTHETIC',estimatedMinutes:-1},{title:'SYNTHETIC',estimatedMinutes:1.5},{title:'SYNTHETIC',priority:'urgent'},
    {title:'SYNTHETIC',done:true},{title:'SYNTHETIC',points:100}])assert.equal((await f.external(c,bad)).status,400);
  assert.equal((await f.external(c,task,{raw:'{broken'})).status,400);
  assert.equal((await f.external(c,task,{headers:{'Idempotency-Key':null}})).status,400);
  assert.equal((await f.external(c,task,{headers:{'content-type':'text/plain'}})).status,415);
  assert.equal((await f.external(c,{title:'SYNTHETIC',notes:'界'.repeat(12000)})).status,413);
  assert.deepEqual((await f.snapshot()).state,before.state);assert.equal(f.requests(),0);
});
test('INT rate budgets persist per account across keys and credentials, and reset only at server windows',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey();
  // Owner authorization used one call in the same shared budget.
  for(let i=0;i<29;i++)assert.ok([200,201].includes((await f.external(c,task,{key})).status));
  assert.equal((await f.external(c,task,{key})).status,429);assert.equal(f.requests(),1);
  f.clock.time+=61_000;assert.equal((await f.external(c,task,{key})).status,200);
  f.db.sql.prepare('UPDATE integration_limits SET day_count=200').run();assert.equal((await f.external(c,task,{key})).status,429);
  f.clock.time+=86_400_000;assert.equal((await f.external(c,task,{key})).status,200);
});
test('INT same-key concurrency creates exactly once; different keys never overwrite each other',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey(),before=await f.snapshot();
  const same=await Promise.all([f.external(c,task,{key}),f.external(c,task,{key})]);assert.deepEqual(same.map(r=>r.status).sort(),[200,201]);
  assert.equal(same[0].body.task.id,same[1].body.task.id);
  const keys=[receiptKey(),receiptKey()];const different=await Promise.all(keys.map((k,i)=>f.external(c,{title:'SYNTHETIC concurrent '+i},{key:k})));
  for(let i=0;i<2;i++)if(different[i].status===409)assert.equal((await f.external(c,{title:'SYNTHETIC concurrent '+i},{key:keys[i]})).status,201);else assert.equal(different[i].status,201);
  const after=await f.snapshot();assert.equal(after.state.items.length,before.state.items.length+3);equalUnrelated(before.state,after.state);
});
test('INT web CAS wins safely during creation, and a same-key retry retains the concurrent edit',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey(),batch=f.db.batch.bind(f.db);let injected=false;
  f.db.batch=async statements=>{if(!injected){injected=true;const s=await f.snapshot();s.state.items[0].notes='SYNTHETIC web edit';assert.equal((await f.user('/api/state',{method:'PUT',body:stateBody(s)})).status,200);}return batch(statements);};
  assert.equal((await f.external(c,task,{key})).status,409);assert.equal(f.requests(),0);
  const retry=await f.external(c,task,{key});assert.equal(retry.status,201);assert.equal((await f.snapshot()).state.items[0].notes,'SYNTHETIC web edit');
  const stale=await f.snapshot();await f.external(c,{title:'SYNTHETIC newer'});
  assert.equal((await f.user('/api/state',{method:'PUT',body:stateBody(stale)})).status,409);
});
for(const failAt of [0,1,2])test(`INT D1-compatible batch failure at ${failAt} rolls back both state and receipt`,async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot();f.db.failBatchAt=failAt;
  assert.equal((await f.external(c,task)).status,503);assert.equal(f.requests(),0);assert.deepEqual((await f.snapshot()).state,before.state);
});
test('INT a zero-row state update is an actual transaction failure, not a half-committed receipt',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot();
  f.db.sql.exec("CREATE TRIGGER SYNTHETIC_ignore BEFORE UPDATE ON life_states BEGIN SELECT RAISE(IGNORE); END;");
  assert.equal((await f.external(c,task)).status,503);assert.equal(f.requests(),0);assert.deepEqual((await f.snapshot()).state,before.state);
});
test('INT lost acknowledgement can be safely retried with the same key and never doubles the task',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey(),before=await f.snapshot();f.db.loseReceipt=true;
  const first=await f.external(c,task,{key});assert.equal(first.status,200);assert.equal(first.body.replayed,true);
  f.db.loseReceipt=false;const second=await f.external(c,task,{key});assert.equal(second.body.task.id,first.body.task.id);
  assert.equal((await f.snapshot()).state.items.length,before.state.items.length+1);assert.equal(f.requests(),1);
});
for(const action of ['revoke','rotate'])test(`INT pending create is fenced if its credential is ${action}d before the atomic write`,async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot(),batch=f.db.batch.bind(f.db);let injected=false;
  f.db.batch=async statements=>{if(!injected){injected=true;assert.equal((await f.user(`${CREDS}/${c.credential.id}/${action}`,{method:'POST',body:{confirmed:true}})).status,200);}return batch(statements);};
  assert.equal((await f.external(c,task)).status,401);assert.equal(f.requests(),0);assert.deepEqual((await f.snapshot()).state,before.state);
});
test('INT restoration changes generation, disables old tokens and prevents resurrection through old keys',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey();assert.equal((await f.external(c,task,{key})).status,201);
  f.db.sql.prepare('UPDATE recovery_guards SET generation=? WHERE subject=?').run(crypto.randomUUID(),f.identities[SUB_A].subject);
  assert.equal((await f.external(c,task)).status,409);
  const renewed=await f.user(`${CREDS}/${c.credential.id}/rotate`,{method:'POST',body:{confirmed:true}});assert.equal(renewed.status,200);
  const replay=await f.external(renewed.body,task,{key});assert.equal(replay.status,409);assert.equal(replay.body.code,'idempotency_generation_conflict');
});
test('INT configured allowlist removal invalidates an otherwise valid integration token',async t=>{
  const f=await integrationFixture(t),c=await f.issue();const restricted=createStagingHandler({...f.config,access:{...f.config.access,subjects:[SUB_B]}},f.db,f.auth,f.key,()=>f.clock.time,true);
  const r=await restricted(new Request(f.config.origin+TASKS,{method:'POST',headers:{authorization:'Bearer '+c.token,'content-type':'application/json','Idempotency-Key':receiptKey()},body:JSON.stringify({apiVersion:VERSION,task})}));assert.equal(r.status,401);
});
test('INT external SDK carries only the approved request/credentials, follows no redirects and queries no history',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),calls=[];
  const client=createIntegrationClient({token:c.token,serviceAuth:{clientId:'SYNTHETIC-client',clientSecret:'SYNTHETIC-service-only'},transport:async(input,init)=>{
    calls.push({url:String(input),method:init.method});assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
    const headers=new Headers(init.headers);assert.equal(headers.has('Cookie'),false);assert.equal(headers.get('CF-Access-Client-Id'),'SYNTHETIC-client');
    return f.handle(new Request(input,init));
  }});
  const first=await client.createTask(task,receiptKey());assert.ok(first.task.id);assert.deepEqual(calls,[{url:f.config.origin+TASKS,method:'POST'}]);
  assert.throws(()=>createIntegrationClient({origin:'https://outside.invalid',token:c.token}));
});
test('INT preserves complete JSON export/import and 93 synthetic timer sessions through task creation',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),s=await f.snapshot(),activity=s.state.timeTracking.activities[0];
  s.state.days={}; // Remove the unrelated orphan claim in the generic fixture before strict import preview.
  s.state.timeTracking.sessions=Array.from({length:93},(_,i)=>({activityId:activity.id,name:activity.name,color:activity.color,id:'SYNTHETIC-session-'+i,
    start:new Date(Date.UTC(2026,8,1,0,i*20)).toISOString(),end:new Date(Date.UTC(2026,8,1,0,i*20+10)).toISOString()}));
  // Disposable SQLite setup only: ordinary State PUT intentionally preserves server timer history.
  f.db.sql.prepare('UPDATE life_states SET data=? WHERE user_id=?').run(JSON.stringify(s.state),f.identities[SUB_A].subject);
  assert.equal((await f.user('/api/state',{method:'PUT',body:stateBody(s)})).status,200);
  const before=await f.snapshot();assert.equal((await f.external(c,task)).status,201);const after=await f.snapshot();
  equalUnrelated(before.state,after.state);assert.equal(after.state.timeTracking.sessions.length,93);
  const exported=JSON.parse(JSON.stringify(after.state));assert.deepEqual(exported,after.state);
  const preview=await f.user('/api/import/preview',{method:'POST',body:{accountId:after.accountId,state:exported}});assert.equal(preview.status,200);
});
test('INT persistent credentials and receipts survive a new repository connection without replaying a write',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),key=receiptKey(),first=await f.external(c,task,{key});assert.equal(first.status,201);
  const reopened=new LocalDatabase(path.join(f.directory,'SYNTHETIC.sqlite'),f.config.databaseId);t.after(()=>reopened.close());
  const restart=createStagingHandler(f.config,reopened,f.auth,f.key,()=>f.clock.time,true);
  const response=await restart(new Request(f.config.origin+TASKS,{method:'POST',headers:{authorization:'Bearer '+c.token,'content-type':'application/json','Idempotency-Key':key},body:JSON.stringify({apiVersion:VERSION,task})}));
  assert.equal(response.status,200);assert.equal((await response.json()).task.id,first.body.task.id);assert.equal(f.requests(),1);
});
test('INT a generation change during a pending create fences the transaction',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot(),batch=f.db.batch.bind(f.db);let injected=false;
  f.db.batch=async statements=>{if(!injected){injected=true;f.db.sql.prepare('UPDATE recovery_guards SET generation=? WHERE subject=?').run(crypto.randomUUID(),f.identities[SUB_A].subject);}return batch(statements);};
  assert.equal((await f.external(c,task)).status,409);assert.equal(f.requests(),0);assert.deepEqual((await f.snapshot()).state,before.state);
});
test('INT account credential and idempotency storage are hard-bounded without deleting replay protection',async t=>{
  const f=await integrationFixture(t),c=await f.issue(),before=await f.snapshot(),site='STAGING-'+f.config.namespace,subject=f.identities[SUB_A].subject;
  f.db.sql.prepare(`WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<99)
    INSERT INTO integration_credentials SELECT printf('00000000-0000-4000-8000-%012d',x),site,subject,generation,lower(hex(randomblob(32))),scope,label,time_zone,created_at,expires_at,revoked_at FROM n,integration_credentials WHERE id=?`).run(c.credential.id);
  const denied=await f.user(CREDS,{method:'POST',body:{confirmed:true,label:'SYNTHETIC limit',timeZone:'UTC'}});assert.equal(denied.status,409);
  f.db.sql.prepare(`WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<10000)
    INSERT INTO integration_requests SELECT ?,?,printf('%064d',x),?, ?,?,printf('SYNTHETIC-operation-%d',x),'SYNTHETIC-id','{}',0,? FROM n`)
    .run(site,subject,'b'.repeat(64),c.credential.id,before.generation,f.clock.time);
  const response=await f.external(c,task);assert.equal(response.status,409);assert.equal(response.body.code,'idempotency_ledger_full');
  assert.equal(f.requests(),10000);assert.deepEqual((await f.snapshot()).state,before.state);
});
test('INT no credentials/prose logs, training/LLM/Vault paths or UX protocol changes are introduced',()=>{
  for(const file of ['staging/integrations/handler.ts','staging/integrations/repository.ts','lib/integrations/client.ts','components/integration-credentials.tsx']){
    const text=readFileSync(file,'utf8');assert.ok(!/console\.|sendBeacon|localStorage|sessionStorage|openai|anthropic|ollama/.test(text),file);
  }
});
