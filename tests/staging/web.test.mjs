import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fixture,token,SUB_A,SUB_B} from './fixtures.mjs';
const {createWebHandler}=createRequire(import.meta.url)(path.join(process.env.AETIVA_STAGING_MODULES,'staging/web-worker.js'));
test('actual app assets require signed allowed identity; forged headers and C cannot reach assets',async t=>{
 const f=await fixture(t);let served=0;
 const handle=createWebHandler(f.config.origin,f.auth,f.handle,{fetch:async()=>{served++;return new Response('<html>AETIVA</html>',{headers:{'content-type':'text/html'}});}});
 for(const headers of [{},{'X-User-Email':'SYNTHETIC-A'},{'Cf-Access-Jwt-Assertion':await token('SYNTHETIC-C')},{'Cf-Access-Jwt-Assertion':'invalid'}]){
  const response=await handle(new Request(f.config.origin+'/',{headers}));assert.ok([401,403].includes(response.status));
 }
 assert.equal(served,0);
 for(const subject of [SUB_A,SUB_B]){
  const response=await handle(new Request(f.config.origin+'/',{headers:{'Cf-Access-Jwt-Assertion':await token(subject)}}));
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
  assert.match(response.headers.get('content-security-policy'),/connect-src 'self'/);
 }
 assert.equal(served,2);
});
test('same-origin app delegates to unchanged backend, never returns SPA for unknown API or enables import endpoints',async t=>{
 const f=await fixture(t);let served=0;
 const handle=createWebHandler(f.config.origin,f.auth,f.handle,{fetch:async()=>{served++;return new Response('static');}});
 const headers={'Cf-Access-Jwt-Assertion':await token()};
 const session=await handle(new Request(f.config.origin+'/api/session',{headers}));
 assert.equal(session.status,200);assert.equal((await session.json()).initialized,false);
 for(const route of ['/api/unknown','/api/backup/restore','/api/behavior-identity','/api'])assert.equal((await handle(new Request(f.config.origin+route,{headers}))).status,404);
 assert.equal(served,0);assert.equal((await handle(new Request('https://other.invalid/',{headers}))).status,403);
 assert.equal((await handle(new Request(f.config.origin+'/',{method:'POST',headers}))).status,405);
 assert.equal((await handle(new Request(f.config.origin+'/sw.js',{headers}))).headers.get('service-worker-allowed'),'/');
});

test('FINAL-001 offline configs require two new distinct D1s, audiences, correct account, role and namespace',async()=>{
 const {validationConfigs}=await import('../../scripts/prepare-final-validation.mjs');
 const require=createRequire(import.meta.url),root=process.env.AETIVA_STAGING_MODULES;
 const {stagingConfigSchema}=require(path.join(root,'staging/config.js'));
 const {StagingConnection}=require(path.join(root,'lib/staging-connection.js'));
 const {FINAL_SOURCE,FINAL_RESTORE,FINAL_NAMESPACE,existingDatabases}=require(path.join(root,'lib/final-validation.js'));
 const input={account:'8223cdedc9036d82470fcf2207ac05a0',plan:'Free',resources:[
   {name:'aetiva-final001-source',uuid:crypto.randomUUID(),aud:'a'.repeat(64)},
   {name:'aetiva-final001-restore',uuid:crypto.randomUUID(),aud:'b'.repeat(64)}]};
 const build={origin:FINAL_SOURCE,namespace:FINAL_NAMESPACE},configs=validationConfigs(input,build);
 assert.deepEqual(configs.map(c=>c.vars.STAGING_ORIGIN),[FINAL_SOURCE,FINAL_RESTORE]);
 for(const [i,c]of configs.entries()){
   assert.equal(c.preview_urls,false);assert.deepEqual(c.routes,[]);assert.equal(c.d1_databases.length,1);
   const cfg={origin:c.vars.STAGING_ORIGIN,environment:c.vars.ENVIRONMENT,namespace:c.vars.RECOVERY_NAMESPACE,databaseId:c.vars.DATABASE_ID,
     access:{issuer:'https://synthetic.cloudflareaccess.com',audience:c.vars.ACCESS_AUDIENCE,subjects:[SUB_A,SUB_B]}};
   assert.ok(stagingConfigSchema.safeParse(cfg).success);
   assert.ok(!stagingConfigSchema.safeParse({...cfg,databaseId:existingDatabases[0]}).success);
   assert.ok(!stagingConfigSchema.safeParse({...cfg,origin:configs[1-i].vars.STAGING_ORIGIN}).success);
   assert.ok(!stagingConfigSchema.safeParse({...cfg,namespace:crypto.randomUUID()}).success);
 }
 assert.doesNotThrow(()=>new StagingConnection(build));
 assert.throws(()=>new StagingConnection({...build,namespace:crypto.randomUUID()}));
 for(const change of [v=>v.account='other',v=>v.plan='Paid',v=>v.resources[1].uuid=v.resources[0].uuid,
    v=>v.resources[1].aud=v.resources[0].aud,v=>v.resources[0].uuid=existingDatabases[1]]){
   const invalid=structuredClone(input);change(invalid);assert.throws(()=>validationConfigs(invalid,build));
 }
});
test('FINAL-001 source exports through the same authenticated backend; restore path stays closed',async t=>{
 const require=createRequire(import.meta.url),root=process.env.AETIVA_STAGING_MODULES;
 const {FINAL_SOURCE,FINAL_NAMESPACE}=require(path.join(root,'lib/final-validation.js'));
 const f=await fixture(t,{origin:FINAL_SOURCE,namespace:FINAL_NAMESPACE});await f.seed();
 const web=createWebHandler(FINAL_SOURCE,f.auth,f.handle,{fetch:()=>assert.fail('no asset fallback')});
 const s=await f.session();
 const headers={'content-type':'application/json',origin:FINAL_SOURCE,'X-Aetiva-Staging-Protocol':s.stagingProtocol,'X-Aetiva-Account':s.accountId,'X-Aetiva-Generation':s.generation};
 const data={method:'POST',headers,body:JSON.stringify({accountId:s.accountId,revision:s.revision,consented:true})};
 assert.equal((await web(new Request(FINAL_SOURCE+'/api/backup/export',data))).status,401);
 const res=await web(new Request(FINAL_SOURCE+'/api/backup/export',{...data,headers:{...headers,'Cf-Access-Jwt-Assertion':await token()}}));
 assert.equal(res.status,200);assert.equal((await res.json()).backup.payload.source.database,f.config.databaseId);
 assert.equal((await web(new Request(FINAL_SOURCE+'/api/backup/restore',data))).status,404);
});
