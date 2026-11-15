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
