// SYNTHETIC identities, JWTs, credentials, state and SQLite only. No Cloudflare edge or remote D1.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {fixture,token,SUB_A,SUB_B,createStagingHandler,STAGING_PROTOCOL} from './fixtures.mjs';
const require=createRequire(import.meta.url),root=process.env.AETIVA_STAGING_MODULES;
export const contracts=require(path.join(root,'lib/integrations/contracts.js'));
export const {createIntegrationClient}=require(path.join(root,'lib/integrations/client.js'));
export const {createQuickTodo}=require(path.join(root,'lib/quick-task.js'));
export const {createWebHandler}=require(path.join(root,'staging/web-worker.js'));
export {SUB_A,SUB_B,createStagingHandler};
export async function integrationFixture(t,{assistants=false}={}){
  const f=await fixture(t,{origin:'https://aetiva-staging.esbmango.workers.dev'});
  f.db.sql.exec(readFileSync('staging/integrations/schema.sql','utf8'));
  if(assistants)f.db.sql.exec(readFileSync('staging/integrations/assistant-schema.sql','utf8'));
  await f.seed();await f.seed(SUB_B);
  const handle=createStagingHandler(f.config,f.db,f.auth,f.key,()=>f.clock.time,true,assistants);
  async function user(route,{subject=SUB_A,method='GET',body,headers={},session}={}){
    const s=route==='/api/session'?null:session??await sessionFor(subject);
    const h={origin:f.config.origin,'content-type':'application/json',
      'Cf-Access-Jwt-Assertion':await token(subject,{iat:Math.floor(f.clock.time/1000)-1,exp:Math.floor(f.clock.time/1000)+600}),
      ...(s?{'X-Aetiva-Account':s.accountId,'X-Aetiva-Generation':s.generation,'X-Aetiva-Staging-Protocol':STAGING_PROTOCOL}:{}),...headers};
    for(const k of Object.keys(h))if(h[k]===null)delete h[k];
    const payload=body===undefined?undefined:JSON.stringify({...(s?{revision:s.revision}:{}),...body});
    const response=await handle(new Request(f.config.origin+route,{method,headers:h,body:payload}));
    return {status:response.status,body:await response.json(),headers:response.headers};
  }
  async function sessionFor(subject=SUB_A){return (await user('/api/session',{subject})).body;}
  async function issue(subject=SUB_A,extra={}){
    const r=await user(contracts.INTEGRATION_CREDENTIALS,{subject,method:'POST',body:{confirmed:true,label:'SYNTHETIC tool',timeZone:'America/New_York',expiresInDays:7,...(assistants?{requestId:crypto.randomUUID()}:{}),...extra}});
    if(r.status!==201)throw Error('SYNTHETIC credential setup failed: '+r.body.code);
    return r.body;
  }
  async function external(credential,task={title:'SYNTHETIC external task'},options={}){
    const h={'content-type':'application/json',authorization:'Bearer '+credential.token,'Idempotency-Key':options.key??crypto.randomUUID(),...options.headers};
    for(const k of Object.keys(h))if(h[k]===null)delete h[k];
    const response=await handle(new Request(f.config.origin+(options.path??contracts.INTEGRATION_TASKS),{method:options.method??'POST',headers:h,
      body:options.method==='GET'?undefined:options.raw??JSON.stringify({apiVersion:contracts.INTEGRATION_VERSION,task})}));
    return {status:response.status,body:await response.json(),headers:response.headers};
  }
  const snapshot=async(subject=SUB_A)=>(await user('/api/state',{subject})).body;
  const requests=()=>f.db.sql.prepare('SELECT count(*) AS n FROM integration_requests').get().n;
  return {...f,handle,user,sessionFor,issue,external,snapshot,requests};
}
