import {z} from 'zod';
import {hash} from '../lib/recovery-poc/backup';

export class BoundaryError extends Error {
  constructor(readonly code:string,readonly status=401){super(code);}
}
export const accessConfigSchema=z.object({
  issuer:z.string().regex(/^https:\/\/[a-z0-9][a-z0-9-]*\.cloudflareaccess\.com$/),
  audience:z.string().regex(/^[a-f0-9]{64}$/),
  subjects:z.array(z.string().min(1).max(256)).min(1).max(2).refine(a=>new Set(a).size===a.length),
}).strict();
export type AccessConfig=z.infer<typeof accessConfigSchema>;
const headerSchema=z.object({alg:z.literal('RS256'),kid:z.string().min(1).max(256),typ:z.literal('JWT').optional()}).strict();
const claimsSchema=z.object({iss:z.string(),aud:z.union([z.string(),z.array(z.string()).min(1).max(10)]),sub:z.string().min(1).max(256),
  iat:z.number().int().nonnegative(),exp:z.number().int().positive(),nbf:z.number().int().nonnegative().optional()});
export async function accessSubject(issuer:string,sub:string){return 'access:'+await hash(['aetiva-staging-access-v1',issuer,sub]);}
function bytes(s:string){
  if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw new BoundaryError('invalid_identity');
  return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
}
function json(s:string){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes(s)));}
export async function boundedText(response:Response|Request,max:number){
  if(Number(response.headers.get('content-length')??0)>max)throw new BoundaryError('payload_too_large',413);
  const reader=response.body?.getReader();if(!reader)return '';
  const chunks:Uint8Array[]= [];let size=0;
  try {for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>max)throw new BoundaryError('payload_too_large',413);chunks.push(r.value);}}
  catch(error){await reader.cancel().catch(()=>{});throw error;}
  finally{reader.releaseLock();}
  const all=new Uint8Array(size);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length;}
  return new TextDecoder('utf-8',{fatal:true}).decode(all);
}
/** Narrow Cloudflare Access RS256 verifier; no token-controlled URL/key/algorithm. */
export class AccessVerifier {
  private keys=new Map<string,CryptoKey>();
  private expires=0;
  private attempted=-Infinity;
  private pending:Promise<void>|null=null;
  readonly config:AccessConfig;
  constructor(config:AccessConfig,private transport:typeof fetch=(...args)=>globalThis.fetch(...args),private now=Date.now){this.config=accessConfigSchema.parse(config);}
  private async refresh(){
    if(this.pending)return this.pending;
    if(this.now()-this.attempted<30_000)throw new BoundaryError('identity_keys_unavailable',503);
    this.attempted=this.now();
    this.pending=(async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3000);
      try {
        // Native Workers supports follow/manual, not error. Never follow a key-server redirect.
        const response=await this.transport(this.config.issuer+'/cdn-cgi/access/certs',{method:'GET',redirect:'manual',credentials:'omit',signal:controller.signal,headers:{accept:'application/json'}});
        if(!response.ok)throw Error('jwks');
        const payload=JSON.parse(await boundedText(response,128_000));
        if(!Array.isArray(payload.keys)||payload.keys.length<1||payload.keys.length>10)throw Error('jwks');
        const next=new Map<string,CryptoKey>();
        for(const k of payload.keys){
          if(k.kty!=='RSA'||typeof k.kid!=='string'||!k.kid||k.kid.length>256||next.has(k.kid)||
            (k.alg!==undefined&&k.alg!=='RS256')||(k.use!==undefined&&k.use!=='sig')||
            (k.key_ops!==undefined&&(!Array.isArray(k.key_ops)||k.key_ops.some((op:unknown)=>op!=='verify')))||
            typeof k.n!=='string'||k.e!=='AQAB'||bytes(k.n).length<256||bytes(k.n).length>512)throw Error('jwks');
          next.set(k.kid,await crypto.subtle.importKey('jwk',{kty:'RSA',n:k.n,e:k.e,alg:'RS256',ext:true},{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']));
        }
        this.keys=next;this.expires=this.now()+300_000;
      }catch{throw new BoundaryError('identity_keys_unavailable',503);}finally{clearTimeout(timer);}
    })();
    try{await this.pending;}finally{this.pending=null;}
  }
  async authenticate(request:Request){
    try {
      const token=request.headers.get('Cf-Access-Jwt-Assertion');
      if(!token||token.length>16_384)throw new BoundaryError('auth_required');
      const parts=token.split('.');if(parts.length!==3)throw new BoundaryError('invalid_identity');
      const h=headerSchema.parse(json(parts[0])),c=claimsSchema.parse(json(parts[1]));
      const current=()=>{
        const now=Math.floor(this.now()/1000);
        if(c.iss!==this.config.issuer||!(Array.isArray(c.aud)?c.aud:[c.aud]).includes(this.config.audience)||
          c.exp<=now||c.iat>now||c.exp<=c.iat||(c.nbf!==undefined&&(c.nbf>now||c.nbf>=c.exp)))throw new BoundaryError('invalid_identity');
      };
      current();
      if(this.expires<=this.now()||!this.keys.has(h.kid))await this.refresh();
      const key=this.keys.get(h.kid);
      if(!key||!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(parts[2]),new TextEncoder().encode(parts[0]+'.'+parts[1])))throw new BoundaryError('invalid_identity');
      const eligible=()=>{current();if(!this.config.subjects.includes(c.sub))throw new BoundaryError('account_not_allowed',403);};
      eligible();const subject=await accessSubject(c.iss,c.sub);
      return {subject,identity:async()=>{eligible();return subject;}};
    }catch(e){if(e instanceof BoundaryError)throw e;throw new BoundaryError('invalid_identity');}
  }
}
