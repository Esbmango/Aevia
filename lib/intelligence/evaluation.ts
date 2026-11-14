import {z} from 'zod';
import type {IntelligencePreview} from './engine';
/** Frozen before real holdout evaluation. Automated checks never supply human semantic approval. */
export const QUALITY_GATE=Object.freeze({version:'intelligence-gate-v1',minimumRealHoldout:12,minimumSchemaRate:.9,minimumPlanRate:.8,maximumMajorUnsupportedRequirements:0,requiresAllHumanSemanticReviews:true,requiresPrivacyAndScopeTests:true});
export function qualityEvidence(preview:IntelligencePreview){
  return {schemaPassed:preview.trace.schemaStatus==='passed',modelPlanAvailable:preview.trace.mechanism==='model_candidates_require_review',clarificationRequested:preview.clarification!==null,
    groundingRejected:preview.trace.reason==='grounding_rejected',fallback:preview.trace.reason!=='model_candidate'&&preview.trace.reason!=='rules_default',latencyMs:preview.trace.elapsedMs,outputTokens:preview.trace.outputTokens,
    subjective:{intentFidelity:null,constraintPreservation:null,scopeControl:null,firstStepActionability:null,granularitySuitability:null,hallucination:null,status:'PENDING_HUMAN_REVIEW' as const}};
}
const evidenceSchema=z.array(z.object({schemaPassed:z.boolean(),planAvailable:z.boolean(),humanApproved:z.boolean(),majorUnsupportedRequirements:z.number().int().min(0)}).strict());
/** Diagnostic only, never an activation switch or authorization. */
export function betaQualityGate(realHoldout:z.input<typeof evidenceSchema>,safetyChecksVerified=false){
  const parsed=evidenceSchema.safeParse(realHoldout);
  if(!parsed.success)return {allowed:false,reasons:['invalid_quality_evidence']};
  const rows=parsed.data,reasons:string[]=[];
  if(rows.length<QUALITY_GATE.minimumRealHoldout)reasons.push('insufficient_real_model_holdout');
  if(!rows.length||rows.filter(r=>r.schemaPassed).length/rows.length<QUALITY_GATE.minimumSchemaRate)reasons.push('schema_quality_not_verified');
  if(!rows.length||rows.filter(r=>r.planAvailable).length/rows.length<QUALITY_GATE.minimumPlanRate)reasons.push('valid_plan_quality_not_verified');
  if(rows.some(r=>!r.humanApproved)||!rows.length)reasons.push('human_semantic_review_pending');
  if(rows.some(r=>r.majorUnsupportedRequirements>0))reasons.push('major_grounding_failure');
  if(safetyChecksVerified!==true)reasons.push('automatic_safety_evidence_missing');
  return {allowed:reasons.length===0,reasons};
}
