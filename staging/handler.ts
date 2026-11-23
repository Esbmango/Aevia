import {z} from 'zod';
import {AccessVerifier,BoundaryError,boundedText} from './access';
import {stagingConfigSchema,STAGING_PROTOCOL,MAX_BODY_BYTES,type StagingConfig} from './config';
import {StagingRepository} from './repository';
import {RecoveryService} from '../lib/recovery-poc/service';
import {exactState,revision,uuid} from '../lib/recovery-poc/backup';
import {behavioralAccountId} from '../lib/behavior/account';
import {createTaskStateAPI} from '../lib/task-state-api';
import {identifyLegacySteps} from '../lib/execution-loop';
import {initialState,TASK_WRITE_VERSION} from '../lib/life';
import {activitySchema,startSession,stopSession} from '../lib/time';
import type {Database} from '../lib/recovery-poc/repository';
import {STAGING_STATE_BYTES} from '../lib/staging-capacity';
import {isIntegrationPath} from '../lib/integrations/contracts';
import {createIntegrationHandler} from './integrations/handler';
import {isAssistantPath} from '../lib/integrations/assistant-contracts';

function stateCapacity(state:unknown){
  if(new TextEncoder().encode(JSON.stringify(state)).length>STAGING_STATE_BYTES)throw new BoundaryError('payload_too_large',413);
}
function backupCapacity(raw:unknown){
  // Only a capacity guard. RecoveryService still checks exact schema, digest, ownership and approval.
  if(raw&&typeof raw==='object'&&'payload' in raw){const payload=raw.payload;
    if(payload&&typeof payload==='object'&&'state' in payload)stateCapacity(payload.state);
  }
}

const account=z.string().regex(/^u_[a-f0-9]{64}$/);
const base={accountId:account,revision};
const timerBase={...base,taskWriteVersion:z.literal(TASK_WRITE_VERSION)};
const timerCommand=z.discriminatedUnion('action',[
  z.object({...timerBase,action:z.literal('start'),activityId:z.string().min(1).max(100)}).strict(),
  z.object({...timerBase,action:z.literal('stop'),sessionId:z.string().min(1).max(100)}).strict(),
  z.object({...timerBase,action:z.literal('activity'),activity:activitySchema}).strict(),
]);
const noStore={'Cache-Control':'private, no-store, max-age=0',Vary:'Cookie, Cf-Access-Jwt-Assertion','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
function json(value:unknown,status=200){return Response.json(value,{status,headers:noStore});}
const conflicts=new Set(['restore_conflict','backup_already_restored','preview_expired','preview_state_changed','recovery_generation_required','active_timer_requires_resolution']);
const invalid=new Set(['export_consent_required','restore_confirmation_required','invalid_preview','preview_backup_changed','integrity_failed','future_backup','unsupported_state_fields','invalid_execution_checkpoint','invalid_task_reference','invalid_history_reference','invalid_timer_reference','invalid_growth_reference','backup_confirmation_required','invalid_json']);
const forbidden=new Set(['backup_owner_mismatch','preview_target_mismatch','account_changed','account_not_allowed','auth_required']);
function safeError(e:unknown){
  if(e instanceof BoundaryError)return json({code:e.code},e.status);
  if(e instanceof z.ZodError)return json({code:'invalid_request'},400);
  const code=e instanceof Error?e.message:'';
  if(conflicts.has(code))return json({code},409);
  if(invalid.has(code))return json({code},400);
  if(forbidden.has(code))return json({code},403);
  if(code==='backup_too_large')return json({code},413);
  return json({code:'storage_or_service_unavailable'},503); // Never forward SQL bindings, JWTs or prose.
}
export async function importSigningKey(hex:string){
  if(!/^[a-f0-9]{64}$/.test(hex))throw new BoundaryError('staging_not_configured',503);
  return crypto.subtle.importKey('raw',Uint8Array.from(hex.match(/../g)!,x=>parseInt(x,16)),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
/** Standalone staging entry: no delegation/fallback to the unfenced Sites routes. */
export function createStagingHandler(config:StagingConfig,db:Database,auth:AccessVerifier,key:CryptoKey,now=Date.now,integrationsEnabled=false,assistantsEnabled=false){
  config=stagingConfigSchema.parse(config);
  const repository=new StagingRepository(db,config);
  const integrations=integrationsEnabled?createIntegrationHandler(config,db,auth,now,assistantsEnabled):null;
  return async(request:Request):Promise<Response>=>{
    try {
      const url=new URL(request.url);
      if(url.origin!==config.origin)throw new BoundaryError('origin_rejected',403);
      if(isIntegrationPath(url.pathname)||isAssistantPath(url.pathname))return integrations?integrations(request):json({code:'not_found'},404);
      const routes:Record<string,string[]>={
        '/api/session':['GET'],'/api/state':['GET','PUT'],'/api/state/initialize':['POST'],
        '/api/timer':['POST'],'/api/backup/export':['POST'],'/api/backup/preview':['POST'],
        '/api/backup/restore':['POST'],'/api/backup/status':['POST'],
        '/api/import/preview':['POST'],'/api/import/commit':['POST'],
      };
      if(!routes[url.pathname])return json({code:'not_found'},404);
      if(!routes[url.pathname].includes(request.method))return json({code:'method_not_allowed'},405);
      const writing=request.method!=='GET';
      if(writing&&(request.headers.get('origin')!==config.origin||request.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||
        (request.headers.has('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin')))throw new BoundaryError('origin_rejected',403);
      const principal=await auth.authenticate(request);
      await repository.verifyResource();
      const accountId=await behavioralAccountId(principal.subject),generation=await repository.generation(principal.subject);
      const snapshot=async()=>{
        const row=await repository.read(principal.subject);await principal.identity();
        if(!row)throw new BoundaryError('state_not_initialized',409);
        if(row.generation!==generation)throw new BoundaryError('recovery_generation_required',409);
        return row;
      };
      const meta=(row:{revision:number;generation:string})=>({accountId,generation:row.generation,revision:row.revision,taskWriteVersion:TASK_WRITE_VERSION,stagingProtocol:STAGING_PROTOCOL});
      if(url.pathname==='/api/session'){
        const row=await repository.read(principal.subject);await principal.identity();
        return json({...meta({revision:row?.revision??0,generation:row?.generation??generation}),revision:row?.revision??null,initialized:!!row,namespace:repository.site});
      }
      if(request.headers.get('X-Aetiva-Staging-Protocol')!==STAGING_PROTOCOL)throw new BoundaryError('staging_client_upgrade_required',409);
      if(request.headers.get('X-Aetiva-Account')!==accountId)throw new BoundaryError('account_changed',409);
      if(request.headers.get('X-Aetiva-Generation')!==generation)throw new BoundaryError('recovery_generation_required',409);
      uuid.parse(generation);
      if(request.method==='GET'){
        const row=await snapshot();return json({...meta(row),state:await identifyLegacySteps(exactState(JSON.parse(row.data)),accountId)}); // No implicit initialization.
      }
      let raw:unknown;try{raw=JSON.parse(await boundedText(request,MAX_BODY_BYTES));}catch(e){if(e instanceof BoundaryError)throw e;throw new BoundaryError('invalid_request',400);}
      if(!raw||typeof raw!=='object'||!('accountId' in raw)||raw.accountId!==accountId)throw new BoundaryError('account_changed',409);
      // Request-local flag: Task Core safely catches storage errors; translate this particular
      // rejection back to 413 without shared mutable state or changing the production Task Core.
      let capacityRejected=false;
      const lease=repository.lease(principal.subject,generation,()=>{capacityRejected=true;});
      if(url.pathname==='/api/state/initialize'){
        z.object({accountId:account,revision:z.null(),confirmed:z.literal(true)}).strict().parse(raw);
        if(await repository.read(principal.subject))throw new BoundaryError('already_initialized',409);
        await principal.identity();await lease.initialize(principal.subject,JSON.stringify(initialState()));
        const row=await snapshot();return json({...meta(row),state:exactState(JSON.parse(row.data))},201);
      }
      const row=await snapshot();
      const supplied=z.object(base).parse(raw);
      if(supplied.revision!==row.revision)throw new BoundaryError('revision_conflict',409);
      if(url.pathname==='/api/state'){
        const body=z.object({...base,taskWriteVersion:z.literal(TASK_WRITE_VERSION),state:z.unknown()}).strict().parse(raw);
        stateCapacity(body.state);exactState(body.state); // Don't silently strip fields from an unrecognized future client.
        const api=createTaskStateAPI(principal.identity,lease);
        const response=await api.PUT(new Request(request.url,{method:'PUT',headers:{origin:config.origin},body:JSON.stringify(body)}));
        if(capacityRejected)throw new BoundaryError('payload_too_large',413);
        const value=z.record(z.unknown()).parse(await response.json());await principal.identity();
        return json({...value,generation,stagingProtocol:STAGING_PROTOCOL},response.status);
      }
      if(url.pathname==='/api/timer'){
        const c=timerCommand.parse(raw),state=exactState(JSON.parse(row.data));
        try {
          if(c.action==='start')state.timeTracking=startSession(state.timeTracking,c.activityId,now(),crypto.randomUUID());
          else if(c.action==='stop')state.timeTracking=stopSession(state.timeTracking,c.sessionId,now());
          else {
            if(c.activity.archived&&state.timeTracking.sessions.some(s=>s.activityId===c.activity.id&&s.end===null))throw Error('active');
            const index=state.timeTracking.activities.findIndex(a=>a.id===c.activity.id);
            if(index<0)state.timeTracking.activities.push(c.activity);else state.timeTracking.activities[index]=c.activity;
          }
        }catch{throw new BoundaryError('invalid_timer_transition',409);}
        const checked=exactState(state),text=JSON.stringify(checked);
        stateCapacity(checked);
        await principal.identity();
        if(!await lease.compareAndSwap(principal.subject,row.revision,text))throw new BoundaryError('revision_conflict',409);
        await principal.identity();return json({...meta({revision:row.revision+1,generation}),state:checked,serverNow:now()});
      }
      const service=new RecoveryService(repository,principal.identity,key,now);
      if(url.pathname==='/api/import/preview'){
        const body=z.object({...base,state:z.unknown()}).strict().parse(raw);stateCapacity(body.state);
        const preview=await service.previewImport(body.state);
        if(preview.approval.intent.target.revision!==row.revision||preview.approval.intent.target.generation!==generation)throw new BoundaryError('restore_conflict',409);
        return json({...meta(row),...preview});
      }
      if(url.pathname==='/api/import/commit'){
        const body=z.object({...base,state:z.unknown(),approval:z.unknown(),signature:z.string().regex(/^[a-f0-9]{64}$/),savedBackupDigest:z.string().regex(/^[a-f0-9]{64}$/),confirmed:z.literal(true)}).strict().parse(raw);
        stateCapacity(body.state);
        const intent=z.object({intent:z.object({target:z.object({revision,generation:uuid})})}).parse(body.approval).intent;
        if(intent.target.revision!==row.revision||intent.target.generation!==generation)throw new BoundaryError('restore_conflict',409);
        const result=await service.restoreImport(body.state,body.approval,body.signature,body.savedBackupDigest,true);
        return json({...meta(result),...result});
      }
      if(url.pathname==='/api/backup/export'){
        z.object({...base,consented:z.literal(true)}).strict().parse(raw);
        const backup=await service.export(true);
        if(backup.payload.source.revision!==row.revision||backup.payload.source.generation!==generation)throw new BoundaryError('revision_conflict',409);
        return json({backup}); // TLS owner-only snapshot; PBKDF/encryption is on the user's device.
      }
      if(url.pathname==='/api/backup/preview'){
        const body=z.object({...base,backup:z.unknown()}).strict().parse(raw);backupCapacity(body.backup);
        const preview=await service.preview(body.backup);
        stateCapacity(await identifyLegacySteps(preview.after,accountId));
        if(preview.intent.target.generation!==generation||preview.intent.target.revision!==row.revision)throw new BoundaryError('revision_conflict',409);
        return json(preview);
      }
      if(url.pathname==='/api/backup/status'){
        const body=z.object({...base,digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(raw);
        const restored=await repository.used(principal.subject,body.digest);await principal.identity();return json({restored});
      }
      const body=z.object({...base,backup:z.unknown(),intent:z.unknown(),signature:z.string().max(64),confirmed:z.literal(true)}).strict().parse(raw);
      backupCapacity(body.backup);
      const intent=z.object({target:z.object({revision,generation:uuid})}).parse(body.intent);
      if(intent.target.revision!==row.revision||intent.target.generation!==generation)throw new BoundaryError('restore_conflict',409);
      return json(await service.restore(body.backup,body.intent,body.signature,true));
    }catch(e){return safeError(e);}
  };
}
