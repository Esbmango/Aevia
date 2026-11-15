// Local synthetic checks only. No Wrangler/Cloudflare API, credentials or deployment.
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));mkdirSync(path.join(root,'work'),{recursive:true});
const out=mkdtempSync(path.join(root,'work/cpu-probe-tests-'));
const run=(args,env=process.env)=>{const r=spawnSync(process.execPath,args,{cwd:root,env,stdio:'inherit'});if(r.status!==0)throw Error('cpu_probe_tests_failed');};
try{
 run(['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022','--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',out,
   'staging/cpu-probe/worker.ts','staging/cpu-probe/runner.ts']);
 writeFileSync(path.join(out,'package.json'),'{"type":"commonjs"}\n');
 const files=process.argv.includes('--workerd')?['tests/cpu-probe/workerd.test.mjs']:['tests/cpu-probe/probe.test.mjs','tests/cpu-probe/runner.test.mjs'];
 run(['--test',...files],{...process.env,AETIVA_CPU_MODULES:out});
}finally{rmSync(out,{recursive:true,force:true});}
