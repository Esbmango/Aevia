// SYNTHETIC keys, subjects, UUIDs and SQL files only. No genuine Cloudflare token or account.
import {createRequire} from 'node:module';
import {mkdirSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {LocalDatabase} from '../recovery/sqlite.mjs';
import {taskState,backup,behavioralAccountId} from '../recovery/fixtures.mjs';
const require=createRequire(import.meta.url),root=process.env.AETIVA_STAGING_MODULES;
export const {AccessVerifier,accessSubject}=require(path.join(root,'staging/access.js'));
export const {createStagingHandler,importSigningKey}=require(path.join(root,'staging/handler.js'));
export const {STAGING_PROTOCOL}=require(path.join(root,'staging/config.js'));
export const {StagingRepository}=require(path.join(root,'staging/repository.js'));
export const worker=require(path.join(root,'staging/worker.js')).default;
export {backup,taskState};
export const ISSUER='https://synthetic-test.cloudflareaccess.com',AUD='a'.repeat(64),SUB_A='SYNTHETIC-A',SUB_B='SYNTHETIC-B',NOW=Date.parse('2026-11-07T18:00:00Z');
const keys=crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const encode=v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url');
export async function publicKey(kid='SYNTHETIC-key'){const k=await keys;return {...await crypto.subtle.exportKey('jwk',k.publicKey),kid,alg:'RS256',use:'sig'};}
export async function token(subject=SUB_A,overrides={},headers={},key){
  const h=encode({alg:'RS256',kid:'SYNTHETIC-key',typ:'JWT',...headers}),c=encode({iss:ISSUER,aud:[AUD],sub:subject,iat:NOW/1000-1,exp:NOW/1000+600,...overrides});
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key??(await keys).privateKey,new TextEncoder().encode(h+'.'+c));
  return h+'.'+c+'.'+Buffer.from(signature).toString('base64url');
}
export async function fixture(t,overrides={}){
  mkdirSync('work',{recursive:true});const directory=mkdtempSync(path.resolve('work/staging-test-'));
  const config={environment:'aetiva-staging',databaseId:crypto.randomUUID(),namespace:crypto.randomUUID(),origin:'https://aetiva-staging.synthetic.workers.dev',access:{issuer:ISSUER,audience:AUD,subjects:[SUB_A,SUB_B]},...overrides};
  const db=new LocalDatabase(path.join(directory,'SYNTHETIC.sqlite'),config.databaseId);
  // Only the new disposable file: execute the actual staging schema instead of a looser POC schema.
  db.sql.exec('DROP TABLE life_states; DROP TABLE recovery_guards; DROP TABLE restore_receipts;');
  db.sql.exec(readFileSync('staging/schema.sql','utf8'));
  db.sql.prepare('INSERT INTO staging_resource VALUES (1,?,?,?)').run(config.databaseId,config.environment,config.namespace);
  const identities={};
  for(const sub of [SUB_A,SUB_B]){
    const subject=await accessSubject(ISSUER,sub);identities[sub]={subject,accountId:await behavioralAccountId(subject)};
    db.sql.prepare('INSERT INTO recovery_guards VALUES (?,?,?)').run('STAGING-'+config.namespace,subject,crypto.randomUUID());
  }
  const clock={time:NOW},network={calls:[],fail:false,payload:{keys:[await publicKey()]}};
  const transport=async(url,init)=>{network.calls.push({url,init});if(network.fail)throw Error('SYNTHETIC JWKS offline');return Response.json(network.payload);};
  const auth=new AccessVerifier(config.access,transport,()=>clock.time),key=await importSigningKey('d'.repeat(64));
  const handle=createStagingHandler(config,db,auth,key,()=>clock.time);
  async function call(route,{subject=SUB_A,method='GET',body,session,headers={},jwt}={}){
    const h={'Cf-Access-Jwt-Assertion':jwt??await token(subject,{aud:[config.access.audience]}),'content-type':'application/json',origin:config.origin,
      ...(session?{'X-Aetiva-Account':session.accountId,'X-Aetiva-Generation':session.generation,'X-Aetiva-Staging-Protocol':STAGING_PROTOCOL}:{}),...headers};
    for(const k of Object.keys(h))if(h[k]===null)delete h[k];
    const response=await handle(new Request(config.origin+route,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)}));
    return {status:response.status,body:await response.json(),headers:response.headers};
  }
  const session=async(subject=SUB_A)=>(await call('/api/session',{subject})).body;
  async function initialize(subject=SUB_A){const s=await session(subject);return call('/api/state/initialize',{subject,method:'POST',session:s,body:{accountId:s.accountId,revision:null,confirmed:true}});}
  async function seed(subject=SUB_A){await initialize(subject);const s=await session(subject);return call('/api/state',{subject,method:'PUT',session:s,body:{accountId:s.accountId,revision:s.revision,taskWriteVersion:1,state:taskState('SYNTHETIC staging')}});}
  t.after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
  return {config,db,directory,identities,clock,network,transport,auth,key,handle,call,session,initialize,seed};
}
export async function recoveryPlan(f){
  const s=await f.session();
  const exp=await f.call('/api/backup/export',{method:'POST',session:s,body:{accountId:s.accountId,revision:s.revision,consented:true}});
  if(exp.status!==200)throw Error('SYNTHETIC export failed '+exp.body.code);
  const preview=await f.call('/api/backup/preview',{method:'POST',session:s,body:{accountId:s.accountId,revision:s.revision,backup:exp.body.backup}});
  if(preview.status!==200)throw Error('SYNTHETIC preview failed '+preview.body.code);
  return {session:s,backup:exp.body.backup,preview:preview.body,body:{accountId:s.accountId,revision:s.revision,backup:exp.body.backup,intent:preview.body.intent,signature:preview.body.signature,confirmed:true}};
}
