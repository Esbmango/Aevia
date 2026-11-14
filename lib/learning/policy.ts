import { validateCandidates, type BreakdownCandidate, type DecompositionScope, type Granularity } from '../task-decomposition';
export const POLICY_VERSION = 'ml005-safe-selection-v1';
export interface CandidatePolicy {
    readonly version: string;
    choose(candidates: BreakdownCandidate[], scope: DecompositionScope): {
        granularity: Granularity;
        source: 'rule';
        probability: null;
        reason: string;
    };
}
export const safeCandidatePolicy: CandidatePolicy = Object.freeze({ version: POLICY_VERSION, choose(candidates: BreakdownCandidate[], scope: DecompositionScope) {
        if (!/^u_[a-f0-9]{64}$/.test(scope.userId) || !Number.isSafeInteger(scope.accountEpoch) || scope.accountEpoch < 0)
            throw Error('invalid_policy_scope');
        validateCandidates(candidates);
        return { granularity: 'balanced' as const, source: 'rule' as const, probability: null, reason: 'No validated real granularity labels/model; balanced is a replaceable fixed default, not a learned user preference.' };
    } });
