// Local bundle only; use the esbuild already bundled with pinned Wrangler. No CLI deploy or API calls.
import {createRequire} from 'node:module';
import {mkdirSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve('wrangler/package.json'))('esbuild');
mkdirSync('work/staging-bundle',{recursive:true});
await build({entryPoints:['staging/worker.ts'],outfile:'work/staging-bundle/worker.js',bundle:true,format:'esm',platform:'browser',target:'es2022',logLevel:'info'});
