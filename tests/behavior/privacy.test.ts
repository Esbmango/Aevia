import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {BehavioralEventStore, type Result} from '../../lib/behavior/store';
import {syntheticStorage} from '../../lib/behavior/storage';
import {snapshotSchema, preferencesSchema, type Snapshot} from '../../lib/behavior/schema';
import {auditCandidate, createRuleCandidate, enforceDecisionGate, auditEvaluationReport, authorizeExternalTransfer,
  authorizeTraining, RELEASE_CAPABILITIES, FALLBACK_VERSION} from '../../lib/behavior/audit';
import {EncryptedVault, vaultKey} from '../../lib/behavior/vault';
import {behavioralIdentityResponse} from '../../lib/behavior/account';
import {USER_A, USER_B, NOW, ENABLED, iso, syntheticInput, syntheticEvent, uuid} from './fixtures';

// All users, events and evaluation reports in this file are synthetic test inputs.
// Some events use live-shaped provenance solely to exercise the production eligibility path.
const CONSENT = {...ENABLED, personalizationEnabled: true, interventionsEnabled: true};
const PASSWORD = 'synthetic-test-passphrase-strong';
function value<T>(result: Result<T>): T {if (!result.ok) assert.fail(result.code); return result.value;}
function state(): Snapshot {
  return snapshotSchema.parse({schemaVersion: 1, userId: USER_A, createdAt: iso(-100_000), preferences: CONSENT,
    historyTruncated: false, events: [
      syntheticEvent(1, 'step_blocked', {source: 'user_action', recordedAt: iso(-100), timestamp: iso(-1000)}),
      syntheticEvent(2, 'step_blocked', {source: 'user_action', recordedAt: iso(-50), timestamp: iso(-500)}),
    ]});
}
async function seededStore() {
  const persistence = syntheticStorage();
  const store = new BehavioralEventStore(USER_A, persistence.backend, () => NOW);
  persistence.storage.setItem(store.key, JSON.stringify(state()));
  return {store, ...persistence};
}

test('all purpose-specific consents default OFF; unsupported training/transfer cannot be enabled', async () => {
  const preferences = preferencesSchema.parse({});
  for (const key of ['collectionEnabled', 'personalizationEnabled', 'interventionsEnabled', 'trainingEnabled', 'externalTransferEnabled'] as const) assert.equal(preferences[key], false);
  const {store} = await seededStore();
  assert.deepEqual(await store.configure({...CONSENT, trainingEnabled: true}), {ok: false, code: 'invalid_input'});
  assert.deepEqual(await store.configure({...CONSENT, externalTransferEnabled: true}), {ok: false, code: 'invalid_input'});
  assert.deepEqual(RELEASE_CAPABILITIES, {personalizedML: false, training: false, externalTransfer: false});
});

test('missing collection, personalization or intervention consent disables the candidate', async () => {
  for (const key of ['collectionEnabled', 'personalizationEnabled', 'interventionsEnabled'] as const) {
    const snapshot = state(); snapshot.preferences[key] = false;
    const candidate = await createRuleCandidate(snapshot, NOW);
    const result = await enforceDecisionGate(candidate, snapshot, NOW);
    assert.equal(result.version, FALLBACK_VERSION);
    assert.equal(result.output.action, 'none');
    assert.deepEqual(result.featureInputs, {});
    assert.equal(result.provenance.eventCount, 0);
    assert.ok(result.audit.codes.includes('consent_missing'));
  }
});

test('actual rule inputs, provenance and mechanism-derived explanation can be reproduced', async () => {
  const snapshot = state();
  const a = await createRuleCandidate(snapshot, NOW), b = await createRuleCandidate(snapshot, NOW);
  assert.deepEqual(a.featureInputs, {blockedCount: 2});
  assert.deepEqual(a.provenance, b.provenance);
  assert.deepEqual(a.output, b.output);
  assert.deepEqual(a.explanation, b.explanation);
  const audited = await enforceDecisionGate(a, snapshot, NOW);
  assert.equal(audited.audit.status, 'passed');
  assert.equal(audited.output.action, 'smaller_step');
  assert.deepEqual(await auditCandidate(audited, snapshot, NOW), []);
});

test('forged feature values, digest, explanation and output each fail independent validation', async () => {
  const snapshot = state(), candidate = await createRuleCandidate(snapshot, NOW);
  for (const [edited, code] of [
    [{...candidate, featureInputs: {blockedCount: 999}}, 'feature_mismatch'],
    [{...candidate, provenance: {...candidate.provenance, digest: '0'.repeat(64)}}, 'provenance_mismatch'],
    [{...candidate, explanation: {...candidate.explanation, text: 'An LLM invented this explanation.'}}, 'explanation_mismatch'],
    [{...candidate, output: {action: 'none'}}, 'output_mismatch'],
  ] as const) {
    const result = await enforceDecisionGate(edited, snapshot, NOW);
    assert.equal(result.audit.status, 'fallback');
    assert.ok(result.audit.codes.includes(code));
    assert.equal(result.output.startProbability, undefined);
  }
});

test('malformed/missing traces never reach presentation as reliable predictions', async () => {
  for (const input of [null, {}, {startProbability: 0.9}, {...await createRuleCandidate(state(), NOW), rawTaskText: 'forbidden'}]) {
    const result = await enforceDecisionGate(input, state(), NOW);
    assert.equal(result.audit.status, 'fallback');
    assert.ok(result.audit.codes.includes('malformed_trace'));
    assert.equal(JSON.stringify(result).includes('forbidden'), false);
  }
});

test('cross-user trace injection is rejected and rejected user data is not copied to fallback', async () => {
  const candidate = {...await createRuleCandidate(state(), NOW), userId: USER_B};
  const result = await enforceDecisionGate(candidate, state(), NOW);
  assert.ok(result.audit.codes.includes('cross_account'));
  assert.equal(result.userId, USER_A);
  assert.equal(JSON.stringify(result).includes(USER_B), false);
});

test('future events, late ingestion and synthetic fixtures never enter rule features', async () => {
  const snapshot = state(); snapshot.events.push(
    syntheticEvent(3, 'step_blocked', {source: 'user_action', timestamp: iso(1), recordedAt: iso(1)}),
    syntheticEvent(4, 'step_blocked', {source: 'user_action', timestamp: iso(-1), recordedAt: iso(1)}),
    syntheticEvent(5, 'step_blocked'),
  );
  const candidate = await createRuleCandidate(snapshot, NOW);
  assert.deepEqual(candidate.featureInputs, {blockedCount: 2});
  assert.equal(candidate.provenance.eventCount, 2);
  const future = {...candidate, provenance: {...candidate.provenance, windowEnd: iso(1)}};
  assert.ok((await auditCandidate(future, snapshot, NOW)).includes('temporal_leakage'));
});

test('unknown or obsolete versions and all learned predictions remain disabled', async () => {
  const snapshot = state(), candidate = await createRuleCandidate(snapshot, NOW);
  assert.ok((await auditCandidate({...candidate, version: 'blocked-step-v0'}, snapshot, NOW)).includes('outdated_model'));
  assert.ok((await auditCandidate({...candidate, version: 'invented-model'}, snapshot, NOW)).includes('unknown_model'));
  const learned = {...candidate, type: 'task_prediction', mechanism: 'model', version: 'synthetic-logistic-v1',
    output: {startProbability: 0.95}, reliability: {status: 'unsupported', calibration: 'unvalidated'}};
  const result = await enforceDecisionGate(learned, snapshot, NOW);
  assert.ok(result.audit.codes.includes('personalized_ml_disabled'));
  assert.ok(result.audit.codes.includes('insufficient_evidence'));
  assert.equal(result.output.startProbability, undefined);
  assert.equal(authorizeTraining({...snapshot, preferences: {...CONSENT, trainingEnabled: true}}).allowed, false);
});

test('unexpected external transfer evidence disables output; no transport is invoked', async () => {
  const previous = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {calls++; throw new Error('Network must not be used');};
  try {
    const candidate = {...await createRuleCandidate(state(), NOW), transfer: 'attempted'};
    const result = await enforceDecisionGate(candidate, state(), NOW);
    assert.ok(result.audit.codes.includes('external_transfer'));
    assert.equal(authorizeExternalTransfer().allowed, false);
    assert.equal(calls, 0);
  } finally {globalThis.fetch = previous;}
});

test('revoke invalidates stored decisions and queued collection without affecting raw task management', async () => {
  const {store} = await seededStore();
  value(await store.decide());
  assert.equal(value(await store.read()).decisions.length, 1);
  await Promise.all([store.revoke(), store.record(syntheticInput(3))]);
  const snapshot = value(await store.read());
  assert.equal(snapshot.events.length, 2);
  assert.equal(snapshot.decisions.length, 0);
  assert.equal(snapshot.preferences.personalizationEnabled, false);
  assert.equal(value(await store.decide()).output.action, 'none');
  assert.equal(value(await store.read()).decisions.length, 0);
});

test('task deletion invalidates every derived trace; an old decision fails generation validation', async () => {
  const {store} = await seededStore();
  const trace = value(await store.decide());
  value(await store.deleteTask('task-1'));
  const snapshot = value(await store.read());
  assert.equal(snapshot.events.length, 0);
  assert.equal(snapshot.decisions.length, 0);
  assert.ok((await auditCandidate(trace, snapshot, NOW)).includes('stale_generation'));
});

test('retention prunes event-dependent traces and decisions older than seven days', async () => {
  const {store, backend} = await seededStore();
  value(await store.decide());
  const later = new BehavioralEventStore(USER_A, backend, () => NOW + 8 * 86_400_000);
  assert.equal(value(await later.read()).decisions.length, 0);
  value(await store.configure({...CONSENT, retentionDays: 1}));
  const expired = new BehavioralEventStore(USER_A, backend, () => NOW + 2 * 86_400_000);
  const snapshot = value(await expired.read());
  assert.equal(snapshot.events.length, 0);
  assert.equal(snapshot.decisions.length, 0);
  assert.equal(snapshot.historyTruncated, true);
});

test('override remains traceable without modifying events, recommendation inputs or reward state', async () => {
  const {store} = await seededStore();
  const before = value(await store.read());
  const original = value(await store.decide());
  const override = value(await store.overrideDecision(original.decisionId, {action: 'none', correction: 'wrong_context', timestamp: iso()}));
  assert.equal(override?.userOverride?.action, 'none');
  assert.deepEqual(override?.featureInputs, original.featureInputs);
  assert.deepEqual(override?.output, original.output);
  assert.deepEqual(value(await store.read()).events, before.events);
  assert.equal('points' in value(await store.read()), false);
});

test('persisted traces are audited again on inspection; duplicate decision IDs cannot corrupt store', async () => {
  const {store, storage} = await seededStore();
  const trace = value(await store.decide());
  value(await store.decide(trace));
  assert.equal(value(await store.read()).decisions.length, 2);
  const snapshot = value(await store.read());
  snapshot.decisions[0].explanation.text = 'Forged retrospective explanation';
  storage.setItem(store.key, JSON.stringify(snapshot));
  const inspected = value(await store.read());
  assert.equal(inspected.decisions[0].audit.status, 'fallback');
  assert.equal(JSON.stringify(inspected).includes('Forged retrospective explanation'), false);
});

function evaluation() {
  return {version: 1, modelVersion: 'synthetic-fixture-v1', featureSchemaVersion: 'decision-features-v1',
    dataset: 'authorized_real', temporalSplit: true, coverageVerified: true, evaluatedAt: iso(-86_400_000), validUntil: iso(86_400_000),
    samples: 200, positives: 100, current: {logLoss: 0.5, brier: 0.15, calibrationError: 0.04},
    baseline: {logLoss: 0.7, brier: 0.25, calibrationError: 0.1}, previous: {logLoss: 0.5, brier: 0.15, calibrationError: 0.04}};
}
test('evaluation preflight catches regression, calibration drift, insufficient coverage and stale reports', () => {
  // Metadata is deliberately fabricated to exercise validation, never used to authorize a real model.
  const report = evaluation();
  assert.deepEqual(auditEvaluationReport(report, NOW), []);
  assert.ok(auditEvaluationReport({...report, current: {...report.current, brier: 0.3}}, NOW).includes('evaluation_regression'));
  assert.ok(auditEvaluationReport({...report, current: {...report.current, calibrationError: 0.2}}, NOW).includes('calibration_regression'));
  assert.ok(auditEvaluationReport({...report, coverageVerified: false}, NOW).includes('insufficient_evidence'));
  assert.ok(auditEvaluationReport({...report, samples: 4}, NOW).includes('insufficient_evidence'));
  assert.ok(auditEvaluationReport({...report, dataset: 'synthetic'}, NOW).includes('insufficient_evidence'));
  assert.ok(auditEvaluationReport({...report, validUntil: iso(-1)}, NOW).includes('outdated_model'));
  assert.equal(RELEASE_CAPABILITIES.personalizedML, false); // Passing metadata is NOT model admission.
});

test('encrypted vault round-trip/reopening contains no plaintext history, feature or passphrase', async () => {
  const {storage, locks} = syntheticStorage();
  const vault = await EncryptedVault.unlock(storage, locks, USER_A, PASSWORD);
  const store = new BehavioralEventStore(USER_A, vault, () => NOW);
  value(await store.configure(CONSENT));
  value(await store.record(syntheticInput(1)));
  value(await store.decide());
  const raw = storage.getItem(store.key)!;
  for (const secret of [PASSWORD, 'task_created', 'blockedCount', 'collectionEnabled', uuid(1)]) assert.equal(raw.includes(secret), false);
  vault.lock();
  assert.deepEqual(await store.read(), {ok: false, code: 'unavailable'});
  const reopened = await EncryptedVault.unlock(storage, locks, USER_A, PASSWORD);
  const restored = value(await new BehavioralEventStore(USER_A, reopened, () => NOW).read());
  assert.equal(restored.events.length, 1);
  assert.equal(restored.decisions.length, 1);
});

test('wrong passphrase, tampered ciphertext, and cross-account ciphertext swaps fail without overwrite', async () => {
  const {storage, locks} = syntheticStorage();
  const vault = await EncryptedVault.unlock(storage, locks, USER_A, PASSWORD);
  const store = new BehavioralEventStore(USER_A, vault, () => NOW);
  value(await store.configure(CONSENT));
  const raw = storage.getItem(store.key)!;
  await assert.rejects(EncryptedVault.unlock(storage, locks, USER_A, 'incorrect-test-passphrase'));
  assert.equal(storage.getItem(store.key), raw);
  storage.setItem(vaultKey(USER_B), raw);
  await assert.rejects(EncryptedVault.unlock(storage, locks, USER_B, PASSWORD));
  assert.equal(storage.getItem(vaultKey(USER_B)), raw);
  const damaged = JSON.parse(raw); damaged.ciphertext = (damaged.ciphertext[0] === 'A' ? 'B' : 'A') + damaged.ciphertext.slice(1);
  storage.setItem(store.key, JSON.stringify(damaged));
  await assert.rejects(EncryptedVault.unlock(storage, locks, USER_A, PASSWORD));
  assert.equal(storage.getItem(store.key), JSON.stringify(damaged));
});

test('encryption uses fresh IVs; rekey invalidates old passphrase and preserves records', async () => {
  const {storage, locks} = syntheticStorage();
  const vault = await EncryptedVault.unlock(storage, locks, USER_A, PASSWORD);
  const store = new BehavioralEventStore(USER_A, vault, () => NOW);
  value(await store.configure(CONSENT));
  value(await store.record(syntheticInput(1)));
  const a = JSON.parse(storage.getItem(store.key)!);
  value(await store.read());
  const b = JSON.parse(storage.getItem(store.key)!);
  assert.notEqual(a.iv, b.iv);
  await vault.changePassphrase('different-synthetic-passphrase');
  await assert.rejects(EncryptedVault.unlock(storage, locks, USER_A, PASSWORD));
  const reopened = await EncryptedVault.unlock(storage, locks, USER_A, 'different-synthetic-passphrase');
  assert.equal(value(await new BehavioralEventStore(USER_A, reopened, () => NOW).read()).events.length, 1);
});

test('vault refuses another account key and locks an operation before it can write', async () => {
  const {storage, locks} = syntheticStorage();
  const vault = await EncryptedVault.unlock(storage, locks, USER_A, PASSWORD);
  await assert.rejects(vault.transaction(vaultKey(USER_B), () => ({value: null, next: '{}'})));
  await assert.rejects(vault.transaction(vaultKey(USER_A), async () => {vault.lock(); return {value: null, next: '{}'};}));
  assert.equal(storage.getItem(vaultKey(USER_A)), null);
});

test('full deletion erases encrypted events and audit records and invalidates the unlocked instance', async () => {
  const {storage, locks} = syntheticStorage();
  const vault = await EncryptedVault.unlock(storage, locks, USER_A, PASSWORD);
  const store = new BehavioralEventStore(USER_A, vault, () => NOW);
  value(await store.configure(CONSENT));
  value(await store.decide());
  value(await store.deleteAll());
  assert.equal(storage.getItem(store.key), null);
  assert.deepEqual(await store.read(), {ok: false, code: 'unavailable'});
  const fresh = new BehavioralEventStore(USER_A, await EncryptedVault.unlock(storage, locks, USER_A, PASSWORD), () => NOW);
  assert.equal(value(await fresh.read()).preferences.collectionEnabled, false);
});

test('plaintext legacy data is not silently adopted or overwritten by encrypted-vault unlock', async () => {
  const {storage, locks} = syntheticStorage();
  const raw = JSON.stringify(state()); storage.setItem(vaultKey(USER_A), raw);
  await assert.rejects(EncryptedVault.unlock(storage, locks, USER_A, PASSWORD));
  assert.equal(storage.getItem(vaultKey(USER_A)), raw);
});

test('identity response is authenticated, uncached, pseudonymous and excludes display identity', async () => {
  const unauthorized = await behavioralIdentityResponse(null);
  assert.equal(unauthorized.status, 401);
  const a = await behavioralIdentityResponse('synthetic-subject-a');
  assert.match(a.headers.get('cache-control')!, /no-store/);
  const body = await a.text(); assert.equal(body.includes('synthetic-subject-a'), false);
  const b = await (await behavioralIdentityResponse('synthetic-subject-b')).json() as {userId: string};
  assert.notEqual(JSON.parse(body).userId, b.userId);
  assert.match(JSON.parse(body).userId, /^u_[a-f0-9]{64}$/);
});

test('source boundary guard: no behavioral egress adapters or task/points coupling', () => {
  const root = process.cwd();
  const files = readdirSync(path.join(root, 'lib/behavior')).filter(file => file.endsWith('.ts'));
  for (const file of files) {
    const source = readFileSync(path.join(root, 'lib/behavior', file), 'utf8');
    if (file !== 'browser-session.ts') assert.doesNotMatch(source, /\bfetch\s*\(|\bXMLHttpRequest\b|\bsendBeacon\s*\(|\bWebSocket\b/);
    assert.doesNotMatch(source, /from ['"].*(?:life-os|laurentina|analytics|openai|anthropic|@\/lib\/life)['"]/i);
  }
  const session = readFileSync(path.join(root, 'lib/behavior/browser-session.ts'), 'utf8');
  assert.match(session, /transport\('\/api\/behavior-identity'/);
  assert.match(session, /transport:typeof fetch=\(\.\.\.args\)=>fetch\(\.\.\.args\)/);
  assert.match(session, /credentials: 'same-origin', cache: 'no-store', redirect: 'error'/);
  assert.doesNotMatch(session, /\bbody\s*:/);
  const ui = readFileSync(path.join(root, 'components/behavior-privacy.tsx'), 'utf8');
  assert.doesNotMatch(ui, /LocalStorageBackend|\.record\(/);
  // This static guard is a regression check, not a network sandbox or an XSS defense.
});

test('browser session revalidates account before operations and before returning private data', async () => {
  const {BehavioralSession} = await import('../../lib/behavior/browser-session');
  const {storage, locks} = syntheticStorage();
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
  const oldFetch = globalThis.fetch;
  let account = USER_A, calls = 0;
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {localStorage: storage, isSecureContext: true}});
  Object.defineProperty(navigator, 'locks', {configurable: true, value: {request: (key: string, operation: () => unknown) => locks.run(key, operation)}});
  globalThis.fetch = async (input, init) => {
    assert.equal(input, '/api/behavior-identity'); assert.equal(init?.body, undefined);
    assert.equal(init?.cache, 'no-store'); calls++;
    return Response.json({userId: account});
  };
  try {
    const first = await BehavioralSession.unlock(PASSWORD);
    account = USER_B;
    let touched = false;
    await assert.rejects(first.run(async store => {touched = true; return store.read();}));
    assert.equal(touched, false);
    account = USER_A;
    const second = await BehavioralSession.unlock(PASSWORD);
    await assert.rejects(second.run(async store => {const result = await store.read(); account = USER_B; return result;}));
    account = USER_A;
    await assert.rejects(second.run(store => store.read())); // Account mismatch locks the session permanently.
    assert.ok(calls >= 6);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow); else Reflect.deleteProperty(globalThis, 'window');
    if (oldLocks) Object.defineProperty(navigator, 'locks', oldLocks); else Reflect.deleteProperty(navigator, 'locks');
  }
});
