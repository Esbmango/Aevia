// Local build only; no cloud route, account registration or model call.
import {createRequire} from 'node:module';
import {mkdirSync,copyFileSync,writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{build}=createRequire(require.resolve('wrangler/package.json'))('esbuild');
mkdirSync('work/assistant-runtime',{recursive:true});
await build({entryPoints:['integrations/stdio.ts'],outfile:'work/assistant-runtime/stdio.cjs',bundle:true,platform:'node',format:'cjs',target:'node22',logLevel:'silent'});
copyFileSync('integrations/gateway/schema.sql','work/assistant-runtime/schema.sql');
writeFileSync('work/assistant-runtime/build.json',JSON.stringify({status:'LOCAL ONLY',stdioSHA256:createHash('sha256').update(readFileSync('work/assistant-runtime/stdio.cjs')).digest('hex')},null,2));
console.log('Built local MCP stdio runtime; credentials and host registration are not configured.');
