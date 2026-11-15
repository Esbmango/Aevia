import {AccessVerifier,BoundaryError,boundedText} from '../access';
import {stateSchema} from '../../lib/life';
import {canonical,exactState,hash} from '../../lib/recovery-poc/backup';
import {CATALOG,CONFIG} from './artifacts';
import {CASES,configSchema,commandSchema,cost,MAX_CONTROL_BYTES,MAX_SAMPLES,MAX_BYTE_PASSES,MAX_FIXTURE_BYTES,type ProbeConfig,type Catalog} from './contracts';

const encoder=new TextEncoder();
const headers={'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; connect-src 'self'; frame-ancestors 'none'"};
function reply(code:string,status:number){return Response.json({code},{status,headers});}
const hex=(v:ArrayBuffer)=>Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
type Dependencies={transport?:typeof fetch;now?:()=>number};

/** No task input, persistence, execution mutation, console logging or arbitrary outbound URL. */
export function createProbe(rawConfig:ProbeConfig,catalog:Catalog,deps:Dependencies={}){
  const config=configSchema.parse(rawConfig),now=deps.now??Date.now;
  const auth=config.access?new AccessVerifier(config.access,deps.transport,now):null;
  const entries=new Map(catalog.map(f=>[f.id,f]));
  // Validate only bounded metadata at startup. Hash/JSON/schema work belongs in measured requests.
  const catalogValid=entries.size===CASES.length&&catalog.length===CASES.length&&CASES.every(id=>{
    const f=entries.get(id);return f&&f.bytes>0&&f.bytes<=MAX_FIXTURE_BYTES&&/^[a-f0-9]{64}$/.test(f.sha256)&&typeof f.text==='string';
  });
  const seen=new Set<string>();let count=0,passes=0,busy=false;
  const instance=crypto.randomUUID();let arrivals=0;
  const inWindow=()=>auth!==null&&now()>=config.notBefore&&now()<config.expires;
  return async(request:Request,env:Record<string,unknown>={}):Promise<Response>=>{
    const ordinal=++arrivals;
    try{
      const url=new URL(request.url);
      if(Object.keys(env).length||!catalogValid||!inWindow())return reply('probe_closed',403);
      if(url.origin!==config.origin||url.pathname!=='/'||url.search||request.method!=='POST')return reply('denied',403);
      if(request.headers.get('origin')!==config.origin||request.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||
        request.headers.has('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin')return reply('denied',403);
      // Signature/issuer/audience/expiry and exact verified A/B subjects; identity is never logged or returned.
      const principal=await auth!.authenticate(request);
      let raw:unknown;try{raw=JSON.parse(await boundedText(request,MAX_CONTROL_BYTES));}catch(e){if(e instanceof BoundaryError)throw e;return reply('invalid_control',400);}
      const result=commandSchema.safeParse(raw);if(!result.success)return reply('invalid_control',400);
      const command=result.data,entry=entries.get(command.scenario)!;
      await principal.identity();if(!inWindow())return reply('probe_closed',403);
      if(busy)return reply('busy',429);
      const key=JSON.stringify(command),work=cost(command,entry.bytes);
      if(seen.has(key))return reply('sample_already_used',409);
      if(count>=MAX_SAMPLES||passes+work>MAX_BYTE_PASSES)return reply('budget_exhausted',429);
      // Reserve before awaiting computation; failures consume budget and cannot trigger automatic retries.
      count++;passes+=work;seen.add(key);busy=true;
      try{
        let digest:string|null=null;
        switch(command.phase){
          case 'baseline':break;
          case 'schema':stateSchema.parse(JSON.parse(entry.text));break;
          case 'canonical':if(encoder.encode(canonical(JSON.parse(entry.text))).length!==entry.bytes)throw Error('fixture');break;
          case 'digest':digest=hex(await crypto.subtle.digest('SHA-256',encoder.encode(entry.text)));break;
          case 'exact':digest=await hash(exactState(JSON.parse(entry.text)));break;
        }
        if(digest!==null&&digest!==entry.sha256)throw Error('fixture');
        return Response.json({kind:'SYNTHETIC_CPU_PROBE',...command,fixtureBytes:entry.bytes,
          instance,ordinal,firstRequestInIsolate:ordinal===1,firstWorkloadInIsolate:count===1,usedSamples:count,usedBytePasses:passes,
          workerCpuMs:null,workerWallMs:null,timingSource:'platform-measurement-required',d1:'not-connected'},
          {status:200,headers});
      }finally{busy=false;}
    }catch(e){
      if(e instanceof BoundaryError)return reply(e.code,e.status);
      return reply('probe_failed',500); // No exception text, body, JWT, identity or raw fixture leaves the handler.
    }
  };
}
let handle:ReturnType<typeof createProbe>|undefined;
export default {fetch(request:Request,env:Record<string,unknown>){
  try{handle??=createProbe(CONFIG,CATALOG);return handle(request,env);}catch{return Promise.resolve(reply('probe_closed',403));}
}};
