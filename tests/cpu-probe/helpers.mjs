// Entirely SYNTHETIC identities/keys; never contact genuine Access or read any user credential.
import {createRequire} from 'node:module';import path from 'node:path';
const require=createRequire(import.meta.url),root=process.env.AETIVA_CPU_MODULES;
export const {createProbe}=require(path.join(root,'staging/cpu-probe/worker.js'));
export const {createRunner}=require(path.join(root,'staging/cpu-probe/runner.js'));
export const contract=require(path.join(root,'staging/cpu-probe/contracts.js'));
export const backup=require(path.join(root,'lib/recovery-poc/backup.js'));
export const NOW=Date.parse('2026-11-14T12:00:00.000Z'),ISSUER='https://synthetic-test.cloudflareaccess.com',AUD='a'.repeat(64);
export const config={origin:contract.TARGET_ORIGIN,notBefore:NOW,expires:NOW+contract.MAX_WINDOW_MS,access:{issuer:ISSUER,audience:AUD,subjects:['SYNTHETIC-A','SYNTHETIC-B']}};
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'SYNTHETIC-probe-key',alg:'RS256',use:'sig'};
const encode=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
export async function token(subject='SYNTHETIC-A',overrides={}){
 const data=encode({alg:'RS256',kid:jwk.kid})+'.'+encode({iss:ISSUER,aud:[AUD],sub:subject,iat:NOW/1000-1,exp:NOW/1000+3600,...overrides});
 return data+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(data))).toString('base64url');
}
export const jwks=()=>Response.json({keys:[jwk]});
export function harness(catalog,override={}){
 const clock={time:NOW},calls=[];
 const transport=async(url,init)=>{calls.push({url,hasBody:init.body!==undefined});if(url!==ISSUER+'/cdn-cgi/access/certs')throw Error('SYNTHETIC unexpected network');return jwks();};
 const handle=createProbe({...config,...override},catalog,{now:()=>clock.time,transport});
 async function request(command={scenario:'medium',phase:'exact',sample:0},options={}){
  const headers={'content-type':'application/json',origin:config.origin,'Cf-Access-Jwt-Assertion':await token(options.subject),...options.headers};
  for(const k of Object.keys(headers))if(headers[k]===null)delete headers[k];
  return new Request(config.origin+(options.path??'/'),{method:options.method??'POST',headers,duplex:'half',body:options.raw??JSON.stringify(command)});
 }
 const call=async(command,options={})=>handle(await request(command,options),options.env??{});
 return {clock,calls,handle,call,request};
}
