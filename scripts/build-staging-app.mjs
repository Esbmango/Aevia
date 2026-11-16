// Local-only application assembly. No deploy, SQL, credentials or cloud requests.
import {build as viteBuild} from 'vite';
import react from '@vitejs/plugin-react';
import {createRequire} from 'node:module';
import {mkdirSync,cpSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
const root=process.cwd(),out=path.join(root,'work/staging-app');
const origin='https://aetiva-staging.esbmango.workers.dev';
// Fixed new staging namespace, never the production Sites namespace or a browser input.
const namespace='2c9521d4-43d7-44d0-a5c3-909ca1d43e70';
mkdirSync(out,{recursive:true});
await viteBuild({configFile:false,root:path.join(root,'staging/web'),publicDir:false,plugins:[react()],
  resolve:{alias:{'@':root}},css:{postcss:path.join(root,'postcss.config.mjs')},
  define:{AETIVA_STAGING_ORIGIN:JSON.stringify(origin),AETIVA_STAGING_NAMESPACE:JSON.stringify(namespace)},
  build:{outDir:path.join(out,'assets'),emptyOutDir:true,sourcemap:false}});
for(const name of ['branding','icons','fonts','favicon.svg','manifest.webmanifest','offline.html','sw.js'])cpSync(path.join(root,'public',name),path.join(out,'assets',name),{recursive:true});
const require=createRequire(import.meta.url),{build}=createRequire(require.resolve('wrangler/package.json'))('esbuild');
await build({entryPoints:['staging/web-worker.ts'],outfile:path.join(out,'worker.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',metafile:true,logLevel:'info'}).then(result=>{
  const forbidden=Object.keys(result.metafile.inputs).filter(p=>/cpu-probe|tests\/|app\/api\/|vendor\/sites|semantic-adapter|ollama/.test(p));
  if(forbidden.length)throw Error('Unexpected backend imports: '+forbidden.join(','));
});
writeFileSync(path.join(out,'build.json'),JSON.stringify({origin,namespace,workerSHA256:createHash('sha256').update(readFileSync(path.join(out,'worker.js'))).digest('hex'),status:'LOCAL BUILD ONLY'},null,2));
