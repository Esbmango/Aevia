import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const {StagingConnection}=createRequire(import.meta.url)(path.join(process.env.AETIVA_STAGING_MODULES,'lib/staging-connection.js'));
const namespace='30000000-0000-4000-8000-000000000001',origin='https://aetiva-staging.synthetic.workers.dev';
function fixture(){
 const remote={accountId:'u_'+'a'.repeat(64),generation:crypto.randomUUID(),revision:3,initialized:true,namespace:'STAGING-'+namespace,taskWriteVersion:2,stagingProtocol:'aetiva-staging-2'};
 const calls=[];let lose=false,pending=null;
 const network=async(url,init)=>{
  if(url.endsWith('/api/session'))return Response.json({...remote});
  calls.push({url,init});if(lose)throw Error('SYNTHETIC response loss');
  if(pending)await pending;
  return Response.json({...remote,revision:4,generation:crypto.randomUUID()});
 };
 const connection=new StagingConnection({origin,namespace},network);
 return {remote,calls,connection,setLose:()=>{lose=true;},hold:p=>{pending=p;}};
}
test('import client pins CAS and identity; oversized UTF8 and changed preview cannot reach commit',async()=>{
 const f=fixture();await f.connection.connect();const expected={...f.remote};
 f.remote.revision++;await assert.rejects(f.connection.importJSON('/api/import/commit',{},expected),/restore_conflict/);assert.equal(f.calls.length,0);
 await assert.rejects(f.connection.importJSON('/api/import/preview',{state:'中'.repeat(400000)}),/payload_too_large/);assert.equal(f.calls.length,0);
});
test('lost commit response never auto retries; account switch invalidates outstanding result',async()=>{
 const f=fixture();await f.connection.connect();f.setLose();
 await assert.rejects(f.connection.importJSON('/api/import/commit',{}),/response_unconfirmed/);assert.equal(f.calls.length,1);
 const g=fixture();await g.connection.connect();let finish;g.hold(new Promise(r=>finish=r));
 const pending=g.connection.importJSON('/api/import/preview',{});await new Promise(r=>setImmediate(r));
 g.remote.accountId='u_'+'b'.repeat(64);await assert.rejects(g.connection.connect(),/scope_changed/);finish();
 await assert.rejects(pending,/stale_request/);
 assert.equal(g.calls.length,1);
});
