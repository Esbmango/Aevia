// Explicit portable-development initialization only. No remote option or Cloudflare account required.
import {spawnSync} from 'node:child_process';import {mkdirSync,writeFileSync} from 'node:fs';import {fileURLToPath} from 'node:url';import path from 'node:path';
import {readExecutionProfile} from './execution-profile.mjs';
if(process.argv.length!==2||readExecutionProfile()!=='portable')throw Error('local_initialization_only_no_arguments');
const root=fileURLToPath(new URL('../',import.meta.url)),dir=path.join(root,'work');mkdirSync(dir,{recursive:true});
const config=path.join(dir,'local-db-init.json');
writeFileSync(config,JSON.stringify({name:'aetiva-local-schema-check',compatibility_date:'2026-11-01',d1_databases:[{binding:'DB',database_name:'site-creator-d1',database_id:'00000000-0000-4000-8000-000000000000'}]}));
const result=spawnSync(process.execPath,[path.join(root,'node_modules/wrangler/bin/wrangler.js'),'d1','execute','DB','--local','--persist-to',path.join(root,'.wrangler/state'),'--config',config,'--command','CREATE TABLE IF NOT EXISTS life_states (user_id text PRIMARY KEY NOT NULL, data text NOT NULL, revision integer DEFAULT 0 NOT NULL)'],{cwd:root,env:{...process.env,WRANGLER_SEND_METRICS:'false'},stdio:'inherit'});
if(result.error)throw result.error;process.exitCode=result.status??1;
