// Compile the actual pinned v14 implementation and current code. Use synthetic data only.
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {symlinkSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {V14} from './check-release-compatibility.mjs';
const root = fileURLToPath(new URL('../',import.meta.url));
const temp = mkdtempSync(path.join(tmpdir(),'aetiva-release-compat-'));
function run(args, env = process.env) {
  const result = spawnSync(process.execPath,args,{cwd:root,stdio:'inherit',env});
  if (result.error || result.status !== 0) throw new Error(`Release test subprocess failed (${result.status})`);
}
try {
  symlinkSync(path.join(root,'node_modules'),path.join(temp,'node_modules'),'dir');
  const files = execFileSync('git',['ls-tree','-r','--name-only',V14,'--','lib/behavior'],{cwd:root,encoding:'utf8'}).trim().split('\n');
  for (const file of ['lib/life.ts','lib/time.ts',...files.filter(f=>f.endsWith('.ts'))]) {
    const output = path.join(temp,'source',file);
    mkdirSync(path.dirname(output),{recursive:true});
    writeFileSync(output,execFileSync('git',['show',`${V14}:${file}`],{cwd:root}));
  }
  const compile = (source,output,entries) => {
    run(['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022',
      '--esModuleInterop','--skipLibCheck','--strict','--outDir',output,'--rootDir',source,...entries.map(f=>path.join(source,f))]);
    writeFileSync(path.join(output,'package.json'),'{"type":"commonjs"}\n');
  };
  compile(path.join(temp,'source'),path.join(temp,'v14'),['lib/life.ts','lib/behavior/store.ts','lib/behavior/vault.ts']);
  compile(root,path.join(temp,'current'),['lib/life.ts','lib/task-state-api.ts','lib/behavior/store.ts','lib/task-decomposition.ts','lib/adaptive-execution.ts']);
  // Compile the actual reviewed v15 source as a second compatibility peer.
  const v15Files=execFileSync('git',['ls-tree','-r','--name-only','1d0c8d8','--','lib'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(f=>f.endsWith('.ts'));
  for(const file of v15Files){
    const output=path.join(temp,'v15-source',file);mkdirSync(path.dirname(output),{recursive:true});
    writeFileSync(output,execFileSync('git',['show',`1d0c8d8:${file}`],{cwd:root}));
  }
  compile(path.join(temp,'v15-source'),path.join(temp,'v15'),['lib/life.ts','lib/task-state-api.ts','lib/behavior/vault.ts','lib/behavior/store.ts']);
  const prior='536962974ee7510a6438484f94e9f85e6cf09351';
  for(const file of execFileSync('git',['ls-tree','-r','--name-only',prior,'--','lib'],{cwd:root,encoding:'utf8'}).trim().split('\n').filter(f=>f.endsWith('.ts'))){
    const dest=path.join(temp,'pre-final-source',file);mkdirSync(path.dirname(dest),{recursive:true});
    writeFileSync(dest,execFileSync('git',['show',prior+':'+file],{cwd:root}));
  }
  compile(path.join(temp,'pre-final-source'),path.join(temp,'pre-final'),['lib/behavior/store.ts','lib/behavior/vault.ts']);
  run(['--test','tests/release/compatibility.test.mjs','tests/release/gate.test.mjs','tests/release/sprint01-v15.test.mjs'],
    {...process.env,AETIVA_COMPAT_MODULES:temp});
} finally {
  rmSync(temp,{recursive:true,force:true}); // Only this run's generated code and synthetic fixtures.
}
