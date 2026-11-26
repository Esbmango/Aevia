import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {StagingConnection,STAGING_PROTOCOL,STAGING_BODY_BYTES,type StagingView} from '../../lib/staging-connection';
import {TaskAccountSession} from '../../lib/task-session';
import {initialState,itemSchema} from '../../lib/life';
import {currentBehavioralAccount} from '../../lib/behavior/browser-session';
import {homeSource} from './source';

// Entire identity/server fixture is SYNTHETIC; does not validate Cloudflare JWT/D1 or real accounts.
const namespace='30000000-0000-4000-8000-000000000001',g1='30000000-0000-4000-8000-000000000002',g2='30000000-0000-4000-8000-000000000003';
const A='u_'+'a'.repeat(64),B='u_'+'b'.repeat(64),origin='https://aetiva-staging.synthetic.workers.dev';
function deferred(){let resolve!:()=>void;return {promise:new Promise<void>(r=>{resolve=r;}),resolve:()=>resolve()};}
function harness(initialized=true) {
  const state=initialState();state.items=[itemSchema.parse({id:'SYNTHETIC-task',kind:'todo',title:'SYNTHETIC task',subtasks:[{title:'SYNTHETIC same',done:true},{title:'SYNTHETIC same',done:false}],points:9})];
  const h={accountId:A,generation:g1,namespace,initialized,revision:initialized?0:null as number|null,state,identityOffline:false,fail:false,lose:false,hold:null as ReturnType<typeof deferred>|null,before:null as null|(()=>void),corrupt:false,calls:[] as {path:string;init:RequestInit}[]};
  // Matches edac5de staging/handler.ts: repository.site, not config.namespace.
  const meta=()=>({accountId:h.accountId,generation:h.generation,namespace:'STAGING-'+h.namespace,initialized:h.initialized,revision:h.revision,taskWriteVersion:2,stagingProtocol:STAGING_PROTOCOL});
  const network:typeof fetch=async(input,init={})=>{
    const path=new URL(String(input)).pathname;h.calls.push({path,init});
    assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
    if(path==='/api/session'){if(h.identityOffline)throw Error('SYNTHETIC offline');return Response.json(meta());}
    const headers=new Headers(init.headers);
    assert.equal(headers.get('X-Aetiva-Staging-Protocol'),STAGING_PROTOCOL);
    if(headers.get('X-Aetiva-Account')!==h.accountId||headers.get('X-Aetiva-Generation')!==h.generation)return Response.json({code:'account_changed'},{status:409});
    if(h.hold)await h.hold.promise;
    h.before?.();
    if(h.fail)return Response.json({code:'storage_or_service_unavailable'},{status:503});
    const body=init.body?JSON.parse(String(init.body)):null;
    if(path==='/api/state/initialize'){
      assert.equal(body.confirmed,true);assert.equal(body.revision,null);
      if(h.initialized)return Response.json({code:'already_initialized'},{status:409});h.initialized=true;h.revision=0;
    } else if(init.method!=='GET'){
      if(body.revision!==h.revision)return Response.json({code:'revision_conflict'},{status:409});
      if(body.state)h.state=body.state;h.revision!++;
      if(h.lose){h.lose=false;throw Error('SYNTHETIC committed, acknowledgement lost');}
    }
    return Response.json({...meta(),...(h.corrupt?{generation:g2}:{}),state:h.state});
  };
  const connection=new StagingConnection({origin,namespace},network);
  let view:StagingView={epoch:0,status:'checking',message:''};connection.subscribe(v=>{view=v;});
  const session=new TaskAccountSession(connection.fetch);
  return {h,connection,session,view:()=>view};
}
const identity=(c:StagingConnection)=>c.fetch('/api/behavior-identity');
test('04C authenticated synthetic session is adapted for the unchanged TaskAccountSession',async()=>{
  const t=harness(),snapshot=await t.session.read(0);
  assert.equal(snapshot.accountId,A);assert.equal(snapshot.state.items[0].subtasks[0].done,true);
  const before=structuredClone(snapshot.state);const lease=t.session.lease(A,0)!;
  const result=await t.session.write('/api/state',{...snapshot,state:before},lease);
  assert.equal(result.revision,1);assert.deepEqual(result.state,before);assert.equal(result.state.items[0].done,false);
  assert.ok(t.h.calls.every(c=>!['/api/behavior-identity','/signin-with-chatgpt'].includes(c.path)));
});
test('04C read and retry never initialize; only an explicit confirmation can create data',async()=>{
  const t=harness(false);await t.connection.connect();assert.equal(t.view().status,'initialization-required');
  await assert.rejects(t.session.read(0));await t.connection.connect();
  assert.ok(t.h.calls.every(c=>c.path==='/api/session'));
  await assert.rejects(t.connection.initialize(false));assert.equal(t.h.initialized,false);
  await t.connection.initialize(true);assert.equal(t.h.calls.filter(c=>c.path==='/api/state/initialize').length,1);
  await assert.rejects(t.connection.initialize(true));assert.equal(t.h.calls.filter(c=>c.path==='/api/state/initialize').length,1);
  const snapshot=await t.session.read(0);assert.equal(snapshot.revision,0);
});
test('04C every state/timer writer uses a fresh account and recovery generation handshake',async()=>{
  const t=harness();for(const [path,method,extra] of [['/api/state','PUT',{state:t.h.state}],['/api/timer','POST',{action:'activity',activity:{}}]] as const){
    const response=await t.connection.fetch(path,{method,body:JSON.stringify({accountId:A,revision:t.h.revision,taskWriteVersion:2,...extra})});assert.equal(response.status,200);
  }
  for(const c of t.h.calls.filter(c=>c.path!=='/api/session')){const hd=new Headers(c.init.headers);assert.equal(hd.get('X-Aetiva-Account'),A);assert.equal(hd.get('X-Aetiva-Generation'),g1);}
});
test('04C CAS conflicts preserve the candidate and never automatically replay the writer',async()=>{
  const t=harness(),snapshot=await t.session.read(0),candidate=structuredClone(snapshot);t.h.revision=2;
  await assert.rejects(t.session.write('/api/state',candidate,t.session.lease(A,0)!),/另一窗口/);
  assert.deepEqual(candidate,snapshot);assert.equal(t.h.calls.filter(c=>c.init.method==='PUT').length,0);
});
test('04C UTF-8 byte limit catches multi-byte prose before any data transfer',async()=>{
  const t=harness(),body=JSON.stringify({accountId:A,revision:0,taskWriteVersion:2,state:{text:'界'.repeat(Math.floor(STAGING_BODY_BYTES/2))}});
  assert.ok(body.length<STAGING_BODY_BYTES);assert.ok(new TextEncoder().encode(body).length>STAGING_BODY_BYTES);
  assert.equal((await t.connection.fetch('/api/state',{method:'PUT',body})).status,413);
  assert.ok(t.h.calls.every(c=>c.path==='/api/session'));
});
test('04C stale body identity and missing protocol version cannot authorize writes',async()=>{
  const t=harness();
  for(const body of [{accountId:B,revision:0,taskWriteVersion:2},{accountId:A,revision:0}])assert.equal((await t.connection.fetch('/api/state',{method:'PUT',body:JSON.stringify(body)})).status,409);
  assert.ok(t.h.calls.every(c=>c.path==='/api/session'));
});
test('04C account switching and recovery generation changes invalidate the composition epoch',async()=>{
  const t=harness();await identity(t.connection);const first=t.view().epoch;
  t.h.accountId=B;await assert.rejects(identity(t.connection),/scope_changed/);assert.ok(t.view().epoch>first);
  const second=t.view().epoch;t.h.generation=g2;
  await assert.rejects(identity(t.connection),/scope_changed/);assert.ok(t.view().epoch>second);
  const response=await identity(t.connection);assert.equal((await response.json() as {userId:string}).userId,B);
});
test('04C a delayed old generation response cannot refill the current UI',async()=>{
  const t=harness();await t.connection.connect();t.h.hold=deferred();
  const pending=t.connection.fetch('/api/state',{method:'GET'});const reject=assert.rejects(pending);
  // Wait until the request has entered the synthetic transport, not a wall-clock sleep.
  while(!t.h.calls.some(c=>c.path==='/api/state'))await new Promise<void>(r=>setImmediate(r));
  t.h.generation=g2;await assert.rejects(t.connection.connect());t.h.hold.resolve();await reject;
});
test('04C recovery during a response and wrong response metadata are rejected',async()=>{
  const t=harness();await t.connection.connect();t.h.before=()=>{t.h.generation=g2;};
  await assert.rejects(t.connection.fetch('/api/state',{method:'GET'}));
  const s=harness();s.h.corrupt=true;await assert.rejects(s.connection.fetch('/api/state',{method:'GET'}),/invalid_response_scope/);assert.equal(s.view().status,'unavailable');
});
test('04C unavailable identity conceals UI while preserving same-account in-memory drafts',async()=>{
  const t=harness();await t.connection.connect();const epoch=t.view().epoch;t.h.identityOffline=true;
  await assert.rejects(t.connection.connect());assert.equal(t.view().status,'unavailable');assert.equal(t.view().epoch,epoch);
  t.h.identityOffline=false;await t.connection.connect();assert.equal(t.view().epoch,epoch);assert.equal(t.view().status,'ready');
});
test('04C failed save and lost acknowledgement do not retry or change points/checkpoints',async()=>{
  const t=harness(),snapshot=await t.session.read(0),candidate=structuredClone(snapshot);t.h.fail=true;
  await assert.rejects(t.session.write('/api/state',candidate,t.session.lease(A,0)!));assert.deepEqual(candidate,snapshot);
  t.h.fail=false;t.h.lose=true;
  await assert.rejects(t.session.write('/api/state',candidate,t.session.lease(A,0)!));assert.equal(t.h.revision,1);
  const reread=await t.session.read(0);assert.deepEqual(reread.state,candidate.state);assert.equal(reread.revision,1);
  assert.equal(t.h.calls.filter(c=>c.init.method==='PUT').length,2);
});
test('04C namespace mismatch, invalid protocol and Access HTML never fall back to Sites',async()=>{
  const t=harness();t.h.namespace=g2;await assert.rejects(t.connection.connect());assert.notEqual(t.view().status,'ready');
  for(const response of [Response.json({}),new Response('<html>Access login</html>',{headers:{'Content-Type':'text/html'}}),new Response(null,{status:403})]){
    const c=new StagingConnection({origin,namespace},async()=>response.clone());await assert.rejects(c.connect());
  }
});
test('04C origin/routes are pinned, with no arbitrary proxy or cloud model path',async()=>{
  for(const bad of ['https://life-ops-ethan-0917.esbmango.chatgpt.site','https://aetiva-staging.synthetic.workers.dev/path','https://example.com','http://localhost:5173'])assert.throws(()=>new StagingConnection({origin:bad,namespace}));
  const t=harness();for(const path of ['https://external.test/api/state','/api/backup/restore','/api/other','/api/state?accountId=B'])await assert.rejects(t.connection.fetch(path));
  assert.equal(t.h.calls.length,0);
});
test('04C Vault identity uses the injected verified transport; no consent/format migration',async()=>{
  const t=harness();assert.equal(await currentBehavioralAccount(t.connection.fetch),A);
  t.h.accountId=B;await assert.rejects(currentBehavioralAccount(t.connection.fetch));
  assert.equal(await currentBehavioralAccount(t.connection.fetch),B);
  const source=readFileSync('lib/staging-connection.ts','utf8');assert.ok(!/localStorage|sessionStorage|console\.|sendBeacon|jwt-decode/.test(source));
  const shell=readFileSync('components/staging-workspace.tsx','utf8');assert.ok(shell.includes('window.location.origin!==connection.origin'));assert.ok(shell.includes('clearRestartNavigation'));
  assert.ok(!homeSource().includes('staging-connection'));
});

test('next gate refuses a schema-valid large SYNTHETIC account before sending state or changing the task',async()=>{
  const t=harness(),state=initialState();state.items=Array.from({length:16},(_,i)=>itemSchema.parse({id:'SYNTHETIC-capacity-'+i,kind:'todo',title:'SYNTHETIC capacity',notes:'SYNTHETIC '+'界'.repeat(25000)}));
  const before=structuredClone(state),body=JSON.stringify({accountId:A,revision:0,taskWriteVersion:2,state});
  const response=await t.connection.fetch('/api/state',{method:'PUT',body});
  assert.equal(response.status,413);assert.deepEqual(state,before);assert.ok(t.h.calls.every(c=>c.path==='/api/session'));
});
