// Entirely SYNTHETIC. No remote resource, credentials, personal file or model call.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fixture,taskState,SUB_B,backup} from './fixtures.mjs';
const require=createRequire(import.meta.url),root=process.env.AETIVA_STAGING_MODULES;
const {importState,verifySavedBackup,readImportFile}=require(path.join(root,'lib/json-import.js'));
const {itemSchema}=require(path.join(root,'lib/life.js'));
function state(){
 const s=taskState('SYNTHETIC imported');s.days={};
 const mission=itemSchema.parse({id:'SYNTHETIC-deleted-mission-1',kind:'mission',title:'SYNTHETIC historical'});
 for(let n=0;n<56;n++){const day=new Date(Date.UTC(2026,7,1+n)).toISOString().slice(0,10);s.days[day]={missions:[mission],claims:{[mission.id]:{points:2,level:2}}};}
 const a=s.timeTracking.activities[0];
 s.timeTracking.sessions=Array.from({length:93},(_,n)=>({id:'SYNTHETIC-timer-'+n,activityId:a.id,name:a.name,color:a.color,
 start:new Date(Date.UTC(2026,8,1,0,n*20)).toISOString(),end:new Date(Date.UTC(2026,8,1,0,n*20+10)).toISOString()}));
 while(s.items.length<113)s.items.push(itemSchema.parse({id:'SYNTHETIC-item-'+s.items.length,kind:'todo',title:'SYNTHETIC filler',notes:'SYNTHETIC content '.repeat(320)}));
 return s;
}
async function setup(t){const f=await fixture(t);await f.seed();await f.initialize(SUB_B);
 const subject=f.identities['SYNTHETIC-A'].subject,row=f.db.sql.prepare('SELECT data FROM life_states WHERE user_id=?').get(subject),s=JSON.parse(row.data);
 s.days={};f.db.sql.prepare('UPDATE life_states SET data=? WHERE user_id=?').run(JSON.stringify(s),subject);
 return f;}
async function preview(f,s=state()){const session=await f.session();const p=await f.call('/api/import/preview',{method:'POST',session,body:{accountId:session.accountId,revision:session.revision,state:s}});return {session,p,s};}
async function commit(f,{session,p,s},changes={}){return f.call('/api/import/commit',{method:'POST',session,body:{accountId:session.accountId,revision:session.revision,state:s,approval:p.body.approval,signature:p.body.signature,savedBackupDigest:p.body.backup.sha256,confirmed:true,...changes}});}
test('SYNTHETIC complete import >504222 bytes: preview has no writes, 93 timers survive, restore receipt fences all old writers',async t=>{
 const f=await setup(t),before=await f.db.sql.prepare('SELECT * FROM life_states').all(),b=await f.session(SUB_B),p=await preview(f);
 assert.ok(Buffer.byteLength(JSON.stringify(p.s))>504222);assert.equal(p.p.status,200);assert.deepEqual(f.db.sql.prepare('SELECT * FROM life_states').all(),before);
 assert.equal(p.p.body.after.items,113);assert.equal(p.p.body.after.days,56);assert.equal(p.p.body.after.sessions,93);
 assert.equal(await verifySavedBackup(JSON.stringify(p.p.body.backup),p.p.body.backup),p.p.body.backup.sha256);
 const done=await commit(f,p);assert.equal(done.status,200);assert.notEqual(done.body.generation,p.session.generation);
 const session=await f.session(),r=await f.call('/api/state',{session});
 assert.deepEqual(r.body.state.timeTracking,p.s.timeTracking);assert.deepEqual(r.body.state.days,p.s.days);
 assert.deepEqual(r.body.state.growth,p.s.growth);assert.deepEqual(r.body.state.identity,p.s.identity);assert.deepEqual(r.body.state.settings,p.s.settings);
 assert.equal(r.body.state.items.some(x=>x.id==='SYNTHETIC-deleted-mission-1'),false);
 const {identifyLegacySteps}=require(path.join(root,'lib/execution-loop.js'));
 const enriched=await identifyLegacySteps(p.s,session.accountId);
 r.body.state.items.forEach((x,n)=>assert.deepEqual({...x,executionRevision:p.s.items[n].executionRevision},enriched.items[n]));
 assert.deepEqual(await f.session(SUB_B),b);
 assert.equal((await f.call('/api/state',{method:'PUT',session:p.session,body:{accountId:p.session.accountId,revision:session.revision,taskWriteVersion:2,state:p.s}})).status,409);
 assert.equal((await preview(f,p.s)).p.body.code,'backup_already_restored');
 // The saved cloud backup is restorable through this same feature, not a JSON download with no recovery route.
 const rollback=await preview(f,p.p.body.backup);assert.equal(rollback.p.status,200);
 assert.equal((await commit(f,rollback)).status,200);
 const restored=(await f.call('/api/state',{session:await f.session()})).body.state;
 assert.deepEqual(restored.timeTracking,p.p.body.backup.payload.state.timeTracking);
});
test('strict local/server validation rejects malformed JSON, defaults, duplicates, unknown fields and invalid references without logging prose',async t=>{
 const f=await setup(t);
 await assert.rejects(readImportFile({size:1,text:async()=>'{'}),/invalid_json/);
 for(const mutate of [s=>{delete s.settings;},s=>{s.modelVersion=1;},s=>{s.user_id='SYNTHETIC-forged';},s=>s.items.push(s.items[0]),
 s=>{s.items[0].link='SYNTHETIC-missing';},s=>{s.timeTracking.sessions[0].activityId='SYNTHETIC-missing';},s=>{s.days[Object.keys(s.days)[0]].claims.missing={level:1,points:1};}]){
  const s=state();mutate(s);assert.throws(()=>importState(s));const p=await preview(f,s);assert.equal(p.p.status,400);
  assert.ok(!JSON.stringify(p.p.body).includes('SYNTHETIC content'));
 }
 const s=state();s.items[0].notes='SYNTHETIC'.repeat(200000);assert.throws(()=>importState(s),/payload_too_large/);
 assert.equal((await preview(f,s)).p.status,413);
});
test('unauthorized, cross-account source and forged approval or saved-backup acknowledgement cannot import',async t=>{
 const f=await setup(t),p=await preview(f);assert.equal(p.p.status,200);
 const no=await f.call('/api/import/preview',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':null},body:{}});assert.equal(no.status,401);
 assert.equal((await commit(f,p,{savedBackupDigest:'0'.repeat(64)})).status,400);
 const edited=structuredClone(p.p.body.approval);edited.intent.target.account=(await f.session(SUB_B)).accountId;
 assert.equal((await commit(f,p,{approval:edited})).status,400);
 const b=await f.session(SUB_B);
 const foreign=await f.call('/api/import/preview',{method:'POST',session:b,subject:SUB_B,body:{accountId:b.accountId,revision:b.revision,state:p.p.body.backup}});
 assert.equal(foreign.status,403);
 await assert.rejects(verifySavedBackup(JSON.stringify({...p.p.body.backup,sha256:'0'.repeat(64)}),p.p.body.backup));
 assert.equal((await commit(f,p,{confirmed:false})).status,400);
});
test('CAS conflicts, expired previews, active timers, and database failures leave complete state intact; retry and lost-response reconciliation are safe',async t=>{
 const f=await setup(t),p=await preview(f),before=f.db.sql.prepare('SELECT * FROM life_states').all();
 for(const stage of [0,1,2]){f.db.failBatchAt=stage;assert.equal((await commit(f,p)).status,503);assert.deepEqual(f.db.sql.prepare('SELECT * FROM life_states').all(),before);}
 f.db.failBatchAt=-1;f.db.loseReceipt=true;assert.equal((await commit(f,p)).status,503);f.db.loseReceipt=false;
 assert.equal((await commit(f,p)).status,409);assert.equal((await preview(f,p.s)).p.body.code,'backup_already_restored');
 const p2=await preview(f,{...p.s,identity:{...p.s.identity,motto:'SYNTHETIC next'}});assert.equal(p2.p.status,200);
 const a=f.identities['SYNTHETIC-A'].subject;f.db.sql.prepare('UPDATE life_states SET revision=revision+1 WHERE user_id=?').run(a);
 assert.equal((await commit(f,p2)).status,409);
 const p3=await preview(f,{...p.s,identity:{...p.s.identity,motto:'SYNTHETIC expiry'}});f.clock.time+=300001;
 assert.equal((await commit(f,p3)).body.code,'preview_expired');
 const running=state();running.timeTracking.sessions.at(-1).end=null;
 assert.throws(()=>backup.restoredState(state(),running),/active_timer/);
});

test('a pre-upgrade import receipt fences replay of the same legacy file after the writer upgrade',async t=>{
 const f=await setup(t),legacy=state(),p=await preview(f,legacy);
 assert.equal(p.p.status,200);
 // Reconstruct the historic v15 import identifier independently from the new format selector.
 const digest=await backup.hash(legacy);
 const id=digest.slice(0,8)+'-'+digest.slice(8,12)+'-4'+digest.slice(13,16)+'-a'+digest.slice(17,20)+'-'+digest.slice(20,32);
 const payload={format:'aetiva-task-backup-poc',version:1,contract:'v15-taskWriteVersion-1',backupId:id,createdAt:'2000-01-01T00:00:00.000Z',
   source:{site:'STAGING-'+f.config.namespace,account:p.session.accountId,database:f.config.databaseId,revision:0,generation:id},state:legacy};
 assert.equal(p.p.body.approval.intent.backupDigest,await backup.hash(payload));
 assert.equal((await commit(f,p)).status,200);
 assert.equal((await preview(f,legacy)).p.body.code,'backup_already_restored');
});
