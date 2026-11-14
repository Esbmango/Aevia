// PREPARED ONLY. Run live probes solely after separate approval to open these exact origins.
// No cookies, JWTs, OTPs, Authorization values or redirect queries are accepted or recorded.
import {pathToFileURL} from 'node:url';
export const TEST_ORIGINS=['https://aetiva-staging.esbmango.workers.dev','https://aetiva-recovery-drill.esbmango.workers.dev'];
const issuer='https://holy-night-dac6.cloudflareaccess.com';
export function classify(response){
  if(response.headers.has('X-Aetiva-Bootstrap'))return 'FAIL_ANONYMOUS_REACHED_WORKER';
  const location=response.headers.get('Location');
  if([302,303,307,308].includes(response.status)&&location){
    try{const url=new URL(location);if(url.origin===issuer&&url.pathname.startsWith('/cdn-cgi/access/login/'))return 'ACCESS_LOGIN_REDIRECT';}catch{/* no untrusted URL output */}
  }
  // A bare 403, Cloudflare error or challenge is not proof of the intended Access rule.
  return 'INCONCLUSIVE_REQUIRES_REVIEW';
}
export async function probe(origin,network=fetch){
  if(!TEST_ORIGINS.includes(origin))throw Error('Exact approved test origin required');
  const results=[];
  for(const path of ['/','/api/state','/SYNTHETIC-unmapped-path'])for(const forged of [false,true]){
    const response=await network(origin+path,{method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000),
      headers:forged?{'Cf-Access-Authenticated-User-Email':'esbmango@gmail.com','Cf-Access-Jwt-Assertion':'SYNTHETIC.invalid.signature'}:{}});
    const classification=classify(response);results.push({origin,path,forged,status:response.status,classification});
    if(classification==='FAIL_ANONYMOUS_REACHED_WORKER')return results;
  }
  return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  if(args.length===0||args.length===1&&args[0]==='--plan')console.log(JSON.stringify({status:'PREPARATION_ONLY_NO_HTTP',origins:TEST_ORIGINS,cases:['anonymous','forged headers','A OTP / authenticated bootstrap 403','B OTP / authenticated bootstrap 403','C denied in isolated profile','preview/version/route inventory'],requires:'Separate entry-opening approval; fresh isolated A/B/C browser profiles; do not capture secrets'},null,2));
  else if(args.length===2&&args[0]==='--approved-entry'&&TEST_ORIGINS.includes(args[1])){
    const results=await probe(args[1]);console.log(JSON.stringify(results,null,2));
    if(results.some(r=>r.classification!=='ACCESS_LOGIN_REDIRECT'))process.exitCode=1;
  }else{console.error('Use --plan, or --approved-entry <one exact origin> only after authorization. No credential flags.');process.exitCode=2;}
}
