import {z} from 'zod';
import {behavioralAccountId} from '../behavior/account';
import {canonical,hash,exactState,makeBackup,validateBackup,restoredState,difference,sourceSchema,uuid,type TaskBackup} from './backup';
import {RecoveryRepository,type PocIdentity} from './repository';
const intentSchema=z.object({id:uuid,target:sourceSchema,backupDigest:z.string().regex(/^[a-f0-9]{64}$/),
  beforeHash:z.string().regex(/^[a-f0-9]{64}$/),afterHash:z.string().regex(/^[a-f0-9]{64}$/),expires:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),afterGeneration:uuid}).strict();
export type Intent=z.infer<typeof intentSchema>;
const encoder=new TextEncoder();
const signatureBytes=(s:string)=>new Uint8Array(s.match(/../g)!.map(x=>parseInt(x,16)));
export class RecoveryService {
  constructor(readonly repository:RecoveryRepository,private identity:PocIdentity,private signingKey:CryptoKey,private now=Date.now){}
  static newSigningKey(){return crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
  private async sign(intent:Intent){return [...new Uint8Array(await crypto.subtle.sign('HMAC',this.signingKey,encoder.encode(canonical(intent))))].map(n=>n.toString(16).padStart(2,'0')).join('');}
  private async owner(){const subject=await this.repository.authorize(this.identity);return {subject,site:this.repository.site,account:await behavioralAccountId(subject)};}
  private async still(subject:string){if(await this.repository.authorize(this.identity)!==subject)throw Error('account_changed');}
  async export(consented:boolean){
    if(consented!==true)throw Error('export_consent_required');
    const o=await this.owner(),row=await this.repository.read(o.subject);if(!row)throw Error('state_missing');
    const result=await makeBackup(exactState(JSON.parse(row.data)),{site:o.site,account:o.account,database:this.repository.databaseId,revision:row.revision,generation:row.generation},true,this.now());
    await this.still(o.subject);return result; // never initializes a missing user row
  }
  async preview(raw:unknown){
    const o=await this.owner(),backup=await validateBackup(raw,o,this.now());
    if(await this.repository.used(o.subject,backup.sha256))throw Error('backup_already_restored');
    const row=await this.repository.read(o.subject);if(!row)throw Error('target_not_initialized');
    const before=exactState(JSON.parse(row.data)),after=restoredState(before,backup.payload.state);
    const intent:Intent={id:crypto.randomUUID(),target:{site:o.site,account:o.account,database:this.repository.databaseId,revision:row.revision,generation:row.generation},backupDigest:backup.sha256,
      beforeHash:await hash(before),afterHash:await hash(after),expires:this.now()+300_000,afterGeneration:crypto.randomUUID()};
    const signature=await this.sign(intent);await this.still(o.subject);
    // Preview is not persisted; full before/after is for the owner to inspect, never logs.
    return {intent,signature,diff:difference(before,after),before,after};
  }
  async restore(raw:unknown,rawIntent:unknown,signature:string,confirmed:boolean){
    if(confirmed!==true)throw Error('restore_confirmation_required');
    const o=await this.owner(),intent=intentSchema.parse(rawIntent);
    if(!/^[a-f0-9]{64}$/.test(signature)||!await crypto.subtle.verify('HMAC',this.signingKey,signatureBytes(signature),encoder.encode(canonical(intent))))throw Error('invalid_preview');
    if(intent.expires<=this.now())throw Error('preview_expired');
    if(intent.target.site!==o.site||intent.target.account!==o.account||intent.target.database!==this.repository.databaseId)throw Error('preview_target_mismatch');
    const backup:TaskBackup=await validateBackup(raw,o,this.now());
    if(intent.backupDigest!==backup.sha256)throw Error('preview_backup_changed');
    if(await this.repository.used(o.subject,backup.sha256))throw Error('backup_already_restored');
    const row=await this.repository.read(o.subject);if(!row)throw Error('target_not_initialized');
    if(row.revision!==intent.target.revision||row.generation!==intent.target.generation)throw Error('restore_conflict');
    const before=exactState(JSON.parse(row.data)),after=restoredState(before,backup.payload.state);
    if(await hash(before)!==intent.beforeHash||await hash(after)!==intent.afterHash)throw Error('preview_state_changed');
    await this.still(o.subject);
    await this.repository.restore(o.subject,row,JSON.stringify(after),backup.sha256,intent.id,intent.afterGeneration,new Date(this.now()).toISOString());
    await this.still(o.subject); // suppress result after a confirmed account switch
    return {restored:true,revision:row.revision+1,generation:intent.afterGeneration,backupDigest:backup.sha256};
  }
}
