import {type Item} from './life';
import {recoveryStatus, recoveryCheckpointSchema} from './task-recovery';
import {recoveryDecisionTraceSchema, type RecoveryDecisionTrace, type AuditCode} from './behavior/decision-schema';

export const RECOVERY_RULE_VERSION = 'manual-recovery-v1';
const MAX_AGE_MS = 15 * 60_000;
const explanations = {
  saved_next_action: '这条恢复点仍属于当前执行周期与版本，且你填写了下一步。因此优先展示你保存的动作，没有推断新的进度。',
  review_saved_context: '这条恢复点仍有效，但你没有填写下一步。先回顾你保存的进度或阻碍，比猜测下一步更稳妥。',
  historical_context: '任务的执行周期或版本已变化。这条恢复点仅是历史信息，先核对它是否仍适用，不把旧动作当作当前计划。',
  task_completed: '任务已经完成，不建议恢复或重复执行。',
  not_blocked: '当前任务不处于受阻状态，这条恢复规则不提出建议。',
  insufficient_context: '没有足够的已保存内容来给出恢复建议。你可以先填写恢复点，也可以直接按自己的计划继续。',
} as const;
export type RecoveryContext = {task: Item; userId: string; accountEpoch: number; requested: boolean};
type Meta = {decisionId: string; timestamp: string};

/** Shared by live validation and historical replay of the recorded, prose-free inputs. */
export function recoveryRule(inputs: RecoveryDecisionTrace['featureInputs']) {
  let code: keyof typeof explanations = 'insufficient_context';
  let action: RecoveryDecisionTrace['output']['action'] = 'none';
  if (inputs.completed) code = 'task_completed';
  else if (!inputs.isTask || inputs.execution !== 'blocked') code = 'not_blocked';
  else if (inputs.checkpointStatus !== 'none' && (inputs.hasProgress || inputs.hasBlocker || inputs.hasNextAction)) {
    if (inputs.checkpointStatus === 'stale') {code = 'historical_context'; action = 'review_history';}
    else if (inputs.hasNextAction) {code = 'saved_next_action'; action = 'use_saved_next_action';}
    else {code = 'review_saved_context'; action = 'review_checkpoint';}
  }
  return {output: {action, textRef: action === 'use_saved_next_action' ? 'nextPhysicalAction' as const : null}, explanation: {code, text: explanations[code]}};
}

/** No text interpretation: only task state, provenance and nonempty-field checks. */
export function createRecoveryCandidate({task, userId, accountEpoch}: RecoveryContext, meta: Meta): RecoveryDecisionTrace {
  const point = task.recoveryCheckpoint;
  const inputs: RecoveryDecisionTrace['featureInputs'] = {
    isTask: task.kind === 'todo', execution: task.execution, completed: task.done, checkpointStatus: recoveryStatus(task),
    hasProgress: !!point?.doneSummary.trim(), hasBlocker: !!point?.blockingReason.trim(), hasNextAction: !!point?.nextPhysicalAction.trim(),
  };
  const rule = recoveryRule(inputs);
  return {
    schemaVersion: 1, ...meta, userId, type: 'recovery', mechanism: 'rule', version: RECOVERY_RULE_VERSION, featureSchemaVersion: 'recovery-presence-v1',
    scope: {taskId: task.id, cycleId: task.executionCycle || task.id, taskRevision: task.executionRevision},
    authorization: {mode: 'explicit_task_request', behaviorHistoryUsed: false, persisted: false},
    provenance: {source: 'ordinary_task_note', accountEpoch, windowStart: meta.timestamp, windowEnd: meta.timestamp,
      checkpoint: point ? {id: point.id, taskId: point.taskId, cycleId: point.executionCycleId, taskRevision: point.taskRevision, savedAt: point.savedAt} : null},
    featureInputs: inputs,
    missingFeatures: [...(!point ? ['saved_checkpoint' as const] : []), ...(!inputs.hasProgress ? ['saved_progress' as const] : []), ...(!inputs.hasBlocker ? ['saved_blocker' as const] : []), ...(!inputs.hasNextAction ? ['saved_next_action' as const] : [])],
    excludedFeatures: ['behavioral_history', 'sensitive_inference', 'task_title'],
    output: rule.output,
    reliability: {status: 'not_applicable', calibration: 'not_applicable'},
    explanation: rule.explanation, transfer: 'none', userOverride: null,
    audit: {status: 'pending', validatorVersion: 'recovery-audit-v1', codes: []},
  };
}

/** Candidate assertions are not trusted. Recompute against the currently displayed, account-bound task. */
export function validateRecoveryDecision(candidate: unknown, context: RecoveryContext, now: number): {trace: RecoveryDecisionTrace | null; codes: AuditCode[]} {
  const parsed = recoveryDecisionTraceSchema.safeParse(candidate);
  if (!parsed.success) return {trace: null, codes: ['malformed_trace']};
  const trace = parsed.data, failures = new Set<AuditCode>(), task = context.task, point = task.recoveryCheckpoint;
  if (!context.requested) failures.add('consent_missing');
  if (trace.userId !== context.userId) failures.add('cross_account');
  if (trace.provenance.accountEpoch !== context.accountEpoch) failures.add('stale_generation');
  if (trace.version !== RECOVERY_RULE_VERSION) failures.add('unknown_model');
  const at = Date.parse(trace.timestamp);
  if (!Number.isFinite(now) || at > now || point && Date.parse(point.savedAt) > at ||
    trace.userOverride && (Date.parse(trace.userOverride.timestamp) < at || Date.parse(trace.userOverride.timestamp) > now)) failures.add('temporal_leakage');
  if (now - at > MAX_AGE_MS) failures.add('retention_violation');
  if (point && (!recoveryCheckpointSchema.safeParse(point).success || point.taskId !== task.id)) failures.add('provenance_mismatch');
  if (failures.size) return {trace: null, codes: [...failures]};
  const expected = createRecoveryCandidate(context, {decisionId: trace.decisionId, timestamp: trace.timestamp});
  for (const [key, code] of [
    ['scope', 'provenance_mismatch'], ['provenance', 'provenance_mismatch'],
    ['featureInputs', 'feature_mismatch'], ['missingFeatures', 'feature_mismatch'], ['excludedFeatures', 'feature_mismatch'],
    ['output', 'output_mismatch'], ['reliability', 'output_mismatch'], ['explanation', 'explanation_mismatch'],
  ] as const) if (JSON.stringify(trace[key]) !== JSON.stringify(expected[key])) failures.add(code);
  if (failures.size) return {trace: null, codes: [...failures]};
  return {trace: {...trace, audit: {status: 'passed', validatorVersion: 'recovery-audit-v1', codes: []}}, codes: []};
}

/** Resolution is presentation-only. Prose never becomes part of the trace or behavioral features. */
export function recoveryPresentation(candidate: unknown, context: RecoveryContext, now: number) {
  const result = validateRecoveryDecision(candidate, context, now);
  if (!result.trace) return null;
  const trace = result.trace;
  const suggestedAction = trace.output.action === 'use_saved_next_action' ? context.task.recoveryCheckpoint!.nextPhysicalAction :
    trace.output.action === 'review_checkpoint' ? '先回顾保存的进度和阻碍，选一个你现在愿意开始的小动作。' :
    trace.output.action === 'review_history' ? '先核对这段历史记录是否还适用，再决定当前的下一步。' : null;
  return {trace, suggestedAction};
}

/** Explicit feedback changes only the transient trace, never the task or rewards. */
export function overrideRecoveryDecision(candidate: unknown, context: RecoveryContext, choice: NonNullable<RecoveryDecisionTrace['userOverride']>['choice'], now: number) {
  const checked = validateRecoveryDecision(candidate, context, now);
  if (!checked.trace || checked.trace.output.action === 'none') return null;
  return validateRecoveryDecision({...checked.trace, userOverride: {choice, timestamp: new Date(now).toISOString()}}, context, now).trace;
}
