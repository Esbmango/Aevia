/** Local preparation only. No network, Vault access or production import path. */
import {z} from 'zod';
import {stateSchema,itemSchema,initialState,type State} from '../life';
import {canonical,hash,exactState,makeBackup,type Source} from '../recovery-poc/backup';
const scope=z.string().regex(/^u_[a-f0-9]{64}$/);
const sourceSchema=z.object({origin:z.literal('https://life-ops-ethan-0917.esbmango.chatgpt.site'),
 profile:z.enum(['v14-8ef8ec6-model2','taskWriteVersion-1-model2']),account:scope.nullable(),revision:z.number().int().nonnegative().nullable(),evidence:z.enum(['user_export','SYNTHETIC'])}).strict();
const payloadSchema=z.object({format:z.literal('aetiva-migration-preparation'),version:z.literal(1),createdAt:z.string().datetime(),
 source:sourceSchema,destinationVersion:z.literal('personal-beta-model2-taskWriteVersion1'),
 original:z.unknown(),state:z.unknown(),additions:z.array(z.string()),idMapping:z.array(z.object({source:z.string(),destination:z.string()}).strict())}).strict();
const envelopeSchema=z.object({payload:payloadSchema,sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export type SourceMetadata=z.infer<typeof sourceSchema>;
// Source profile derived from the inspected 8ef8ec6 schema: checkpoint is the only added item field.
const historicalItem=itemSchema.omit({executionClock:true}).extend({
 execution:z.enum(['ready','running','blocked']).default('ready'),
 subtasks:z.array(z.object({title:z.string().min(1).max(300),done:z.boolean()})).max(100).default([]),
});
const v14Item=historicalItem.omit({recoveryCheckpoint:true});
const v15State=stateSchema.extend({items:z.array(historicalItem).max(5000),days:z.record(z.object({missions:z.array(historicalItem).max(100),claims:stateSchema.shape.days.element.shape.claims}))});
const v14State=stateSchema.extend({items:z.array(v14Item).max(5000),days:z.record(z.object({missions:z.array(v14Item).max(100),claims:stateSchema.shape.days.element.shape.claims}))});
/** Reuse exact inspected profiles for offline diagnostics; callers must not log Zod issues/values. */
export const migrationSourceSchemas=Object.freeze({'v14-8ef8ec6-model2':v14State,'taskWriteVersion-1-model2':v15State});
function transform(raw:unknown,profile:SourceMetadata['profile']){
 if(new TextEncoder().encode(canonical(raw)).length>2_000_000)throw Error('migration_too_large');
 const checked=profile==='v14-8ef8ec6-model2'?v14State.parse(raw):v15State.parse(raw);
 if(canonical(checked)!==canonical(raw))throw Error('unknown_or_missing_source_fields');
 const state=stateSchema.parse(checked),additions:string[]=[];
 if(profile==='v14-8ef8ec6-model2'){
   checked.items.forEach((_,i)=>additions.push(`/items/${i}/recoveryCheckpoint`));
   Object.entries(checked.days).forEach(([day,v])=>v.missions.forEach((_,i)=>additions.push(`/days/${day}/missions/${i}/recoveryCheckpoint`)));
 }
 exactState(state);
 return {state,additions,idMapping:state.items.map(t=>({source:t.id,destination:t.id}))};
}
export async function prepareMigration(original:unknown,source:SourceMetadata,consented:boolean,now=Date.now()){
 if(consented!==true)throw Error('export_processing_consent_required');
 source=sourceSchema.parse(source);const converted=transform(original,source.profile);
 const payload=payloadSchema.parse({format:'aetiva-migration-preparation',version:1,createdAt:new Date(now).toISOString(),source,
  destinationVersion:'personal-beta-model2-taskWriteVersion1',original:structuredClone(original),...converted});
 return {payload,sha256:await hash(payload)};
}
export type MigrationPackage=Awaited<ReturnType<typeof prepareMigration>>;
export async function validateMigration(raw:unknown,now=Date.now()):Promise<MigrationPackage>{
 if(new TextEncoder().encode(canonical(raw)).length>4_100_000)throw Error('migration_too_large');
 const value=envelopeSchema.parse(raw);
 if(Date.parse(value.payload.createdAt)>now||await hash(value.payload)!==value.sha256)throw Error('migration_integrity_failed');
 const expected=transform(value.payload.original,value.payload.source.profile);
 for(const key of ['state','additions','idMapping'] as const)if(canonical(expected[key])!==canonical(value.payload[key]))throw Error('migration_transform_mismatch');
 return value;
}
/** JSON-pointer paths only: no prose or field values in a diff summary/log. */
export function fieldDifferences(a:unknown,b:unknown,path=''):string[]{
 if(canonical(a)===canonical(b))return [];
 if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
  const x=a as Record<string,unknown>,y=b as Record<string,unknown>;
  return [...new Set([...Object.keys(x),...Object.keys(y)])].flatMap(k=>{
    const p=path+'/'+k.replace(/~/g,'~0').replace(/\//g,'~1');return !(k in x)||!(k in y)?[p]:fieldDifferences(x[k],y[k],p);
  });
 }return [path||'/'];
}
export async function reconcile(raw:unknown,target:State){
 const b=await validateMigration(raw),expected=exactState(b.payload.state),actual=exactState(target);
 const differences=fieldDifferences(expected,actual);
 return {exact:differences.length===0,differences,counts:{items:actual.items.length,completed:actual.items.filter(t=>t.done).length,
   steps:actual.items.reduce((n,t)=>n+t.subtasks.length,0),completedSteps:actual.items.reduce((n,t)=>n+t.subtasks.filter(s=>s.done).length,0),
   checkpoints:actual.items.filter(t=>t.recoveryCheckpoint).length,days:Object.keys(actual.days).length,growth:actual.growth.length,timers:actual.timeTracking.sessions.length},
   missingHistoricalFields:'Not reconstructed; original export retained',vault:'BLOCKED — separate identity-bound encrypted vault is not a task export'};
}
/** Never accepts a real manifest. No production migration API exists in this slice. */
export async function syntheticRestorePackage(raw:unknown,target:Source,before:State,mapping:{sourceAccount:string;targetAccount:string;epoch:number},current:{account:string;epoch:number},confirmed:boolean){
 const b=await validateMigration(raw);
 if(b.payload.source.evidence!=='SYNTHETIC'||!target.site.startsWith('SYNTHETIC-'))throw Error('real_migration_disabled');
 if(!confirmed||b.payload.source.account!==mapping.sourceAccount||target.account!==mapping.targetAccount||current.account!==target.account||current.epoch!==mapping.epoch)throw Error('mapping_or_epoch_mismatch');
 // Do not overwrite any existing account content; CAS/generation is still enforced by RecoveryService.
 const empty=initialState();empty.items=[];
 if(canonical(before)!==canonical(empty))throw Error('destination_conflict');
 const state=exactState(b.payload.state);
 if(state.timeTracking.sessions.some(t=>t.end===null))throw Error('active_timer_requires_cutover');
 return {migrationDigest:b.sha256,backup:await makeBackup(state,target,true,Date.now()),reconciliation:await reconcile(b,state)};
}
