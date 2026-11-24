import {FINAL_SOURCE} from '../lib/final-validation';
import {createAssistantClient} from '../lib/integrations/assistant-client';
import {createAssistantAdapter} from '../lib/integrations/assistant-adapter';
import {createMcpHandler} from '../lib/integrations/mcp';
import {scopeList} from '../lib/integrations/assistant-contracts';
import {readKeychain} from './gateway/keychain';
import {LocalGatewayStore} from './gateway/local-store';
import {OAuthRepository} from './gateway/oauth';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Intended for the existing Laurentina ToolRegistry/standard local MCP clients, not a public listener.
const args=process.argv.slice(2),option=(name:string)=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
async function main(){
  const label=option('--credential-name'),metadata=option('--metadata');
  if(!label||!metadata)throw Error('credential_and_metadata_configuration_required');
  const finalValidation=args.includes('--final-validation');
  if(finalValidation!==(label==='aetiva-final001-validation'))throw Error('validation_profile_mismatch');
  const selected=scopeList.parse((option('--scopes')??'tasks:create').split(',')),secrets=readKeychain(label);
  if(!secrets.token)throw Error('owner_credential_not_configured');
  const directory=process.env.AETIVA_ASSISTANT_RUNTIME_DIR??path.dirname(process.argv[1]);
  const db=new LocalGatewayStore(path.resolve(metadata),path.join(directory,'schema.sql')),audit=new OAuthRepository(db),profile='stdio:'+label;
  const client=createAssistantClient({...secrets,token:secrets.token,...(finalValidation?{origin:FINAL_SOURCE,finalValidation}: {})});
  const adapter=createAssistantAdapter(client,{scopes:selected,authorize:async()=>{},before:async(tool,id)=>audit.audit(profile,tool,id,'prepared',Date.now()),after:async(tool,id,status)=>audit.audit(profile,tool,id,status,Date.now())});
  const handler=createMcpHandler({origin:'http://127.0.0.1',resource:'http://127.0.0.1/stdio',authenticate:async()=>({grantId:profile,accountBinding:label,scopes:selected}),adapter:async()=>adapter});
  let input=Buffer.alloc(0),pending=Promise.resolve();
  process.stdin.on('data',(chunk:Buffer)=>{
    input=Buffer.concat([input,chunk]);if(input.length>65536&&!input.includes(10)){process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Frame too large'}})+'\n');process.stdin.destroy();return;}
    while(input.includes(10)){const at=input.indexOf(10),line=input.subarray(0,at);input=input.subarray(at+1);if(!line.length)continue;
      pending=pending.then(async()=>{const response=await handler(new Request('http://127.0.0.1/stdio',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},body:line.toString('utf8')}));if(response.status!==202)process.stdout.write(await response.text()+'\n');}).catch(()=>{process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32603,message:'Operation unconfirmed'}})+'\n');});
    }
  });
  process.stdin.on('end',()=>{void pending.finally(()=>db.close());});
}
void main().catch(()=>{process.stderr.write('AETIVA secure setup unavailable; no plaintext credential fallback.\n');process.exitCode=1;});
