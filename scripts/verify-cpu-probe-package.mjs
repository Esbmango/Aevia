// Offline artifact/target verification, not proof of Access, Free plan, user approval or remote CPU.
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import path from 'node:path';import {fileURLToPath} from 'node:url';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function verifyPackage(directory,{reviewOnly=false}={}){
 const manifest=JSON.parse(readFileSync(path.join(directory,'manifest.json'),'utf8'));
 const configFile=readFileSync(path.join(directory,'wrangler.json')),config=JSON.parse(configFile);
 const expected={name:'aetiva-staging',account_id:'8223cdedc9036d82470fcf2207ac05a0',main:'./probe.bundle.mjs',compatibility_date:'2026-11-01',workers_dev:true,preview_urls:false,routes:[],observability:{enabled:false}};
 if(JSON.stringify(config)!==JSON.stringify(expected)||manifest.target!=='aetiva-staging'||manifest.deployed!==false)throw Error('probe_target_or_binding_mismatch');
 if(sha(configFile)!==manifest.configSha256||sha(readFileSync(path.join(directory,'probe.bundle.mjs')))!==manifest.workerSha256||sha(readFileSync(path.join(directory,'browser-runner.js')))!==manifest.browserRunnerSha256)throw Error('probe_artifact_hash_mismatch');
 if(!reviewOnly&&manifest.mode!=='armed-awaiting-separate-deployment-approval')throw Error('closed_or_synthetic_artifact_not_deployable');
 return {mode:manifest.mode,target:manifest.target,workerSha256:manifest.workerSha256,configSha256:manifest.configSha256,cloudDeploymentAuthorized:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2),reviewOnly=args[0]==='--review-only';
  if(args.length!==(reviewOnly?2:1))throw Error('invalid_probe_verification_arguments');
  console.log(JSON.stringify(verifyPackage(args[reviewOnly?1:0],{reviewOnly}),null,2));
 }catch{console.error('probe_package_not_verified');process.exitCode=1;}
}
