import test from 'node:test';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';import path from 'node:path';
import {fixture,SUB_A,SUB_B,token,backup,recoveryPlan,createStagingHandler} from './fixtures.mjs';import {capacityState} from './capacity-fixture.mjs';
import {LocalDatabase} from '../recovery/sqlite.mjs';
const require=createRequire(import.meta.url),{MAX_BODY_BYTES}=require(path.join(process.env.AETIVA_STAGING_MODULES,'staging/config.js'));
const {boundedText}=require(path.join(process.env.AETIVA_STAGING_MODULES,'staging/access.js'));
const {STAGING_STATE_BYTES}=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/staging-capacity.js'));
const {StagingConnection}=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/staging-connection.js'));
const {TaskAccountSession}=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/task-session.js'));
const migration=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/migration/package.js'));
const {identifyLegacySteps}=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/execution-loop.js'));
const byteLength=s=>new TextEncoder().encode(s).length;
const writeBody=(s,state)=>({accountId:s.accountId,revision:s.revision,taskWriteVersion:2,state});
const row=f=>f.db.sql.prepare('SELECT data,revision FROM life_states WHERE user_id=?').get(f.identities[SUB_A].subject);
async function largeFixture(t){const f=await fixture(t);await f.initialize();const s=await f.session(),state=await identifyLegacySteps(backup.exactState(capacityState()),s.accountId);const result=await f.call('/api/state',{method:'PUT',session:s,body:writeBody(s,state)});assert.equal(result.status,200,result.body.code);return f;}
async function rawCall(f,s,body){return f.handle(new Request(f.config.origin+'/api/state',{method:'PUT',duplex:'half',headers:{origin:f.config.origin,'content-type':'application/json','Cf-Access-Jwt-Assertion':await token(), 'X-Aetiva-Account':s.accountId,'X-Aetiva-Generation':s.generation,'X-Aetiva-Staging-Protocol':'aetiva-staging-2'},body}));}
const records=[];
async function measured(f,route,{subject=SUB_A,method='GET',body,session,headers={}}={}){
 const jwt=await token(subject,{aud:[f.config.access.audience]});
 const request=new Request(f.config.origin+route,{method,headers:{'Cf-Access-Jwt-Assertion':jwt,'content-type':'application/json',origin:f.config.origin,...(session?{'X-Aetiva-Account':session.accountId,'X-Aetiva-Generation':session.generation,'X-Aetiva-Staging-Protocol':'aetiva-staging-2'}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
 let queries=0;const prepare=f.db.prepare,batch=f.db.batch;
 f.db.prepare=function(sql){const statement=prepare.call(this,sql),first=statement.first,run=statement.run;statement.first=async function(){queries++;return first.call(this);};statement.run=async function(){queries++;return run.call(this);};return statement;};
 f.db.batch=async function(statements){queries++;return batch.call(this,statements);};
 const cpu=process.cpuUsage(),wall=performance.now();let response,usage,elapsed;
 try{response=await f.handle(request);usage=process.cpuUsage(cpu);elapsed=performance.now()-wall;}finally{f.db.prepare=prepare;f.db.batch=batch;}
 records.push({route,status:response.status,nodeProcessCpuMs:(usage.user+usage.system)/1000,wallMs:elapsed,requestBytes:body===undefined?0:byteLength(JSON.stringify(body)),localSqlCalls:queries});
 assert.ok(queries<=50,'SYNTHETIC measured path stays within 50 SQL binding calls; not remote quota acceptance');
 return {status:response.status,body:await response.json()};
}
test('large SYNTHETIC full write and independent restore retain all fields with generation and receipts',async t=>{
 const f=await fixture(t),target=await fixture(t,{environment:'aetiva-recovery-drill',origin:'https://aetiva-recovery-drill.synthetic.workers.dev',namespace:f.config.namespace,access:{...f.config.access,audience:'b'.repeat(64)}});
 await f.initialize();await target.initialize();await target.initialize(SUB_B);
 const s=await f.session(),state=await identifyLegacySteps(backup.exactState(capacityState()),s.accountId),body={accountId:s.accountId,revision:s.revision,taskWriteVersion:2,state};
 // Fixture setup only: ordinary PUT intentionally preserves server timer history.
 // This is NOT an import endpoint or evidence that PUT can migrate timers.
 const seeded=JSON.parse(row(f).data);seeded.timeTracking=structuredClone(state.timeTracking);
 f.db.sql.prepare('UPDATE life_states SET data=? WHERE user_id=?').run(JSON.stringify(seeded),f.identities[SUB_A].subject);
 assert.ok(new TextEncoder().encode(JSON.stringify(body)).length>504222);
 const put=await measured(f,'/api/state',{method:'PUT',session:s,body});assert.equal(put.status,200);
 const source=await f.session(),exp=await measured(f,'/api/backup/export',{method:'POST',session:source,body:{accountId:source.accountId,revision:source.revision,consented:true}});assert.equal(exp.status,200);
 const ts=await target.session(),bBefore=await target.session(SUB_B);
 const prev=await measured(target,'/api/backup/preview',{method:'POST',session:ts,body:{accountId:ts.accountId,revision:ts.revision,backup:exp.body.backup}});assert.equal(prev.status,200);
 const restoreBody={accountId:ts.accountId,revision:ts.revision,backup:exp.body.backup,intent:prev.body.intent,signature:prev.body.signature,confirmed:true};
 const restored=await measured(target,'/api/backup/restore',{method:'POST',session:ts,body:restoreBody});assert.equal(restored.status,200);
 const after=await target.session();const read=await target.call('/api/state',{session:after});assert.deepEqual(read.body.state,prev.body.after);
 const normalized=structuredClone(read.body.state);for(const item of normalized.items)item.executionRevision=state.items.find(t=>t.id===item.id).executionRevision;
 assert.deepEqual(normalized,state,'Only documented execution revision fencing changes; every other field and count matches');
 assert.equal(after.generation===ts.generation,false);assert.deepEqual(await target.session(SUB_B),bBefore);assert.deepEqual(await f.session(),source);
 const old=await target.call('/api/state',{method:'PUT',session:ts,body:{accountId:ts.accountId,revision:after.revision,taskWriteVersion:2,state}});assert.equal(old.status,409);
 const again=await target.call('/api/backup/restore',{method:'POST',session:after,body:{...restoreBody,revision:after.revision}});assert.equal(again.status,409);
 const status=await target.call('/api/backup/status',{method:'POST',session:after,body:{accountId:after.accountId,revision:after.revision,digest:exp.body.backup.sha256}});assert.equal(status.body.restored,true);
});
test('full request boundary is UTF-8 bytes, inclusive at 1 MiB, with no over-limit or malformed writes',async t=>{
 const f=await largeFixture(t),s=await f.session(),before=row(f),text=JSON.stringify(writeBody(s,JSON.parse(before.data)));
 const atLimit=text+' '.repeat(MAX_BODY_BYTES-byteLength(text));assert.equal(byteLength(atLimit),MAX_BODY_BYTES);
 assert.equal((await rawCall(f,s,atLimit)).status,200);
 const current=await f.session(),saved=row(f);
 for(const raw of [atLimit+' ',text.slice(0,-5),new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(text.slice(0,100)));c.error(Error('SYNTHETIC broken upload'));}})]){
  const result=await rawCall(f,current,raw);assert.ok([400,413].includes(result.status));assert.deepEqual(row(f),saved);
 }
 let cancelled=false;const over=new ReadableStream({pull(c){c.enqueue(new Uint8Array(65_536));},cancel(){cancelled=true;}});
 const r=await rawCall(f,current,over);assert.equal(r.status,413);assert.equal(cancelled,true);assert.deepEqual(row(f),saved);
 // Reader bound applies even with no Content-Length and multi-byte chunks split mid-codepoint.
 assert.equal(await boundedText(new Response(new Uint8Array([0xe7,0x95,0x8c])),3),'界');
 await assert.rejects(boundedText(new Response('界'),2),/payload_too_large/);
 await assert.rejects(boundedText(new Response(new Uint8Array([0xe7,0x95])),3));
});
test('partial upload retry and lost full-write response use CAS re-read, never blind duplicate execution',async t=>{
 const f=await largeFixture(t),s=await f.session(),state=JSON.parse(row(f).data);state.identity.motto='SYNTHETIC retry';const body=writeBody(s,state),before=row(f);
 assert.equal((await rawCall(f,s,JSON.stringify(body).slice(0,-3))).status,400);assert.deepEqual(row(f),before);
 // Intentionally discard the successful acknowledgement, then simulate a client retry.
 await f.call('/api/state',{method:'PUT',session:s,body});
 assert.equal((await f.call('/api/state',{method:'PUT',session:s,body})).status,409);
 const latest=await f.session(),read=await f.call('/api/state',{session:latest});assert.deepEqual(read.body.state,state);assert.equal(latest.revision,s.revision+1);
});
test('large writes reject wrong accounts, legacy protocol, stale revisions and concurrent overwrites',async t=>{
 const f=await largeFixture(t);await f.initialize(SUB_B);const s=await f.session(),b=await f.session(SUB_B),state=JSON.parse(row(f).data),before=row(f);
 const wrong=writeBody(s,state);
 assert.equal((await f.call('/api/state',{method:'PUT',subject:SUB_B,session:s,body:wrong})).status,409);
 assert.equal((await f.call('/api/state',{method:'PUT',session:s,body:{...wrong,accountId:b.accountId}})).status,409);
 const legacy={...wrong};delete legacy.taskWriteVersion;assert.equal((await f.call('/api/state',{method:'PUT',session:s,body:legacy})).status,400);
 assert.deepEqual(row(f),before);
 const candidates=['SYNTHETIC winner 1','SYNTHETIC winner 2'].map(motto=>({...state,identity:{...state.identity,motto}}));
 const results=await Promise.all(candidates.map(state=>f.call('/api/state',{method:'PUT',session:s,body:writeBody(s,state)})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal((await f.session()).revision,s.revision+1);
 assert.equal((await f.session(SUB_B)).revision,b.revision);
});
test('large backups reject digest/source/account mismatches and expired previews without changing state',async t=>{
 const f=await largeFixture(t);await f.initialize(SUB_B);const plan=await recoveryPlan(f),before=row(f),s=plan.session;
 const changed=structuredClone(plan.backup);changed.payload.state.identity.motto='SYNTHETIC corrupted';
 const preview=backup=>f.call('/api/backup/preview',{method:'POST',session:s,body:{accountId:s.accountId,revision:s.revision,backup}});
 assert.equal((await preview(changed)).body.code,'integrity_failed');
 const foreign=structuredClone(plan.backup);foreign.payload.source.site='STAGING-'+crypto.randomUUID();foreign.sha256=await backup.hash(foreign.payload);
 assert.equal((await preview(foreign)).body.code,'backup_owner_mismatch');
 const b=await f.session(SUB_B);assert.equal((await f.call('/api/backup/preview',{method:'POST',subject:SUB_B,session:b,body:{accountId:b.accountId,revision:b.revision,backup:plan.backup}})).status,403);
 f.clock.time+=300_000;assert.equal((await f.call('/api/backup/restore',{method:'POST',session:s,body:plan.body})).body.code,'preview_expired');assert.deepEqual(row(f),before);
 assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM restore_receipts').get().n,0);
});
test('large restore rolls back each transaction boundary and resolves a lost receipt across handler/database restart',async t=>{
 const f=await largeFixture(t),plan=await recoveryPlan(f),before=row(f);
 for(const index of [0,1,2]){f.db.failBatchAt=index;const result=await f.call('/api/backup/restore',{method:'POST',session:plan.session,body:plan.body});assert.equal(result.status,503);assert.deepEqual(row(f),before);assert.equal(f.db.sql.prepare('SELECT count(*) AS n FROM restore_receipts').get().n,0);}
 f.db.failBatchAt=-1;f.db.loseReceipt=true;assert.equal((await f.call('/api/backup/restore',{method:'POST',session:plan.session,body:plan.body})).status,503);f.db.loseReceipt=false;
 const reopened=new LocalDatabase(f.db.file,f.config.databaseId);
 try{
  const handle=createStagingHandler(f.config,reopened,f.auth,f.key,()=>f.clock.time);
  const response=await handle(new Request(f.config.origin+'/api/session',{headers:{'Cf-Access-Jwt-Assertion':await token()}})),fresh=await response.json();
  assert.notEqual(fresh.generation,plan.session.generation);assert.equal(fresh.revision,plan.session.revision+1);
  const status=await f.call('/api/backup/status',{method:'POST',session:fresh,body:{accountId:fresh.accountId,revision:fresh.revision,digest:plan.backup.sha256}});assert.equal(status.body.restored,true);
  assert.deepEqual(JSON.parse(row(f).data),plan.preview.after);
  assert.equal((await f.call('/api/backup/restore',{method:'POST',session:fresh,body:{...plan.body,revision:fresh.revision}})).status,409);
 }finally{reopened.close();}
});
test('concurrent update invalidates a large restore approval; fresh preview can retry without deleting state',async t=>{
 const f=await largeFixture(t),plan=await recoveryPlan(f),state=JSON.parse(row(f).data);state.identity.motto='SYNTHETIC concurrent change';
 assert.equal((await f.call('/api/state',{method:'PUT',session:plan.session,body:writeBody(plan.session,state)})).status,200);
 const changed=row(f),s=await f.session();assert.equal((await f.call('/api/backup/restore',{method:'POST',session:s,body:{...plan.body,revision:s.revision}})).status,409);assert.deepEqual(row(f),changed);
 const preview=await f.call('/api/backup/preview',{method:'POST',session:s,body:{accountId:s.accountId,revision:s.revision,backup:plan.backup}});
 assert.equal(preview.status,200);assert.equal((await f.call('/api/backup/restore',{method:'POST',session:s,body:{...plan.body,revision:s.revision,intent:preview.body.intent,signature:preview.body.signature}})).status,200);
});
test('state budget reserves restore envelope headroom and rejects over-capacity state without deleting history',async t=>{
 const f=await largeFixture(t),s=await f.session(),before=row(f),state=capacityState(STAGING_STATE_BYTES+3);
 const body=writeBody(s,state);assert.ok(byteLength(JSON.stringify(body))<MAX_BODY_BYTES);
 assert.equal((await f.call('/api/state',{method:'PUT',session:s,body})).status,413);assert.deepEqual(row(f),before);
 const largeBackup=await backup.makeBackup(state,{site:'STAGING-'+f.config.namespace,account:s.accountId,database:f.config.databaseId,revision:s.revision,generation:s.generation},true,f.clock.time);
 assert.equal((await f.call('/api/backup/preview',{method:'POST',session:s,body:{accountId:s.accountId,revision:s.revision,backup:largeBackup}})).status,413);assert.deepEqual(row(f),before);
});
test('capacity applies to retained server timers and post-restore revision fencing, not just incoming state',async t=>{
 const f=await largeFixture(t),s=await f.session(),stored=JSON.parse(row(f).data);stored.timeTracking=capacityState().timeTracking;
 f.db.sql.prepare('UPDATE life_states SET data=? WHERE user_id=?').run(JSON.stringify(stored),f.identities[SUB_A].subject);
 const before=row(f),timerBytes=byteLength(JSON.stringify(stored.timeTracking.sessions))-2,idBytes=byteLength(JSON.stringify(await identifyLegacySteps(capacityState(),s.accountId)))-byteLength(JSON.stringify(capacityState())),incoming=await identifyLegacySteps(capacityState(STAGING_STATE_BYTES-1_000+timerBytes-idBytes),s.accountId);incoming.timeTracking.sessions=[];
 assert.ok(byteLength(JSON.stringify(incoming))<STAGING_STATE_BYTES);
 assert.equal((await f.call('/api/state',{method:'PUT',session:s,body:writeBody(s,incoming)})).status,413);assert.deepEqual(row(f),before);
 const edge=capacityState(STAGING_STATE_BYTES-10);for(const item of edge.items)item.executionRevision=9;
 assert.ok(byteLength(JSON.stringify(edge))<=STAGING_STATE_BYTES);
 const file=await backup.makeBackup(edge,{site:'STAGING-'+f.config.namespace,account:s.accountId,database:f.config.databaseId,revision:s.revision,generation:s.generation},true,f.clock.time);
 assert.equal((await f.call('/api/backup/preview',{method:'POST',session:s,body:{accountId:s.accountId,revision:s.revision,backup:file}})).status,413);assert.deepEqual(row(f),before);
});
test('original TaskAccountSession and staging transport accept a large confirmed write, retain failed drafts and isolate account switches',async t=>{
 const f=await fixture(t);await f.initialize();await f.initialize(SUB_B);let actor=SUB_A,lose=false;
 const connection=new StagingConnection({origin:f.config.origin,namespace:f.config.namespace},async(url,init={})=>{
  const headers=new Headers(init.headers);headers.set('origin',f.config.origin);headers.set('Cf-Access-Jwt-Assertion',await token(actor));
  const response=await f.handle(new Request(String(url),{...init,headers}));if(lose&&init.method==='PUT'){lose=false;throw Error('SYNTHETIC lost response');}return response;
 });
 t.after(()=>connection.dispose());await connection.connect();const session=new TaskAccountSession(connection.fetch),snapshot=await session.read(0),lease=session.lease(snapshot.accountId,0),draft={...snapshot,state:await identifyLegacySteps(capacityState(),snapshot.accountId)};
 const saved=await session.write('/api/state',draft,lease);assert.equal(saved.state.items.length,112);assert.deepEqual(saved.state.items,draft.state.items);
 const retryDraft={...saved,state:structuredClone(saved.state)};retryDraft.state.identity.motto='SYNTHETIC keep draft';const untouched=structuredClone(retryDraft);
 lose=true;await assert.rejects(session.write('/api/state',retryDraft,lease));assert.deepEqual(retryDraft,untouched);
 const reread=await session.read(0);assert.equal(reread.revision,saved.revision+1);assert.equal(reread.state.identity.motto,retryDraft.state.identity.motto);
 actor=SUB_B;await assert.rejects(session.write('/api/state',reread,lease));assert.equal((await f.session(SUB_B)).revision,0);
});
test('large v14-shaped SYNTHETIC conversion preserves 112 records and 617 explicit additions through actual recovery HTTP',async t=>{
 const f=await fixture(t);await f.initialize();const s=await f.session(),original=capacityState();
 for(const task of original.items)delete task.recoveryCheckpoint;
 for(const day of Object.values(original.days))for(const task of day.missions)delete task.recoveryCheckpoint;
 const prepared=await migration.prepareMigration(original,{origin:'https://life-ops-ethan-0917.esbmango.chatgpt.site',profile:'v14-8ef8ec6-model2',account:s.accountId,revision:null,evidence:'SYNTHETIC'},true,f.clock.time);
 assert.equal(prepared.payload.additions.length,617);await migration.validateMigration(prepared,f.clock.time);
 const state=prepared.payload.state;
 // SYNTHETIC destination mapping only. The real-manifest import guard remains disabled.
 const file=await backup.makeBackup(state,{site:'STAGING-'+f.config.namespace,account:s.accountId,database:f.config.databaseId,revision:s.revision,generation:s.generation},true,f.clock.time);
 const previewBody={accountId:s.accountId,revision:s.revision,backup:file};assert.ok(byteLength(JSON.stringify(previewBody))>504222);
 const preview=await f.call('/api/backup/preview',{method:'POST',session:s,body:previewBody});assert.equal(preview.status,200);
 assert.equal((await f.call('/api/backup/restore',{method:'POST',session:s,body:{...previewBody,intent:preview.body.intent,signature:preview.body.signature,confirmed:true}})).status,200);
 const after=(await f.call('/api/state',{session:await f.session()})).body.state;assert.deepEqual(after,await identifyLegacySteps(preview.body.after,s.accountId));
 const normalized=JSON.parse(row(f).data);for(let i=0;i<normalized.items.length;i++)normalized.items[i].executionRevision=state.items[i].executionRevision;
 assert.deepEqual(normalized,state);const result=await migration.reconcile(prepared,normalized);assert.equal(result.exact,true);
 assert.deepEqual(result.counts,{items:112,completed:51,steps:89,completedSteps:45,checkpoints:0,days:55,growth:1,timers:93});
});
test.after(()=>{console.log('SYNTHETIC_NODE_CAPACITY_METRICS '+JSON.stringify({interpretation:'Node process CPU and wall time; NOT Cloudflare Workers CPU',records}));});

test('three independent client sessions skip step 2, resume by ID, recover a lost response and finish only on explicit command',async t=>{
 const {startTask,pauseTask,resumeTask,completeStep,completeTask,newStep}=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/execution-loop.js'));
 const {itemSchema}=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/life.js'));
 const f=await fixture(t);await f.initialize();
 function device(){
   let loseAck=false;
   const connection=new StagingConnection({origin:f.config.origin,namespace:f.config.namespace},async(url,init={})=>{
     const headers=new Headers(init.headers);headers.set('origin',f.config.origin);headers.set('Cf-Access-Jwt-Assertion',await token());
     const r=await f.handle(new Request(String(url),{...init,headers}));
     if(loseAck&&init.method==='PUT'){loseAck=false;throw Error('SYNTHETIC lost acknowledgement');}return r;
   });
   const session=new TaskAccountSession(connection.fetch);t.after(()=>{session.dispose();connection.dispose();});
   return {read:()=>session.read(0),lose:()=>{loseAck=true;},write:(snapshot,task)=>{
     const others=snapshot.state.items.filter(i=>i.id!==task.id);
     return session.write('/api/state',{...snapshot,state:{...snapshot.state,items:[...others,task]}},session.lease(snapshot.accountId,0));
   }};
 }
 const mac=device(),android=device(),ios=device(),now=f.clock.time;
 const task=itemSchema.parse({id:'SYNTHETIC-handoff',kind:'todo',title:'SYNTHETIC goal',subtasks:[{...newStep('same'),done:true},newStep('same'),newStep('same')]});
 const id=task.subtasks[2].id,get=s=>s.state.items.find(i=>i.id===task.id);
 let a=await mac.write(await mac.read(),task);
 a=await mac.write(a,startTask(get(a),id,now));
 assert.equal(get(await device().read()).executionClock.currentStepId,id);
 const paused=await mac.write(a,pauseTask(get(a),now+2000));
 const b=await android.read();assert.deepEqual(get(b),get(paused));
 const running=await android.write(b,resumeTask(get(b),id,now+8000));
 await assert.rejects(mac.write(paused,resumeTask(get(paused),task.subtasks[1].id,now+9000)));
 let c=await ios.read();assert.deepEqual(get(c),get(running));
 const finished=completeStep(get(c),id,now+9000);
 ios.lose();await assert.rejects(ios.write(c,finished));await assert.rejects(ios.write(c,finished));
 c=await ios.read();
 assert.deepEqual(get(c).subtasks.map(x=>x.done),[true,false,true]);assert.equal(get(c).done,false);
 assert.equal(get(c).executionClock.accumulatedDuration,3000);
 const final=await ios.write(c,completeTask(get(c),'2026-11-07',now+10000));
 assert.equal(get(final).done,true);assert.equal(get(final).executionClock.accumulatedDuration,4000);
 assert.deepEqual(get(await mac.read()),get(final));assert.deepEqual(get(await android.read()),get(final));
 assert.deepEqual(final.state.timeTracking,a.state.timeTracking);
});

test('restoring an enriched running task into an independent resource fences old writers and freezes elapsed time',async t=>{
 const f=await largeFixture(t),s=await f.session(),state=JSON.parse(row(f).data);
 const {resumeTask,startTask}=require(path.join(process.env.AETIVA_STAGING_MODULES,'lib/execution-loop.js'));
 const i=state.items.findIndex(task=>task.execution==='blocked'&&task.subtasks.some(step=>!step.done));
 // Capacity data can contain a blocked task with no unfinished steps. It still supports a task-level interval.
 const pos=i>=0?i:state.items.findIndex(task=>task.execution==='blocked'),task=state.items[pos],id=task.subtasks.find(s=>!s.done)?.id??null;
 state.items[pos]=resumeTask(task,id,f.clock.time);assert.equal((await f.call('/api/state',{method:'PUT',session:s,body:writeBody(s,state)})).status,200);
 const source=await f.session(),exp=await f.call('/api/backup/export',{method:'POST',session:source,body:{accountId:source.accountId,revision:source.revision,consented:true}});
 assert.equal(exp.status,200);const drill=await fixture(t,{environment:'aetiva-recovery-drill',origin:'https://aetiva-recovery-drill.synthetic.workers.dev',namespace:f.config.namespace});
 await drill.initialize();const old=await drill.session(),body={accountId:old.accountId,revision:old.revision,backup:exp.body.backup};
 const preview=await drill.call('/api/backup/preview',{method:'POST',session:old,body});assert.equal(preview.status,200);
 const expected=preview.body.after.items[pos];assert.equal(expected.execution,'blocked');assert.equal(expected.executionClock.activeSessionId,null);
 assert.equal(expected.executionClock.currentStepId,id);assert.equal(expected.executionClock.accumulatedDuration,state.items[pos].executionClock.accumulatedDuration);
 const result=await drill.call('/api/backup/restore',{method:'POST',session:old,body:{...body,intent:preview.body.intent,signature:preview.body.signature,confirmed:true}});
 assert.equal(result.status,200);const fresh=await drill.session();assert.notEqual(fresh.generation,old.generation);
 assert.deepEqual((await drill.call('/api/state',{session:fresh})).body.state,preview.body.after);
 assert.equal((await drill.call('/api/state',{method:'PUT',session:old,body:writeBody(fresh,state)})).status,409);
 assert.deepEqual(JSON.parse(row(f).data),state);
});
