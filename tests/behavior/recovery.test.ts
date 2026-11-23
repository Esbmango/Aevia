import test from 'node:test';
import assert from 'node:assert/strict';
import {completeTodo, initialState, itemSchema, stateSchema, type Item} from '../../lib/life';
import {recoveryStatus, sameRecoveryRevision, saveRecoveryPoint} from '../../lib/task-recovery';
import {taskActionEvents, transitionTask} from '../../lib/behavior/lifecycle';
import {BehavioralEventStore, type Result} from '../../lib/behavior/store';
import {EncryptedVault} from '../../lib/behavior/vault';
import {syntheticStorage} from '../../lib/behavior/storage';
import {ENABLED, NOW, USER_A, USER_B, iso, uuid} from './fixtures';

// All content, identities and passphrases below are synthetic test fixtures.
const content = {doneSummary: 'SYNTHETIC: reviewed inputs\nKept the original notes.', blockingReason: '', nextPhysicalAction: 'SYNTHETIC: open the first test.'};
const ready = () => itemSchema.parse({id: 'synthetic-recovery', kind: 'todo', title: 'SYNTHETIC recovery', points: 7, subtasks: [{title: 'SYNTHETIC existing step', done: true}]});
const blocked = () => transitionTask(transitionTask(ready(), 'start')!, 'block')!;
const saved = () => saveRecoveryPoint(blocked(), content, uuid(300), iso());
const receipt = (before: Item, after: Item) => ({before, after, userId: USER_A, actionId: uuid(301), timestamp: iso()});
function value<T>(r: Result<T>): T {if (!r.ok) assert.fail(r.code); return r.value;}

test('003-02: legacy tasks have no fabricated checkpoint; saved text survives state reload exactly', () => {
  assert.equal(ready().recoveryCheckpoint, null);
  const state = initialState(); state.items.push(saved());
  const restored = stateSchema.parse(JSON.parse(JSON.stringify(state))).items.at(-1)!;
  assert.deepEqual(restored, state.items.at(-1));
  assert.equal(recoveryStatus(restored), 'current');
  assert.equal(restored.recoveryCheckpoint?.source, 'user');
  assert.equal(restored.recoveryCheckpoint?.blockingReason, '');
  assert.equal(transitionTask(restored, 'resume')?.execution, 'running');
});

test('003-01/07: recovery and resume work without a vault, tracking or model dependency', () => {
  const task = blocked(), before = structuredClone(task), updated = saveRecoveryPoint(task, content, uuid(300), iso());
  const resumed = transitionTask(updated, 'resume')!;
  assert.equal(resumed.execution, 'running');
  assert.deepEqual(task, before, 'saving must not mutate the authoritative task');
  assert.deepEqual(resumed.subtasks, task.subtasks);
  assert.equal(resumed.points, task.points); assert.equal(resumed.done, false);
});

test('003-03: saving, editing and discarding notes never award points or create action events', async () => {
  const task = blocked(), first = saved();
  const edited = saveRecoveryPoint(first, {...content, nextPhysicalAction: 'SYNTHETIC: corrected next action'}, uuid(302), iso(1));
  const discarded = {...edited, recoveryCheckpoint: null};
  for (const after of [first, edited, discarded]) {
    assert.deepEqual(await taskActionEvents(receipt(task, after)), []);
    assert.equal(after.points, task.points); assert.equal(after.done, task.done);
    assert.equal(after.executionRevision, task.executionRevision);
    assert.deepEqual(after.subtasks, task.subtasks);
  }
  assert.equal(edited.recoveryCheckpoint?.id, first.recoveryCheckpoint?.id);
  assert.equal(recoveryStatus(discarded), 'none');
});

test('003-04: unchanged repeat saves are idempotent; a resumed task cannot resume again', () => {
  const first = saved();
  assert.equal(saveRecoveryPoint(first, content, uuid(303), iso(2)), first);
  const resumed = transitionTask(first, 'resume')!;
  assert.equal(transitionTask(resumed, 'resume'), null);
  assert.equal(resumed.executionRevision, first.executionRevision + 1);
  assert.deepEqual(resumed.recoveryCheckpoint, first.recoveryCheckpoint);
});

test('003-05: completed/reopened tasks and changed IDs, cycles or revisions invalidate checkpoints', () => {
  const task = saved(), state = initialState(); state.items.push(task);
  const completedState = completeTodo(state, task.id, '2026-10-29');
  const complete = completedState.items.at(-1)!;
  const reopened = completeTodo(completedState, task.id, '2026-10-29').items.at(-1)!;
  for (const changed of [complete, reopened, {...task, id: 'another-task'}, {...task, executionCycle: 'another-cycle'}, {...task, executionRevision: 99}]) {
    assert.equal(recoveryStatus(changed), 'stale');
    assert.equal(sameRecoveryRevision(changed, task), false);
  }
  assert.equal(transitionTask(complete, 'resume'), null);
  assert.throws(() => saveRecoveryPoint(complete, content, uuid(300), iso()));
  assert.deepEqual(complete.subtasks, task.subtasks);
});

test('003-05: concurrent checkpoint editing is rejected and recurring tasks never inherit old notes', () => {
  const first = saved(), edited = saveRecoveryPoint(first, {...content, doneSummary: 'SYNTHETIC correction'}, uuid(304), iso(1));
  assert.equal(sameRecoveryRevision(edited, first), false);
  const state = initialState(); state.items.push({...first, repeat: 'daily', date: '2026-10-29'});
  const result = completeTodo(state, first.id, '2026-10-29');
  const next = result.items.find(item => item.id === first.id + '@2026-10-30')!;
  assert.equal(next.recoveryCheckpoint, null); assert.equal(recoveryStatus(next), 'none');
});

test('003-06/04: consented resume events are replay-safe, account scoped and contain no checkpoint text', async () => {
  const p = syntheticStorage();
  const vault = await EncryptedVault.unlock(p.storage, p.locks, USER_A, 'synthetic-recovery-password');
  const store = new BehavioralEventStore(USER_A, vault, () => NOW);
  await store.configure(ENABLED);
  const snapshot = value(await store.read());
  const lease = {userId: USER_A, consentRevision: snapshot.consentRevision, dataEpoch: snapshot.dataEpoch};
  const task = saved(), events = await taskActionEvents(receipt(task, transitionTask(task, 'resume')!));
  assert.deepEqual(events.map(event => event.type), ['task_resumed']);
  assert.ok(!JSON.stringify(events).includes('SYNTHETIC'));
  assert.ok(!JSON.stringify(events).includes('recoveryCheckpoint'));
  assert.equal((await store.recordAction(events, {...lease, userId: USER_B})).ok, false);
  assert.equal(value(await store.recordAction(events, lease))[0].status, 'recorded');
  assert.equal(value(await store.recordAction(events, lease))[0].status, 'duplicate');
  assert.equal(value(await store.read()).events.length, 1);
});

test('003-07/08: consent revocation does not write events or erase ordinary checkpoint metadata', async () => {
  const p = syntheticStorage();
  const vault = await EncryptedVault.unlock(p.storage, p.locks, USER_A, 'synthetic-recovery-password');
  const store = new BehavioralEventStore(USER_A, vault, () => NOW);
  await store.configure(ENABLED);
  const snapshot = value(await store.read());
  const task = saved();
  const events = await taskActionEvents(receipt(task, transitionTask(task, 'resume')!));
  await store.revoke();
  const recorded = value(await store.recordAction(events, {userId: USER_A, consentRevision: snapshot.consentRevision, dataEpoch: snapshot.dataEpoch}));
  assert.equal(recorded[0].status, 'disabled'); assert.equal(value(await store.read()).events.length, 0);
  assert.equal(task.recoveryCheckpoint?.doneSummary, content.doneSummary);
  const state = initialState(); state.items.push(task); state.items = state.items.filter(item => item.id !== task.id);
  assert.ok(!JSON.stringify(stateSchema.parse(state)).includes(content.nextPhysicalAction));
});

test('003-09: malformed or oversized notes are rejected, empty fields are supported, no automatic save on failure', () => {
  const task = blocked();
  assert.throws(() => saveRecoveryPoint(task, {...content, doneSummary: 'x'.repeat(1001)}, uuid(300), iso()));
  assert.throws(() => saveRecoveryPoint(task, content, uuid(300), 'invalid-time'));
  assert.throws(() => saveRecoveryPoint(ready(), content, uuid(300), iso()));
  assert.equal(task.recoveryCheckpoint, null);
  const empty = saveRecoveryPoint(task, {doneSummary: '', blockingReason: '', nextPhysicalAction: ''}, uuid(300), iso());
  assert.equal(empty.recoveryCheckpoint?.nextPhysicalAction, '');
  assert.equal(itemSchema.safeParse({...empty, recoveryCheckpoint: {...empty.recoveryCheckpoint, source: 'llm'}}).success, false);
  assert.equal(itemSchema.safeParse({...empty, recoveryCheckpoint: {...empty.recoveryCheckpoint, rawHistory: 'not permitted'}}).success, false);
});
