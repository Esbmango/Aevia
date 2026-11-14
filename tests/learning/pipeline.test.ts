import test from 'node:test';
import assert from 'node:assert/strict';
import { runSyntheticTraining, delayedPrequential, ShadowModels, assessRealTraining, OnlineLogistic, offPolicyReadiness } from '../../lib/learning/pipeline';
import { syntheticScenario } from '../../lib/prediction/synthetic';
import { buildOutcomeRows } from '../../lib/prediction/data';
import { evaluate } from '../../lib/prediction/metrics';
import { initialState } from '../../lib/life';
import { BehavioralEventStore, syntheticStorage } from '../../lib/behavior';
import { NOW, USER_A, USER_B, ENABLED } from '../behavior/fixtures';
test('ML005 SYNTHETIC executable training updates parameters, calibrates and evaluates held-out predictions', async () => {
    const d = syntheticScenario(), a = await runSyntheticTraining(d);
    assert.ok(a.parameterUpdateL2 > 0);
    assert.ok(a.artifact.report.counts.test >= 20);
    assert.equal(a.artifact.productionEligible, false);
    assert.ok(a.prequential.updates > 0);
    assert.ok(a.prequential.weights.some(w => w !== 0));
    assert.equal(a.status, 'SYNTHETIC TRAINING EXECUTED; REAL TRAINING NOT YET RUN');
    assert.deepEqual(a.artifact, (await runSyntheticTraining(d)).artifact);
});
test('ML005 online update is actual parameter learning and rejects malformed features', () => {
    const m = new OnlineLogistic(), x = Array(10).fill(0);
    assert.equal(m.predict(x), .5);
    m.learn(x, 1);
    assert.ok(m.predict(x) > .5);
    assert.equal(m.updates, 1);
    assert.throws(() => m.predict([NaN]));
});
test('ML005 delayed prequential evaluates each baseline against its own saved prediction', () => {
    const d = syntheticScenario(17, 3), base = Date.parse('2020-01-01T00:00:00Z'), hour = 3600000, day = 24 * hour;
    // Negative task's coverage matures after both later positive tasks. Label order != prediction order.
    const template = structuredClone(d.events[0]);
    d.events = [];
    d.coverage = [];
    for (const [i, start, positive] of [[0, base, false], [1, base + hour, true], [2, base + 2 * day, true]] as const) {
        const taskId = 'synthetic-' + i, cycleId = taskId;
        const add = (type: 'task_created' | 'task_started', at: number) => d.events.push({ ...structuredClone(template), eventId: `40000000-0000-4000-8000-${(i * 2 + (type === 'task_created' ? 0 : 1)).toString().padStart(12, '0')}`, taskId, type, timestamp: new Date(at).toISOString(), recordedAt: new Date(at + 10).toISOString(), observation: { ...template.observation!, cycleId } });
        add('task_created', start);
        if (positive)
            add('task_started', start + 1000);
        else
            d.coverage.push({ userId: d.userId, taskId, cycleId, start: new Date(start).toISOString(), end: new Date(base + 8 * day).toISOString(), recordedAt: new Date(base + 8 * day).toISOString(), scope: 'all_task_actions', evidence: 'synthetic' });
    }
    d.asOf = new Date(base + 10 * day).toISOString();
    const result = delayedPrequential(d, 'start'), expected = evaluate([1, 1, 0], [.5, 2 / 3, .5]);
    assert.equal(result.baseline.logLoss, expected.logLoss);
    assert.equal(result.baseline.brier, expected.brier);
    assert.equal(result.receipts[0].updatesAtPrediction, 0);
    assert.ok(result.receipts.every(r => r.learnedAt >= r.predictedAt));
});
test('ML005 model lifecycle isolates accounts, copies artifacts and invalidates deletion/consent/retention lineage', async () => {
    const dataset = syntheticScenario(), trained = await runSyntheticTraining(dataset), models = new ShadowModels(), id = await models.register(trained.artifact, dataset, NOW);
    const row = buildOutcomeRows(dataset, 'start').find(r => r.label !== null)!;
    const first = await models.shadowPredict(id, dataset, row.features, NOW);
    assert.ok(['shadow_only', 'abstain'].includes(first.status));
    trained.artifact.model.weights.fill(999);
    assert.deepEqual(await models.shadowPredict(id, dataset, row.features, NOW), first);
    const changed = structuredClone(dataset);
    changed.dataEpoch++;
    assert.equal((await models.shadowPredict(id, changed, row.features, NOW)).status, 'abstain');
    const second = await runSyntheticTraining(dataset), id2 = await models.register(second.artifact, dataset, NOW);
    models.erase(dataset.userId);
    assert.equal((await models.shadowPredict(id2, dataset, row.features, NOW)).status, 'abstain');
    const id3 = await models.register(second.artifact, dataset, NOW);
    assert.equal((await models.shadowPredict(id3, dataset, row.features, NOW + 8 * 86400000)).status, 'abstain');
});
test('ML005 actual Vault training consent gate remains closed; real records are not exported/trained', async () => {
    const storage = syntheticStorage(), store = new BehavioralEventStore(USER_A, storage.backend, () => NOW);
    assert.equal((await store.configure({ ...ENABLED, trainingEnabled: true })).ok, false);
    const state = await store.read();
    if (!state.ok)
        throw Error('fixture');
    const report = assessRealTraining(state.value, { userId: USER_A, dataEpoch: state.value.dataEpoch, consentRevision: state.value.consentRevision }, new Date(NOW).toISOString());
    assert.equal(report.eligible, false);
    assert.ok(report.blockers.includes('real_training_release_disabled'));
    assert.ok(report.blockers.includes('separate_training_consent_missing'));
    assert.ok(report.blockers.includes('verified_observation_coverage_missing'));
    assert.ok(!JSON.stringify(report).includes('events":['));
    const wrong = assessRealTraining(state.value, { userId: USER_B, dataEpoch: 0, consentRevision: 0 }, new Date(NOW).toISOString());
    assert.ok(wrong.blockers.includes('identity_or_consent_epoch_mismatch'));
    assert.equal(initialState().modelVersion, 2);
    assert.equal(offPolicyReadiness().enabled, false);
});
test('ML005 foreign account cannot inspect eligibility counts; synthetic shadow rejects account crossover', async () => {
    const storage = syntheticStorage(), store = new BehavioralEventStore(USER_A, storage.backend, () => NOW), state = await store.read();
    if (!state.ok)
        throw Error('fixture');
    const report = assessRealTraining(state.value, { userId: USER_B, dataEpoch: state.value.dataEpoch, consentRevision: state.value.consentRevision }, new Date(NOW).toISOString());
    assert.deepEqual(report.counts, { events: 0, positive: 0, censored: 0 });
    const d = syntheticScenario(), trained = await runSyntheticTraining(d), models = new ShadowModels(), id = await models.register(trained.artifact, d, NOW);
    const row = buildOutcomeRows(d, 'start').find(r => r.label !== null)!;
    const foreign = structuredClone(d);
    foreign.userId = USER_B;
    assert.equal((await models.shadowPredict(id, foreign, row.features, NOW)).status, 'abstain');
    assert.notEqual((await models.shadowPredict(id, d, row.features, NOW)).status, 'missing');
});
