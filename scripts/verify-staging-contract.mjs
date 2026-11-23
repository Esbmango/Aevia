// Local actual-handler contract test; no remote resources, JWTs or credentials.
import {spawnSync,execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {symlinkSync} from 'node:fs';
import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),backend=process.argv[2]&&path.resolve(process.argv[2]);
if(!backend)throw Error('Pass the local reviewed edac5de worktree path.');
const git=args=>execFileSync('git',args,{cwd:backend,encoding:'utf8'}).trim();
if(!git(['rev-parse','HEAD']).startsWith('edac5de')||git(['status','--porcelain']))throw Error('Expected clean reviewed Release0032 edac5de checkout.');
const output=mkdtempSync(path.join(tmpdir(),'aetiva-staging-contract-'));
function run(cwd,args,env=process.env){const r=spawnSync(process.execPath,args,{cwd,env,stdio:'inherit'});if(r.error||r.status!==0)throw Error('Local contract check failed: '+r.status);}
try{
  symlinkSync(path.join(root,'node_modules'),path.join(output,'node_modules'),'dir');
  // Preserve the historical positive protocol-1 suite and independently test rejection by the v2 client.
  const historic=path.join(output,'historical');
  const ref='7fb61708aceddeeed809459c77bad6253ca4904c';
  for(const file of execFileSync('git',['ls-tree','-r','--name-only',ref,'--','lib'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(f=>f.endsWith('.ts'))){
    mkdirSync(path.dirname(path.join(historic,file)),{recursive:true});
    writeFileSync(path.join(historic,file),execFileSync('git',['show',ref+':'+file],{cwd:root}));
  }
  const old=path.join(output,'v1');
  run(root,['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022','--strict','--skipLibCheck','--esModuleInterop','--outDir',old,'--rootDir',historic,path.join(historic,'lib/staging-connection.ts'),path.join(historic,'lib/task-session.ts')]);
  writeFileSync(path.join(old,'package.json'),'{"type":"commonjs"}\n');
  for(const [cwd,folder,entries] of [[root,'client',['lib/staging-connection.ts','lib/task-session.ts']],[backend,'backend',['staging/worker.ts']]]){
    const dest=path.join(output,folder);run(cwd,['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022','--types','node,@cloudflare/workers-types','--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',dest,...entries]);
    writeFileSync(path.join(dest,'package.json'),'{"type":"commonjs"}\n');
  }
  const env={...process.env,AETIVA_REVIEWED_BACKEND:backend,AETIVA_CLIENT_MODULES:old,AETIVA_PROTOCOL2_CLIENT:path.join(output,'client'),AETIVA_STAGING_MODULES:path.join(output,'backend'),AETIVA_RECOVERY_MODULES:path.join(output,'backend')};
  run(backend,['--test','tests/staging/access.test.mjs','tests/staging/workflow.test.mjs','tests/staging/config.test.mjs',path.join(root,'tests/staging-contract.test.mjs')],env);
}finally{rmSync(output,{recursive:true,force:true});}
