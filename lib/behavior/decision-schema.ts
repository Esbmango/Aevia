import {z} from 'zod';
import {lineageSchema} from './choice-contract';

export const AUDIT_CODES = ['consent_missing', 'cross_account', 'temporal_leakage', 'insufficient_evidence',
  'unknown_model', 'outdated_model', 'evaluation_regression', 'calibration_regression', 'malformed_trace',
  'provenance_mismatch', 'feature_mismatch', 'output_mismatch', 'explanation_mismatch', 'external_transfer',
  'stale_generation', 'retention_violation', 'personalized_ml_disabled', 'audit_storage_unavailable'] as const;
export type AuditCode = typeof AUDIT_CODES[number];
export const decisionTraceSchema = z.object({
  schemaVersion: z.literal(1),
  decisionId: z.string().uuid(),
  timestamp: z.string().datetime(),
  userId: z.string().regex(/^u_[a-f0-9]{64}$/),
  type: z.enum(['intervention', 'task_prediction']),
  scope: z.object({taskId:z.string().min(1).max(120),cycleId:z.string().min(1).max(120)}).strict().optional(),
  mechanism: z.enum(['rule', 'model']),
  predictionTarget:z.enum(['start','conditional_completion']).optional(),
  version: z.string().min(1).max(80),
  featureSchemaVersion: z.literal('decision-features-v1'),
  provenance: z.object({
    source: z.enum(['local_events', 'none']),
    windowStart: z.string().datetime(), windowEnd: z.string().datetime(),
    eventCount: z.number().int().min(0).max(5000),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    dataEpoch: z.number().int().nonnegative(), consentRevision: z.number().int().nonnegative(),
    observationCoverage: z.enum(['unknown', 'not_required']),
  }).strict(),
  // Only the one currently registered personalized rule's actual numeric input is allowed.
  featureInputs: z.object({blockedCount: z.number().int().min(0).max(5000).optional()}).strict(),
  missingFeatures: z.array(z.enum(['continuous_observation', 'validated_model'])).max(2),
  excludedFeatures: z.array(z.enum(['task_text', 'energy', 'actual_duration', 'synthetic_events'])).max(4),
  output: z.object({
    action: z.enum(['none', 'smaller_step']).optional(),
    startProbability: z.number().finite().min(0).max(1).optional(),
    conditionalCompletionProbability: z.number().finite().min(0).max(1).optional(),
  }).strict(),
  reliability: z.object({
    status: z.enum(['not_applicable', 'unsupported', 'evaluated']),
    calibration: z.enum(['not_applicable', 'unvalidated', 'validated']),
    evaluationId: z.string().max(100).optional(),
  }).strict(),
  explanation: z.object({
    code: z.enum(['repeated_blockage', 'no_repeated_blockage', 'personalization_unavailable']),
    text: z.string().min(1).max(400),
  }).strict(),
  transfer: z.enum(['none', 'attempted']),
  userOverride: z.object({
    action: z.enum(['none', 'smaller_step']),
    correction: z.enum(['not_relevant', 'wrong_context', 'prefer_own_plan']),
    timestamp: z.string().datetime(),
  }).strict().nullable(),
  audit: z.object({
    status: z.enum(['pending', 'passed', 'fallback']),
    validatorVersion: z.literal('privacy-audit-v1'),
    codes: z.array(z.enum(AUDIT_CODES)).max(AUDIT_CODES.length),
  }).strict(),
}).strict();
export type DecisionTrace = z.infer<typeof decisionTraceSchema>;

/** Ephemeral, explicitly requested task-note advice. Never admitted to the behavioral vault schema. */
export const recoveryDecisionTraceSchema = decisionTraceSchema.pick({
  schemaVersion: true, decisionId: true, timestamp: true, userId: true, version: true,
}).extend({
  type: z.literal('recovery'), mechanism: z.literal('rule'),
  featureSchemaVersion: z.literal('recovery-presence-v1'),
  scope: z.object({taskId: z.string().min(1).max(100), cycleId: z.string().min(1).max(100), taskRevision: z.number().int().nonnegative()}).strict(),
  authorization: z.object({mode: z.literal('explicit_task_request'), behaviorHistoryUsed: z.literal(false), persisted: z.literal(false)}).strict(),
  provenance: z.object({
    source: z.literal('ordinary_task_note'), accountEpoch: z.number().int().nonnegative(),
    windowStart: z.string().datetime(), windowEnd: z.string().datetime(),
    checkpoint: z.object({id: z.string().uuid(), taskId: z.string().min(1).max(100), cycleId: z.string().min(1).max(100), taskRevision: z.number().int().nonnegative(), savedAt: z.string().datetime()}).strict().nullable(),
  }).strict(),
  // Presence flags are rule inputs, not semantic or psychological interpretations of prose.
  featureInputs: z.object({
    isTask: z.boolean(), execution: z.enum(['ready', 'running', 'blocked', 'cancelled']), completed: z.boolean(),
    checkpointStatus: z.enum(['none', 'current', 'stale']), hasProgress: z.boolean(), hasBlocker: z.boolean(), hasNextAction: z.boolean(),
  }).strict(),
  missingFeatures: z.array(z.enum(['saved_checkpoint', 'saved_progress', 'saved_blocker', 'saved_next_action'])).max(4),
  excludedFeatures: z.tuple([z.literal('behavioral_history'), z.literal('sensitive_inference'), z.literal('task_title')]),
  output: z.object({action: z.enum(['none', 'use_saved_next_action', 'review_checkpoint', 'review_history']), textRef: z.literal('nextPhysicalAction').nullable()}).strict(),
  reliability: z.object({status: z.literal('not_applicable'), calibration: z.literal('not_applicable')}).strict(),
  explanation: z.object({code: z.enum(['saved_next_action', 'review_saved_context', 'historical_context', 'task_completed', 'not_blocked', 'insufficient_context']), text: z.string().min(1).max(400)}).strict(),
  transfer: z.literal('none'),
  userOverride: z.object({choice: z.enum(['accepted', 'dismissed', 'correction_requested']), timestamp: z.string().datetime()}).strict().nullable(),
  audit: z.object({status: z.enum(['pending', 'passed']), validatorVersion: z.literal('recovery-audit-v1'), codes: z.array(z.enum(AUDIT_CODES)).max(AUDIT_CODES.length)}).strict(),
}).strict();
export type RecoveryDecisionTrace = z.infer<typeof recoveryDecisionTraceSchema>;

// A separate strict projection: the live trace's ephemeral authorization is never reinterpreted as consent.
export const recoveryHistoryActionSchema = z.object({
  choice: z.enum(['viewed', 'accepted', 'dismissed', 'correction_requested', 'corrected']), timestamp: z.string().datetime(),
}).strict();
export const recoveryHistorySchema = recoveryDecisionTraceSchema.omit({authorization: true, audit: true, userOverride: true}).extend({
  historyVersion: z.literal(1), storage: z.literal('encrypted_vault'), capturedAt: z.string().datetime(),
  consentRevision: z.number().int().nonnegative(), validation: z.literal('validated_at_capture'),
  userAction: recoveryHistoryActionSchema,
  exposure:z.object({lineage:lineageSchema,shownAt:z.string().datetime(),offered:z.literal('direct_resume'),
    candidates:z.tuple([z.literal('direct_resume')]),stepId:z.string().uuid().optional()}).strict().optional(),
}).strict();
export type RecoveryHistory = z.infer<typeof recoveryHistorySchema>;
