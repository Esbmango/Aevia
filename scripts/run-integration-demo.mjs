// Offline SYNTHETIC demo only: no cloud calls, deployment, credentials or real-user files.
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import path from 'node:path';
mkdirSync('work',{recursive:true});const out=mkdtempSync(path.resolve('work/integration-demo-'));
function run(args,env=process.env){const r=spawnSync(process.execPath,args,{env,stdio:'inherit'});if(r.error||r.status!==0)throw Error('SYNTHETIC integration demo failed');}
try{
  run(['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022','--types','node,@cloudflare/workers-types','--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',out,'staging/worker.ts','staging/web-worker.ts','lib/integrations/client.ts']);
  writeFileSync(path.join(out,'package.json'),'{"type":"commonjs"}\n');
  run(['tests/staging/integration-demo.mjs'],{...process.env,AETIVA_STAGING_MODULES:out,AETIVA_RECOVERY_MODULES:out});
}finally{rmSync(out,{recursive:true,force:true});}
