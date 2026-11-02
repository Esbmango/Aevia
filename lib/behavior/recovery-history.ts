import {z} from 'zod';
import {type Snapshot, userIdSchema} from './schema';
import {recoveryHistorySchema, type RecoveryHistory} from './decision-schema';
import {RECOVERY_RULE_VERSION, recoveryRule} from '../recovery-policy';

export const recoveryLeaseSchema = z.object({
  userId: userIdSchema, consentRevision: z.number().int().nonnegative(), recoveryHistoryEpoch: z.number().int().nonnegative(),
}).strict();
export type RecoveryLease = z.infer<typeof recoveryLeaseSchema>;
export type RecoverySource = {taskId: string; checkpointId: string};
export function recoveryHistoryAllowed(state: Snapshot) {
  return state.preferences.personalizationEnabled && state.preferences.recoveryHistoryEnabled;
}
export function recoveryLeaseValid(state: Snapshot, lease: RecoveryLease) {
  return recoveryLeaseSchema.safeParse(lease).success && recoveryHistoryAllowed(state) && state.userId === lease.userId &&
    state.consentRevision === lease.consentRevision && state.recoveryHistoryEpoch === lease.recoveryHistoryEpoch;
}
/** Historical replay checks recorded metadata, not a claim that the task is still current. */
export function validRecoveryHistory(value: unknown, state: Snapshot, now: number): value is RecoveryHistory {
  const parsed = recoveryHistorySchema.safeParse(value);
  if (!parsed.success || !Number.isFinite(now) || !recoveryHistoryAllowed(state)) return false;
  const r = parsed.data, f = r.featureInputs, p = r.provenance.checkpoint;
  const at = Date.parse(r.timestamp), captured = Date.parse(r.capturedAt), actionAt = Date.parse(r.userAction.timestamp);
  if (r.userId !== state.userId || r.consentRevision !== state.consentRevision || r.version !== RECOVERY_RULE_VERSION ||
    at > captured || captured > now || actionAt < at || actionAt > now || at < now - Math.min(7, state.preferences.retentionDays) * 86400000 ||
    r.provenance.windowStart !== r.timestamp || r.provenance.windowEnd !== r.timestamp) return false;
  if (p && (p.taskId !== r.scope.taskId || Date.parse(p.savedAt) > at)) return false;
  const status = !p ? 'none' : f.isTask && !f.completed && p.cycleId === r.scope.cycleId && p.taskRevision === r.scope.taskRevision ? 'current' : 'stale';
  if (f.checkpointStatus !== status || !p && (f.hasProgress || f.hasBlocker || f.hasNextAction)) return false;
  const rule = recoveryRule(f);
  if (JSON.stringify(r.output) !== JSON.stringify(rule.output) || JSON.stringify(r.explanation) !== JSON.stringify(rule.explanation)) return false;
  if (r.userAction.choice !== 'viewed' && r.output.action === 'none') return false;
  const missing = [...(!p ? ['saved_checkpoint'] : []), ...(!f.hasProgress ? ['saved_progress'] : []), ...(!f.hasBlocker ? ['saved_blocker'] : []), ...(!f.hasNextAction ? ['saved_next_action'] : [])];
  return JSON.stringify(r.missingFeatures) === JSON.stringify(missing);
}

/** One shared 50-record budget across both kinds of decision evidence. */
export function boundDecisionHistory(state: Snapshot) {
  const retained = [...state.decisions, ...state.recoveryHistory].sort((a, b) => a.timestamp.localeCompare(b.timestamp) || a.decisionId.localeCompare(b.decisionId)).slice(-50);
  const ids = new Set(retained.map(r => r.decisionId));
  state.decisions = state.decisions.filter(r => ids.has(r.decisionId));
  state.recoveryHistory = state.recoveryHistory.filter(r => ids.has(r.decisionId));
}
