import {z} from 'zod';
import {BoundaryError} from '../access';
import {StagingRepository} from '../repository';
import {hash} from '../../lib/recovery-poc/backup';
import {credentialId,credentialView,type CredentialView} from '../../lib/integrations/contracts';
import {STAGING_STATE_BYTES} from '../../lib/staging-capacity';
import {scopeList,type IntegrationScope} from '../../lib/integrations/assistant-contracts';

const rowSchema=z.object({id:credentialId,site:z.string(),subject:z.string(),generation:z.string().uuid(),token_hash:z.string().regex(/^[a-f0-9]{64}$/),
  scope:z.literal('tasks:create'),label:z.string(),time_zone:z.string(),created_at:z.number().int(),expires_at:z.number().int(),revoked_at:z.number().int().nullable()}).strict();
export type Credential=z.infer<typeof rowSchema>&{scopes?:IntegrationScope[]};
export type OwnerContext={subject:string;generation:string;revision:number;identity?:()=>Promise<string>};
export type Receipt={request_hash:string;generation:string;result_json:string;result_revision:number};
export const MAX_CREDENTIALS=100,MAX_RECEIPTS=10_000;
const fields='id,site,subject,generation,token_hash,scope,label,time_zone,created_at,expires_at,revoked_at';
export const tokenDigest=(token:string)=>hash(['aetiva.tasks.create.token.v1',token]);
function newToken(id:string){const secret=crypto.getRandomValues(new Uint8Array(32));return `${id.startsWith('i2_')?'aetiva_at2':'aetiva_ct1'}.${id}.${btoa(String.fromCharCode(...secret)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}`;}
export function tokenId(token:string,assistants=false){return /^aetiva_ct1\.([a-f0-9-]{36})\.[A-Za-z0-9_-]{43}$/.exec(token)?.[1]??(assistants?/^aetiva_at2\.(i2_[a-f0-9-]{36})\.[A-Za-z0-9_-]{43}$/.exec(token)?.[1]:null)??null;}
// Fixed-size comparison; no early exit on the first differing byte. High-entropy tokens, not passwords.
export function sameDigest(a:string,b:string){let difference=a.length^b.length;for(let i=0;i<64;i++)difference|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return difference===0;}
export function publicCredential(c:Credential):CredentialView{return credentialView.parse({id:c.id,label:c.label,scope:c.scopes?.[0]??c.scope,...(c.scopes?{scopes:c.scopes}:{}),timeZone:c.time_zone,createdAt:c.created_at,expiresAt:c.expires_at,revokedAt:c.revoked_at});}

/** Same D1 binding, account subject and recovery guards; no second task store. */
export class IntegrationRepository {
  readonly db;readonly site;
  constructor(readonly tasks:StagingRepository,readonly assistants=false){this.db=tasks.db;this.site=tasks.site;}
  async credential(id:string){
    if(!this.assistants&&id.startsWith('i2_'))return null;
    const row=await this.db.prepare(`SELECT ${fields} FROM integration_credentials WHERE id=? AND site=?`).bind(id,this.site).first();if(!row)return null;
    const c:Credential=rowSchema.parse(row);
    if(this.assistants){const grant=await this.db.prepare('SELECT scopes FROM integration_grants WHERE credential_id=? AND site=?').bind(id,this.site).first<{scopes:string}>();if(!grant&&id.startsWith('i2_'))throw new BoundaryError('integration_grant_missing',503);c.scopes=grant?scopeList.parse(JSON.parse(grant.scopes)):['tasks:create'];}
    return c;
  }
  async list(subject:string){
    const row=await this.db.prepare(`SELECT COALESCE(json_group_array(json_object('id',id,'label',label,'scope',scope,'timeZone',time_zone,'createdAt',created_at,'expiresAt',expires_at,'revokedAt',revoked_at)),'[]') AS entries FROM integration_credentials WHERE site=? AND subject=?`)
      .bind(this.site,subject).first<{entries:string}>();
    const entries=z.array(credentialView).max(MAX_CREDENTIALS).parse(JSON.parse(row?.entries??'[]'));
    return this.assistants?Promise.all(entries.map(async e=>publicCredential((await this.credential(e.id))!))):entries.filter(e=>!e.id.startsWith('i2_'));
  }
  async rate(subject:string,now:number){
    const minute=Math.floor(now/60_000),day=Math.floor(now/86_400_000);
    const r=await this.db.prepare(`INSERT INTO integration_limits(site,subject,minute,minute_count,day,day_count) VALUES(?,?,?,1,?,1)
      ON CONFLICT(site,subject) DO UPDATE SET minute=excluded.minute,minute_count=CASE WHEN minute=excluded.minute THEN minute_count+1 ELSE 1 END,
      day=excluded.day,day_count=CASE WHEN day=excluded.day THEN day_count+1 ELSE 1 END
      WHERE (minute<>excluded.minute OR minute_count<30) AND (day<>excluded.day OR day_count<200)`)
      .bind(this.site,subject,minute,day).run();
    if(r.meta.changes!==1)throw new BoundaryError('integration_rate_limited',429);
  }
  async issue(owner:OwnerContext,label:string,timeZone:string,days:number,now:number,requested?:IntegrationScope[],requestId?:string){
    // The retained primary key is an issuance tombstone. A retry cannot mint a
    // second secret, replay a revoked grant, or recover stored plaintext (none exists).
    const id=(this.assistants?'i2_':'')+(requestId?z.string().uuid().parse(requestId).toLowerCase():crypto.randomUUID());
    if(requestId&&await this.db.prepare('SELECT id FROM integration_credentials WHERE id=?').bind(id).first())throw new BoundaryError('credential_request_already_used',409);
    const token=newToken(id),digest=await tokenDigest(token),expires=now+days*86_400_000;
    const insert=this.db.prepare(`INSERT INTO integration_credentials(${fields})
      SELECT ?,?,?,?,?,'tasks:create',?,?,?,?,NULL FROM life_states s JOIN recovery_guards g ON s.user_id=g.subject
      WHERE g.site=? AND g.subject=? AND g.generation=? AND s.revision=?
      AND (SELECT count(*) FROM integration_credentials WHERE site=? AND subject=?)<?
      AND NOT EXISTS(SELECT 1 FROM integration_credentials WHERE id=?)`)
      .bind(id,this.site,owner.subject,owner.generation,digest,label,timeZone,now,expires,this.site,owner.subject,owner.generation,owner.revision,this.site,owner.subject,MAX_CREDENTIALS,id);
    let r;
    if(this.assistants){
      const selected=JSON.stringify(scopeList.parse(requested??['tasks:create']));
      const rows=await this.db.batch([insert,
        this.db.prepare('INSERT INTO integration_grants SELECT id,site,? FROM integration_credentials WHERE id=? AND token_hash=?').bind(selected,id,digest),
        this.db.prepare(`SELECT json(CASE WHEN EXISTS(SELECT 1 FROM integration_credentials c JOIN integration_grants g ON g.credential_id=c.id AND g.site=c.site WHERE c.id=? AND c.token_hash=? AND g.scopes=?) THEN 'true' WHEN NOT EXISTS(SELECT 1 FROM integration_credentials WHERE id=? AND token_hash=?) THEN 'true' ELSE 'INT001_GRANT_INCOMPLETE' END)`).bind(id,digest,selected,id,digest)]);
      r=rows[0];
    }else{if(requested&&JSON.stringify(requested)!=='["tasks:create"]')throw new BoundaryError('scope_not_enabled',403);r=await insert.run();}
    if(r.meta.changes!==1){
      if(requestId&&await this.db.prepare('SELECT id FROM integration_credentials WHERE id=?').bind(id).first())throw new BoundaryError('credential_request_already_used',409);
      throw new BoundaryError('credential_quota_or_context_changed',409);
    }
    return {credential:publicCredential((await this.credential(id))!),token}; // One response only; DB stores hash exclusively.
  }
  async revoke(owner:OwnerContext,id:string,now:number){
    if(!this.assistants&&id.startsWith('i2_'))throw new BoundaryError('credential_not_found',404);
    await this.db.prepare(`UPDATE integration_credentials SET revoked_at=COALESCE(revoked_at,?) WHERE id=? AND site=? AND subject=?
      AND EXISTS(SELECT 1 FROM life_states s JOIN recovery_guards g ON s.user_id=g.subject WHERE g.site=? AND g.subject=? AND g.generation=? AND s.revision=?)`)
      .bind(now,id,this.site,owner.subject,this.site,owner.subject,owner.generation,owner.revision).run();
    const row=await this.credential(id);
    if(!row||row.subject!==owner.subject)throw new BoundaryError('credential_not_found',404);
    if(row.revoked_at===null)throw new BoundaryError('authorization_context_changed',409);
    return publicCredential(row);
  }
  async rotate(owner:OwnerContext,id:string,days:number,now:number){
    if(!this.assistants&&id.startsWith('i2_'))throw new BoundaryError('credential_not_found',404);
    const token=newToken(id),digest=await tokenDigest(token),expires=now+days*86_400_000;
    const r=await this.db.prepare(`UPDATE integration_credentials SET token_hash=?,generation=?,expires_at=? WHERE id=? AND site=? AND subject=? AND revoked_at IS NULL
      AND EXISTS(SELECT 1 FROM life_states s JOIN recovery_guards g ON s.user_id=g.subject WHERE g.site=? AND g.subject=? AND g.generation=? AND s.revision=?)`)
      .bind(digest,owner.generation,expires,id,this.site,owner.subject,this.site,owner.subject,owner.generation,owner.revision).run();
    if(r.meta.changes!==1)throw new BoundaryError('credential_not_found_or_context_changed',409);
    return {credential:publicCredential((await this.credential(id))!),token};
  }
  receipt(subject:string,keyHash:string){return this.db.prepare('SELECT request_hash,generation,result_json,result_revision FROM integration_requests WHERE site=? AND subject=? AND key_hash=?').bind(this.site,subject,keyHash).first<Receipt>();}
  async receiptLimitReached(subject:string){
    const row=await this.db.prepare('SELECT count(*) AS n FROM integration_requests WHERE site=? AND subject=?').bind(this.site,subject).first<{n:number}>();
    return (row?.n??0)>=MAX_RECEIPTS;
  }
  async commit(c:Credential,expected:number,data:string,keyHash:string,requestHash:string,result:{id:string;[key:string]:unknown},now:number,required:IntegrationScope='tasks:create'){
    if(new TextEncoder().encode(data).length>STAGING_STATE_BYTES)throw new BoundaryError('payload_too_large',413);
    const operation=crypto.randomUUID(),revision=expected+1;
    if(!this.assistants&&required!=='tasks:create')throw new BoundaryError('scope_not_enabled',403);
    // Scope is an enum controlled by the server, never interpolated request text.
    const capability=this.assistants?`AND ((c.id NOT LIKE 'i2_%' AND NOT EXISTS(SELECT 1 FROM integration_grants g WHERE g.credential_id=c.id AND g.site=c.site) AND '${required}'='tasks:create') OR EXISTS(SELECT 1 FROM integration_grants g,json_each(g.scopes) j WHERE g.credential_id=c.id AND g.site=c.site AND j.value='${required}'))`:'';
    const rows=await this.db.batch([
      this.db.prepare(`INSERT INTO integration_requests(site,subject,key_hash,request_hash,credential_id,generation,operation_id,task_id,result_json,result_revision,created_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,? FROM life_states s JOIN recovery_guards g ON s.user_id=g.subject
        WHERE g.site=? AND g.subject=? AND g.generation=? AND s.revision=?
        AND EXISTS(SELECT 1 FROM integration_credentials c WHERE c.id=? AND c.site=? AND c.subject=? AND c.generation=? AND c.token_hash=? AND c.scope='tasks:create' AND c.revoked_at IS NULL AND c.expires_at>? ${capability})
        AND NOT EXISTS(SELECT 1 FROM integration_requests WHERE site=? AND subject=? AND key_hash=?)
        AND (SELECT count(*) FROM integration_requests WHERE site=? AND subject=?)<?`)
        .bind(this.site,c.subject,keyHash,requestHash,c.id,c.generation,operation,result.id,JSON.stringify(result),revision,now,
          this.site,c.subject,c.generation,expected,c.id,this.site,c.subject,c.generation,c.token_hash,now,this.site,c.subject,keyHash,this.site,c.subject,MAX_RECEIPTS),
      this.db.prepare(`UPDATE life_states SET data=?,revision=revision+1 WHERE user_id=? AND revision=?
        AND EXISTS(SELECT 1 FROM integration_requests WHERE site=? AND subject=? AND key_hash=? AND operation_id=? AND result_revision=?)
        AND EXISTS(SELECT 1 FROM recovery_guards WHERE site=? AND subject=? AND generation=?)`)
        .bind(data,c.subject,expected,this.site,c.subject,keyHash,operation,revision,this.site,c.subject,c.generation),
      // Unlike a zero-row UPDATE, invalid JSON throws inside D1 batch and rolls EVERYTHING back.
      // Also detects a missing receipt or an ignored state update, not merely storage exceptions.
      this.db.prepare(`SELECT json(CASE
        WHEN EXISTS(SELECT 1 FROM integration_requests r JOIN life_states s ON r.subject=s.user_id JOIN recovery_guards g ON g.subject=s.user_id
          WHERE r.site=? AND r.subject=? AND r.key_hash=? AND r.operation_id=? AND r.result_revision=s.revision AND s.data=? AND g.site=? AND g.generation=?) THEN 'true'
        WHEN changes()=0 AND NOT EXISTS(SELECT 1 FROM integration_requests WHERE operation_id=?) THEN 'true'
        ELSE 'INT001_ATOMIC_CHECK_FAILED' END)`)
        .bind(this.site,c.subject,keyHash,operation,data,this.site,c.generation,operation),
    ]);
    return rows[0].meta.changes===1&&rows[1].meta.changes===1;
  }
}
