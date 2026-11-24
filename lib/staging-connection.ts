import {FINAL_SOURCE,FINAL_NAMESPACE} from './final-validation';
import {z} from 'zod';
import {userIdSchema} from './behavior/schema';
import {TASK_WRITE_VERSION} from './life';
import {STAGING_BODY_BYTES} from './staging-capacity';
import {INTEGRATION_CREDENTIALS,isIntegrationPath} from './integrations/contracts';
export {STAGING_BODY_BYTES} from './staging-capacity';

export const STAGING_PROTOCOL = 'aetiva-staging-2';
const sessionSchema = z.object({
  accountId:userIdSchema, namespace:z.string().refine(s=>s.startsWith('STAGING-')&&z.string().uuid().safeParse(s.slice(8)).success), generation:z.string().uuid(),
  revision:z.number().int().nonnegative().safe().nullable(), initialized:z.boolean(),
  stagingProtocol:z.literal(STAGING_PROTOCOL), taskWriteVersion:z.literal(TASK_WRITE_VERSION),
}).strict().refine(s=>s.initialized === (s.revision !== null));
type RemoteSession = z.infer<typeof sessionSchema>;
export type StagingView = {epoch:number; status:'checking'|'ready'|'initialization-required'|'signed-out'|'unavailable'; message:string};
export type StagingTarget = {origin:string; namespace:string; development?:boolean};
export class StagingError extends Error {
  constructor(readonly code:string,readonly httpStatus?:number) {super(code);}
}
const sameScope = (a:RemoteSession,b:RemoteSession) => a.accountId===b.accountId && a.namespace===b.namespace && a.generation===b.generation;
const failure = (code:string,status=409) => Response.json({code,error:({revision_conflict:'另一窗口更新了记录；请保留草稿并重新读取核对。',payload_too_large:'内容超过测试环境容量；输入保留；请等待容量核验，不会自动删减内容。',state_not_initialized:'请先明确确认创建空白测试工作台。'} as Record<string,string>)[code]??'测试会话已变化，请重新连接。'},{status});

/** Transport/identity metadata only. No task model, credentials, task persistence or automatic retries. */
export class StagingConnection {
  readonly origin:string;
  readonly namespace:string;
  private remote:RemoteSession|null=null;
  private view:StagingView={epoch:0,status:'checking',message:''};
  private listeners=new Set<(v:StagingView)=>void>();
  private pendingIdentity:Promise<RemoteSession>|null=null;
  private controllers=new Set<AbortController>();
  private initializing=false;
  private closed=false;
  constructor(target:StagingTarget,private network:typeof fetch=(...args)=>fetch(...args)) {
    const url=new URL(target.origin);
    const testHost=url.origin===FINAL_SOURCE || /^aetiva-(staging|recovery-drill)\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname);
    const loopback=target.development===true && ['localhost','127.0.0.1'].includes(url.hostname) && url.protocol==='http:';
    if((url.origin===FINAL_SOURCE)!==(target.namespace===FINAL_NAMESPACE) || url.origin!==target.origin || url.username || url.password || !(url.protocol==='https:'&&testHost || loopback)) throw new StagingError('invalid_test_origin');
    this.origin=url.origin;this.namespace=z.string().uuid().parse(target.namespace);
  }
  subscribe(listener:(v:StagingView)=>void) {this.listeners.add(listener);listener({...this.view});return()=>{this.listeners.delete(listener);};}
  private publish(status:StagingView['status'],message='') {this.view={...this.view,status,message};for(const fn of this.listeners)fn({...this.view});}
  private invalidate() {this.view={...this.view,epoch:this.view.epoch+1};for(const c of this.controllers)c.abort();this.controllers.clear();}
  dispose() {this.closed=true;this.invalidate();this.remote=null;this.listeners.clear();}
  private assert(epoch:number) {if(this.closed||epoch!==this.view.epoch)throw new StagingError('stale_request');}
  private async send(path:string,init:RequestInit) {
    const controller=new AbortController();this.controllers.add(controller);
    try {return await this.network(this.origin+path,{...init,credentials:'same-origin',cache:'no-store',redirect:'error',
      signal:AbortSignal.any([controller.signal,...(init.signal?[init.signal]:[]),AbortSignal.timeout(15000)])});}
    finally {this.controllers.delete(controller);}
  }
  /** Identity is only the verified same-origin backend session, never a browser-supplied account/JWT. */
  private identity():Promise<RemoteSession> {
    if(this.pendingIdentity)return this.pendingIdentity;
    const epoch=this.view.epoch;
    const pending=(async()=>{
      try {
        this.assert(epoch);
        const response=await this.send('/api/session',{method:'GET'});this.assert(epoch);
        if(response.status===401||response.status===403)throw new StagingError('auth_required');
        if(!response.ok||response.redirected||!response.headers.get('content-type')?.includes('application/json'))throw new StagingError('session_unavailable');
        const next=sessionSchema.parse(await response.json());this.assert(epoch);
        if(next.namespace!=='STAGING-'+this.namespace)throw new StagingError('namespace_mismatch');
        const changed=this.remote && !sameScope(this.remote,next);
        if(changed)this.invalidate();
        this.remote=next;
        this.publish(next.initialized?'ready':'initialization-required');
        if(changed)throw new StagingError('scope_changed');
        return next;
      } catch(error) {
        if(error instanceof StagingError && ['scope_changed','stale_request'].includes(error.code))throw error;
        if(!this.closed&&epoch===this.view.epoch){
          const definite=error instanceof z.ZodError || error instanceof StagingError&&['auth_required','namespace_mismatch'].includes(error.code);
          if(definite){this.invalidate();this.remote=null;}
          this.publish(error instanceof StagingError&&error.code==='auth_required'?'signed-out':'unavailable','无法确认测试身份；任务与本地数据已隐藏，请重新连接。');
        }
        throw new StagingError(error instanceof StagingError?error.code:'invalid_session');
      }
    })();
    this.pendingIdentity=pending;
    void pending.finally(()=>{if(this.pendingIdentity===pending)this.pendingIdentity=null;}).catch(()=>{});
    return pending;
  }
  async connect() {await this.identity();}
  /** Owner-only management, with the same fresh identity/epoch fencing as import. Never handles external bearer calls. */
  async manageIntegration(path:string,body?:Record<string,unknown>):Promise<Record<string,unknown>&{httpStatus:number}>{
    if(!isIntegrationPath(path)||!path.startsWith(INTEGRATION_CREDENTIALS))throw new StagingError('unsupported_test_route');
    const remote=await this.identity(),epoch=this.view.epoch;
    if(!remote.initialized)throw new StagingError('state_not_initialized');
    const init:RequestInit=body?{method:'POST',body:JSON.stringify({...body,revision:remote.revision})}:{method:'GET'};
    let response:Response;
    try{response=await this.send(path,{...init,headers:this.headers(remote,init)});}
    catch{this.assert(epoch);throw new StagingError('integration_response_unconfirmed');}
    this.assert(epoch);
    let result:Record<string,unknown>;
    try{
      if(response.redirected||!response.headers.get('content-type')?.includes('application/json'))throw Error('not_json');
      const raw:unknown=await response.json();if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('not_object');
      result=raw as Record<string,unknown>;
    }catch{
      this.assert(epoch);
      if(response.status===401||response.status===403){
        try{await this.identity();}catch{/* identity() hides expired/changed private state. */}
        throw new StagingError(this.closed||epoch!==this.view.epoch?'stale_request':'auth_required',response.status);
      }
      throw new StagingError('integration_response_unconfirmed',response.status);
    }
    this.assert(epoch);
    const after=await this.identity();this.assert(epoch);
    if(!sameScope(remote,after))throw new StagingError('scope_changed');
    if(!response.ok)throw new StagingError(typeof result.code==='string'&&/^[a-z_]{1,80}$/.test(result.code)?result.code:'integration_unavailable',response.status);
    if(result.accountId!==remote.accountId||result.generation!==remote.generation||result.stagingProtocol!==STAGING_PROTOCOL)throw new StagingError('invalid_response_scope',response.status);
    return {...result,httpStatus:response.status}; // Local diagnostic metadata; never a credential or authority.
  }
  /** Import retains the preview's exact revision/generation; never rebases a final approval. */
  async importJSON(path:'/api/import/preview'|'/api/import/commit',body:Record<string,unknown>,expected?:{accountId:string;generation:string;revision:number}) {
    const remote=await this.identity(),epoch=this.view.epoch;
    if(!remote.initialized||remote.revision===null)throw new StagingError('state_not_initialized');
    if(expected&&(remote.accountId!==expected.accountId||remote.generation!==expected.generation||remote.revision!==expected.revision))throw new StagingError('restore_conflict');
    const text=JSON.stringify({...body,accountId:remote.accountId,revision:remote.revision});
    if(new TextEncoder().encode(text).length>STAGING_BODY_BYTES)throw new StagingError('payload_too_large');
    let response:Response;
    try{response=await this.send(path,{method:'POST',headers:this.headers(remote,{method:'POST'}),body:text});}catch{throw new StagingError('response_unconfirmed');}
    this.assert(epoch);
    let result:Record<string,unknown>;
    try{result=await response.json();}catch{throw new StagingError('response_unconfirmed');}
    if(!response.ok)throw new StagingError(typeof result.code==='string'?result.code:'response_unconfirmed');
    if(result.accountId!==remote.accountId||result.stagingProtocol!==STAGING_PROTOCOL||result.taskWriteVersion!==TASK_WRITE_VERSION)throw new StagingError('invalid_response_scope');
    if(path==='/api/import/preview'){
      const after=await this.identity();this.assert(epoch);
      if(!sameScope(remote,after)||after.revision!==remote.revision)throw new StagingError('restore_conflict');
    }
    // Successful commit rotates generation. Caller reloads; no old task UI is reused.
    return result;
  }
  private headers(remote:RemoteSession,init:RequestInit) {
    const headers=new Headers(init.headers);
    headers.set('X-Aetiva-Staging-Protocol',STAGING_PROTOCOL);
    headers.set('X-Aetiva-Account',remote.accountId);
    headers.set('X-Aetiva-Generation',remote.generation);
    // Namespace is pinned to the deployment and validated in /api/session; not a new protocol header.
    if(init.method!=='GET'){headers.set('Content-Type','application/json');}
    return headers;
  }
  private async checked(path:string,init:RequestInit,remote:RemoteSession) {
    const epoch=this.view.epoch;
    this.assert(epoch);
    let response:Response;
    try {response=await this.send(path,{...init,headers:this.headers(remote,init)});}
    catch {this.assert(epoch);await this.identity();throw new StagingError('response_unconfirmed');}
    this.assert(epoch);
    const after=await this.identity();this.assert(epoch);
    if(!sameScope(remote,after))throw new StagingError('scope_changed');
    if(response.redirected)throw new StagingError('unexpected_redirect');
    if(response.ok) {
      let data:Record<string,unknown>|null=null;
      try{const raw:unknown=await response.clone().json();if(raw&&typeof raw==='object'&&!Array.isArray(raw))data=raw as Record<string,unknown>;}catch{/* invalid success response */}
      this.assert(epoch);
      if(!data || data.accountId!==remote.accountId || data.generation!==remote.generation || data.stagingProtocol!==STAGING_PROTOCOL || data.taskWriteVersion!==TASK_WRITE_VERSION){
        this.invalidate();this.remote=null;this.publish('unavailable','测试响应的身份或版本不匹配，已隐藏旧页面。请重新连接核对。');
        throw new StagingError('invalid_response_scope');
      }
    }
    return response;
  }
  /** Compatible fetch facade: the original TaskAccountSession still owns tasks, leases, UI epoch and CAS. */
  readonly fetch:typeof fetch = async(input,init={}) => {
    if(typeof input!=='string')throw new StagingError('relative_api_path_required');
    const allowed=['/api/behavior-identity','/api/state','/api/timer'];
    if(!allowed.includes(input))throw new StagingError('unsupported_test_route');
    const method=init.method??'GET';
    if(input==='/api/behavior-identity') {
      if(method!=='GET')throw new StagingError('invalid_method');
      const remote=await this.identity();
      return Response.json({userId:remote.accountId},{headers:{'Cache-Control':'no-store'}});
    }
    if(!(input==='/api/state'&&['GET','PUT'].includes(method)||input==='/api/timer'&&method==='POST'))throw new StagingError('invalid_method');
    const remote=await this.identity();
    if(!remote.initialized)return failure('state_not_initialized');
    if(method!=='GET') {
      if(typeof init.body!=='string')return failure('invalid_request',400);
      if(new TextEncoder().encode(init.body).byteLength>STAGING_BODY_BYTES)return failure('payload_too_large',413);
      let body:Record<string,unknown>;try{body=JSON.parse(init.body);}catch{return failure('invalid_request',400);}
      if(!body||body.accountId!==remote.accountId)return failure('account_changed');
      if(body.taskWriteVersion!==TASK_WRITE_VERSION)return failure('staging_client_upgrade_required');
      if(body.revision!==remote.revision)return failure('revision_conflict');
    }
    return this.checked(input,{...init,method},remote);
  };
  /** The only initializer; must be called by the explicit confirmation UI. Never on a read/retry. */
  async initialize(confirmed:boolean) {
    if(!confirmed)throw new StagingError('initialization_confirmation_required');
    if(this.initializing)throw new StagingError('initialization_pending');
    this.initializing=true;
    try {
      const remote=await this.identity();
      if(remote.initialized)throw new StagingError('already_initialized');
      const response=await this.checked('/api/state/initialize',{method:'POST',body:JSON.stringify({accountId:remote.accountId,revision:null,confirmed:true})},remote);
      if(!response.ok)throw new StagingError('initialization_unconfirmed');
    } finally {this.initializing=false;}
  }
}
