// Offline only: no Wrangler, credentials, cloud bindings, browsers or network calls.
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const mode=process.argv[2]??'test';
if(!['test','demo'].includes(mode))throw Error('Usage: run-recovery-poc.mjs test|demo');
mkdirSync(path.join(root,'work'),{recursive:true});
const output=mkdtempSync(path.join(root,'work/recovery-build-'));
function run(args,env=process.env){const r=spawnSync(process.execPath,args,{cwd:root,env,stdio:'inherit'});if(r.error||r.status!==0)throw Error(`Recovery POC subprocess failed (${r.status})`);}
try {
  run(['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022',
    '--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',output,'lib/recovery-poc/service.ts','lib/migration/package.ts']);
  writeFileSync(path.join(output,'package.json'),'{"type":"commonjs"}\n');
  run(mode==='test'?['--test','tests/recovery/recovery.test.mjs','tests/recovery/migration.test.mjs']:['scripts/recovery-demo.mjs'],{...process.env,AETIVA_RECOVERY_MODULES:output});
} finally {rmSync(output,{recursive:true,force:true});}
