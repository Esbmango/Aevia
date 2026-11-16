import {z} from 'zod';
import {assistantTools,toolScopes,toolInputs,type IntegrationScope,type ToolName} from './assistant-contracts';
import type {createAssistantAdapter} from './assistant-adapter';

export const MCP_VERSION='2025-11-25'; // Explicit compatibility version; no claim of the newer 2026 transport.
export type McpPrincipal={grantId:string;accountBinding:string;scopes:IntegrationScope[]};
type Adapter=ReturnType<typeof createAssistantAdapter>;
const message=z.object({jsonrpc:z.literal('2.0'),id:z.union([z.string().max(200),z.number().safe()]).optional(),method:z.string().max(100),params:z.record(z.unknown()).optional()}).strict();
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(body:unknown,status=200)=>Response.json(body,{status,headers});
/** Stateless JSON-response Streamable HTTP. OAuth tokens are consumed here, never forwarded upstream. */
export function createMcpHandler(options:{origin:string;resource:string;authenticate:(request:Request)=>Promise<McpPrincipal>;adapter:(principal:McpPrincipal)=>Promise<Adapter>}){
  if(new URL(options.resource).origin!==options.origin)throw Error('invalid_mcp_resource');
  return async(request:Request):Promise<Response>=>{
    const url=new URL(request.url),origin=request.headers.get('origin');
    if(url.origin!==options.origin||url.href!==options.resource||origin&&origin!==options.origin)return json({error:'origin_rejected'},403);
    let principal:McpPrincipal;
    try{principal=await options.authenticate(request);}catch{return Response.json({error:'invalid_token'},{status:401,headers:{...headers,'WWW-Authenticate':`Bearer resource_metadata="${options.origin}/.well-known/oauth-protected-resource"`}});}
    if(request.method==='GET'||request.method==='DELETE')return new Response(null,{status:405,headers:{...headers,Allow:'POST'}});
    if(request.method!=='POST')return new Response(null,{status:405,headers});
    if(!request.headers.get('accept')?.includes('application/json')||!request.headers.get('accept')?.includes('text/event-stream'))return json({error:'unsupported_accept'},406);
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'json_required'},415);
    const declared=Number(request.headers.get('content-length'));if(declared>65536)return json({error:'payload_too_large'},413);
    const chunks:Uint8Array[]=[];let length=0;
    if(request.body){const reader=request.body.getReader();while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>65536){await reader.cancel();return json({error:'payload_too_large'},413);}chunks.push(part.value);}}
    let m:z.infer<typeof message>;
    try{const data=new Uint8Array(length);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.length;}m=message.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data)));}
    catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Invalid JSON-RPC request'}},400);}
    const error=(code:number,text:string)=>json({jsonrpc:'2.0',id:m.id??null,error:{code,message:text}});
    if(m.id===undefined){if(m.method==='notifications/initialized'||m.method==='notifications/cancelled')return new Response(null,{status:202,headers});return new Response(null,{status:400,headers});}
    if(m.method==='initialize'){
      const p=z.object({protocolVersion:z.string(),capabilities:z.record(z.unknown()),clientInfo:z.object({name:z.string().max(100),version:z.string().max(100)}).passthrough()}).passthrough().safeParse(m.params);
      if(!p.success)return error(-32602,'Invalid initialization');
      return json({jsonrpc:'2.0',id:m.id,result:{protocolVersion:MCP_VERSION,capabilities:{tools:{listChanged:false}},serverInfo:{name:'aetiva-assistant-gateway',version:'0.1.0'}}});
    }
    if(request.headers.get('MCP-Protocol-Version')&&request.headers.get('MCP-Protocol-Version')!==MCP_VERSION)return error(-32600,'Unsupported protocol version');
    if(m.method==='ping')return json({jsonrpc:'2.0',id:m.id,result:{}});
    if(m.method==='tools/list')return json({jsonrpc:'2.0',id:m.id,result:{tools:assistantTools.filter(t=>principal.scopes.includes(toolScopes[t.name]))}});
    if(m.method!=='tools/call')return error(-32601,'Method not found');
    const params=z.object({name:z.string(),arguments:z.unknown().optional(),_meta:z.unknown().optional()}).strict().safeParse(m.params);
    if(!params.success||!Object.hasOwn(toolInputs,params.data.name))return error(-32602,'Invalid tool request');
    if(!principal.scopes.includes(toolScopes[params.data.name as ToolName]))return error(-32003,'Insufficient scope');
    try{
      const adapter=await options.adapter(principal),result=await adapter.execute(params.data.name,params.data.arguments??{},request.signal);
      return json({jsonrpc:'2.0',id:m.id,result:{content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result,isError:false}});
    }catch(e){const code=e instanceof z.ZodError?'invalid_arguments':e instanceof Error&&/^[a-z_]+$/.test(e.message)?e.message:'operation_unconfirmed';
      return json({jsonrpc:'2.0',id:m.id,result:{content:[{type:'text',text:code}],isError:true}});}
  };
}
