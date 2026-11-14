// Local actual-handler contract test; no remote resources, JWTs or credentials.
import {spawnSync,execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),backend=process.argv[2]&&path.resolve(process.argv[2]);
if(!backend)throw Error('Pass the local reviewed edac5de worktree path.');
const git=args=>execFileSync('git',args,{cwd:backend,encoding:'utf8'}).trim();
if(!git(['rev-parse','HEAD']).startsWith('edac5de')||git(['status','--porcelain']))throw Error('Expected clean reviewed Release0032 edac5de checkout.');
mkdirSync(path.join(root,'work'),{recursive:true});const output=mkdtempSync(path.join(root,'work/staging-contract-'));
function run(cwd,args,env=process.env){const r=spawnSync(process.execPath,args,{cwd,env,stdio:'inherit'});if(r.error||r.status!==0)throw Error('Local contract check failed: '+r.status);}
try{
  for(const [cwd,folder,entries] of [[root,'client',['lib/staging-connection.ts','lib/task-session.ts']],[backend,'backend',['staging/worker.ts']]]){
    const dest=path.join(output,folder);run(cwd,['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022','--types','node,@cloudflare/workers-types','--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',dest,...entries]);
    writeFileSync(path.join(dest,'package.json'),'{"type":"commonjs"}\n');
  }
  const env={...process.env,AETIVA_REVIEWED_BACKEND:backend,AETIVA_CLIENT_MODULES:path.join(output,'client'),AETIVA_STAGING_MODULES:path.join(output,'backend'),AETIVA_RECOVERY_MODULES:path.join(output,'backend')};
  run(backend,['--test','tests/staging/access.test.mjs','tests/staging/workflow.test.mjs','tests/staging/config.test.mjs',path.join(root,'tests/staging-contract.test.mjs')],env);
}finally{rmSync(output,{recursive:true,force:true});}
