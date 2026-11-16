// SYNTHETIC transport only; no browser cookies, remote services or real tokens.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const {StagingConnection}=createRequire(import.meta.url)(path.join(process.env.AETIVA_STAGING_MODULES,'lib/staging-connection.js'));
const namespace='30000000-0000-4000-8000-000000000001',origin='https://aetiva-staging.synthetic.workers.dev',credentials='/api/integrations/v1/credentials';
function fixture(){
  const remote={accountId:'u_'+'a'.repeat(64),generation:crypto.randomUUID(),revision:3,initialized:true,namespace:'STAGING-'+namespace,taskWriteVersion:1,stagingProtocol:'aetiva-staging-1'};
  const calls=[];let pending=null,badScope=false;
  const network=async(url,init)=>{
    if(url.endsWith('/api/session'))return Response.json({...remote});
    calls.push({url,init});const scope={...remote};if(pending)await pending;
    return Response.json({...scope,...(badScope?{accountId:'u_'+'c'.repeat(64)}:{}),token:'SYNTHETIC-one-time',credentials:[]});
  };
  return {remote,calls,connection:new StagingConnection({origin,namespace},network),hold:p=>{pending=p;},bad:()=>{badScope=true;}};
}
test('INT owner connection sends authenticated session context, not arbitrary account selectors or task API calls',async()=>{
  const f=fixture();await f.connection.connect();
  const result=await f.connection.manageIntegration(credentials,{confirmed:true,revision:0,label:'SYNTHETIC',timeZone:'UTC'});
  assert.equal(result.token,'SYNTHETIC-one-time');assert.equal(f.calls.length,1);
  const {url,init}=f.calls[0];assert.equal(url,origin+credentials);assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');
  assert.equal(JSON.parse(init.body).revision,3);assert.equal(new Headers(init.headers).get('X-Aetiva-Account'),f.remote.accountId);
  await assert.rejects(f.connection.manageIntegration('/api/integrations/v1/tasks',{}),/unsupported_test_route/);
});
for(const change of ['account','generation'])test(`INT owner one-time credential response is withheld after ${change} changes`,async()=>{
  const f=fixture();await f.connection.connect();let finish;f.hold(new Promise(r=>finish=r));
  const pending=f.connection.manageIntegration(credentials,{confirmed:true});await new Promise(r=>setImmediate(r));
  if(change==='account')f.remote.accountId='u_'+'b'.repeat(64);else f.remote.generation=crypto.randomUUID();
  await assert.rejects(f.connection.connect(),/scope_changed/);finish();await assert.rejects(pending,/stale_request/);assert.equal(f.calls.length,1);
});
test('INT owner management rejects wrong response scope and never automatically retries issuance',async()=>{
  const f=fixture();await f.connection.connect();f.bad();await assert.rejects(f.connection.manageIntegration(credentials,{confirmed:true}),/invalid_response_scope/);assert.equal(f.calls.length,1);
});
