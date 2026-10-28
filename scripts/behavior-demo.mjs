/** Synthetic-only M1 demonstration. No training, predictions, network or real task writes. */
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {BehavioralEventStore, LocalStorageBackend, syntheticStorage, extractBehavioralFeatures} = require('../work/behavior-build/lib/behavior/index.js');
const {NOW, USER_A, USER_B, ENABLED, iso, syntheticInput, syntheticHistory} = require('../work/behavior-build/tests/behavior/fixtures.js');
function value(result) {
  if (!result.ok) throw new Error(`Demo failed: ${result.code}`);
  return result.value;
}
console.log('SYNTHETIC DEMO — M1 data foundation only; not real user evidence or trained ML.');
const persistence = syntheticStorage();
const store = new BehavioralEventStore(USER_A, persistence.backend, () => NOW);
console.log('Cold start:', value(await store.read()).preferences);
console.log('Before opt-in:', value(await store.record(syntheticInput(1))).status);
value(await store.configure(ENABLED));
for (const event of syntheticHistory(3, 'complete')) value(await store.record(event));
for (const event of [
  syntheticInput(100, 'step_generated', {taskId: 'blocked-task'}),
  syntheticInput(101, 'step_started', {taskId: 'blocked-task'}),
  syntheticInput(102, 'step_blocked', {taskId: 'blocked-task'}),
  syntheticInput(103, 'intervention_shown', {taskId: 'blocked-task'}),
  syntheticInput(104, 'intervention_dismissed', {taskId: 'blocked-task'}),
]) value(await store.record(event));
const reopened = new BehavioralEventStore(USER_A, new LocalStorageBackend(persistence.storage, persistence.locks), () => NOW);
const snapshot = value(await reopened.read());
console.log('Reopened adapter (in-memory persistence simulation):', snapshot.events.length, 'retained events');
console.log('Observed features:', JSON.stringify(extractBehavioralFeatures(snapshot.events, {
  userId: USER_A, asOf: iso(), taskId: 'blocked-task', includeSynthetic: true,
}), null, 2));
console.log('Synthetic excluded by default:', extractBehavioralFeatures(snapshot.events, {userId: USER_A, asOf: iso()}).eventCount);
const other = new BehavioralEventStore(USER_B, persistence.backend, () => NOW);
console.log('Different user:', value(await other.read()).events.length, 'events');
console.log('Deleted blocked-task events:', value(await reopened.deleteTask('blocked-task')));
value(await reopened.deleteAll());
console.log('After erase:', value(await reopened.read()).events.length, 'events; tracking enabled:', value(await reopened.read()).preferences.collectionEnabled);
console.log('No probabilities or policy decisions were produced. M2–M5 are not implemented.');
