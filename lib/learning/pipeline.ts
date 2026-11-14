import { snapshotSchema, type Snapshot } from '../behavior/schema';
import { RELEASE_CAPABILITIES, digest } from '../behavior/audit';
import { datasetSchema, localDataset, buildOutcomeRows, FEATURE_NAMES, type Dataset, type OutcomeRow, type Target } from '../prediction/data';
import { trainSynthetic, probability, validateOfflineLineage, type OfflineArtifact } from '../prediction/offline';
import { evaluate } from '../prediction/metrics';
export const LEARNING_VERSION = 'ml005-shadow-v1';
export interface TrainingLease {
    userId: string;
    consentRevision: number;
    dataEpoch: number;
}
/** Diagnostics only: does NOT authorize export, open a Vault, collect new events or enable training. */
export function assessRealTraining(raw: Snapshot, lease: TrainingLease, asOf: string) {
    const snapshot = snapshotSchema.parse(raw), blockers: string[] = [];
    if (snapshot.userId !== lease.userId || snapshot.consentRevision !== lease.consentRevision || snapshot.dataEpoch !== lease.dataEpoch)
        return {
            status: 'REAL TRAINING NOT YET RUN' as const, eligible: false as const, blockers: ['identity_or_consent_epoch_mismatch'], coverage: 'point_actions_only' as const,
            counts: { events: 0, positive: 0, censored: 0 }, required: 'Revalidate the current account and consent epoch before inspecting eligibility'
        };
    if (!snapshot.preferences.collectionEnabled)
        blockers.push('collection_consent_missing');
    if (!snapshot.preferences.trainingEnabled)
        blockers.push('separate_training_consent_missing');
    if (!RELEASE_CAPABILITIES.training)
        blockers.push('real_training_release_disabled');
    // The current persisted schema proves explicit actions only, never uninterrupted negative coverage.
    const dataset = localDataset(snapshot, asOf), rows = buildOutcomeRows(dataset, 'start');
    if (!dataset.coverage.length)
        blockers.push('verified_observation_coverage_missing');
    if (rows.filter(r => r.label === 0).length < 5 || rows.filter(r => r.label === 1).length < 5)
        blockers.push('representative_mature_classes_missing');
    return { status: 'REAL TRAINING NOT YET RUN' as const, eligible: false as const, blockers,
        coverage: 'point_actions_only' as const, counts: { events: dataset.events.length, positive: rows.filter(r => r.label === 1).length, censored: rows.filter(r => r.label === null).length },
        // No dataset/events/prose returned by this eligibility report.
        required: 'Reviewed coverage source + separately authorized training capability; do not relabel current silence as failure' };
}
/** Fixed a-priori scaling: no future feature statistics from the replay/holdout. */
const SCALE = [Math.log1p(10080), 1, 1, 1, 1, 2, 1, Math.log1p(5000), Math.log1p(5000), Math.log1p(5000)];
export class OnlineLogistic {
    readonly weights = Array(FEATURE_NAMES.length).fill(0) as number[];
    intercept = 0;
    updates = 0;
    private checked(features: number[]) { if (features.length !== SCALE.length || features.some(x => !Number.isFinite(x)))
        throw Error('invalid_features'); return features.map((x, i) => Math.max(-8, Math.min(8, x / SCALE[i]))); }
    predict(features: number[]) { const x = this.checked(features), score = this.intercept + x.reduce((s, v, i) => s + v * this.weights[i], 0); return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, score)))); }
    learn(features: number[], label: 0 | 1) {
        if (label !== 0 && label !== 1)
            throw Error('invalid_label');
        const x = this.checked(features), error = this.predict(features) - label;
        for (let i = 0; i < x.length; i++)
            this.weights[i] -= .08 * (error * x[i] + .02 * this.weights[i]);
        this.intercept -= .08 * error;
        this.updates++;
    }
}
/** Predict now, evaluate/update only at labelReadyAt. Missing/censored labels never become zero. */
export function delayedPrequential(input: Dataset, target: Target) {
    const dataset = datasetSchema.parse(input);
    if (dataset.kind !== 'synthetic')
        throw Error('real_replay_release_disabled');
    const all = buildOutcomeRows(dataset, target), rows = all.filter(r => r.label !== null && !dataset.events.some(e => e.taskId === r.taskId && e.observation?.cycleId === r.cycleId && e.type === 'task_abandoned' && Date.parse(e.timestamp) >= r.asOf && Date.parse(e.timestamp) <= r.windowEnd));
    const events = rows.flatMap(row => [{ at: row.asOf, kind: 'predict' as const, row }, { at: row.labelReadyAt, kind: 'label' as const, row }]).sort((a, b) => a.at - b.at || (a.kind === 'label' ? -1 : 1));
    const model = new OnlineLogistic(), pending = new Map<string, {
        p: number;
        baseline: number;
        updatesAtPrediction: number;
        row: OutcomeRow;
    }>(), labels: number[] = [], predictions: number[] = [], baselinePredictions: number[] = [];
    const receipts: Array<{
        anchorId: string;
        predictedAt: number;
        learnedAt: number;
        updatesAtPrediction: number;
    }> = [];
    let positives = 0, seen = 0;
    for (const e of events) {
        if (e.kind === 'predict') {
            if (pending.has(e.row.anchorId))
                throw Error('duplicate_anchor');
            pending.set(e.row.anchorId, { p: model.predict(e.row.features), baseline: (positives + 1) / (seen + 2), updatesAtPrediction: model.updates, row: structuredClone(e.row) });
        }
        else {
            const item = pending.get(e.row.anchorId);
            if (!item || e.at < item.row.windowEnd || e.at < item.row.asOf)
                throw Error('label_before_prediction');
            labels.push(item.row.label!);
            predictions.push(item.p);
            baselinePredictions.push(item.baseline);
            model.learn(item.row.features, item.row.label as 0 | 1);
            positives += item.row.label!;
            seen++;
            receipts.push({ anchorId: e.row.anchorId, predictedAt: item.row.asOf, learnedAt: e.at, updatesAtPrediction: item.updatesAtPrediction });
            pending.delete(e.row.anchorId);
        }
    }
    if (!labels.length)
        throw Error('insufficient_mature_labels');
    return { version: LEARNING_VERSION, kind: 'SYNTHETIC_PREQUENTIAL_ENGINEERING_CHECK', productionEligible: false, updates: model.updates, weights: [...model.weights], intercept: model.intercept, metrics: evaluate(labels, predictions), baseline: evaluate(labels, baselinePredictions), receipts,
        excluded: all.length - rows.length, interpretation: 'Predict-before-learn with delayed labels; not causal intervention effects or real personal evidence' };
}
export async function runSyntheticTraining(dataset: Dataset, target: Target = 'start') {
    const parsed = datasetSchema.parse(dataset);
    if (parsed.kind !== 'synthetic')
        throw Error('real_training_release_disabled');
    const artifact = await trainSynthetic(parsed, target), prequential = delayedPrequential(parsed, target);
    return { artifact, prequential, parameterUpdateL2: Math.sqrt(artifact.model.weights.reduce((sum, w) => sum + w * w, 0)), status: 'SYNTHETIC TRAINING EXECUTED; REAL TRAINING NOT YET RUN' as const };
}
/** Model/derived-feature lifecycle is memory-only. No unencrypted second model database or Vault upgrade. */
export class ShadowModels {
    private records = new Map<string, {
        artifact: OfflineArtifact;
        hash: string;
        createdAt: number;
    }>();
    async register(artifact: OfflineArtifact, dataset: Dataset, now = Date.now()) {
        if (!await validateOfflineLineage(artifact, dataset))
            throw Error('invalid_model_lineage');
        const copy = structuredClone(artifact), hash = await digest(copy), id = 'shadow-' + hash;
        this.prune(now);
        if (this.records.size >= 50)
            throw Error('shadow_capacity');
        this.records.set(id, { artifact: copy, hash, createdAt: now });
        return id;
    }
    private prune(now: number) { for (const [id, r] of this.records)
        if (now < r.createdAt || now - r.createdAt > 7 * 86400000)
            this.records.delete(id); }
    erase(userId: string) { for (const [id, r] of this.records)
        if (r.artifact.lineage.userId === userId)
            this.records.delete(id); }
    async shadowPredict(id: string, dataset: Dataset, features: number[], now = Date.now()) {
        this.prune(now);
        const record = this.records.get(id);
        if (!record)
            return { status: 'abstain' as const, reason: 'model_missing_or_expired' };
        if (dataset?.userId !== record.artifact.lineage.userId)
            return { status: 'abstain' as const, reason: 'account_mismatch' };
        let valid = false;
        try {
            valid = await digest(record.artifact) === record.hash && await validateOfflineLineage(record.artifact, dataset);
        }
        catch { /* malformed data cannot enable a model */ }
        if (!valid) {
            this.records.delete(id);
            return { status: 'abstain' as const, reason: 'lineage_changed_or_deleted' };
        }
        const report = record.artifact.report;
        if (!report.beatsBaseline || report.calibrationRegressed)
            return { status: 'abstain' as const, reason: 'offline_quality_gate_failed' };
        return { status: 'shadow_only' as const, syntheticProbability: probability(record.artifact.model, features), modelId: id, productionEligible: false as const, calibration: 'synthetic_held_out_only' as const };
    }
}
/** No behavior-policy propensity/support data exists; do not manufacture an OPE number. */
export function offPolicyReadiness() { return { enabled: false, reason: 'missing_logged_propensities_behavior_policy_and_support' } as const; }
