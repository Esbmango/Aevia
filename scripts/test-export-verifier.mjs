// Pure file/schema SYNTHETIC checks. No recovery fixtures, SQLite, D1, SQL, network or real file.
import {spawnSync} from 'node:child_process';import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));mkdirSync(path.join(root,'work'),{recursive:true});const output=mkdtempSync(path.join(root,'work/export-test-build-'));
function run(args,env){const result=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit',env});if(result.error||result.status!==0)throw Error('synthetic_export_test_failed');}
try{
 run(['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022','--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',output,'lib/migration/inspect-export.ts']);
 writeFileSync(path.join(output,'package.json'),'{"type":"commonjs"}\n');
 run(['--test','tests/recovery/export-verification.test.mjs'],{AETIVA_RECOVERY_MODULES:output,TZ:'UTC',LANG:'C'});
}finally{rmSync(output,{recursive:true,force:true});}
