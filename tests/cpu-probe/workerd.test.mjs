// Actual local workerd via the already-installed Miniflare. NOT deployed Workers / Free CPU / real Access.
import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import path from 'node:path';
import {buildProbe} from '../../scripts/build-cpu-probe.mjs';
import {config,token,jwks} from './helpers.mjs';
const require=createRequire(import.meta.url),{Miniflare,Log,LogLevel,createFetchMock}=require('miniflare');
test('local workerd 2026-05-22 compatibility smoke executes synthetic phases; not target 2026-11-01 or Workers CPU acceptance',async()=>{
 const directory=mkdtempSync(path.resolve('work/cpu-probe-workerd-'));
 let mf;
 try{
  const now=Date.now(),active={...config,notBefore:now-1000,expires:now+600_000};
  const built=await buildProbe(directory,{syntheticConfig:active});
  const fetchMock=createFetchMock();fetchMock.disableNetConnect();
  fetchMock.get(config.access.issuer).intercept({path:'/cdn-cgi/access/certs',method:'GET'}).reply(200,await jwks().text(),{headers:{'content-type':'application/json'}}).persist();
  // Installed binary supports only this older date. Remote/reviewed config remains 2026-11-01.
  mf=new Miniflare({modules:true,script:readFileSync(built.workerFile,'utf8'),compatibilityDate:'2026-05-22',cf:false,host:'127.0.0.1',port:0,
    log:new Log(LogLevel.NONE),fetchMock});
  const jwt=await token('SYNTHETIC-A',{iat:Math.floor(now/1000)-1,exp:Math.floor(now/1000)+3600});
  const call=command=>mf.dispatchFetch(config.origin+'/',{method:'POST',headers:{origin:config.origin,'content-type':'application/json','Cf-Access-Jwt-Assertion':jwt},body:JSON.stringify(command)});
  assert.equal((await mf.dispatchFetch(config.origin+'/')).status,403);
  for(const phase of ['baseline','schema','canonical','digest','exact']){
    const response=await call({scenario:'medium',phase,sample:0});const body=await response.json();assert.equal(response.status,200,JSON.stringify({code:body.code,phase}));assert.equal(body.workerCpuMs,null);assert.equal(body.workerWallMs,null);assert.equal(body.d1,'not-connected');
  }
  assert.equal((await call({scenario:'medium',phase:'exact',sample:0})).status,409);
  assert.equal((await call({scenario:'medium',phase:'exact',sample:1,state:{title:'SYNTHETIC must not be accepted'}})).status,400);
 }finally{await mf?.dispose();rmSync(directory,{recursive:true,force:true});}
});
