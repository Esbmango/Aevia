import {actionLeaseSchema, type ActionLease} from './lifecycle';
import {eventInputSchema, eventSchema, preferencesSchema, snapshotSchema, userIdSchema,
  type EventInput, type Snapshot, type Preferences, type BehavioralEvent} from './schema';
import {browserStorage, type AtomicStorage} from './storage';
import {createRuleCandidate, enforceDecisionGate, safeFallback} from './audit';
import {decisionTraceSchema, type DecisionTrace} from './decision-schema';
import {recoveryHistorySchema, recoveryHistoryActionSchema, type RecoveryHistory} from './decision-schema';
import {EncryptedVault} from './vault';
import {validateRecoveryDecision, type RecoveryContext} from '../recovery-policy';
import {boundDecisionHistory, recoveryLeaseValid, validRecoveryHistory, type RecoveryLease, type RecoverySource} from './recovery-history';

export type Result<T> = {ok: true; value: T} |
  {ok: false; code: 'invalid_input' | 'unavailable' | 'corrupt_or_unsupported' | 'conflict'};
export type RecordReceipt = {
  status: 'recorded' | 'duplicate' | 'disabled' | 'expired' | 'outside_retained_window';
  event?: BehavioralEvent;
};
class InvalidSnapshot extends Error {}
const DAY = 86_400_000;

export class BehavioralEventStore {
  readonly userId: string;
  readonly key: string;
  constructor(userId: string, private backend: AtomicStorage | null, private clock: () => number = Date.now) {
    this.userId = userIdSchema.parse(userId);
    this.key = 'aetiva.behavior.v1.' + this.userId;
  }
  private fresh(now: number): Snapshot {
    return {schemaVersion: 1, userId: this.userId, preferences: preferencesSchema.parse({}),
      createdAt: new Date(now).toISOString(), historyTruncated: false, events: [], consentRevision: 0, dataEpoch: 0, decisions: [], recoveryHistory: [], recoveryHistoryEpoch: 0};
  }
  private decode(raw: string | null, now: number): Snapshot {
    if (raw === null) return this.fresh(now);
    try {
      const state = snapshotSchema.parse(JSON.parse(raw));
      if (state.userId !== this.userId) throw new InvalidSnapshot();
      return state;
    } catch {throw new InvalidSnapshot();}
  }
  private prune(state: Snapshot, now: number) {
    const before = state.events.length;
    const cutoff = now - state.preferences.retentionDays * DAY;
    state.events = state.events.filter(event => Date.parse(event.timestamp) >= cutoff).sort((a, b) =>
      Date.parse(a.timestamp) - Date.parse(b.timestamp) || Date.parse(a.recordedAt) - Date.parse(b.recordedAt) ||
      a.eventId.localeCompare(b.eventId)).slice(-state.preferences.maxEvents);
    if (state.events.length < before) {
      state.historyTruncated = true;
      state.dataEpoch++;
      state.decisions = [];
    }
    state.decisions = state.decisions.filter(trace => Date.parse(trace.timestamp) >= now - Math.min(state.preferences.retentionDays, 7) * DAY &&
      trace.provenance.dataEpoch === state.dataEpoch && trace.provenance.consentRevision === state.consentRevision);
    if (!state.preferences.collectionEnabled || !state.preferences.personalizationEnabled) state.decisions = [];
    state.recoveryHistory = state.recoveryHistory.filter(r => validRecoveryHistory(r, state, now));
    boundDecisionHistory(state);
  }
  private async transact<T>(action: (state: Snapshot, now: number) => T | Promise<T>): Promise<Result<T>> {
    if (!this.backend) return {ok: false, code: 'unavailable'};
    try {
      return await this.backend.transaction(this.key, async raw => {
        const now = this.clock();
        const state = this.decode(raw, now);
        this.prune(state, now);
        const value = await action(state, now);
        this.prune(state, now);
        return {value: {ok: true as const, value}, next: JSON.stringify(state)};
      });
    } catch (error) {
      return {ok: false, code: error instanceof InvalidSnapshot ? 'corrupt_or_unsupported' : 'unavailable'};
    }
  }
  read(): Promise<Result<Snapshot>> {
    return this.transact(async (state, now) => {
      state.decisions = await Promise.all(state.decisions.map(trace => enforceDecisionGate(trace, state, now)));
      return structuredClone(state);
    });
  }
  async configure(preferences: Preferences): Promise<Result<Preferences>> {
    const parsed = preferencesSchema.safeParse(preferences);
    if (!parsed.success || parsed.data.trainingEnabled || parsed.data.externalTransferEnabled) return {ok: false, code: 'invalid_input'};
    return this.transact((state, now) => {
      if (JSON.stringify(state.preferences) !== JSON.stringify(parsed.data)) {state.consentRevision++; state.decisions = []; state.recoveryHistory = [];}
      state.preferences = parsed.data;
      this.prune(state, now);
      return structuredClone(state.preferences);
    });
  }
  async record(input: EventInput): Promise<Result<RecordReceipt>> {
    const parsed = eventInputSchema.safeParse(input);
    if (!parsed.success) return {ok: false, code: 'invalid_input'};
    const result = await this.transact<Result<RecordReceipt>>((state, now) => {
      if (!state.preferences.collectionEnabled) return {ok: true, value: {status: 'disabled'}};
      if (Date.parse(parsed.data.timestamp) > now) return {ok: false, code: 'invalid_input'};
      if (Date.parse(parsed.data.timestamp) < now - state.preferences.retentionDays * DAY) {
        return {ok: true, value: {status: 'expired'}};
      }
      const existing = state.events.find(event => event.eventId === parsed.data.eventId);
      if (existing) {
        const comparable = eventInputSchema.parse(existingInput(existing));
        if (JSON.stringify(comparable) !== JSON.stringify(parsed.data)) return {ok: false, code: 'conflict'};
        return {ok: true, value: {status: 'duplicate', event: structuredClone(existing)}};
      }
      const event = eventSchema.parse({...parsed.data, schemaVersion: 1, userId: this.userId, recordedAt: new Date(now).toISOString()});
      state.events.push(event);
      this.prune(state, now);
      // Late backfills older than a full retained window must not claim persistence.
      if (!state.events.some(retained => retained.eventId === event.eventId)) {
        return {ok: true, value: {status: 'outside_retained_window'}};
      }
      return {ok: true, value: {status: 'recorded', event: structuredClone(event)}};
    });
    return result.ok ? result.value : result;
  }
  /** Atomic lifecycle batch: a lease captured before the task save cannot survive revoke/delete. */
  async recordAction(inputs: EventInput[], lease: ActionLease): Promise<Result<RecordReceipt[]>> {
    const token = actionLeaseSchema.safeParse(lease);
    const parsed = inputs.map(input => eventInputSchema.safeParse(input));
    if (!token.success || token.data.userId !== this.userId || inputs.length > 3 || parsed.some(item => !item.success)) return {ok:false,code:'invalid_input'};
    const events = parsed.map(item => item.data!);
    if (new Set(events.map(event => event.eventId)).size !== events.length) return {ok:false,code:'invalid_input'};
    const result = await this.transact<Result<RecordReceipt[]>>((state, now) => {
      if (!state.preferences.collectionEnabled || state.consentRevision !== lease.consentRevision || state.dataEpoch !== lease.dataEpoch) return {ok:true,value:events.map(() => ({status:'disabled'}))};
      if (events.some(event => Date.parse(event.timestamp) > now || !event.observation || event.source !== 'user_action')) return {ok:false,code:'invalid_input'};
      if (events.some(event => Date.parse(event.timestamp) < now - state.preferences.retentionDays * DAY)) return {ok:true,value:events.map(() => ({status:'expired'}))};
      for (const input of events) {
        const previous = state.events.find(event => event.eventId === input.eventId);
        if (previous && JSON.stringify(eventInputSchema.parse(existingInput(previous))) !== JSON.stringify(input)) return {ok:false,code:'conflict'};
      }
      const receipts = events.map(input => {
        const previous = state.events.find(event => event.eventId === input.eventId);
        if (previous) return {status:'duplicate' as const,event:structuredClone(previous)};
        const event = eventSchema.parse({...input,schemaVersion:1,userId:this.userId,recordedAt:new Date(now).toISOString()});
        state.events.push(event);
        return {status:'recorded' as const,event:structuredClone(event)};
      });
      return {ok:true,value:receipts};
    });
    return result.ok ? result.value : result;
  }
  deleteTask(taskId: string): Promise<Result<number>> {
    return this.transact(state => {
      state.recoveryHistory = state.recoveryHistory.filter(r => r.scope.taskId !== taskId);
      state.recoveryHistoryEpoch++; // Also cancels a record still in flight, even when nothing was retained yet.
      const count = state.events.length;
      state.events = state.events.filter(event => event.taskId !== taskId);
      if (count !== state.events.length) {state.historyTruncated = true; state.dataEpoch++; state.decisions = [];}
      return count - state.events.length;
    });
  }
  async recordRecovery(candidate: unknown, context: RecoveryContext, lease: RecoveryLease): Promise<Result<boolean>> {
    // No plaintext adapter is permitted for this optional history.
    if (!(this.backend instanceof EncryptedVault)) return {ok: false, code: 'unavailable'};
    return this.transact((state, now) => {
      if (!recoveryLeaseValid(state, lease) || context.userId !== state.userId) return false;
      const checked = validateRecoveryDecision(candidate, context, now).trace;
      if (!checked || checked.userOverride) return false;
      const {authorization, audit, userOverride, ...evidence} = checked;
      void authorization; void audit; void userOverride;
      const record = recoveryHistorySchema.parse({...evidence, historyVersion: 1, storage: 'encrypted_vault', capturedAt: new Date(now).toISOString(),
        consentRevision: state.consentRevision, validation: 'validated_at_capture', userAction: {choice: 'viewed', timestamp: checked.timestamp}});
      const previous = state.recoveryHistory.find(r => r.decisionId === record.decisionId);
      if (previous || state.decisions.some(r => r.decisionId === record.decisionId)) return false;
      if (!validRecoveryHistory(record, state, now)) return false;
      state.recoveryHistory.push(record); boundDecisionHistory(state);
      return state.recoveryHistory.some(r => r.decisionId === record.decisionId);
    });
  }
  async recoveryChoice(decisionId: string, action: RecoveryHistory['userAction'], lease: RecoveryLease): Promise<Result<boolean>> {
    if (!(this.backend instanceof EncryptedVault)) return {ok: false, code: 'unavailable'};
    const parsed = recoveryHistoryActionSchema.safeParse(action);
    if (!parsed.success || parsed.data.choice === 'viewed') return {ok: false, code: 'invalid_input'};
    return this.transact((state, now) => {
      if (!recoveryLeaseValid(state, lease)) return false;
      const original = state.recoveryHistory.find(r => r.decisionId === decisionId);
      if (!original || original.output.action === 'none' || Date.parse(action.timestamp) < Date.parse(original.userAction.timestamp)) return false;
      if (JSON.stringify(original.userAction) === JSON.stringify(parsed.data)) return true;
      const allowed = original.userAction.choice === 'viewed' ? action.choice !== 'corrected' :
        original.userAction.choice === 'correction_requested' && action.choice === 'corrected';
      if (!allowed) return false;
      const next = {...original, userAction: parsed.data};
      if (!validRecoveryHistory(next, state, now)) return false;
      state.recoveryHistory = state.recoveryHistory.map(r => r.decisionId === decisionId ? next : r);
      return true;
    });
  }
  clearRecoveryHistory(taskId?: string): Promise<Result<number>> {
    return this.transact(state => {
      const before = state.recoveryHistory.length;
      state.recoveryHistory = taskId ? state.recoveryHistory.filter(r => r.scope.taskId !== taskId) : [];
      state.recoveryHistoryEpoch++;
      return before - state.recoveryHistory.length;
    });
  }
  /** Run before exposing history after unlock; locked task deletion cannot erase encrypted bytes directly. */
  reconcileRecovery(sources: RecoverySource[]): Promise<Result<number>> {
    return this.transact(state => {
      const before = state.recoveryHistory.length;
      state.recoveryHistory = state.recoveryHistory.filter(r => sources.some(s => s.taskId === r.scope.taskId && s.checkpointId === r.provenance.checkpoint?.id));
      if (before !== state.recoveryHistory.length) state.recoveryHistoryEpoch++;
      return before - state.recoveryHistory.length;
    });
  }
  /** Only this gate emits decisions. Candidate provider failures become a no-action rule. */
  async decide(candidate?: unknown, scope?: DecisionTrace['scope']): Promise<Result<DecisionTrace>> {
    return this.transact(async (state, now) => {
      const proposed = candidate === undefined ? await createRuleCandidate(state, now, scope) : candidate;
      let trace = await enforceDecisionGate(proposed, state, now);
      if ([...state.decisions, ...state.recoveryHistory].some(existing => existing.decisionId === trace.decisionId)) trace = await safeFallback(state, now, ['malformed_trace']);
      if (state.preferences.collectionEnabled && state.preferences.personalizationEnabled) {
        state.decisions = [...state.decisions, trace].slice(-50);
      }
      return trace;
    });
  }
  decideForTask(scope: NonNullable<DecisionTrace['scope']>) {
    const parsed = decisionTraceSchema.shape.scope.parse(scope);
    return this.decide(undefined, parsed);
  }
  async overrideDecision(decisionId: string, correction: NonNullable<DecisionTrace['userOverride']>): Promise<Result<DecisionTrace | null>> {
    const parsed = decisionTraceSchema.shape.userOverride.safeParse(correction);
    if (!parsed.success || !parsed.data) return {ok: false, code: 'invalid_input'};
    return this.transact(async (state, now) => {
      const index = state.decisions.findIndex(trace => trace.decisionId === decisionId);
      if (index < 0) return null;
      const original = state.decisions[index];
      if (Date.parse(parsed.data!.timestamp) > now || Date.parse(parsed.data!.timestamp) < Date.parse(original.timestamp)) return null;
      const trace = await enforceDecisionGate({...original, userOverride: parsed.data}, state, now);
      state.decisions[index] = trace;
      // No task events, reward points or task state are changed by an override.
      return trace;
    });
  }
  async revoke(): Promise<Result<Preferences>> {
    return this.transact(state => {
      state.preferences = {...state.preferences, collectionEnabled: false, personalizationEnabled: false,
        interventionsEnabled: false, recoveryHistoryEnabled: false, trainingEnabled: false, externalTransferEnabled: false};
      state.consentRevision++;
      state.decisions = [];
      state.recoveryHistory = [];
      return structuredClone(state.preferences);
    });
  }
  /** Erases this partition, including preferences. Next access defaults to collection OFF. */
  async deleteAll(): Promise<Result<null>> {
    if (!this.backend) return {ok: false, code: 'unavailable'};
    try {
      return await this.backend.transaction(this.key, () => ({next: null, value: {ok: true as const, value: null}}));
    } catch {return {ok: false, code: 'unavailable'};}
  }
}
function existingInput(event: BehavioralEvent) {
  const {schemaVersion, userId, recordedAt, ...input} = event;
  void schemaVersion; void userId; void recordedAt;
  return input;
}
export function createBrowserBehavioralStore(userId: string) {
  return new BehavioralEventStore(userId, browserStorage());
}
