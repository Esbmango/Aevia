import {eventInputSchema, eventSchema, preferencesSchema, snapshotSchema, userIdSchema,
  type EventInput, type Snapshot, type Preferences, type BehavioralEvent} from './schema';
import {browserStorage, type AtomicStorage} from './storage';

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
      createdAt: new Date(now).toISOString(), historyTruncated: false, events: []};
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
    if (state.events.length < before) state.historyTruncated = true;
  }
  private async transact<T>(action: (state: Snapshot, now: number) => T): Promise<Result<T>> {
    if (!this.backend) return {ok: false, code: 'unavailable'};
    try {
      return await this.backend.transaction(this.key, raw => {
        const now = this.clock();
        const state = this.decode(raw, now);
        this.prune(state, now);
        const value = action(state, now);
        this.prune(state, now);
        return {value: {ok: true as const, value}, next: JSON.stringify(state)};
      });
    } catch (error) {
      return {ok: false, code: error instanceof InvalidSnapshot ? 'corrupt_or_unsupported' : 'unavailable'};
    }
  }
  read(): Promise<Result<Snapshot>> {
    return this.transact(state => structuredClone(state));
  }
  async configure(preferences: Preferences): Promise<Result<Preferences>> {
    const parsed = preferencesSchema.safeParse(preferences);
    if (!parsed.success) return {ok: false, code: 'invalid_input'};
    return this.transact((state, now) => {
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
  deleteTask(taskId: string): Promise<Result<number>> {
    return this.transact(state => {
      const count = state.events.length;
      state.events = state.events.filter(event => event.taskId !== taskId);
      if (count !== state.events.length) state.historyTruncated = true;
      return count - state.events.length;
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
