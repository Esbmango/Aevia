import {snapshotSchema,type Snapshot} from '../behavior/schema';
import {outcomeFallback,enforceDecisionGate} from '../behavior/audit';
import {type AuditCode} from '../behavior/decision-schema';
import {type Target} from './data';
export interface PredictionRequest {userId:string;snapshot:Snapshot;asOf:string}
/** Stable public contracts. No artifact loader, population prior or learned production provider exists. */
async function unavailable(request:PredictionRequest,target:Target,now:number) {
 const snapshot=snapshotSchema.parse(request.snapshot),codes:AuditCode[]=['personalized_ml_disabled'];
 if(request.userId!==snapshot.userId)throw new Error('Cross-account prediction denied');
 if(!snapshot.preferences.collectionEnabled||!snapshot.preferences.personalizationEnabled)codes.push('consent_missing');
 const requestedAt=Date.parse(request.asOf);
 if(!Number.isFinite(requestedAt)||requestedAt>now)codes.push('temporal_leakage');
 const candidate=await outcomeFallback(snapshot,now,target,codes);
 const trace=await enforceDecisionGate(candidate,snapshot,now);
 return {target,probability:null,source:'rule' as const,reliability:'unavailable' as const,modelVersion:null,policyVersion:trace.version,trace};
}
export function predictTaskStart(request:PredictionRequest,now=Date.now()){return unavailable(request,'start',now)}
export function predictConditionalCompletion(request:PredictionRequest,now=Date.now()){return unavailable(request,'conditional_completion',now)}
