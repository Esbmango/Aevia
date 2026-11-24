// Offline renderer. Its input is operator-transcribed, non-secret inventory, not proof of provider state.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {z} from 'zod';
const existing=JSON.parse(readFileSync(new URL('../staging/web.wrangler.json',import.meta.url)));
const pair=z.tuple([z.object({name:z.literal('aetiva-final001-source'),uuid:z.string().uuid(),aud:z.string().regex(/^[0-9a-f]{64}$/)}).strict(),
  z.object({name:z.literal('aetiva-final001-restore'),uuid:z.string().uuid(),aud:z.string().regex(/^[0-9a-f]{64}$/)}).strict()]);
export function validationConfigs(inventory,build){
  const data=z.object({account:z.literal(existing.account_id),plan:z.literal('Free'),resources:pair}).strict().parse(inventory);
  if(build.origin!=='https://aetiva-final001-source.esbmango.workers.dev'||build.namespace!=='3f560fcf-07b4-4063-b0d8-e13a71482573')throw Error('wrong_build');
  const uuids=data.resources.map(r=>r.uuid.toLowerCase()),audiences=data.resources.map(r=>r.aud);
  if(new Set(uuids).size!==2||new Set(audiences).size!==2||audiences.includes(existing.vars.ACCESS_AUDIENCE)||
    uuids.some(id=>id.startsWith('00000000-')||[existing.vars.DATABASE_ID,'692fbddd-faa0-46e1-817d-6a2af4db2b6f'].includes(id)))throw Error('resource_collision');
  return data.resources.map(({name,uuid,aud},index)=>({
    name,account_id:data.account,main:index?'restore.js':'worker.js',compatibility_date:existing.compatibility_date,
    workers_dev:true,preview_urls:false,routes:[],observability:{enabled:false},
    ...(index?{}:{assets:{directory:'assets',binding:'ASSETS',run_worker_first:true}}),
    d1_databases:[{binding:'DB',database_name:name,database_id:uuid}],
    vars:{ENVIRONMENT:index?'aetiva-recovery-drill':'aetiva-staging',DATABASE_ID:uuid,RECOVERY_NAMESPACE:build.namespace,
      STAGING_ORIGIN:'https://'+name+'.esbmango.workers.dev',ACCESS_ISSUER:existing.vars.ACCESS_ISSUER,ACCESS_AUDIENCE:aud,
      INTEGRATIONS_ENABLED:index?'false':'true',ASSISTANT_APIS_ENABLED:'false'}
  }));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==3)throw Error('Provide verified non-secret inventory JSON');
  const dir=path.resolve('work/final001-app'),configs=validationConfigs(JSON.parse(readFileSync(process.argv[2])),JSON.parse(readFileSync(path.join(dir,'build.json'))));
  for(const config of configs)writeFileSync(path.join(dir,config.name+'.json'),JSON.stringify(config,null,2)+'\n',{mode:0o600});
  console.log('Prepared local configs. Cloud readback and approval required.');
}
