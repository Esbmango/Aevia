/** Offline redacted inspection. No network, SQL, Vault access, model or training call. */
import {z} from 'zod';
import {migrationSourceSchemas,prepareMigration,fieldDifferences,type SourceMetadata} from './package';
import {canonical} from '../recovery-poc/backup';
import {stateSchema} from '../life';
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const profileNames=Object.keys(migrationSourceSchemas) as SourceMetadata['profile'][];
function shapeRisks(schema:z.ZodTypeAny,value:unknown,result={unknownFields:0,missingRequiredFields:0,missingDefaultedFields:0}){
 if(schema instanceof z.ZodDefault){if(value===undefined){result.missingDefaultedFields++;return result;}return shapeRisks(schema._def.innerType,value,result);}
 if(schema instanceof z.ZodOptional){if(value===undefined)return result;return shapeRisks(schema.unwrap(),value,result);}
 if(schema instanceof z.ZodNullable){if(value===null)return result;return shapeRisks(schema.unwrap(),value,result);}
 if(schema instanceof z.ZodEffects)return shapeRisks(schema.innerType(),value,result);
 if(value===undefined){result.missingRequiredFields++;return result;}
 if(schema instanceof z.ZodObject&&object(value)){
  const fields=schema.shape;result.unknownFields+=Object.keys(value).filter(k=>!Object.hasOwn(fields,k)).length;
  for(const k of Object.keys(fields))shapeRisks(fields[k],Object.hasOwn(value,k)?value[k]:undefined,result);
 }else if(schema instanceof z.ZodArray&&Array.isArray(value))for(const entry of value)shapeRisks(schema.element,entry,result);
 else if(schema instanceof z.ZodRecord&&object(value))for(const entry of Object.values(value))shapeRisks(schema.element,entry,result);
 return result;
}
/** No dynamic paths, keys, IDs, strings, schema messages or raw error objects leave this function. */
export async function inspectExport(raw:unknown){
 const provenance={status:'SOURCE PROVENANCE UNVERIFIED',accountIdPresent:object(raw)&&Object.hasOwn(raw,'accountId'),revisionPresent:object(raw)&&Object.hasOwn(raw,'revision'),serverSignaturePresent:object(raw)&&['signature','serverSignature'].some(k=>Object.hasOwn(raw,k)),freshness:'UNVERIFIED'};
 const base={reportVersion:1,provenance,realMigration:'NO-GO',vault:'BLOCKED_NOT_INSPECTED',training:'NOT_RUN',importPerformed:false};
 if(!object(raw))return {...base,classification:'not_a_state_object',matchingProfiles:[],statistics:null};
 const allowedRoots=new Set(Object.keys(stateSchema.shape));
 // Unknown root values may be Vault/behavior exports; never descend into them.
 const unknownRootFields=Object.keys(raw).filter(k=>!allowedRoots.has(k)).length;
 const looksPrivate=Object.hasOwn(raw,'ciphertext')||Object.hasOwn(raw,'events')||Object.hasOwn(raw,'vault');
 if(unknownRootFields||looksPrivate)return {...base,classification:looksPrivate?'private_or_non_task_export_blocked':'unsupported_root_fields',unknownRootFields,matchingProfiles:[],statistics:null};
 const attempts=profileNames.map(profile=>{
  const schema=migrationSourceSchemas[profile],risks=shapeRisks(schema,raw),parsed=schema.safeParse(raw);
  const exact=parsed.success&&canonical(parsed.data)===canonical(raw);
  const schemaErrors:Record<string,number>={};
  if(!parsed.success)for(const issue of parsed.error.issues)schemaErrors[issue.code]=(schemaErrors[issue.code]??0)+1;
  return {profile,risks,schemaPassed:parsed.success,exactSource:exact,wouldAlterSource:parsed.success?!exact:null,schemaErrors};
 });
 const matches=attempts.filter(r=>r.exactSource).map(r=>r.profile);
 if(!matches.length)return {...base,classification:'source_schema_or_exactness_failed',matchingProfiles:matches,profiles:attempts,statistics:null};
 // A transient manifest tests the existing conversion. It is never written, returned or logged.
 let converted:ReturnType<typeof stateSchema.parse>|null=null,conversionAccepted=false,explicitNullAdditions=0,unexpectedConversionChanges=0;
 for(const profile of matches){try{
  const pkg=await prepareMigration(raw,{origin:'https://life-ops-ethan-0917.esbmango.chatgpt.site',profile,account:null,revision:null,evidence:'user_export'},true);
  converted=stateSchema.parse(pkg.payload.state);
  const changes=fieldDifferences(raw,converted),declared=new Set(pkg.payload.additions);
  unexpectedConversionChanges=changes.filter(path=>!declared.has(path)).length;
  explicitNullAdditions=pkg.payload.additions.length;
  conversionAccepted=unexpectedConversionChanges===0;break;
 }catch{/* failure can contain private Zod values: deliberately never log it */}}
 // Use exact parsed state for aggregate diagnostics even when the existing converter rejects references/IDs.
 const state=converted??stateSchema.parse(raw),ids=new Set<string>();let duplicateIds=0,emptyIds=0,invalidCheckpointReferences=0;
 for(const t of state.items){if(ids.has(t.id))duplicateIds++;ids.add(t.id);if(!t.id)emptyIds++;if(t.recoveryCheckpoint&&(t.kind!=='todo'||t.recoveryCheckpoint.taskId!==t.id))invalidCheckpointReferences++;}
 const kinds:Record<string,number>={};for(const kind of ['mission','todo','event','goal','book','plan','workout','note','transaction','project'])kinds[kind]=state.items.filter(t=>t.kind===kind).length;
 const todos=state.items.filter(t=>t.kind==='todo'),dayValues=Object.values(state.days),allSnapshots=dayValues.flatMap(d=>d.missions);
 const goalIds=new Set(state.items.filter(t=>['goal','project'].includes(t.kind)).map(t=>t.id));
 const unresolvedActiveLinks=state.items.filter(t=>t.link&&(!goalIds.has(t.link)||t.link===t.id)).length;
 const linkReview={missing:0,wrong_type:0,self:0,historicalTargetEvidence:0,deletionConfirmed:false,action:'PRESERVE_ORIGINAL'};
 for(const item of state.items){
  if(!item.link||goalIds.has(item.link)&&item.link!==item.id)continue;
  const target=state.items.find(t=>t.id===item.link);
  if(item.link===item.id)linkReview.self++;
  else if(!target)linkReview.missing++;
  else linkReview.wrong_type++;
  if(allSnapshots.some(t=>t.id===item.link)||state.growth.some(g=>g.targetId===item.link))linkReview.historicalTargetEvidence++;
 }
 const unresolvedGrowthSourceReferences=state.growth.filter(g=>!ids.has(g.sourceId)).length;
 const unresolvedGrowthTargetReferences=state.growth.filter(g=>!goalIds.has(g.targetId)).length;
 const unresolvedClaimReferences=dayValues.reduce((n,d)=>n+Object.keys(d.claims).filter(id=>!d.missions.some(m=>m.id===id)).length,0);
 const invalidSnapshotCheckpoints=allSnapshots.filter(t=>t.recoveryCheckpoint&&(t.kind!=='todo'||t.recoveryCheckpoint.taskId!==t.id)).length;
 const activeTimers=state.timeTracking.sessions.filter(s=>s.end===null).length;
 const statistics={records:state.items.length,byKind:kinds,completedRecords:state.items.filter(t=>t.done).length,incompleteRecords:state.items.filter(t=>!t.done).length,
  todos:todos.length,completedTodos:todos.filter(t=>t.done).length,incompleteTodos:todos.filter(t=>!t.done).length,
  substeps:state.items.reduce((n,t)=>n+t.subtasks.length,0),completedSubsteps:state.items.reduce((n,t)=>n+t.subtasks.filter(s=>s.done).length,0),
  daySnapshots:dayValues.length,historicalMissionSnapshots:allSnapshots.length,claimRecords:dayValues.reduce((n,d)=>n+Object.keys(d.claims).length,0),
  growthRecords:state.growth.length,mottoHistoryRecords:state.identity.history.length,timerSessions:state.timeTracking.sessions.length,activeTimers,
  checkpoints:state.items.filter(t=>t.recoveryCheckpoint).length,snapshotCheckpoints:allSnapshots.filter(t=>t.recoveryCheckpoint).length};
 const references={duplicateIds,emptyIds,invalidCheckpointReferences,invalidSnapshotCheckpoints,unresolvedActiveLinks,unresolvedGrowthSourceReferences,unresolvedGrowthTargetReferences,unresolvedClaimReferences};
 const reviewNeeded=Object.values(references).some(n=>n>0)||activeTimers>0;
 const minimumStateWriteBytes=new TextEncoder().encode(JSON.stringify({state,accountId:'u_'+'0'.repeat(64),revision:0,taskWriteVersion:1})).length;
 return {...base,classification:conversionAccepted?'supported_exact_export':'conversion_rejected',matchingProfiles:matches,profiles:attempts,statistics,references,linkReview,
  supportedData:{tasksAndSteps:'preserved_by_profile',projects:'supported_existing_links_only',history:'only_records_present_in_export',rewards:'preserved_no_recalculation',recovery:matches.includes('v14-8ef8ec6-model2')?'null_field_addition_only_missing_prose_not_reconstructed':'present_fields_preserved'},
  compatibility:{existingConverterAccepted:conversionAccepted,explicitNullAdditions,unexpectedConversionChanges,minimumStateWriteUtf8Bytes:minimumStateWriteBytes,referenceReviewRequired:reviewNeeded,automaticImportAllowed:false,serverCompleteness:'NOT_PROVABLE_FROM_EXPORT',missingBeyondFile:'UNKNOWN_NOT_RECONSTRUCTED'},
  referenceInterpretation:'Missing historical references can follow deletion; counts flag review, not automatic repair or proof of data loss'};
}
