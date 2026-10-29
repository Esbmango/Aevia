import {z} from 'zod';
import {snapshotSchema, type Snapshot, type BehavioralEvent} from './schema';
import {decisionTraceSchema, type DecisionTrace, type AuditCode} from './decision-schema';

export const RELEASE_CAPABILITIES = Object.freeze({personalizedML: false, training: false, externalTransfer: false});
export const RULE_VERSION = 'blocked-step-v1';
export const TASK_RULE_VERSION = 'blocked-task-v2';
export const FALLBACK_VERSION = 'safe-none-v1';
export const OUTCOME_FALLBACK_VERSION = 'outcome-unavailable-v1';
const DAY = 86_400_000;
const MESSAGES = {
  repeated_blockage: '最近一周记录了至少两次步骤受阻。你可以选择把下一步缩小；这只是规则建议，不是成功率预测。',
  no_repeated_blockage: '最近一周没有记录到至少两次步骤受阻，因此这条规则不提出调整建议。',
  personalization_unavailable: '个性化建议当前不可用。你可以照常安排任务，也可以自己选择下一步。',
} as const;

export async function digest(value: unknown): Promise<string> {
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
function eligibleEvents(snapshot: Snapshot, at: number, scope?: DecisionTrace['scope']): BehavioralEvent[] {
  return snapshot.events.filter(event => event.userId === snapshot.userId && event.type === 'step_blocked' && (!scope || event.taskId === scope.taskId && event.observation?.cycleId === scope.cycleId) && event.source !== 'synthetic' &&
    Date.parse(event.timestamp) >= at - 7 * DAY && Date.parse(event.timestamp) <= at && Date.parse(event.recordedAt) <= at)
    .sort((a, b) => a.eventId.localeCompare(b.eventId));
}
async function baseTrace(snapshot: Snapshot, at: number, decisionId = crypto.randomUUID()): Promise<DecisionTrace> {
  return {
    schemaVersion: 1, decisionId, timestamp: new Date(at).toISOString(), userId: snapshot.userId,
    type: 'intervention', mechanism: 'rule', version: FALLBACK_VERSION, featureSchemaVersion: 'decision-features-v1',
    provenance: {source: 'none', windowStart: new Date(at).toISOString(), windowEnd: new Date(at).toISOString(),
      eventCount: 0, digest: await digest([]), dataEpoch: snapshot.dataEpoch, consentRevision: snapshot.consentRevision,
      observationCoverage: 'not_required'},
    featureInputs: {}, missingFeatures: ['continuous_observation', 'validated_model'],
    excludedFeatures: ['task_text', 'energy', 'actual_duration', 'synthetic_events'],
    output: {action: 'none'}, reliability: {status: 'unsupported', calibration: 'not_applicable'},
    explanation: {code: 'personalization_unavailable', text: MESSAGES.personalization_unavailable},
    transfer: 'none', userOverride: null,
    audit: {status: 'fallback', validatorVersion: 'privacy-audit-v1', codes: []},
  };
}
export async function safeFallback(snapshot: Snapshot, at: number, codes: AuditCode[]): Promise<DecisionTrace> {
  const trace = await baseTrace(snapshot, at);
  trace.audit.codes = [...new Set(codes)];
  return trace;
}
export async function createRuleCandidate(snapshot: Snapshot, at: number, scope?: DecisionTrace['scope']): Promise<DecisionTrace> {
  const trace = await baseTrace(snapshot, at);
  const events = eligibleEvents(snapshot, at, scope);
  const blockedCount = events.filter(event => event.type === 'step_blocked').length;
  const code = blockedCount >= 2 ? 'repeated_blockage' : 'no_repeated_blockage';
  return {...trace, ...(scope ? {scope} : {}), version: scope ? TASK_RULE_VERSION : RULE_VERSION,
    provenance: {...trace.provenance, source: 'local_events', windowStart: new Date(at - 7 * DAY).toISOString(),
      eventCount: events.length, digest: await digest(events.map(({eventId, type, timestamp, recordedAt, source}) => ({eventId, type, timestamp, recordedAt, source}))), observationCoverage: 'unknown'},
    featureInputs: {blockedCount}, output: {action: blockedCount >= 2 ? 'smaller_step' : 'none'},
    reliability: {status: 'not_applicable', calibration: 'not_applicable'},
    explanation: {code, text: scope ? MESSAGES[code].replace('最近一周', '这项任务当前执行周期的最近一周') : MESSAGES[code]}, audit: {...trace.audit, status: 'pending'}};
}

export async function outcomeFallback(snapshot: Snapshot, at: number, target: 'start'|'conditional_completion', codes: AuditCode[] = []): Promise<DecisionTrace> {
  const trace=await safeFallback(snapshot,at,codes);
  return {...trace,type:'task_prediction',predictionTarget:target,version:OUTCOME_FALLBACK_VERSION,output:{},
    explanation:{code:'personalization_unavailable',text:target==='start'?'尚未启用经过真实数据验证的任务开始预测。这里不提供概率，你仍可以自行开始任务。':'尚未启用经过真实数据验证的开始后完成预测。这里不提供概率，未完成也不等于失败。'}};
}

/** Candidate status/explanation/confidence are untrusted until independently recomputed here. */
export async function auditCandidate(candidate: unknown, input: Snapshot, now: number): Promise<AuditCode[]> {
  const state = snapshotSchema.safeParse(input);
  const parsed = decisionTraceSchema.safeParse(candidate);
  if (!state.success || !parsed.success) return ['malformed_trace'];
  const snapshot = state.data, trace = parsed.data;
  const failures = new Set<AuditCode>();
  const at = Date.parse(trace.timestamp);
  if (trace.userId !== snapshot.userId) failures.add('cross_account');
  if (trace.transfer !== 'none') failures.add('external_transfer');
  if (at > now || Date.parse(trace.provenance.windowEnd) > at || Date.parse(trace.provenance.windowStart) > at ||
    (trace.userOverride && (Date.parse(trace.userOverride.timestamp) < at || Date.parse(trace.userOverride.timestamp) > now))) failures.add('temporal_leakage');
  if (at < now - Math.min(snapshot.preferences.retentionDays, 7) * DAY) failures.add('retention_violation');
  if (trace.provenance.dataEpoch !== snapshot.dataEpoch || trace.provenance.consentRevision !== snapshot.consentRevision) failures.add('stale_generation');
  if (![FALLBACK_VERSION, OUTCOME_FALLBACK_VERSION].includes(trace.version) && (!snapshot.preferences.collectionEnabled ||
    !snapshot.preferences.personalizationEnabled || !snapshot.preferences.interventionsEnabled)) failures.add('consent_missing');
  if (trace.mechanism === 'model' || trace.type === 'task_prediction' && trace.version !== OUTCOME_FALLBACK_VERSION) {
    // Production registry deliberately contains NO learned model. A well-shaped trace is not authorization.
    failures.add('personalized_ml_disabled');
    failures.add('unknown_model');
    if (!snapshot.preferences.trainingEnabled) failures.add('consent_missing');
    if (trace.provenance.observationCoverage !== 'not_required' || trace.reliability.status !== 'evaluated') failures.add('insufficient_evidence');
    if (trace.reliability.calibration !== 'validated') failures.add('calibration_regression');
    return [...failures];
  }
  if (![RULE_VERSION, TASK_RULE_VERSION, FALLBACK_VERSION, OUTCOME_FALLBACK_VERSION].includes(trace.version)) {
    failures.add(trace.version.startsWith('blocked-step-') || trace.version.startsWith('safe-none-') ? 'outdated_model' : 'unknown_model');
    return [...failures];
  }
  if ((trace.version === TASK_RULE_VERSION) !== !!trace.scope) failures.add('provenance_mismatch');
  if ((trace.version === OUTCOME_FALLBACK_VERSION) !== (trace.type === 'task_prediction' && !!trace.predictionTarget) || trace.type === 'intervention' && trace.predictionTarget) failures.add('malformed_trace');
  const expected = trace.version === OUTCOME_FALLBACK_VERSION ? await outcomeFallback(snapshot,at,trace.predictionTarget!) : trace.version === FALLBACK_VERSION ? await baseTrace(snapshot, at) : await createRuleCandidate(snapshot, at, trace.scope);
  if (JSON.stringify(trace.provenance) !== JSON.stringify(expected.provenance)) failures.add('provenance_mismatch');
  if (JSON.stringify(trace.featureInputs) !== JSON.stringify(expected.featureInputs) ||
    JSON.stringify(trace.missingFeatures) !== JSON.stringify(expected.missingFeatures) ||
    JSON.stringify(trace.excludedFeatures) !== JSON.stringify(expected.excludedFeatures)) failures.add('feature_mismatch');
  if (JSON.stringify(trace.output) !== JSON.stringify(expected.output) ||
    JSON.stringify(trace.reliability) !== JSON.stringify(expected.reliability)) failures.add('output_mismatch');
  if (JSON.stringify(trace.explanation) !== JSON.stringify(expected.explanation)) failures.add('explanation_mismatch');
  return [...failures];
}
export async function enforceDecisionGate(candidate: unknown, snapshot: Snapshot, now: number): Promise<DecisionTrace> {
  const codes = await auditCandidate(candidate, snapshot, now);
  if (codes.length) return safeFallback(snapshot, now, codes);
  const trace = decisionTraceSchema.parse(candidate);
  return {...trace, audit: {status: [FALLBACK_VERSION,OUTCOME_FALLBACK_VERSION].includes(trace.version) ? 'fallback' : 'passed',
    validatorVersion: 'privacy-audit-v1', codes: [FALLBACK_VERSION,OUTCOME_FALLBACK_VERSION].includes(trace.version) ? trace.audit.codes : []}};
}

/** No adapter/transport is installed. Consent alone never creates an outbound capability. */
export function authorizeExternalTransfer(): {allowed: false; reason: string} {
  return {allowed: false, reason: 'External behavioral transfer is not implemented or authorized in this release.'};
}
export function authorizeTraining(snapshot: Snapshot): {allowed: false; reason: string} {
  return {allowed: false, reason: !snapshot.preferences.trainingEnabled ? 'Training consent is disabled.' : 'Model training is release-gated until observation coverage and evaluation are verified.'};
}

// Preflight contract for FUTURE registry review. Passing this does not enable any production model.
const metricSchema = z.object({logLoss: z.number().finite().nonnegative(), brier: z.number().finite().min(0).max(1),
  calibrationError: z.number().finite().min(0).max(1)}).strict();
const evaluationSchema = z.object({
  version: z.literal(1), modelVersion: z.string().min(1).max(80), featureSchemaVersion: z.literal('decision-features-v1'),
  dataset: z.enum(['authorized_real', 'synthetic']), temporalSplit: z.boolean(), coverageVerified: z.boolean(),
  evaluatedAt: z.string().datetime(), validUntil: z.string().datetime(),
  samples: z.number().int().nonnegative(), positives: z.number().int().nonnegative(),
  current: metricSchema, baseline: metricSchema, previous: metricSchema.nullable(),
}).strict();
export function auditEvaluationReport(report: unknown, now: number): AuditCode[] {
  const parsed = evaluationSchema.safeParse(report);
  if (!parsed.success) return ['malformed_trace'];
  const data = parsed.data, codes = new Set<AuditCode>();
  if (data.dataset !== 'authorized_real' || !data.temporalSplit || !data.coverageVerified || data.samples < 100 ||
    data.positives < 20 || data.samples - data.positives < 20) codes.add('insufficient_evidence');
  if (Date.parse(data.evaluatedAt) > now || Date.parse(data.validUntil) <= now ||
    Date.parse(data.validUntil) <= Date.parse(data.evaluatedAt)) codes.add('outdated_model');
  if (data.current.logLoss > data.baseline.logLoss || data.current.brier > data.baseline.brier ||
    (data.previous && (data.current.logLoss > data.previous.logLoss + 0.02 || data.current.brier > data.previous.brier + 0.01))) codes.add('evaluation_regression');
  if (data.current.calibrationError > 0.1 || (data.previous && data.current.calibrationError > data.previous.calibrationError + 0.02)) codes.add('calibration_regression');
  return [...codes];
}
