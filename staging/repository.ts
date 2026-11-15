import {RecoveryRepository,type Database,type Row} from '../lib/recovery-poc/repository';
import type {StagingConfig} from './config';
import {BoundaryError} from './access';
import {STAGING_STATE_BYTES} from '../lib/staging-capacity';
/** Structurally checked against actual Workers D1 types; no in-memory production fallback. */
export function d1Database(binding:D1Database):Database{return binding;}
export class StagingRepository extends RecoveryRepository {
  constructor(db:Database,readonly config:StagingConfig){super(db,'STAGING-'+config.namespace,config.databaseId,'access-staging');}
  private capacity(data:string,onRejected?:()=>void){
    if(new TextEncoder().encode(data).length>STAGING_STATE_BYTES){onRejected?.();throw new BoundaryError('payload_too_large',413);}
  }
  override lease(subject:string,generation:string,onRejected?:()=>void){
    const lease=super.lease(subject,generation);
    return {
      read:lease.read,
      initialize:async(id:string,data:string)=>{this.capacity(data,onRejected);return lease.initialize(id,data);},
      compareAndSwap:async(id:string,revision:number,data:string)=>{this.capacity(data,onRejected);return lease.compareAndSwap(id,revision,data);},
    };
  }
  override async restore(subject:string,before:Row,data:string,digest:string,intentId:string,newGeneration:string,at:string){
    // Check the actual fenced result, including retained timers and revision increments, before any SQL.
    this.capacity(data);return super.restore(subject,before,data,digest,intentId,newGeneration,at);
  }
  async verifyResource(){
    const r=await this.db.prepare('SELECT database_id,environment,namespace FROM staging_resource WHERE id=1').first<{database_id:string;environment:string;namespace:string}>();
    if(!r||r.database_id!==this.config.databaseId||r.environment!==this.config.environment||r.namespace!==this.config.namespace)throw new BoundaryError('resource_mismatch',503);
    // This is a fail-closed binding tripwire, not independent proof of a Cloudflare UUID.
  }
  async generation(subject:string){
    const g=await this.db.prepare('SELECT generation FROM recovery_guards WHERE site=? AND subject=?').bind(this.site,subject).first<{generation:string}>();
    if(!g)throw new BoundaryError('account_not_provisioned',403);return g.generation;
  }
}
