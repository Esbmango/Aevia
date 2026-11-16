import {z} from 'zod';
import type {Database} from '../../lib/recovery-poc/repository';
import {hash} from '../../lib/recovery-poc/backup';
import {scopeList,scopes,type IntegrationScope} from '../../lib/integrations/assistant-contracts';
import type {McpPrincipal} from '../../lib/integrations/mcp';

export type OAuthClient={id:string;redirectUris:readonly string[];scopes:readonly IntegrationScope[]};
export type OwnerConsent={accountBinding:string;credentialRef:string;scopes:IntegrationScope[]};
type Grant={id:string;account_binding:string;credential_ref:string;scopes:string;expires_at:number;revoked_at:number|null};
type Token={hash:string;kind:string;grant_id:string;client_id:string;resource:string;expires_at:number;used_op:string|null};
type Consent={id:string;account_binding:string;credential_ref:string;request_json:string;csrf_hash:string;expires_at:number;used_op:string|null};
const ACCESS_MS=5*60_000,REFRESH_MS=30*86_400_000;
const noStore={'Cache-Control':'no-store','Pragma':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const tokenHash=(text:string)=>hash(['aetiva.gateway.oauth.v1',text]);
export async function pkceChallenge(verifier:string){const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));return btoa(String.fromCharCode(...new Uint8Array(raw))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}

/** Durable store adapter: opaque code/token hashes only, no upstream secrets or task contents. */
export class OAuthRepository {
  constructor(readonly db:Database){}
  async rate(clientId:string,now:number){const r=await this.db.prepare(`INSERT INTO assistant_oauth_limits VALUES(?,?,1) ON CONFLICT(client_id) DO UPDATE SET minute=excluded.minute,count=CASE WHEN minute=excluded.minute THEN count+1 ELSE 1 END WHERE minute<>excluded.minute OR count<30`).bind(clientId,Math.floor(now/60000)).run();if(r.meta.changes!==1)throw Error('rate_limited');}
  grant(id:string){return this.db.prepare('SELECT * FROM assistant_oauth_grants WHERE id=?').bind(id).first<Grant>();}
  token(digest:string){return this.db.prepare('SELECT * FROM assistant_oauth_tokens WHERE hash=?').bind(digest).first<Token>();}
  async revoke(id:string){await this.db.prepare('UPDATE assistant_oauth_grants SET revoked_at=COALESCE(revoked_at,0) WHERE id=?').bind(id).run();}
  async consent(owner:OwnerConsent,request:Record<string,string>,now:number){
    const id=crypto.randomUUID(),csrf=random();
    const count=await this.db.prepare('SELECT count(*) AS n FROM assistant_oauth_consents').first<{n:number}>();if((count?.n??0)>=5000)throw Error('grant_capacity_reached');
    await this.db.prepare('INSERT INTO assistant_oauth_consents VALUES(?,?,?,?,?,?,NULL)').bind(id,owner.accountBinding,owner.credentialRef,JSON.stringify(request),await tokenHash(csrf),now+300000).run();return {id,csrf};
  }
  consentRow(id:string){return this.db.prepare('SELECT * FROM assistant_oauth_consents WHERE id=?').bind(id).first<Consent>();}
  async audit(grant:string,tool:string,requestId:string,status:string,now:number){
    const r=await this.db.prepare('INSERT INTO assistant_oauth_audit SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM assistant_oauth_audit)<10000').bind(crypto.randomUUID(),grant,tool,await hash(requestId),status,now).run();if(r.meta.changes!==1)throw Error('audit_unavailable');
  }
  async code(owner:OwnerConsent,client:OAuthClient,redirect:string,resource:string,challenge:string,now:number,consent?:{id:string;csrf:string}){
    const id=crypto.randomUUID(),code='aev_oc_'+random(),digest=await tokenHash(code);
    const count=await this.db.prepare('SELECT count(*) AS n FROM assistant_oauth_grants').first<{n:number}>();if((count?.n??0)>=5000)throw Error('grant_capacity_reached');
    const op=crypto.randomUUID(),condition=consent?'WHERE EXISTS(SELECT 1 FROM assistant_oauth_consents WHERE id=? AND used_op=?)':'',bindings=consent?[consent.id,op]:[];
    const statements=[];
    if(consent)statements.push(this.db.prepare('UPDATE assistant_oauth_consents SET used_op=? WHERE id=? AND csrf_hash=? AND account_binding=? AND credential_ref=? AND used_op IS NULL AND expires_at>?').bind(op,consent.id,await tokenHash(consent.csrf),owner.accountBinding,owner.credentialRef,now));
    const emptyAllowed=consent?'AND NOT EXISTS(SELECT 1 FROM assistant_oauth_consents WHERE id=? AND used_op=?)':'';
    statements.push(this.db.prepare(`INSERT INTO assistant_oauth_grants SELECT ?,?,?,?,?,?,NULL ${condition}`).bind(id,owner.accountBinding,owner.credentialRef,JSON.stringify(owner.scopes),now,now+REFRESH_MS,...bindings),
      this.db.prepare('INSERT INTO assistant_oauth_codes SELECT ?,id,?,?,?,?,?,NULL FROM assistant_oauth_grants WHERE id=?').bind(digest,client.id,redirect,resource,challenge,now+300000,id),
      this.db.prepare(`SELECT json(CASE WHEN EXISTS(SELECT 1 FROM assistant_oauth_grants WHERE id=?) AND EXISTS(SELECT 1 FROM assistant_oauth_codes WHERE hash=?) THEN 'true' WHEN NOT EXISTS(SELECT 1 FROM assistant_oauth_grants WHERE id=?) AND NOT EXISTS(SELECT 1 FROM assistant_oauth_codes WHERE hash=?) ${emptyAllowed} THEN 'true' ELSE 'OAUTH_CODE_INCOMPLETE' END)`).bind(id,digest,id,digest,...bindings));
    const rows=await this.db.batch(statements);if(rows[consent?1:0].meta.changes!==1)throw Error('access_denied');return code;
  }
  async exchange(input:{client:OAuthClient;resource:string;code?:string;redirect?:string;verifier?:string;refresh?:string},now:number){
    const refreshing=!!input.refresh,table=refreshing?'assistant_oauth_tokens':'assistant_oauth_codes',digest=await tokenHash(input.refresh??input.code??'');
    const row=await this.db.prepare(`SELECT * FROM ${table} WHERE hash=?`).bind(digest).first<Record<string,unknown>>();
    if(!row||row.client_id!==input.client.id||row.resource!==input.resource)throw Error('invalid_grant');
    if(refreshing&&row.kind!=='refresh')throw Error('invalid_grant');
    if(row.used_op){if(refreshing)await this.revoke(String(row.grant_id));throw Error('invalid_grant');}
    if(!refreshing&&(row.redirect_uri!==input.redirect||!input.verifier||!/^[A-Za-z0-9._~-]{43,128}$/.test(input.verifier)||await pkceChallenge(input.verifier)!==row.challenge))throw Error('invalid_grant');
    const grant=await this.grant(String(row.grant_id));if(!grant||grant.revoked_at!==null||grant.expires_at<=now||Number(row.expires_at)<=now)throw Error('invalid_grant');
    const operation=crypto.randomUUID(),access='aev_oat_'+random(),refresh='aev_ort_'+random(),accessHash=await tokenHash(access),refreshHash=await tokenHash(refresh),expiry=Math.min(grant.expires_at,now+REFRESH_MS),accessExpiry=Math.min(grant.expires_at,now+ACCESS_MS);
    const records=await this.db.batch([
      this.db.prepare(`UPDATE ${table} SET used_op=? WHERE hash=? AND used_op IS NULL AND expires_at>? AND EXISTS(SELECT 1 FROM assistant_oauth_grants WHERE id=? AND revoked_at IS NULL AND expires_at>?)`).bind(operation,digest,now,grant.id,now),
      this.db.prepare(`INSERT INTO assistant_oauth_tokens SELECT ?,'access',?,?,?, ?,NULL FROM ${table} WHERE hash=? AND used_op=?`).bind(accessHash,grant.id,input.client.id,input.resource,accessExpiry,digest,operation),
      this.db.prepare(`INSERT INTO assistant_oauth_tokens SELECT ?,'refresh',?,?,?, ?,NULL FROM ${table} WHERE hash=? AND used_op=?`).bind(refreshHash,grant.id,input.client.id,input.resource,expiry,digest,operation),
      this.db.prepare(`SELECT json(CASE WHEN EXISTS(SELECT 1 FROM assistant_oauth_tokens WHERE hash=? AND grant_id=?) AND EXISTS(SELECT 1 FROM assistant_oauth_tokens WHERE hash=? AND grant_id=?) THEN 'true' WHEN NOT EXISTS(SELECT 1 FROM ${table} WHERE hash=? AND used_op=?) THEN 'true' ELSE 'OAUTH_ATOMIC_FAILURE' END)`).bind(accessHash,grant.id,refreshHash,grant.id,digest,operation),
    ]);
    if(records[0].meta.changes!==1)throw Error('invalid_grant');
    return {access_token:access,refresh_token:refresh,token_type:'Bearer',expires_in:Math.floor((accessExpiry-now)/1000),scope:scopeList.parse(JSON.parse(grant.scopes)).join(' ')};
  }
  async authenticate(token:string,resource:string,now:number):Promise<McpPrincipal&{credentialRef:string}>{
    if(!/^aev_oat_[A-Za-z0-9_-]{43}$/.test(token))throw Error('invalid_token');
    const row=await this.token(await tokenHash(token));if(!row||row.kind!=='access'||row.resource!==resource||row.expires_at<=now)throw Error('invalid_token');
    const g=await this.grant(row.grant_id);if(!g||g.revoked_at!==null||g.expires_at<=now)throw Error('invalid_token');
    return {grantId:g.id,accountBinding:g.account_binding,credentialRef:g.credential_ref,scopes:scopeList.parse(JSON.parse(g.scopes))};
  }
}

/** No identity from body/query. A future deployment MUST supply a real authenticated consent adapter. */
export function createOAuthService(options:{origin:string;resource:string;clients:readonly OAuthClient[];repository:OAuthRepository;
  ownerIdentity:(request:Request)=>Promise<OwnerConsent>;now?:()=>number;development?:boolean}){
  const origin=new URL(options.origin),now=options.now??Date.now;
  if(origin.origin!==options.origin||!(origin.protocol==='https:'||options.development&&origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname)))throw Error('invalid_oauth_origin');
  if(new URL(options.resource).origin!==options.origin)throw Error('invalid_oauth_resource');
  if(!options.clients.length||options.clients.length>10)throw Error('invalid_client_configuration');
  const clients=new Map(options.clients.map(c=>[c.id,c]));if(clients.size!==options.clients.length)throw Error('invalid_client_configuration');
  for(const c of clients.values()){scopeList.parse([...c.scopes]);if(!c.redirectUris.length||c.redirectUris.some(uri=>{const u=new URL(uri);return u.protocol!=='https:'||!!u.hash||!!u.username||!!u.password;}))throw Error('invalid_redirect_configuration');}
  const authenticate=async(request:Request)=>{const m=/^Bearer (aev_oat_[A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization')??'');if(!m)throw Error('invalid_token');return options.repository.authenticate(m[1],options.resource,now());};
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:noStore});
  async function form(request:Request){
    if(request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw Error('invalid_request');
    if(Number(request.headers.get('content-length'))>8192)throw Error('invalid_request');
    const reader=request.body?.getReader();let text='',size=0;if(reader){const decoder=new TextDecoder();while(true){const p=await reader.read();if(p.done)break;size+=p.value.length;if(size>8192){await reader.cancel();throw Error('invalid_request');}text+=decoder.decode(p.value,{stream:true});}text+=decoder.decode();}
    const f=new URLSearchParams(text);if([...new Set(f.keys())].some(k=>f.getAll(k).length!==1))throw Error('invalid_request');return f;
  }
  return {authenticate,async fetch(request:Request):Promise<Response>{
    try{
      const url=new URL(request.url);if(url.origin!==options.origin)return reply({error:'invalid_request'},400);
      const headerOrigin=request.headers.get('origin');if(headerOrigin&&headerOrigin!==options.origin)return reply({error:'origin_rejected'},403);
      if(request.method==='GET'&&url.pathname==='/.well-known/oauth-authorization-server')return reply({issuer:options.origin,authorization_endpoint:options.origin+'/oauth/authorize',token_endpoint:options.origin+'/oauth/token',revocation_endpoint:options.origin+'/oauth/revoke',response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],scopes_supported:scopes});
      if(request.method==='GET'&&url.pathname==='/.well-known/oauth-protected-resource')return reply({resource:options.resource,authorization_servers:[options.origin],scopes_supported:scopes,bearer_methods_supported:['header']});
      if(request.method==='GET'&&url.pathname==='/oauth/authorize'){
        const f=url.searchParams;if(url.href.length>8192||[...f.keys()].some(k=>f.getAll(k).length!==1||!['client_id','redirect_uri','resource','response_type','code_challenge_method','code_challenge','state','scope'].includes(k)))throw Error('invalid_request');
        const client=clients.get(f.get('client_id')??'');if(!client)throw Error('invalid_client');await options.repository.rate(client.id,now());
        if(f.get('response_type')!=='code'||f.get('code_challenge_method')!=='S256'||!/^[-_A-Za-z0-9]{43}$/.test(f.get('code_challenge')??'')||f.get('resource')!==options.resource)throw Error('invalid_request');
        const redirect=f.get('redirect_uri')??'',state=f.get('state')??'';if(!client.redirectUris.includes(redirect)||state.length<16||state.length>512)throw Error('invalid_request');
        const requested=scopeList.parse((f.get('scope')??'').split(' '));if(requested.some(s=>!client.scopes.includes(s)))throw Error('invalid_scope');
        const owner=await options.ownerIdentity(request);if(!owner.accountBinding||!owner.credentialRef||requested.some(s=>!owner.scopes.includes(s)))throw Error('access_denied');
        const stored=await options.repository.consent(owner,Object.fromEntries(f),now()),escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
        return new Response(`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AETIVA 工具授权</title><main><h1>授权助手访问 AETIVA</h1><p>客户端：${escape(client.id)}</p><p>当前已验证账号：${escape(owner.accountBinding)}</p><ul>${requested.map(s=>'<li>'+escape(s)+'</li>').join('')}</ul><p>查询权限会向该助手提供今日任务标题和状态。Vault、财务与完整历史不开放。只有你确认才签发权限。</p><form method="post" action="/oauth/authorize"><input type="hidden" name="client_id" value="${escape(client.id)}"><input type="hidden" name="consent_id" value="${stored.id}"><input type="hidden" name="csrf" value="${stored.csrf}"><button name="decision" value="allow">允许选定权限</button><button name="decision" value="deny">拒绝</button></form></main></html>`,{headers:{...noStore,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
      }
      if(request.method!=='POST'||!['/oauth/authorize','/oauth/token','/oauth/revoke'].includes(url.pathname))return reply({error:'not_found'},404);
      const f=await form(request),client=clients.get(f.get('client_id')??'');if(!client)throw Error('invalid_client');await options.repository.rate(client.id,now());
      if(url.pathname==='/oauth/authorize'){
        if(headerOrigin!==options.origin||![...f.keys()].every(k=>['client_id','consent_id','csrf','decision'].includes(k)))throw Error('invalid_request');
        const stored=await options.repository.consentRow(f.get('consent_id')??'');if(!stored||stored.used_op||stored.expires_at<=now()||stored.csrf_hash!==await tokenHash(f.get('csrf')??''))throw Error('access_denied');
        const saved=z.record(z.string()).parse(JSON.parse(stored.request_json));if(saved.client_id!==client.id)throw Error('access_denied');
        const owner=await options.ownerIdentity(request),requested=scopeList.parse(saved.scope.split(' '));
        if(owner.accountBinding!==stored.account_binding||owner.credentialRef!==stored.credential_ref||requested.some(s=>!owner.scopes.includes(s)))throw Error('access_denied');
        if(f.get('decision')!=='allow')throw Error('access_denied');
        const code=await options.repository.code({...owner,scopes:requested},client,saved.redirect_uri,options.resource,saved.code_challenge,now(),{id:stored.id,csrf:f.get('csrf')!}),target=new URL(saved.redirect_uri);target.searchParams.set('code',code);target.searchParams.set('state',saved.state);
        return new Response(null,{status:303,headers:{...noStore,Location:target.href}});
      }
      if(url.pathname==='/oauth/revoke'){
        const token=f.get('token')??'',row=await options.repository.token(await tokenHash(token));if(row&&row.client_id===client.id)await options.repository.revoke(row.grant_id);return reply({});
      }
      if(f.get('resource')!==options.resource)throw Error('invalid_target');
      const grant=f.get('grant_type');if(grant!=='authorization_code'&&grant!=='refresh_token')throw Error('unsupported_grant_type');
      if(f.has('scope'))throw Error('invalid_scope'); // No silent privilege expansion at refresh/exchange.
      return reply(await options.repository.exchange({client,resource:options.resource,...(grant==='authorization_code'?{code:f.get('code')??'',redirect:f.get('redirect_uri')??'',verifier:f.get('code_verifier')??''}:{refresh:f.get('refresh_token')??''})},now()));
    }catch(e){const code=e instanceof z.ZodError?'invalid_request':e instanceof Error&&['invalid_grant','invalid_client','invalid_request','invalid_scope','invalid_target','unsupported_grant_type','access_denied','rate_limited','grant_capacity_reached'].includes(e.message)?e.message:'temporarily_unavailable';return reply({error:code},code==='rate_limited'?429:code==='temporarily_unavailable'?503:400);}
  }};
}
