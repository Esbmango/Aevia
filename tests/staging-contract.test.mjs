// Actual edac5de handler, AccessVerifier and disposable SQLite; synthetic signed JWT/JWKS only.
// This is NOT a remote D1 or genuine Access authentication test.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import path from 'node:path';import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),backend=process.env.AETIVA_REVIEWED_BACKEND,client=process.env.AETIVA_CLIENT_MODULES;
if(!backend||!client)throw Error('Use scripts/verify-staging-contract.mjs with the reviewed worktree.');
const {fixture,token,recoveryPlan,SUB_A,SUB_B}=await import(pathToFileURL(path.join(backend,'tests/staging/fixtures.mjs')).href);
const {StagingConnection}=require(path.join(client,'lib/staging-connection.js'));
const {TaskAccountSession}=require(path.join(client,'lib/task-session.js'));
async function composed(t,seed=false){
  const f=await fixture(t);if(seed){await f.seed();await f.seed(SUB_B);}
  const actor={subject:SUB_A};
  const connection=new StagingConnection({origin:f.config.origin,namespace:f.config.namespace},async(input,init={})=>{
    const headers=new Headers(init.headers);headers.set('origin',f.config.origin);headers.set('Cf-Access-Jwt-Assertion',await token(actor.subject));
    return f.handle(new Request(String(input),{...init,headers}));
  });
  const session=new TaskAccountSession(connection.fetch);return {f,actor,connection,session};
}
test('actual backend session namespace and explicit initialization compose with original TaskAccountSession',async t=>{
  const h=await composed(t);await h.connection.connect();
  await assert.rejects(h.session.read(0));await h.connection.initialize(true);
  const snapshot=await h.session.read(0);assert.equal(snapshot.accountId,h.f.identities[SUB_A].accountId);assert.equal(snapshot.revision,0);
  const saved=await h.session.write('/api/state',snapshot,h.session.lease(snapshot.accountId,0));assert.equal(saved.revision,1);
});
test('actual state/timer writes preserve checkpoint/completed steps/rewards, and A→B cannot reuse A write',async t=>{
  const h=await composed(t,true),a=await h.session.read(0),lease=h.session.lease(a.accountId,0);
  const start=await h.session.write('/api/timer',{accountId:a.accountId,revision:a.revision,action:'start',activityId:'study'},lease);
  assert.deepEqual(start.state.items,a.state.items);assert.deepEqual(start.state.days,a.state.days);
  const active=start.state.timeTracking.sessions.find(s=>s.end===null);
  const stopped=await h.session.write('/api/timer',{accountId:a.accountId,revision:start.revision,action:'stop',sessionId:active.id},lease);
  const saved=await h.session.write('/api/state',stopped,lease);assert.deepEqual(saved.state.items,a.state.items);assert.deepEqual(saved.state.days,a.state.days);
  h.actor.subject=SUB_B;await assert.rejects(h.session.write('/api/state',saved,lease));
  const b=await h.f.session(SUB_B);assert.equal(b.revision,1); // only the synthetic seed wrote B
});
test('actual restore changes generation; prior UI lease cannot write or expose the stale response',async t=>{
  const h=await composed(t,true),a=await h.session.read(0),lease=h.session.lease(a.accountId,0);
  const plan=await recoveryPlan(h.f),restored=await h.f.call('/api/backup/restore',{method:'POST',session:plan.session,body:plan.body});assert.equal(restored.status,200);
  let current;h.connection.subscribe(v=>{current=v;});
  await assert.rejects(h.session.write('/api/state',a,lease));assert.ok(current.epoch>0);
  const reread=await h.session.read(0);assert.deepEqual(reread.state,plan.preview.after);assert.ok(reread.revision>a.revision);
});
test('protocol 2 refuses the actual edac5de handshake before initialization or a state write',async t=>{
 const f=await fixture(t),requests=[];
 const {StagingConnection:Current}=require(path.join(process.env.AETIVA_PROTOCOL2_CLIENT,'lib/staging-connection.js'));
 const connection=new Current({origin:f.config.origin,namespace:f.config.namespace},async(input,init={})=>{
   requests.push([init.method??'GET',new URL(input).pathname]);
   const headers=new Headers(init.headers);headers.set('Cf-Access-Jwt-Assertion',await token(SUB_A));
   return f.handle(new Request(String(input),{...init,headers}));
 });
 t.after(()=>connection.dispose());
 await assert.rejects(connection.connect(),e=>e.code==='invalid_session');
 assert.deepEqual(requests,[['GET','/api/session']]);
 assert.equal((await f.session()).initialized,false);
});
