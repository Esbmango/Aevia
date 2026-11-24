// SYNTHETIC transport only; no browser cookies, remote services or real tokens.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
const {StagingConnection}=createRequire(import.meta.url)(path.join(process.env.AETIVA_STAGING_MODULES,'lib/staging-connection.js'));
const namespace='30000000-0000-4000-8000-000000000001',origin='https://aetiva-staging.synthetic.workers.dev',credentials='/api/integrations/v1/credentials';
function fixture(){
  const remote={accountId:'u_'+'a'.repeat(64),generation:crypto.randomUUID(),revision:3,initialized:true,namespace:'STAGING-'+namespace,taskWriteVersion:2,stagingProtocol:'aetiva-staging-2'};
  const calls=[];let pending=null,badScope=false,responseOverride=null;
  const network=async(url,init)=>{
    if(url.endsWith('/api/session'))return Response.json({...remote});
    calls.push({url,init});const scope={...remote};if(pending)await pending;
    if(responseOverride)return responseOverride();
    return Response.json({...scope,...(badScope?{accountId:'u_'+'c'.repeat(64)}:{}),token:'SYNTHETIC-one-time',credentials:[]});
  };
  return {remote,calls,connection:new StagingConnection({origin,namespace},network),hold:p=>{pending=p;},bad:()=>{badScope=true;},response:fn=>{responseOverride=fn;}};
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
for(const status of [201,503])test(`credential transport reports HTTP ${status} malformed response without retry or raw error`,async()=>{
  const f=fixture();await f.connection.connect();f.response(()=>new Response('SYNTHETIC HTML, not a credential',{status,headers:{'content-type':'text/html'}}));
  await assert.rejects(f.connection.manageIntegration(credentials,{confirmed:true}),e=>e.code==='integration_response_unconfirmed'&&e.httpStatus===status);
  assert.equal(f.calls.length,1);
});
test('credential transport preserves exact server conflict and HTTP status; successful status is local metadata',async()=>{
  const f=fixture();await f.connection.connect();assert.equal((await f.connection.manageIntegration(credentials)).httpStatus,200);
  f.response(()=>Response.json({code:'credential_client_upgrade_required'},{status:409}));
  await assert.rejects(f.connection.manageIntegration(credentials,{confirmed:true}),e=>e.code==='credential_client_upgrade_required'&&e.httpStatus===409);assert.equal(f.calls.length,2);
});
test('credential transport marks a lost acknowledgement unconfirmed and does not replay issuance',async()=>{
  const f=fixture();await f.connection.connect();f.response(()=>{throw Error('SYNTHETIC connection lost after commit');});
  await assert.rejects(f.connection.manageIntegration(credentials,{confirmed:true}),e=>e.code==='integration_response_unconfirmed');assert.equal(f.calls.length,1);
});
test('credential transport identifies an Access HTML denial without disclosing its response body',async()=>{
  const f=fixture();await f.connection.connect();f.response(()=>new Response('SYNTHETIC Access denial',{status:401,headers:{'content-type':'text/html'}}));
  await assert.rejects(f.connection.manageIntegration(credentials,{confirmed:true}),e=>e.code==='auth_required'&&e.httpStatus===401&&!e.message.includes('SYNTHETIC'));
  assert.equal(f.calls.length,1);
});

test('FINAL-001 machine validation credentials require explicit selection of the one disposable origin',()=>{
  const require=createRequire(import.meta.url),root=process.env.AETIVA_STAGING_MODULES;
  const {createAssistantClient}=require(path.join(root,'lib/integrations/assistant-client.js'));
  const {FINAL_SOURCE,FINAL_RESTORE}=require(path.join(root,'lib/final-validation.js'));
  const options={token:'SYNTHETIC',transport:()=>assert.fail('no setup request')};
  assert.throws(()=>createAssistantClient({...options,origin:FINAL_SOURCE}));
  assert.throws(()=>createAssistantClient({...options,finalValidation:true}));
  assert.throws(()=>createAssistantClient({...options,origin:FINAL_RESTORE,finalValidation:true}));
  assert.doesNotThrow(()=>createAssistantClient({...options,origin:FINAL_SOURCE,finalValidation:true}));
});
