import test from 'node:test';import assert from 'node:assert/strict';
import {probe,classify,TEST_ORIGINS} from '../scripts/probe-staging-access.mjs';
test('SYNTHETIC classifier distinguishes Access redirect, Worker 403 and unknown 403',()=>{
  assert.equal(classify(new Response(null,{status:302,headers:{Location:'https://holy-night-dac6.cloudflareaccess.com/cdn-cgi/access/login/example?do-not-record=SYNTHETIC'}})),'ACCESS_LOGIN_REDIRECT');
  assert.equal(classify(new Response(null,{status:403,headers:{'X-Aetiva-Bootstrap':'deny-all'}})),'FAIL_ANONYMOUS_REACHED_WORKER');
  assert.equal(classify(new Response(null,{status:403})),'INCONCLUSIVE_REQUIRES_REVIEW');
  assert.equal(classify(new Response(null,{status:302,headers:{Location:'https://other.test/login'}})),'INCONCLUSIVE_REQUIRES_REVIEW');
});
test('SYNTHETIC anonymous probe is credential-free, bounded, exact-origin and secret-free',async()=>{
  let calls=0;
  const results=await probe(TEST_ORIGINS[0],async(_url,init)=>{calls++;assert.equal(init.credentials,'omit');assert.equal(init.redirect,'manual');assert.equal(init.method,'GET');return new Response(null,{status:302,headers:{Location:'https://holy-night-dac6.cloudflareaccess.com/cdn-cgi/access/login/example?token=SYNTHETIC-must-not-log'}});});
  assert.equal(calls,6);assert.ok(results.every(r=>r.classification==='ACCESS_LOGIN_REDIRECT'));assert.ok(!JSON.stringify(results).includes('token'));
  await assert.rejects(probe('https://production.test',async()=>{assert.fail('network called');}));
  let leaked=0;await probe(TEST_ORIGINS[0],async()=>{leaked++;return new Response(null,{status:403,headers:{'X-Aetiva-Bootstrap':'deny-all'}});});assert.equal(leaked,1);
});
