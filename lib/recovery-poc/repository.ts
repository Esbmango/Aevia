import {createTaskStateAPI,type TaskStateRepository} from '../task-state-api';
import {sourceSchema,revision,uuid} from './backup';
export interface Statement {bind(...values:unknown[]):Statement;first<T>():Promise<T|null>;run():Promise<{meta:{changes:number}}>}
export interface Database {prepare(sql:string):Statement;batch(statements:Statement[]):Promise<Array<{meta:{changes:number}}>>}
export type Row={data:string;revision:number;generation:string};
export type PocIdentity=()=>Promise<string|null>;
/** Caller is a trusted auth adapter, NOT an identity header from an internet request. */
export class RecoveryRepository {
  constructor(readonly db:Database,readonly site:string,readonly databaseId:string,private mode:'synthetic'|'access-staging'='synthetic'){
    if(mode==='synthetic'?!site.startsWith('SYNTHETIC-'):!site.startsWith('STAGING-'))throw Error('synthetic_poc_only');
    if(mode==='access-staging')uuid.parse(site.slice(8));uuid.parse(databaseId);
  }
  async authorize(identity:PocIdentity){
    const subject=await identity();
    if(!subject||(this.mode==='synthetic'?!subject.startsWith('SYNTHETIC-'):!/^access:[a-f0-9]{64}$/.test(subject)))throw Error('auth_required');
    if(!await this.db.prepare('SELECT generation FROM recovery_guards WHERE site = ? AND subject = ?').bind(this.site,subject).first())throw Error('account_not_allowed');
    return subject;
  }
  async read(subject:string):Promise<Row|null>{
    return this.db.prepare('SELECT s.data,s.revision,g.generation FROM life_states s JOIN recovery_guards g ON s.user_id = g.subject WHERE g.site = ? AND g.subject = ?').bind(this.site,subject).first<Row>();
  }
  /** All writers must capture this generation, then recheck it AT the SQL write. */
  lease(subject:string,generation:string):TaskStateRepository {
    uuid.parse(generation);
    return {
      initialize:async(id,data)=>{if(id!==subject)throw Error('account_changed');
        await this.db.prepare('INSERT OR IGNORE INTO life_states (user_id,data,revision) SELECT ?,?,0 FROM recovery_guards WHERE site = ? AND subject = ? AND generation = ?')
          .bind(subject,data,this.site,subject,generation).run();},
      read:async id=>id===subject?this.read(subject):null,
      compareAndSwap:async(id,expected,data)=>{
        if(id!==subject)return false;revision.parse(expected);
        const r=await this.db.prepare('UPDATE life_states SET data = ?, revision = revision + 1 WHERE user_id = ? AND revision = ? AND EXISTS (SELECT 1 FROM recovery_guards WHERE site = ? AND subject = ? AND generation = ?)')
          .bind(data,subject,expected,this.site,subject,generation).run();return r.meta.changes===1;
      },
    };
  }
  async stateAPI(identity:PocIdentity,generation:string){
    const subject=await this.authorize(identity);
    const row=await this.read(subject);if(!row||row.generation!==generation)throw Error('recovery_generation_required');
    return createTaskStateAPI(async()=>await identity()===subject?subject:null,this.lease(subject,generation));
  }
  async used(subject:string,digest:string){return !!await this.db.prepare('SELECT backup_digest FROM restore_receipts WHERE subject = ? AND backup_digest = ?').bind(subject,digest).first();}
  async restore(subject:string,before:Row,data:string,digest:string,intentId:string,newGeneration:string,at:string){
    sourceSchema.shape.generation.parse(newGeneration);revision.parse(before.revision+1);
    // D1 batch is transactional. The receipt, state and fence change must commit together.
    const result=await this.db.batch([
      this.db.prepare('INSERT INTO restore_receipts (subject,backup_digest,intent_id,restored_at,result_revision) SELECT ?,?,?,?,? FROM life_states s JOIN recovery_guards g ON s.user_id = g.subject WHERE g.site = ? AND g.subject = ? AND s.revision = ? AND s.data = ? AND g.generation = ?')
        .bind(subject,digest,intentId,at,before.revision+1,this.site,subject,before.revision,before.data,before.generation),
      this.db.prepare('UPDATE life_states SET data = ?, revision = revision + 1 WHERE user_id = ? AND revision = ? AND EXISTS (SELECT 1 FROM restore_receipts WHERE subject = ? AND backup_digest = ? AND intent_id = ? AND result_revision = ?)')
        .bind(data,subject,before.revision,subject,digest,intentId,before.revision+1),
      this.db.prepare('UPDATE recovery_guards SET generation = ? WHERE site = ? AND subject = ? AND generation = ? AND EXISTS (SELECT 1 FROM restore_receipts WHERE subject = ? AND backup_digest = ? AND intent_id = ?)')
        .bind(newGeneration,this.site,subject,before.generation,subject,digest,intentId),
    ]);
    if(result.some(r=>r.meta.changes!==1))throw Error('restore_conflict');
  }
}
