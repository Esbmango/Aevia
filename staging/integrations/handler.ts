import {z} from 'zod';
import {AccessVerifier,BoundaryError,boundedText,accessSubject} from '../access';
import {StagingRepository} from '../repository';
import {STAGING_PROTOCOL,type StagingConfig} from '../config';
import type {Database} from '../../lib/recovery-poc/repository';
import {hash,exactState} from '../../lib/recovery-poc/backup';
import {behavioralAccountId} from '../../lib/behavior/account';
import {createTaskStateAPI} from '../../lib/task-state-api';
import {TASK_WRITE_VERSION,itemSchema} from '../../lib/life';
import {assertEditorSave} from '../../lib/task-editor';
import {scopes as allScopes,scopeList,assistantCredentialRequest,TODAY_PATH,updateId,updateTaskRequest,updateView,dateInZone,type IntegrationScope} from '../../lib/integrations/assistant-contracts';
import {STAGING_STATE_BYTES} from '../../lib/staging-capacity';
import {INTEGRATION_BODY_BYTES,INTEGRATION_VERSION,INTEGRATION_TASKS,INTEGRATION_CREDENTIALS,credentialId,idempotencyKey,createTaskRequest,issueCredentialRequest,credentialActionRequest,normalizedIntegrationTask,taskCreatedView} from '../../lib/integrations/contracts';
import {IntegrationRepository,tokenDigest,tokenId,sameDigest,type Credential,type OwnerContext,type Receipt} from './repository';

const noStore={'Cache-Control':'private, no-store, max-age=0','Vary':'Authorization, Cookie, Cf-Access-Jwt-Assertion','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:noStore});
const fail=(code:string,status:number):never=>{throw new BoundaryError(code,status);};
async function jsonBody(request:Request){
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')fail('json_required',415);
  if(request.headers.has('content-encoding')&&request.headers.get('content-encoding')!=='identity')fail('content_encoding_rejected',415);
  try{return JSON.parse(await boundedText(request,INTEGRATION_BODY_BYTES));}
  catch(e){if(e instanceof BoundaryError)throw e;return fail('invalid_json',400);}
}
function replay(receipt:Receipt,requestHash:string,generation:string,update=false){
  if(receipt.generation!==generation)fail('idempotency_generation_conflict',409);
  if(receipt.request_hash!==requestHash)fail('idempotency_key_conflict',409);
  return reply({apiVersion:INTEGRATION_VERSION,replayed:true,task:(update?updateView:taskCreatedView).parse(JSON.parse(receipt.result_json))});
}

/** Separate bearer capability, not a replacement for AccessVerifier or a client-supplied user ID. */
export function createIntegrationHandler(config:StagingConfig,db:Database,auth:AccessVerifier,now=Date.now,assistants=false){
  const tasks=new StagingRepository(db,config),repository=new IntegrationRepository(tasks,assistants);
  const allowed=Promise.all(config.access.subjects.map(sub=>accessSubject(config.access.issuer,sub))).then(values=>new Set(values));
  async function eligible(c:Credential,digest:string){
    if(c.site!==tasks.site||c.revoked_at!==null||c.expires_at<=now()||!sameDigest(c.token_hash,digest)||!(await allowed).has(c.subject))fail('invalid_integration_credential',401);
    if(await tasks.generation(c.subject)!==c.generation)fail('integration_reauthorization_required',409);
  }
  async function bearer(request:Request,required:IntegrationScope){
    const match=/^Bearer (\S{1,160})$/.exec(request.headers.get('authorization')??''),token=match?.[1],id=token?tokenId(token,assistants):null;
    if(!id||!token)fail('invalid_integration_credential',401);
    if(!credentialId.safeParse(id).success)fail('invalid_integration_credential',401);
    const digest=await tokenDigest(token!),credential=await repository.credential(id!);
    if(!credential)fail('invalid_integration_credential',401);
    await eligible(credential!,digest);
    if(!(credential!.scopes??['tasks:create']).includes(required))fail('insufficient_scope',403);
    return {credential:credential!,digest};
  }
  async function owner(request:Request):Promise<OwnerContext>{
    const principal=await auth.authenticate(request);await principal.identity();
    const row=await tasks.read(principal.subject);
    if(!row)fail('state_not_initialized',409);
    if(request.headers.get('X-Aetiva-Staging-Protocol')!==STAGING_PROTOCOL||request.headers.get('X-Aetiva-Account')!==await behavioralAccountId(principal.subject))fail('account_changed',409);
    if(request.headers.get('X-Aetiva-Generation')!==row!.generation)fail('recovery_generation_required',409);
    await principal.identity();
    return {subject:principal.subject,generation:row!.generation,revision:row!.revision,identity:principal.identity};
  }
  return async(request:Request):Promise<Response>=>{
    try{
      const url=new URL(request.url);
      if(url.origin!==config.origin||url.search)fail('invalid_integration_target',400);
      const create=url.pathname===INTEGRATION_TASKS;
      const today=assistants&&url.pathname===TODAY_PATH,update=assistants?updateId(url.pathname):null,external=create||today||!!update;
      const action=new RegExp('^'+INTEGRATION_CREDENTIALS+'/('+(assistants?'(?:i2_)?':'')+'[a-f0-9-]{36})/(revoke|rotate)$').exec(url.pathname);
      if(!external&&url.pathname!==INTEGRATION_CREDENTIALS&&!action)return reply({code:'not_found'},404);
      if(external&&request.method!==(create?'POST':today?'GET':'PATCH')||!external&&request.method!=='POST'&&!(request.method==='GET'&&!action))return reply({code:'method_not_allowed'},405);
      const origin=request.headers.get('origin');
      if(origin&&origin!==config.origin)fail('origin_rejected',403);
      if(!external&&request.method!=='GET'&&(origin!==config.origin||request.headers.has('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin'))fail('origin_rejected',403);
      if(external&&['X-Aetiva-Account','X-Aetiva-Generation','X-User-Id','X-Account-Id','X-User-Email'].some(h=>request.headers.has(h)))fail('identity_override_forbidden',403);
      await tasks.verifyResource();
      if(!external){
        const context=await owner(request);await repository.rate(context.subject,now());
        const meta={accountId:await behavioralAccountId(context.subject),generation:context.generation,stagingProtocol:STAGING_PROTOCOL};
        if(request.method==='GET')return reply({...meta,...(assistants?{availableScopes:allScopes}:{}),credentials:await repository.list(context.subject)});
        const raw=await jsonBody(request);
        await context.identity!();
        if(!action){
          if(assistants&&(!raw||typeof raw!=='object'||!Object.hasOwn(raw,'scopes')||!Object.hasOwn(raw,'requestId')))fail('credential_client_upgrade_required',409);
          const body=(assistants?assistantCredentialRequest:issueCredentialRequest).parse(raw);if(body.revision!==context.revision)fail('authorization_context_changed',409);
          return reply({...meta,...await repository.issue(context,body.label,body.timeZone,body.expiresInDays,now(),'scopes' in body?scopeList.parse(body.scopes):undefined,'requestId' in body?z.string().uuid().parse(body.requestId):undefined)},201);
        }
        const body=credentialActionRequest.parse(raw),id=credentialId.parse(action[1]);
        if(body.revision!==context.revision)fail('authorization_context_changed',409);
        return action[2]==='revoke'?reply({...meta,credential:await repository.revoke(context,id,now())}):reply({...meta,...await repository.rotate(context,id,body.expiresInDays,now())});
      }
      const required:IntegrationScope=create?'tasks:create':today?'tasks:read_today':'tasks:update';
      const {credential,digest}=await bearer(request,required);await repository.rate(credential.subject,now());
      if(today){
        const row=await tasks.read(credential.subject);if(!row||row.generation!==credential.generation)fail('integration_reauthorization_required',409);
        const date=dateInZone(credential.time_zone,now()),items=exactState(JSON.parse(row!.data)).items.filter(t=>t.kind==='todo'&&t.date===date);
        await bearer(request,required);
        return reply({apiVersion:INTEGRATION_VERSION,date,timeZone:credential.time_zone,revision:row!.revision,truncated:items.length>50,unscheduledExcluded:true,
          tasks:items.slice(0,50).map(({id,title,date,time,priority,done,execution,repeat})=>({id,title,date,time,priority,done,execution,repeat}))});
      }
      const key=idempotencyKey.parse(request.headers.get('idempotency-key'));
      const body=create?createTaskRequest.parse(await jsonBody(request)):updateTaskRequest.parse(await jsonBody(request));
      // Hash the validated *unresolved* input: a retry of "today" tomorrow still refers to the original creation.
      const keyHash=await hash(['aetiva.integration.key.v1',key]),requestHash=await hash(create?body:{operation:'update',taskId:update,body});
      const existing=await repository.receipt(credential.subject,keyHash);
      if(existing)return replay(existing,requestHash,credential.generation,!!update);
      const before=await tasks.read(credential.subject);
      if(!before||before.generation!==credential.generation)fail('integration_reauthorization_required',409);
      const state=exactState(JSON.parse(before!.data));
      let summary:{id:string;[key:string]:unknown};
      if('task' in body){
        if(state.items.length>=5000)fail('task_limit_reached',409);
        const task=normalizedIntegrationTask(body.task,crypto.randomUUID(),credential.time_zone,now());
        state.items.push(task); // Only a normalized Task Core item, never the external JSON object.
        summary=taskCreatedView.parse({id:task.id,date:task.date,time:task.time,priority:task.priority});
      }else{
        if(body.revision!==before!.revision)fail('revision_conflict',409);
        const index=state.items.findIndex(t=>t.id===update&&t.kind==='todo');if(index<0)fail('task_not_found',404);
        const previous=state.items[index],changes={...body.changes};if(changes.date==='today')changes.date=dateInZone(credential.time_zone,now());
        const next=itemSchema.parse({...previous,...changes});if(next.time&&!next.date)fail('time_requires_date',400);
        assertEditorSave(state,previous,next);state.items[index]=next;
        // Title/notes proofs keep exact change evidence without duplicating private prose in receipts.
        const proof=async(field:string,value:string)=>field==='title'||field==='notes'?{sha256:await hash(value),characters:value.length}:value;
        summary=updateView.parse({id:previous.id,revision:before!.revision+1,changes:await Promise.all(Object.keys(changes).map(async field=>{
          const k=field as keyof typeof changes;return {field,before:await proof(field,previous[k]!),after:await proof(field,next[k]!)};
        }))});
      }
      if(new TextEncoder().encode(JSON.stringify(state)).length>STAGING_STATE_BYTES)fail('payload_too_large',413);
      const lease=tasks.lease(credential.subject,credential.generation);
      let committed=false;
      const core=createTaskStateAPI(async()=>{
        const current=await repository.credential(credential.id);if(!current)return null;
        await eligible(current,digest);return credential.subject;
      },{...lease,compareAndSwap:async(subject,revision,data)=>{
        if(subject!==credential.subject||revision!==before!.revision)return false;
        committed=await repository.commit(credential,revision,data,keyHash,requestHash,summary,now(),required);return committed;
      }});
      const saved=await core.PUT(new Request(config.origin+'/api/state',{method:'PUT',headers:{origin:config.origin,'content-type':'application/json'},
        body:JSON.stringify({accountId:await behavioralAccountId(credential.subject),revision:before!.revision,taskWriteVersion:TASK_WRITE_VERSION,state})}));
      if(saved.ok&&committed)return reply({apiVersion:INTEGRATION_VERSION,replayed:false,task:summary},create?201:200);
      // A peer may have committed the same key while this request was validating. Never blindly replay a write.
      const after=await repository.receipt(credential.subject,keyHash);
      if(after)return replay(after,requestHash,credential.generation,!!update);
      const current=await repository.credential(credential.id);if(!current)fail('invalid_integration_credential',401);await eligible(current!,digest);
      if(await repository.receiptLimitReached(credential.subject))fail('idempotency_ledger_full',409);
      return reply({code:saved.status===409?'revision_conflict':'creation_unconfirmed',retryWithSameIdempotencyKey:true},saved.status===409?409:503);
    }catch(e){
      if(e instanceof BoundaryError)return reply({code:e.code},e.status);
      if(e instanceof z.ZodError)return reply({code:'invalid_request'},400);
      // SQL exceptions may contain bindings. No logs, raw errors, headers or task prose.
      return reply({code:'integration_unavailable',retryWithSameIdempotencyKey:true},503);
    }
  };
}
