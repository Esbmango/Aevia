import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync} from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
import {buildProbe} from '../../scripts/build-cpu-probe.mjs';
import {verifyPackage} from '../../scripts/verify-cpu-probe-package.mjs';
import {harness,config,contract,token,backup,jwks,createProbe} from './helpers.mjs';
mkdirSync('work',{recursive:true});const directory=mkdtempSync(path.resolve('work/probe-fixture-'));
const built=await buildProbe(path.join(directory,'closed'));
const {catalog}=built;test.after(()=>rmSync(directory,{recursive:true,force:true}));

test('probe defaults closed and refuses unexpected bindings, unarmed/expired/future windows',async()=>{
 for(const change of [{access:null,notBefore:0,expires:0},{notBefore:config.notBefore+1},{expires:config.notBefore+1}]){
  const h=harness(catalog,change);if(change.expires===config.notBefore+1)h.clock.time++;
  assert.equal((await h.call()).status,403);assert.deepEqual(h.calls,[]);
 }
 const h=harness(catalog);for(const env of [{DB:{prepare(){throw Error('must never be called');}}},{SECRET:'SYNTHETIC-do-not-log'},{ASSETS:{}}])assert.equal((await h.call(undefined,{env})).status,403);
 assert.deepEqual(h.calls,[]);
});
test('real cryptographic verifier rejects anonymous, forged, C, wrong issuer/audience and expired identities',async()=>{
 const h=harness(catalog);
 const page=await h.handle(new Request(config.origin+'/'));
 assert.equal(page.headers.get('content-security-policy'),"default-src 'none'; connect-src 'self'; frame-ancestors 'none'");
 for(const options of [
  {headers:{'Cf-Access-Jwt-Assertion':null,'Cf-Access-Authenticated-User-Email':'SYNTHETIC-A'}},
  {headers:{'Cf-Access-Jwt-Assertion':'SYNTHETIC-forged'}},{subject:'SYNTHETIC-C'},
  ...await Promise.all([{iss:'https://invalid.example'},{aud:['b'.repeat(64)]},{exp:1}].map(async claims=>({headers:{'Cf-Access-Jwt-Assertion':await token('SYNTHETIC-A',claims)}}))),
 ])assert.ok([401,403].includes((await h.call(undefined,options)).status));
 assert.equal((await h.call(undefined,{subject:'SYNTHETIC-B'})).status,200);
 assert.ok(h.calls.every(c=>c.url.endsWith('/cdn-cgi/access/certs')&&!c.hasBody));
});
test('JWKS uses edge-compatible manual redirects and refuses 3xx without forwarding identity or following Location',async()=>{
 const {createProbe}=await import('./helpers.mjs');let count=0,observed;
 const handle=createProbe(config,catalog,{now:()=>config.notBefore,transport:async(url,init)=>{
  count++;observed=init;
  return new Response(null,{status:302,headers:{location:'https://untrusted.example/SYNTHETIC'}});
 }});
 const h=harness(catalog),response=await handle(await h.request());assert.equal(response.status,503);assert.equal(count,1);
 assert.equal(observed.redirect,'manual');assert.deepEqual(observed.headers,{accept:'application/json'});assert.equal(observed.body,undefined);
});
test('default JWKS transport preserves the native global fetch receiver',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=function(){assert.equal(this,globalThis);calls++;return Promise.resolve(jwks());};
 try{const handle=createProbe(config,catalog,{now:()=>config.notBefore}),h=harness(catalog);assert.equal((await handle(await h.request())).status,200);assert.equal(calls,1);}
 finally{globalThis.fetch=original;}
});
test('only existing same-origin root POST accepts exact synthetic selector controls',async()=>{
 const h=harness(catalog);
 for(const path of ['/api/state','/anything','/?scenario=medium'])assert.equal((await h.call(undefined,{path})).status,403);
 for(const headers of [{origin:'https://untrusted.example'},{'sec-fetch-site':'cross-site'},{'content-type':'text/plain'}])assert.equal((await h.call(undefined,{headers})).status,403);
 assert.deepEqual(h.calls,[]);
 assert.equal((await h.handle(new Request(config.origin+'/'))).status,403);
 for(const command of [{scenario:'medium',phase:'exact',sample:0,state:{title:'SYNTHETIC forbidden prose'}},{scenario:'personal',phase:'exact',sample:0},{scenario:'medium',phase:'exact',sample:2}])assert.equal((await h.call(command)).status,400);
});
test('UTF-8 request limit, truncated/malformed bytes and endless streams fail without workloads',async()=>{
 const h=harness(catalog),text=JSON.stringify({scenario:'small',phase:'baseline',sample:0});
 assert.equal((await h.call(undefined,{raw:text+' '.repeat(contract.MAX_CONTROL_BYTES-Buffer.byteLength(text))})).status,200);
 for(const raw of ['界'.repeat(44),text+' '.repeat(128),text.slice(0,-1),new Uint8Array([0xff])])assert.ok([400,413].includes((await h.call(undefined,{raw})).status));
 let cancelled=false;const stream=new ReadableStream({pull(c){c.enqueue(new Uint8Array(64));},cancel(){cancelled=true;}});
 assert.equal((await h.call(undefined,{raw:stream})).status,413);assert.equal(cancelled,true);
});
test('three frozen synthetic sizes execute separate phases, with no invented Worker timings',async()=>{
 const h=harness(catalog);assert.ok(catalog[1].bytes>504222);assert.ok(catalog[2].bytes>catalog[1].bytes);
 for(const entry of catalog){assert.equal(Buffer.byteLength(entry.text),entry.bytes);assert.equal(await backup.hash(JSON.parse(entry.text)),entry.sha256);
  for(const phase of contract.PHASES)for(const sample of [0,1]){
   const r=await h.call({scenario:entry.id,phase,sample});assert.equal(r.status,200);const value=await r.json();
   assert.equal(value.workerCpuMs,null);assert.equal(value.workerWallMs,null);assert.equal(value.timingSource,'platform-measurement-required');
   assert.equal(value.fixtureBytes,entry.bytes);assert.ok(!JSON.stringify(value).includes('SYNTHETIC CPU task'));assert.equal(value.d1,'not-connected');
   assert.equal(value.firstRequestInIsolate,value.ordinal===1);assert.equal(value.firstWorkloadInIsolate,value.usedSamples===1);
  }
 }
 assert.equal((await h.call()).status,409); // repeated sample does not run again
});
test('replay, concurrent requests and byte-pass exhaustion are refused; quotas are isolate-local',async t=>{
 const full=catalog[2],h=harness(contract.CASES.map(id=>({...full,id})));
 const first=h.call();assert.equal((await first).status,200);assert.equal((await h.call()).status,409);
 let exhausted=false;
 for(const scenario of contract.CASES)for(const phase of contract.PHASES)for(const sample of [0,1]){
  const response=await h.call({scenario,phase,sample});assert.ok([200,409,429].includes(response.status));if(response.status===429)exhausted=true;
 }
 assert.equal(exhausted,true);
 const clean=harness(catalog);await clean.call({scenario:'small',phase:'baseline',sample:0});
 // Parallel request construction/signature verification may finish serially. Hold the first
 // reserved workload at its real digest boundary, then issue the second authenticated request.
 let enter,release;
 const entered=new Promise(resolve=>{enter=resolve;}),held=new Promise(resolve=>{release=resolve;});
 const digest=crypto.subtle.digest.bind(crypto.subtle);
 t.mock.method(crypto.subtle,'digest',async(algorithm,bytes)=>{
   if(bytes.byteLength>100000){enter();await held;}
   return digest(algorithm,bytes);
 });
 const running=clean.call({scenario:'large',phase:'exact',sample:0});
 try{
   await Promise.race([entered,running.then(()=>assert.fail('expected reserved large workload'))]);
   assert.equal((await clean.call({scenario:'large',phase:'exact',sample:1})).status,429);
 }finally{release();}
 assert.equal((await running).status,200);
 const another=harness(catalog);assert.equal((await another.call()).status,200); // no claim of a global/shared counter
});
test('internal failure consumes the sample, hides exception and never logs body, identity or credentials',async()=>{
 const broken=catalog.map(e=>({...e,sha256:'0'.repeat(64)})),h=harness(broken),logs=[];
 const original={log:console.log,error:console.error,warn:console.warn};for(const k of Object.keys(original))console[k]=(...args)=>logs.push(args);
 try{
  assert.equal((await h.call()).status,500);assert.deepEqual(await (await h.call()).json(),{code:'sample_already_used'});
  assert.equal((await h.call({title:'SYNTHETIC SECRET BODY'})).status,400);assert.deepEqual(logs,[]);
 }finally{Object.assign(console,original);}
});
test('offline package is deterministic, zero binding, default deny-all and includes exact artifact/input hashes',async()=>{
 const rebuilt=await buildProbe(path.join(directory,'again'));
 assert.equal(rebuilt.manifest.workerSha256,built.manifest.workerSha256);
 assert.equal(built.manifest.workerSha256,createHash('sha256').update(readFileSync(built.workerFile)).digest('hex'));
 const cfg=JSON.parse(readFileSync(path.join(directory,'closed/wrangler.json')));
 assert.equal(cfg.name,'aetiva-staging');assert.equal(cfg.workers_dev,true);assert.equal(cfg.preview_urls,false);assert.deepEqual(cfg.routes,[]);
 for(const key of ['d1_databases','vars','secrets','assets','services','tail_consumers','limits'])assert.equal(cfg[key],undefined);
 assert.equal(cfg.observability.enabled,false);assert.equal(built.config.access,null);assert.equal(built.manifest.mode,'closed-review-only');
 assert.ok(built.manifest.inputs.every(i=>!/vault|repository|\/app\/|\/components\/|learning|prediction|intelligence/.test(i.path)));
 assert.throws(()=>contract.approvedPlanSchema.parse({config,evidence:{abcPassed:false}}));
 assert.throws(()=>contract.approvedPlanSchema.parse({config,evidence:{abcPassed:true,effectiveAudVerified:true,allTrafficVerified:true,freePlanVerified:true,noGlobalQuotaAcknowledged:true,bootstrapVersion:'bb2ce58f-387d-4084-bb1d-11716e550af1'}}));
 assert.equal(verifyPackage(path.join(directory,'closed'),{reviewOnly:true}).cloudDeploymentAuthorized,false);
 assert.throws(()=>verifyPackage(path.join(directory,'closed')),/not_deployable/);
 const tampered=path.join(directory,'tampered');await buildProbe(tampered);
 const artifact=path.join(tampered,'probe.bundle.mjs');const bytes=readFileSync(artifact);
 const {writeFileSync}=await import('node:fs');writeFileSync(artifact,Buffer.concat([bytes,Buffer.from('\n// SYNTHETIC tamper')]));
 assert.throws(()=>verifyPackage(tampered,{reviewOnly:true}),/hash_mismatch/);
});
