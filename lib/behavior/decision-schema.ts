import {z} from 'zod';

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
