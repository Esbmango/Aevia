import test from 'node:test';import assert from 'node:assert/strict';
import {createRunner,contract} from './helpers.mjs';
function fixture(){let time=0,calls=[];const network=async(url,init)=>{
 assert.equal(url,contract.TARGET_ORIGIN+'/');assert.equal(init.credentials,'same-origin');assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');
 const command=JSON.parse(init.body);assert.deepEqual(Object.keys(command).sort(),['phase','sample','scenario']);calls.push(command);
 return Response.json({kind:'SYNTHETIC_CPU_PROBE',...command,instance:'00000000-0000-4000-8000-000000000001',ordinal:calls.length,firstRequestInIsolate:calls.length===1,firstWorkloadInIsolate:calls.length===1,workerCpuMs:null,workerWallMs:null});};
 return {get time(){return time;},advance(){time+=65_000;},calls,network,runner:createRunner({origin:contract.TARGET_ORIGIN,clock:()=>time,network})};}
test('manual runner sends only 30 finite synthetic selectors, serially paced, with no automatic batches',async()=>{
 const f=fixture();assert.equal(f.calls.length,0);
 for(const scenario of contract.CASES)for(const phase of contract.PHASES){const rows=await f.runner.batch(scenario,phase);assert.equal(rows.length,2);assert.ok(rows.every(r=>r.workerCpuMs===null&&r.clientRoundTripMs===0));await assert.rejects(f.runner.batch(scenario,phase));f.advance();}
 assert.equal(f.calls.length,30);assert.equal(f.runner.snapshot().attempted,30);assert.equal(f.runner.snapshot().succeeded,30);await assert.rejects(f.runner.batch('large','exact'));
});
test('authentication redirects/errors, malformed responses and exceptions stop without retry or raw error disclosure',async()=>{
 for(const network of [async()=>new Response('SYNTHETIC private error',{status:403}),async()=>Response.json({kind:'wrong',body:'SYNTHETIC private data'}),async()=>{throw Error('SYNTHETIC private cookie');}]){
  const r=createRunner({origin:contract.TARGET_ORIGIN,clock:()=>0,network});await assert.rejects(r.batch('small','schema'),/^Error: probe_stopped_no_retry$/);await assert.rejects(r.batch('small','baseline'));
 }
});
test('wrong origin, explicit stop, expiry and cancellation cannot start or replay further samples',async()=>{
 let calls=0;const wrong=createRunner({origin:'https://untrusted.example',clock:()=>0,network:async()=>{calls++;}});await assert.rejects(wrong.batch('small','baseline'));assert.equal(calls,0);
 const f=fixture();f.runner.stop();await assert.rejects(f.runner.batch('small','baseline'));assert.equal(f.calls.length,0);
 let reject;const pending=createRunner({origin:contract.TARGET_ORIGIN,clock:()=>0,network:async(_url,init)=>new Promise((_resolve,r)=>{reject=r;init.signal.addEventListener('abort',()=>r(Error('SYNTHETIC cancelled')));})});
 const result=pending.batch('small','baseline');pending.stop();await assert.rejects(result,/no_retry/);assert.equal(typeof reject,'function');
 const timed=fixture();for(let i=0;i<20;i++)timed.advance();await assert.rejects(timed.runner.batch('small','baseline'));
});
test('partial batch failure retains successful measurements and separates client failure from unknown Worker outcomes',async()=>{
 const f=fixture();let calls=0;
 const runner=createRunner({origin:contract.TARGET_ORIGIN,clock:()=>0,network:async(...args)=>++calls===1?f.network(...args):new Response(null,{status:500})});
 await assert.rejects(runner.batch('small','baseline'),/no_retry/);
 const snapshot=runner.snapshot();assert.equal(snapshot.attempted,2);assert.equal(snapshot.succeeded,1);assert.equal(snapshot.clientFailedRequests,1);assert.equal(snapshot.workerFailureRate,null);assert.equal(snapshot.rows.length,1);assert.deepEqual(snapshot.failures,[{status:500,kind:'client_observation_failed'}]);
});
