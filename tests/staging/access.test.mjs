import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,token,publicKey,AccessVerifier,ISSUER,AUD,SUB_A,SUB_B,NOW} from './fixtures.mjs';
test('single-account live configuration and existing two-account fixtures remain explicit bounded allowlists',()=>{
 for(const subjects of [[SUB_A],[SUB_A,SUB_B]])assert.doesNotThrow(()=>new AccessVerifier({issuer:ISSUER,audience:AUD,subjects}));
 for(const subjects of [[],[SUB_A,SUB_A],[SUB_A,SUB_B,'SYNTHETIC-C']])assert.throws(()=>new AccessVerifier({issuer:ISSUER,audience:AUD,subjects}));
});

test('Access verifies real RSA signatures on SYNTHETIC tokens; stable issuer+sub ignores email and user-supplied headers',async t=>{
  const f=await fixture(t),a=await f.call('/api/session'),b=await f.call('/api/session',{subject:SUB_B});
  assert.equal(a.status,200);assert.notEqual(a.body.accountId,b.body.accountId);
  const changed=await f.call('/api/session',{jwt:await token(SUB_A,{email:'SYNTHETIC-other@example.invalid'}),headers:{'oai-authenticated-user-id':SUB_B,'X-User-Email':'SYNTHETIC-forged@example.invalid'}});
  assert.equal(changed.body.accountId,a.body.accountId);assert.equal(f.network.calls.length,1);
  assert.equal(f.network.calls[0].url,ISSUER+'/cdn-cgi/access/certs');assert.equal(f.network.calls[0].init.credentials,'omit');
  assert.equal(f.network.calls[0].init.body,undefined);assert.equal(f.network.calls[0].init.redirect,'manual');
});
test('edge-compatible JWKS fetch rejects redirects without forwarding credentials or following Location',async t=>{
 const f=await fixture(t),calls=[];
 const verifier=new AccessVerifier(f.config.access,async(url,init)=>{calls.push({url,init});return new Response(null,{status:302,headers:{location:'https://untrusted.example/SYNTHETIC'}});},()=>NOW);
 await assert.rejects(verifier.authenticate(new Request(f.config.origin,{headers:{'Cf-Access-Jwt-Assertion':await token()}})),/identity_keys_unavailable/);
 assert.equal(calls.length,1);assert.equal(calls[0].url,ISSUER+'/cdn-cgi/access/certs');assert.equal(calls[0].init.redirect,'manual');
 assert.deepEqual(calls[0].init.headers,{accept:'application/json'});assert.equal(calls[0].init.body,undefined);assert.equal(calls[0].init.credentials,'omit');
});
test('default JWKS fetch keeps its native global receiver instead of using the verifier as this',async t=>{
 const f=await fixture(t),original=globalThis.fetch;let calls=0;
 globalThis.fetch=function(){assert.equal(this,globalThis);calls++;return Promise.resolve(Response.json(f.network.payload));};
 try{const auth=new AccessVerifier(f.config.access,undefined,()=>NOW);await auth.authenticate(new Request(f.config.origin,{headers:{'Cf-Access-Jwt-Assertion':await token()}}));assert.equal(calls,1);}
 finally{globalThis.fetch=original;}
});
test('missing, tampered and wrong-key JWTs cannot be replaced with browser accountId/email/identity headers',async t=>{
  const f=await fixture(t);
  assert.equal((await f.call('/api/session',{headers:{'Cf-Access-Jwt-Assertion':null,'oai-authenticated-user-id':SUB_A,email:'SYNTHETIC@example.invalid'}})).status,401);
  const parts=(await token()).split('.');parts[1]=Buffer.from(JSON.stringify({iss:ISSUER,aud:AUD,sub:SUB_B,iat:NOW/1000-1,exp:NOW/1000+300})).toString('base64url');
  assert.equal((await f.call('/api/session',{jwt:parts.join('.')})).status,401);
  const bad=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  assert.equal((await f.call('/api/session',{jwt:await token(SUB_A,{}, {},bad.privateKey)})).status,401);
});
test('issuer, audience, exp, nbf, iat, missing subject and test allowlist fail closed',async t=>{
  const f=await fixture(t);
  for(const change of [{iss:'https://other.cloudflareaccess.com'},{aud:'b'.repeat(64)},{exp:NOW/1000},{nbf:NOW/1000+30},{iat:NOW/1000+1},{sub:''},{exp:NOW/1000-3}]){
    assert.equal((await f.call('/api/session',{jwt:await token(SUB_A,change)})).status,401);
  }
  assert.equal((await f.call('/api/session',{subject:'SYNTHETIC-outsider'})).status,403);
  const p=await f.auth.authenticate(new Request(f.config.origin,{headers:{'Cf-Access-Jwt-Assertion':await token()}}));
  f.clock.time+=601000;await assert.rejects(p.identity(),/invalid_identity/);
});
test('algorithm confusion, token-selected JWKS, unsupported critical headers and malformed encodings are rejected',async t=>{
  const f=await fixture(t);
  for(const h of [{alg:'none'},{alg:'HS256'},{jku:'https://attacker.invalid/jwks'},{jwk:{}},{crit:['b64']},{b64:false}])assert.equal((await f.call('/api/session',{jwt:await token(SUB_A,{},h)})).status,401);
  for(const jwt of ['x.y','x.y.z','a'.repeat(20000)])assert.equal((await f.call('/api/session',{jwt})).status,401);
  assert.equal(f.network.calls.length,0);
});
test('JWKS outage, malformed/duplicate keys and cache expiry do not trust stale or unverified keys',async t=>{
  const f=await fixture(t);f.network.fail=true;
  assert.equal((await f.call('/api/session')).status,503);assert.equal((await f.call('/api/session')).status,503);assert.equal(f.network.calls.length,1);
  f.network.fail=false;f.clock.time+=31000;assert.equal((await f.call('/api/session')).status,200);
  f.clock.time+=301000;f.network.fail=true;assert.equal((await f.call('/api/session')).status,503);
  const key=await publicKey();for(const payload of [{keys:[]},{keys:[key,key]},{keys:[{...key,e:'Aw'}]},{keys:[{...key,kty:'oct'}]}]){
    const verifier=new AccessVerifier(f.config.access,async()=>Response.json(payload),()=>NOW);
    await assert.rejects(verifier.authenticate(new Request(f.config.origin,{headers:{'Cf-Access-Jwt-Assertion':await token()}})),/identity_keys_unavailable/);
  }
});
test('unknown kid triggers bounded rotation refresh and concurrent cold requests share a JWKS fetch',async t=>{
  const f=await fixture(t);
  const responses=await Promise.all([f.call('/api/session'),f.call('/api/session')]);assert.ok(responses.every(r=>r.status===200));assert.equal(f.network.calls.length,1);
  f.clock.time+=31000;f.network.payload={keys:[await publicKey('SYNTHETIC-rotated')]};
  assert.equal((await f.call('/api/session',{jwt:await token(SUB_A,{}, {kid:'SYNTHETIC-rotated'})})).status,200);assert.equal(f.network.calls.length,2);
  assert.equal((await f.call('/api/session',{jwt:await token(SUB_A,{}, {kid:'SYNTHETIC-fake'})})).status,503);assert.equal(f.network.calls.length,2);
});
