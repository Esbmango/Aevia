import {execFileSync} from 'node:child_process';
import {z} from 'zod';
/** Local Node process only; never bundled into the browser or a Cloudflare Worker. */
export function readKeychain(name:string){
  if(process.platform!=='darwin'||!/^[A-Za-z0-9._-]{1,80}$/.test(name))throw Error('secure_credential_store_unavailable');
  try{
    const data=execFileSync('/usr/bin/security',['find-generic-password','-s','app.aetiva.integration','-a',name,'-w'],{stdio:['ignore','pipe','ignore'],timeout:15000,encoding:'utf8',maxBuffer:8192});
    return z.object({serviceAuth:z.object({clientId:z.string().min(10).max(256),clientSecret:z.string().min(40).max(256)}).strict(),token:z.string().max(180).optional()}).strict().parse(JSON.parse(data));
  }catch{throw Error('secure_credential_store_unavailable');}
}
