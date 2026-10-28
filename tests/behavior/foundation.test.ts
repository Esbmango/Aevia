import test from 'node:test';
import assert from 'node:assert/strict';
import {BehavioralEventStore, LocalStorageBackend, syntheticStorage, browserStorage, pseudonymousUserId,
  eventInputSchema, eventSchema, preferencesSchema, extractBehavioralFeatures,
  type Result, type EventInput, type AtomicStorage} from '../../lib/behavior';
import {NOW, USER_A, USER_B, ENABLED, iso, uuid, syntheticInput, syntheticEvent, syntheticHistory, allEventInputs} from './fixtures';

function value<T>(result: Result<T>): T {
  if (!result.ok) assert.fail(`Unexpected store error: ${result.code}`);
  return result.value;
}
async function setup() {
  const persistence = syntheticStorage();
  let now = NOW;
  const store = new BehavioralEventStore(USER_A, persistence.backend, () => now);
  value(await store.configure(ENABLED));
  return {store, ...persistence, advance: (ms: number) => {now += ms;}};
}
const query = {userId: USER_A, asOf: iso(), includeSynthetic: true};

test('schema accepts all required and lifecycle event types and stores versioned provenance', async () => {
  const {store} = await setup();
  for (const input of allEventInputs) {
    const receipt = value(await store.record(input));
    assert.equal(receipt.status, 'recorded');
    assert.equal(receipt.event?.schemaVersion, 1);
    assert.equal(receipt.event?.userId, USER_A);
    assert.equal(receipt.event?.recordedAt, iso());
    assert.equal(receipt.event?.source, 'synthetic');
  }
  assert.equal(value(await store.read()).events.length, allEventInputs.length);
});

test('schema rejects missing entity/policy/revision IDs, free text and unproven energy', () => {
  const invalid: unknown[] = [
    {...syntheticInput(1), taskId: undefined},
    {...syntheticInput(1, 'step_started'), stepId: undefined},
    {...syntheticInput(1, 'intervention_shown'), policyVersion: undefined},
    {...syntheticInput(1, 'step_generated'), breakdownRevision: undefined},
    {...syntheticInput(1), title: 'Private task title'},
    {...syntheticInput(1), context: {email: 'not-collected@example.invalid'}},
    {...syntheticInput(1), context: {energy: 'low'}},
    {...syntheticInput(1), context: {energySource: 'voluntary'}},
    {...syntheticInput(1), context: {actualMinutes: 8}},
    {...syntheticInput(1), context: {estimatedMinutes: -1}},
    {...syntheticInput(1), context: {localHour: 24}},
  ];
  for (const input of invalid) assert.equal(eventInputSchema.safeParse(input).success, false);
  assert.equal(eventInputSchema.safeParse(syntheticInput(1, 'task_started', {context: {energy: 'low', energySource: 'voluntary'}})).success, true);
  assert.equal(eventSchema.safeParse(syntheticEvent(1, 'task_completed', {context: {actualMinutes: 12}})).success, true);
});

test('new users default to no collection or interventions and have no fabricated features', async () => {
  const store = new BehavioralEventStore(USER_A, syntheticStorage().backend, () => NOW);
  const snapshot = value(await store.read());
  assert.equal(snapshot.preferences.collectionEnabled, false);
  assert.equal(snapshot.preferences.interventionsEnabled, false);
  assert.equal(value(await store.record(syntheticInput(1))).status, 'disabled');
  const features = extractBehavioralFeatures(value(await store.read()).events, query);
  assert.equal(features.evidence, 'no_history');
  assert.equal(features.eventCount, 0);
  assert.equal(features.history.startedTasks, 0);
  assert.equal('startProbability' in features, false);
});

test('small history: unfinished tasks are observations, never failed outcome labels', async () => {
  const {store} = await setup();
  await store.record(syntheticInput(1));
  await store.record(syntheticInput(2, 'task_started'));
  const features = extractBehavioralFeatures(value(await store.read()).events, query);
  assert.equal(features.eventCount, 2);
  assert.equal(features.history.startedWithoutObservedCompletion, 1);
  assert.equal(features.history.explicitAbandonments, 0);
  assert.equal('failureRate' in features, false);
});

test('repeated explicit abandonments and high completion histories remain distinct', async () => {
  for (const outcome of ['complete', 'abandon'] as const) {
    const {store} = await setup();
    for (const input of syntheticHistory(12, outcome)) value(await store.record(input));
    const history = extractBehavioralFeatures(value(await store.read()).events, query).history;
    assert.equal(history.startedTasks, 12);
    assert.equal(history.completedAfterObservedStart, outcome === 'complete' ? 12 : 0);
    assert.equal(history.explicitAbandonments, outcome === 'abandon' ? 12 : 0);
  }
});

test('intervention acceptance/dismissal are separate from task success', async () => {
  const {store} = await setup();
  for (let n = 1; n <= 6; n++) {
    const interventionId = uuid(100 + n);
    await store.record(syntheticInput(n * 2, 'intervention_shown', {interventionId}));
    await store.record(syntheticInput(n * 2 + 1, n === 1 ? 'intervention_accepted' : 'intervention_dismissed', {interventionId}));
  }
  const features = extractBehavioralFeatures(value(await store.read()).events, query);
  assert.deepEqual(features.interventions, {shown: 6, accepted: 1, dismissed: 5});
  assert.equal(features.history.completedAfterObservedStart, 0);
});

test('opt-out stops new collection; deleting data separately resets consent', async () => {
  const {store} = await setup();
  await store.record(syntheticInput(1));
  await store.configure({...ENABLED, collectionEnabled: false, interventionsEnabled: false});
  assert.equal(value(await store.record(syntheticInput(2))).status, 'disabled');
  assert.equal(value(await store.read()).events.length, 1);
  await store.deleteAll();
  const snapshot = value(await store.read());
  assert.equal(snapshot.events.length, 0);
  assert.equal(snapshot.preferences.collectionEnabled, false);
});

test('collection and intervention preferences are independent', async () => {
  const {store} = await setup();
  assert.equal(value(await store.read()).preferences.interventionsEnabled, false);
  await store.configure({...ENABLED, collectionEnabled: false, interventionsEnabled: true});
  assert.equal(value(await store.record(syntheticInput(1))).status, 'disabled');
  assert.equal(value(await store.read()).preferences.interventionsEnabled, true);
});

test('blocked/resumed steps and replacement revisions preserve original goal and trace', async () => {
  const {store} = await setup();
  const trace: EventInput[] = [syntheticInput(1, 'step_generated'), syntheticInput(2, 'step_started'),
    syntheticInput(3, 'step_blocked'), syntheticInput(4, 'step_resumed'), syntheticInput(5, 'step_blocked'),
    syntheticInput(6, 'task_breakdown_modified', {breakdownRevision: 'revision-2', parentStepId: 'step-1'}),
    syntheticInput(7, 'step_generated', {stepId: 'step-2', parentStepId: 'step-1', breakdownRevision: 'revision-2', context: {granularity: 'micro'}})];
  for (const input of trace) value(await store.record(input));
  const snapshot = value(await store.read());
  assert.equal(snapshot.events.length, 7);
  assert.equal(snapshot.events.every(event => event.taskId === 'task-1'), true);
  assert.equal(snapshot.events.at(-1)?.parentStepId, 'step-1');
  assert.equal(snapshot.events[0].breakdownRevision, 'revision-1');
  assert.equal(extractBehavioralFeatures(snapshot.events, {...query, taskId: 'task-1'}).interruptionCount, 2);
  // This tests trace storage only. Candidate generation and resizing decisions are M4.
});

test('reopening a store and adapter restores the same events and preferences', async () => {
  const {store, storage, locks} = await setup();
  await store.record(syntheticInput(1, 'step_started'));
  const reopened = new BehavioralEventStore(USER_A, new LocalStorageBackend(storage, locks), () => NOW);
  assert.deepEqual(value(await reopened.read()), value(await store.read()));
  const detached = value(await reopened.read());
  detached.events.length = 0;
  assert.equal(value(await reopened.read()).events.length, 1);
});

test('user partitions isolate reads, features and deletion', async () => {
  const {store, backend} = await setup();
  const other = new BehavioralEventStore(USER_B, backend, () => NOW);
  await other.configure(ENABLED);
  await store.record(syntheticInput(1));
  await other.record(syntheticInput(1));
  const mixed = [...value(await store.read()).events, ...value(await other.read()).events];
  assert.equal(extractBehavioralFeatures(mixed, query).eventCount, 1);
  await store.deleteAll();
  assert.equal(value(await other.read()).events.length, 1);
  assert.equal(value(await store.read()).events.length, 0);
});

test('pseudonymous identity is deterministic and changes across accounts/installations', async () => {
  const salt = 'synthetic-installation-salt-not-a-secret';
  const a = await pseudonymousUserId('synthetic-auth-subject-a', salt);
  assert.equal(a, await pseudonymousUserId('synthetic-auth-subject-a', salt));
  assert.notEqual(a, await pseudonymousUserId('synthetic-auth-subject-b', salt));
  assert.notEqual(a, await pseudonymousUserId('synthetic-auth-subject-a', salt + '-another'));
  assert.match(a, /^u_[a-f0-9]{64}$/);
  await assert.rejects(pseudonymousUserId('', salt));
});

test('idempotent retries preserve one record; conflicting reuse is rejected', async () => {
  const {store} = await setup();
  const input = syntheticInput(1);
  assert.equal(value(await store.record(input)).status, 'recorded');
  assert.equal(value(await store.record(input)).status, 'duplicate');
  assert.deepEqual(await store.record({...input, taskId: 'other-task'}), {ok: false, code: 'conflict'});
  assert.equal(value(await store.read()).events.length, 1);
});

test('shared exclusive lock prevents lost writes between store instances', async () => {
  const {store, storage, locks} = await setup();
  const second = new BehavioralEventStore(USER_A, new LocalStorageBackend(storage, locks), () => NOW);
  const results = await Promise.all(Array.from({length: 100}, (_, i) => (i % 2 ? store : second).record(syntheticInput(i + 1))));
  assert.equal(results.every(result => result.ok), true);
  assert.equal(value(await store.read()).events.length, 100);
  await Promise.all([store.deleteAll(), second.record(syntheticInput(101))]);
  assert.equal(value(await second.read()).events.length, 0);
  assert.equal(value(await second.read()).preferences.collectionEnabled, false);
});

test('retention is enforced at read/write and exact cutoff is inclusive', async () => {
  const {store, advance} = await setup();
  const day = 86_400_000;
  await store.configure({...ENABLED, retentionDays: 1});
  assert.equal(value(await store.record(syntheticInput(1, 'task_created', {timestamp: iso(-day)}))).status, 'recorded');
  assert.equal(value(await store.record(syntheticInput(2, 'task_created', {timestamp: iso(-day - 1)}))).status, 'expired');
  advance(1);
  const snapshot = value(await store.read());
  assert.equal(snapshot.events.length, 0);
  assert.equal(snapshot.historyTruncated, true);
});

test('reducing retention and capacity prunes immediately; late overflow is explicit', async () => {
  const {store} = await setup();
  await store.record(syntheticInput(100, 'task_created', {timestamp: iso(-2 * 86_400_000)}));
  await store.configure({...ENABLED, retentionDays: 1, maxEvents: 10});
  assert.equal(value(await store.read()).events.length, 0);
  for (let n = 1; n <= 12; n++) await store.record(syntheticInput(n, 'task_created', {timestamp: iso(-1000 + n)}));
  const snapshot = value(await store.read());
  assert.equal(snapshot.events.length, 10);
  assert.equal(snapshot.events[0].eventId, uuid(3));
  assert.equal(snapshot.historyTruncated, true);
  assert.equal(value(await store.record(syntheticInput(500, 'task_created', {timestamp: iso(-5000)}))).status, 'outside_retained_window');
  assert.equal(preferencesSchema.safeParse({...ENABLED, retentionDays: 0}).success, false);
  assert.equal(preferencesSchema.safeParse({...ENABLED, maxEvents: 5001}).success, false);
});

test('task deletion includes attached step/intervention events and leaves other tasks', async () => {
  const {store} = await setup();
  for (const input of allEventInputs) await store.record(input);
  await store.record(syntheticInput(100, 'task_created', {taskId: 'keep-this-task'}));
  assert.equal(value(await store.deleteTask('task-1')), allEventInputs.length);
  assert.deepEqual(value(await store.read()).events.map(event => event.taskId), ['keep-this-task']);
});

test('corruption and future schemas are never silently overwritten; explicit erase recovers', async () => {
  const {store, storage} = await setup();
  const original = value(await store.read());
  const invalid = ['{invalid-json', JSON.stringify({...original, schemaVersion: 2}),
    JSON.stringify({...original, userId: USER_B}), JSON.stringify({...original, events: [syntheticEvent(1, 'task_created', {userId: USER_B})]})];
  for (const raw of invalid) {
    storage.setItem(store.key, raw);
    assert.deepEqual(await store.read(), {ok: false, code: 'corrupt_or_unsupported'});
    assert.deepEqual(await store.configure(ENABLED), {ok: false, code: 'corrupt_or_unsupported'});
    assert.equal(storage.getItem(store.key), raw);
  }
  value(await store.deleteAll());
  assert.equal(value(await store.read()).preferences.collectionEnabled, false);
});

test('storage absence/quota failures degrade gracefully without a memory or network fallback', async () => {
  assert.equal(browserStorage(), null); // Server-side execution.
  const missing = new BehavioralEventStore(USER_A, null);
  assert.deepEqual(await missing.read(), {ok: false, code: 'unavailable'});
  const failed: AtomicStorage = {transaction: async () => {throw new Error('quota or permission denied');}};
  const store = new BehavioralEventStore(USER_A, failed);
  assert.deepEqual(await store.record(syntheticInput(1)), {ok: false, code: 'unavailable'});
  assert.deepEqual(await store.deleteAll(), {ok: false, code: 'unavailable'});
});

test('oversized snapshots fail atomically without destroying the previous value', async () => {
  const {storage, locks} = syntheticStorage();
  const backend = new LocalStorageBackend(storage, locks);
  storage.setItem('test-key', 'previous');
  await assert.rejects(backend.transaction('test-key', () => ({next: 'x'.repeat(2_000_001), value: null})));
  assert.equal(storage.getItem('test-key'), 'previous');
});

test('features filter future occurrences AND later ingestion to prevent retrospective leakage', () => {
  const events = [
    syntheticEvent(1, 'task_started', {timestamp: iso(-1000), recordedAt: iso(-500)}),
    syntheticEvent(2, 'task_completed', {timestamp: iso(1000), recordedAt: iso(1000)}),
    syntheticEvent(3, 'task_abandoned', {timestamp: iso(-100), recordedAt: iso(1000)}),
  ];
  const features = extractBehavioralFeatures(events, query);
  assert.equal(features.eventCount, 1);
  assert.equal(features.history.completedAfterObservedStart, 0);
  assert.equal(features.history.explicitAbandonments, 0);
  assert.equal(features.history.startedWithoutObservedCompletion, 1);
});

test('same-time completion/start and mixed timestamp precision are ordered numerically', () => {
  const events = [syntheticEvent(1, 'task_completed', {timestamp: '2026-10-28T11:59:59Z'}),
    syntheticEvent(2, 'task_started', {timestamp: '2026-10-28T11:59:59.000Z'})];
  assert.equal(extractBehavioralFeatures(events, query).history.completedAfterObservedStart, 1);
});

test('target actual duration is excluded from prospective context and historical duration inputs', () => {
  const event = syntheticEvent(1, 'task_completed', {context: {actualMinutes: 25, complexity: 'high'}});
  const features = extractBehavioralFeatures([event], {...query, taskId: 'task-1'});
  assert.deepEqual(features.taskContext, {complexity: 'high'});
  assert.deepEqual(features.durationObservations, []);
  assert.equal(features.history.completedAfterObservedStart, 0); // No observed start.
});

test('synthetic history is excluded by default and never confused with live evidence', () => {
  const events = [syntheticEvent(1), syntheticEvent(2)];
  const features = extractBehavioralFeatures(events, {userId: USER_A, asOf: iso()});
  assert.equal(features.eventCount, 0);
  assert.equal(extractBehavioralFeatures(events, query).synthetic, true);
  assert.equal(extractBehavioralFeatures([...events, ...events], query).eventCount, 2);
});

test('invalid future ingestion is rejected and no event is written', async () => {
  const {store} = await setup();
  assert.deepEqual(await store.record(syntheticInput(1, 'task_created', {timestamp: iso(1)})), {ok: false, code: 'invalid_input'});
  assert.equal(value(await store.read()).events.length, 0);
});
