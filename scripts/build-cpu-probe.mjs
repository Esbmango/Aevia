// Offline only. No Wrangler command, resource creation, deployment or network request.
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('wrangler/package.json'))('esbuild');
const sha=b=>createHash('sha256').update(b).digest('hex');
export async function buildProbe(out,{plan,syntheticConfig}={}){
  out=path.resolve(out);mkdirSync(out,{recursive:true});
  const temp=mkdtempSync(path.join(root,'work/cpu-probe-compile-'));
  try{
    const result=spawnSync(process.execPath,['node_modules/typescript/bin/tsc','--module','commonjs','--moduleResolution','node','--target','ES2022',
      '--esModuleInterop','--skipLibCheck','--strict','--rootDir','.', '--outDir',temp,
      'staging/cpu-probe/worker.ts','lib/task-recovery.ts','staging/cpu-probe/runner.ts'],{cwd:root,stdio:'inherit'});
    if(result.status!==0)throw Error('probe_compile_failed');
    writeFileSync(path.join(temp,'package.json'),'{"type":"commonjs"}\n');
    const contract=require(path.join(temp,'staging/cpu-probe/contracts.js'));
    const backup=require(path.join(temp,'lib/recovery-poc/backup.js'));
    const {initialState,itemSchema}=require(path.join(temp,'lib/life.js'));
    const previous=process.env.AETIVA_RECOVERY_MODULES;process.env.AETIVA_RECOVERY_MODULES=temp;
    let capacityState;
    try{({capacityState}=await import(pathToFileURL(path.join(root,'tests/staging/capacity-fixture.mjs')).href+'?build='+path.basename(temp)));}
    finally{if(previous===undefined)delete process.env.AETIVA_RECOVERY_MODULES;else process.env.AETIVA_RECOVERY_MODULES=previous;}
    const small=initialState();small.items=Array.from({length:4},(_,i)=>itemSchema.parse({id:'SYNTHETIC-probe-'+i,kind:'todo',title:'SYNTHETIC CPU task',notes:'界'.repeat(4_000)}));
    const states=[small,capacityState(600_000),capacityState(900_000)],catalog=[];
    for(let i=0;i<states.length;i++){
      const text=backup.canonical(backup.exactState(states[i]));
      catalog.push({id:contract.CASES[i],text,bytes:Buffer.byteLength(text),sha256:sha(text)});
    }
    const config=syntheticConfig?contract.configSchema.parse(syntheticConfig):plan?contract.approvedPlanSchema.parse(plan).config:contract.CLOSED_CONFIG;
    if(syntheticConfig&&config.access?.issuer!=='https://synthetic-test.cloudflareaccess.com')throw Error('synthetic_identity_required');
    const virtual='export const CONFIG='+JSON.stringify(config)+'; export const CATALOG='+JSON.stringify(catalog)+';';
    const workerFile=path.join(out,'probe.bundle.mjs');
    const bundle=await build({entryPoints:[path.join(root,'staging/cpu-probe/worker.ts')],outfile:workerFile,bundle:true,write:true,metafile:true,
      format:'esm',platform:'browser',target:'es2022',logLevel:'silent',plugins:[{name:'frozen-synthetic-catalog',setup(b){b.onLoad({filter:/cpu-probe[/\\]artifacts\.ts$/},()=>({contents:virtual,loader:'ts'}));}}]});
    const reviewedConfig=readFileSync(path.join(root,'staging/cpu-probe/wrangler.review.json'));
    writeFileSync(path.join(out,'wrangler.json'),reviewedConfig);
    await build({entryPoints:[path.join(root,'staging/cpu-probe/runner.ts')],outfile:path.join(out,'browser-runner.js'),bundle:true,format:'iife',globalName:'AETIVASyntheticProbe',platform:'browser',target:'es2022',logLevel:'silent'});
    const inputPaths=Object.keys(bundle.metafile.inputs).map(p=>path.relative(root,path.resolve(p)));
    const forbidden=inputPaths.filter(p=>/vault|repository|\/service\.ts|\/app\/|\/components\/|intelligence|learning|prediction|node_modules\/(?!zod\/)/.test(p));
    if(forbidden.length)throw Error('unexpected_probe_import');
    const manifest={kind:'SYNTHETIC_CPU_PROBE_PACKAGE',mode:syntheticConfig?'synthetic-local-only':plan?'armed-awaiting-separate-deployment-approval':'closed-review-only',
      target:'aetiva-staging',deployed:false,workerSha256:sha(readFileSync(workerFile)),configSha256:sha(readFileSync(path.join(out,'wrangler.json'))),
      browserRunnerSha256:sha(readFileSync(path.join(out,'browser-runner.js'))),generatedInputSha256:sha(virtual),
      generatorInputs:['scripts/build-cpu-probe.mjs','tests/staging/capacity-fixture.mjs','staging/cpu-probe/wrangler.review.json'].map(p=>({path:p,sha256:sha(readFileSync(path.join(root,p)))})),
      inputs:inputPaths.map(p=>({path:p,sha256:sha(readFileSync(path.join(root,p)))})),
      fixtures:catalog.map(({text,...meta})=>meta),bounds:{controlBytes:contract.MAX_CONTROL_BYTES,samplesPerIsolate:contract.MAX_SAMPLES,
        bytePassesPerIsolate:contract.MAX_BYTE_PASSES,windowMs:contract.MAX_WINDOW_MS,globalServerQuota:false},
      workerCpuEvidence:'NOT_MEASURED',accessAcceptance:'NOT_VERIFIED_BY_BUILD'};
    writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    return {manifest,config,catalog,workerFile};
  }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2);
  if(args.length&&!(args.length===2&&args[0]==='--plan'))throw Error('Usage: node scripts/build-cpu-probe.mjs [--plan explicit-approved-local-plan.json]');
  const plan=args.length?JSON.parse(readFileSync(args[1],'utf8')):undefined;
  const {manifest}=await buildProbe(path.join(root,'work/cpu-probe-review',plan?'approved':'closed'),{plan});
  console.log(JSON.stringify(manifest,null,2));
 }catch{console.error('probe_build_failed');process.exitCode=1;}
}
