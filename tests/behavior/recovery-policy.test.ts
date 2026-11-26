import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {itemSchema, type Item} from '../../lib/life';
import {saveRecoveryPoint, sameRecoveryRevision} from '../../lib/task-recovery';
import {createRecoveryCandidate, overrideRecoveryDecision, recoveryPresentation, validateRecoveryDecision, type RecoveryContext} from '../../lib/recovery-policy';
import {decisionTraceSchema, recoveryDecisionTraceSchema} from '../../lib/behavior/decision-schema';
import {transitionTask, taskActionEvents} from '../../lib/behavior/lifecycle';
import {extractBehavioralFeatures} from '../../lib/behavior/features';
import {BehavioralEventStore} from '../../lib/behavior/store';
import {EncryptedVault} from '../../lib/behavior/vault';
import {syntheticStorage} from '../../lib/behavior/storage';
import {preferencesSchema} from '../../lib/behavior/schema';
import {NOW, USER_A, USER_B, uuid, iso} from './fixtures';
import {homeSource, hasCode} from './source';

// Synthetic input only; no real behavioral evidence, model or task data.
const text = {doneSummary: 'SYNTHETIC: wrote the parser', blockingReason: 'SYNTHETIC: need a fixture', nextPhysicalAction: 'SYNTHETIC: open the first test\nand add an empty-input assertion.'};
const task = () => saveRecoveryPoint(itemSchema.parse({id: 'synthetic-recovery-policy', kind: 'todo', title: 'SYNTHETIC task', execution: 'blocked', executionRevision: 2, points: 9, subtasks: [{title: 'SYNTHETIC completed step', done: true}]}), text, uuid(600), iso(-1000));
const context = (item = task()): RecoveryContext => ({task: item, userId: USER_A, accountEpoch: 3, requested: true});
const candidate = (input = context()) => createRecoveryCandidate(input, {decisionId: uuid(601), timestamp: iso()});

test('003.3 valid next action is reproduced verbatim from a reference after automatic validation', () => {
  const input = context(), trace = candidate(input), view = recoveryPresentation(trace, input, NOW)!;
  assert.equal(view.trace.output.action, 'use_saved_next_action');
  assert.equal(view.suggestedAction, text.nextPhysicalAction);
  assert.equal(view.trace.audit.status, 'passed');
  assert.equal(view.trace.reliability.status, 'not_applicable');
  assert.deepEqual(trace, candidate(input));
  assert.ok(!JSON.stringify(trace).includes('SYNTHETIC'));
  assert.ok(!JSON.stringify(trace).includes('Probability'));
  assert.equal(decisionTraceSchema.safeParse(trace).success, false, 'not a trace admitted to the behavioral vault');
});

test('003.3 missing next action gives a generic review step based on actual saved context', () => {
  for (const field of ['doneSummary', 'blockingReason'] as const) {
    const item = task(); item.recoveryCheckpoint = {...item.recoveryCheckpoint!, doneSummary: '', blockingReason: '', nextPhysicalAction: '  ', [field]: text[field]};
    const input = context(item), view = recoveryPresentation(candidate(input), input, NOW)!;
    assert.equal(view.trace.output.action, 'review_checkpoint');
    assert.equal(view.trace.output.textRef, null);
    assert.ok(view.trace.missingFeatures.includes('saved_next_action'));
    assert.ok(!view.suggestedAction!.includes('SYNTHETIC'));
  }
});

test('003.3 stale cycle/revision offers only historical review, never the old next action', () => {
  for (const item of [{...task(), executionRevision: 3}, {...task(), executionCycle: 'new-cycle'}]) {
    const input = context(item), view = recoveryPresentation(candidate(input), input, NOW)!;
    assert.equal(view.trace.featureInputs.checkpointStatus, 'stale');
    assert.equal(view.trace.output.action, 'review_history'); assert.equal(view.trace.output.textRef, null);
    assert.ok(view.trace.explanation.text.includes('历史信息'));
    assert.ok(!view.suggestedAction!.includes(text.nextPhysicalAction));
  }
});

test('003.3 completed, running, missing and empty checkpoints return no recommendation', () => {
  const empty = task(); empty.recoveryCheckpoint = {...empty.recoveryCheckpoint!, doneSummary: ' ', blockingReason: '', nextPhysicalAction: '\n'};
  for (const item of [{...task(), done: true}, {...task(), kind: 'note' as const}, {...task(), execution: 'running' as const}, {...task(), recoveryCheckpoint: null}, empty]) {
    const input = context(item), view = recoveryPresentation(candidate(input), input, NOW)!;
    assert.equal(view.suggestedAction, null); assert.equal(view.trace.output.action, 'none');
    assert.equal(overrideRecoveryDecision(view.trace, input, 'accepted', NOW), null);
  }
  assert.equal(transitionTask({...task(), done: true}, 'resume'), null);
});

test('003.3 edits/deletion invalidate prior suggestions; a fresh request uses the correction', () => {
  const original = task(), input = context(original), old = candidate(input);
  const edited = saveRecoveryPoint(original, {...text, nextPhysicalAction: 'SYNTHETIC corrected action'}, uuid(602), iso(100));
  assert.equal(recoveryPresentation(old, context(edited), NOW + 200), null);
  assert.equal(recoveryPresentation(old, context({...original, recoveryCheckpoint: null}), NOW + 200), null);
  assert.equal(sameRecoveryRevision(original, edited), false);
  const fresh = createRecoveryCandidate(context(edited), {decisionId: uuid(603), timestamp: iso(200)});
  assert.equal(recoveryPresentation(fresh, context(edited), NOW + 200)?.suggestedAction, 'SYNTHETIC corrected action');
  assert.equal(original.recoveryCheckpoint?.nextPhysicalAction, text.nextPhysicalAction);
});

test('003.3 dismiss/accept/correction update only transient feedback; no failure or reward mutation', async () => {
  const input = context(), before = structuredClone(input.task), trace = candidate(input);
  for (const choice of ['dismissed', 'correction_requested', 'accepted'] as const) {
    const updated = overrideRecoveryDecision(trace, input, choice, NOW)!;
    assert.equal(updated.userOverride?.choice, choice);
    assert.deepEqual(updated.output, trace.output); assert.deepEqual(updated.explanation, trace.explanation);
    assert.deepEqual(input.task, before);
    assert.deepEqual(await taskActionEvents({before, after: input.task, userId: USER_A, actionId: uuid(604), timestamp: iso()}), []);
  }
  const resumed = transitionTask(input.task, 'resume')!;
  assert.equal(resumed.done, false); assert.equal(resumed.points, before.points);
  assert.deepEqual(resumed.subtasks, before.subtasks); assert.deepEqual(resumed.recoveryCheckpoint, before.recoveryCheckpoint);
});

test('003.3 locked vault and disabled behavioral consent do not block explicitly requested note advice', async () => {
  const p = syntheticStorage(), vault = await EncryptedVault.unlock(p.storage, p.locks, USER_A, 'synthetic-only-recovery-policy');
  const store = new BehavioralEventStore(USER_A, vault, () => NOW);
  const disabled = preferencesSchema.parse({}); await store.configure(disabled);
  const before = p.storage.getItem(store.key);
  vault.lock(); assert.equal((await store.read()).ok, false);
  assert.equal(recoveryPresentation(candidate(), context(), NOW)?.trace.output.action, 'use_saved_next_action');
  assert.equal(p.storage.getItem(store.key), before);
  assert.equal(disabled.collectionEnabled, false); assert.equal(disabled.interventionsEnabled, false);
  assert.equal(validateRecoveryDecision(candidate(), {...context(), requested: false}, NOW).trace, null);
});

test('003.3 account switching, ABA epochs and wrong task IDs reject old candidates and feedback', () => {
  const trace = candidate();
  for (const input of [{...context(), userId: USER_B}, {...context(), accountEpoch: 5}, context({...task(), id: 'foreign-task'})]) {
    assert.equal(recoveryPresentation(trace, input, NOW), null);
    assert.equal(overrideRecoveryDecision(trace, input, 'accepted', NOW), null);
  }
});

test('003.3 forged policy, explanation, output, features and probabilities are never presented', () => {
  const original = candidate();
  const invalid: unknown[] = [
    {...original, version: 'trained-recovery-v99'},
    {...original, explanation: {...original.explanation, text: 'Invented retrospective explanation'}},
    {...original, output: {action: 'review_checkpoint', textRef: null}},
    {...original, featureInputs: {...original.featureInputs, hasNextAction: false}},
    {...original, output: {...original.output, startProbability: .9}},
    {...original, provenance: {...original.provenance, rawText: text.doneSummary}},
    {...original, transfer: 'attempted'},
  ];
  for (const forged of invalid) assert.equal(validateRecoveryDecision(forged, context(), NOW).trace, null);
  assert.equal(recoveryDecisionTraceSchema.safeParse({...original, featureInputs: {...original.featureInputs, blockerText: text.blockingReason}}).success, false);
});

test('003.3 future, expired and old task-state recommendations fail closed', () => {
  const trace = candidate();
  assert.equal(validateRecoveryDecision(trace, context(), NOW - 1).trace, null);
  assert.equal(validateRecoveryDecision(trace, context(), NOW + 16 * 60_000).trace, null);
  assert.equal(validateRecoveryDecision(trace, context({...task(), execution: 'running', executionRevision: 3}), NOW).trace, null);
  assert.equal(validateRecoveryDecision({...trace, userOverride: {choice: 'accepted', timestamp: iso(1)}}, context(), NOW).trace, null);
});

test('003.3 local policy has no external transfer or persistence; prose cannot enter events/features/audits', async () => {
  const oldFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => {calls++; throw new Error('Forbidden transfer');};
  try {
    const input = context(), trace = candidate(input), view = recoveryPresentation(trace, input, NOW)!;
    overrideRecoveryDecision(trace, input, 'dismissed', NOW);
    const events = await taskActionEvents({before: input.task, after: transitionTask(input.task, 'resume')!, userId: USER_A, actionId: uuid(605), timestamp: iso()});
    const features = extractBehavioralFeatures(events.map(e => ({...e, schemaVersion: 1 as const, userId: USER_A, recordedAt: iso(), context: e.context ?? {}})), {userId: USER_A, asOf: iso()});
    for (const prose of Object.values(text)) assert.ok(!JSON.stringify({trace: view.trace, events, features}).includes(prose));
    assert.equal(calls, 0);
  } finally {globalThis.fetch = oldFetch;}
  const source = readFileSync('lib/recovery-policy.ts', 'utf8');
  assert.ok(!/\bfetch\s*\(|localStorage|console\.|BehavioralEventStore/.test(source));
  const ui = readFileSync('components/task-recovery.tsx', 'utf8'), page = homeSource();
  assert.ok(ui.includes('recoveryPresentation(decision.trace, context, Date.now())'));
  assert.ok(ui.includes('sameRecoveryRevision(task, decision.task)'));
  assert.ok(hasCode(page, "onResume={expected=>executeTask(expected,'resume')}"));
  assert.ok(hasCode(page, 'sameRecoveryRevision(current,t)'));
});
