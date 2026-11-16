// Mac-only, disposable SYNTHETIC Keychain + metadata. Discovery only: never calls a task tool.
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';

if(process.platform!=='darwin')throw Error('Mac Keychain verification requires macOS');
const root=process.cwd(),sdk=path.join(root,'work/mcp-standard-client/node_modules/@modelcontextprotocol/sdk/dist/esm');
if(!existsSync(path.join(sdk,'client/index.js')))throw Error('Optional QA SDK is not installed; no production dependency is required');
const {Client}=await import(pathToFileURL(path.join(sdk,'client/index.js')).href);
const {StdioClientTransport}=await import(pathToFileURL(path.join(sdk,'client/stdio.js')).href);
const temporary=mkdtempSync(path.join(root,'work/SYNTHETIC-stdio-')),label='SYNTHETIC-aetiva-'+randomUUID();
let client,stored=false;
try{
  execFileSync('python3',['-c',[
    'import sys,json',
    'sys.path.insert(0,"integrations")',
    'from credentials_macos import store',
    'p=json.load(sys.stdin)',
    'store(p["name"],p["value"])',
  ].join('\n')],{cwd:root,input:JSON.stringify({name:label,value:{serviceAuth:{clientId:'SYNTHETIC-client-identifier',clientSecret:'SYNTHETIC-'+('x'.repeat(64))},token:'aetiva_at2.i2_'+randomUUID()+'.'+('s'.repeat(43))}}),stdio:['pipe','pipe','pipe'],timeout:30000});
  stored=true;
  // Capture in memory; never print credentials, including the synthetic fixture.
  try{JSON.parse(execFileSync('/usr/bin/security',['find-generic-password','-s','app.aetiva.integration','-a',label,'-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000}));}
  catch{throw Error('Synthetic Keychain read failed before stdio launch');}
  client=new Client({name:'SYNTHETIC-stdio-discovery',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,args:[path.join(root,'work/assistant-runtime/stdio.cjs'),'--credential-name',label,'--metadata',path.join(temporary,'metadata.sqlite3'),'--scopes','tasks:create,tasks:read_today,tasks:update'],stderr:'pipe',cwd:root});
  let diagnostics='';transport.stderr?.on('data',data=>{diagnostics=(diagnostics+data.toString()).slice(-4096);});
  try{await client.connect(transport);}catch{throw Error('Stdio initialization failed; secureSetupError='+diagnostics.includes('AETIVA secure setup unavailable')+';sqliteWarning='+diagnostics.includes('SQLite'));}
  const names=(await client.listTools()).tools.map(t=>t.name).sort();
  const expected=['aetiva.create_task','aetiva.create_tasks','aetiva.list_today','aetiva.update_task'];
  if(JSON.stringify(names)!==JSON.stringify(expected))throw Error('Tool discovery mismatch');
  console.log(JSON.stringify({scenario:'SYNTHETIC',actualStdioProcess:true,tools:names,taskToolCalls:0,realCredentialsUsed:false}));
}finally{
  if(client)await client.close().catch(()=>{});
  if(stored)execFileSync('/usr/bin/security',['delete-generic-password','-s','app.aetiva.integration','-a',label],{stdio:'ignore',timeout:15000});
  rmSync(temporary,{recursive:true,force:true});
}
