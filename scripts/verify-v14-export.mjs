// Explicit-file launcher. Never searches directories, imports data, opens a Vault, runs SQL or calls Wrangler.
import {spawnSync} from 'node:child_process';import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {fileURLToPath} from 'node:url';import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
if(process.argv.length!==4||process.argv[2]!=='--file'||!path.isAbsolute(process.argv[3])){
 console.log(JSON.stringify({classification:'explicit_absolute_file_required',realMigration:'NO-GO'}));process.exitCode=2;
}else{
 const work=path.join(root,'work');mkdirSync(work,{recursive:true});const output=mkdtempSync(path.join(work,'export-inspector-build-'));
 try{
  const compile=spawnSync(process.execPath,['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022','--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',output,'lib/migration/inspect-export.ts'],{cwd:root,encoding:'utf8'});
  if(compile.error||compile.status!==0)throw Error('compile_failed');
  writeFileSync(path.join(output,'package.json'),'{"type":"commonjs"}\n');
  const run=spawnSync(process.execPath,['--import',path.join(root,'scripts/offline-export-guard.mjs'),path.join(root,'scripts/inspect-v14-export.mjs'),process.argv[3]],{cwd:root,encoding:'utf8',maxBuffer:128_000,env:{AETIVA_OFFLINE_MODULES:output,TZ:'UTC',LANG:'C'}});
  if(run.error||!run.stdout||run.stdout.length>100_000)throw Error('verification_failed');
  // Worker output is limited to inspector-owned report objects; stderr intentionally not forwarded.
  const report=JSON.parse(run.stdout);console.log(JSON.stringify(report,null,2));process.exitCode=run.status??2;
 }catch{console.log(JSON.stringify({classification:'offline_verifier_unavailable',realMigration:'NO-GO'}));process.exitCode=2;}
 finally{rmSync(output,{recursive:true,force:true});}
}
