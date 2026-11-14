import { z } from 'zod';
import { digest } from '../behavior/audit';
import { itemSchema, type Item } from '../life';
import { semanticPayload } from '../semantic-decomposition';
import { DECOMPOSITION_VERSION, generateBreakdownPreview, validateCandidates, candidateSchema, createDecompositionTrace, applyApprovedPlan, type BreakdownCandidate, type BreakdownPreview, type DecompositionScope } from '../task-decomposition';
import type { TaskContextInput } from '../task-decomposition-context';
import { safeCandidatePolicy, POLICY_VERSION } from '../learning/policy';
import { intentSchema, reviewGrounding, toCandidates, INTELLIGENCE_VERSION, PROMPT_VERSION, INPUT_SCHEMA, OUTPUT_SCHEMA, type Intent, type ProviderAdapter, type ProviderId } from './contracts';
const scopeSchema = z.object({ userId: z.string().regex(/^u_[a-f0-9]{64}$/), accountEpoch: z.number().int().nonnegative() }).strict();
export interface PreparedIntent {
    id: string;
    scope: DecompositionScope;
    sourceDigest: string;
    payload: Intent;
    payloadDigest: string;
    createdAt: number;
}
interface PreparedState {
    snapshot: string;
    context: TaskContextInput;
    cancel: AbortController;
    grantIssued: boolean;
}
const prepared = new WeakMap<PreparedIntent, PreparedState>();
export interface TransmissionGrant {
    id: string;
    requestId: string;
    provider: ProviderId;
    model: string;
    destination: 'synthetic_mock' | 'local_loopback';
    approvedAt: number;
}
const grants = new WeakMap<TransmissionGrant, {
    request: PreparedIntent;
    adapter: ProviderAdapter;
    descriptor: string;
    used: boolean;
}>();
const descriptor = (a: ProviderAdapter) => JSON.stringify([a.id, a.model, a.version, a.runtime]);
export interface RequestBudget {
    remaining: number;
    timeoutMs: number;
    maxInputBytes: number;
    maxOutputBytes: number;
    maxOutputTokens: number;
}
export const defaultBudget = (): RequestBudget => ({ remaining: 1, timeoutMs: 45000, maxInputBytes: 16000, maxOutputBytes: 24000, maxOutputTokens: 2200 });
const budgetSchema = z.object({ remaining: z.number().int().min(1).max(32), timeoutMs: z.number().int().min(1).max(90000), maxInputBytes: z.number().int().min(1).max(16000), maxOutputBytes: z.number().int().min(1).max(24000), maxOutputTokens: z.number().int().min(1).max(2200) }).strict();
const replySchema = z.object({ output: z.unknown(), outputTokens: z.number().int().nonnegative().nullable(), modelDigest: z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict();
const traceSchema = z.object({ version: z.literal(INTELLIGENCE_VERSION), decisionId: z.string().uuid(), timestamp: z.number().finite(),
    scope: scopeSchema, sourceDigest: z.string().regex(/^[a-f0-9]{64}$/), payloadDigest: z.string().regex(/^[a-f0-9]{64}$/), outputDigest: z.string().regex(/^[a-f0-9]{64}$/),
    provider: z.enum(['local_rules', 'local_qwen', 'openai', 'doubao', 'claude']), providerVersion: z.string().min(1).max(100), model: z.string().max(100),
    promptVersion: z.literal(PROMPT_VERSION), inputSchema: z.literal(INPUT_SCHEMA), outputSchema: z.literal(OUTPUT_SCHEMA),
    transfer: z.enum(['none', 'synthetic_mock', 'local_loopback']), authorizationId: z.string().uuid().nullable(),
    mechanism: z.enum(['local_rules', 'model_candidates_require_review', 'model_clarification_requires_review']), featureInputs: z.tuple([z.literal('explicit_task_title'), z.literal('voluntary_context'), z.literal('explicit_constraints')]),
    excluded: z.tuple([z.literal('task_notes'), z.literal('checkpoint'), z.literal('vault'), z.literal('behavior_history')]),
    reliability: z.literal('not_validated_for_personalization'), calibration: z.literal('unsupported'),
    schemaStatus: z.enum(['not_applicable', 'passed']), semanticStatus: z.literal('human_review_required'),
    reason: z.enum(['rules_default', 'provider_unavailable', 'authorization_missing', 'cancelled', 'stale', 'timeout', 'budget_exceeded', 'invalid_output', 'grounding_rejected', 'model_candidate']),
    selectionPolicy: z.literal(POLICY_VERSION), selectedGranularity: z.enum(['micro', 'balanced', 'coarse']),
    elapsedMs: z.number().finite().nonnegative(), outputTokens: z.number().int().nonnegative().nullable(), modelDigest: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
}).strict();
export type IntelligenceTrace = z.infer<typeof traceSchema>;
export interface IntelligencePreview {
    request: PreparedIntent;
    baseline: BreakdownPreview;
    candidates: BreakdownCandidate[];
    selection: ReturnType<typeof safeCandidatePolicy.choose>;
    trace: IntelligenceTrace;
    clarification: string | null;
}
const previews = new WeakMap<IntelligencePreview, {
    canonical: string;
    consumed: boolean;
    adapter: ProviderAdapter | null;
}>();
export async function prepareIntent(task: Item, scope: DecompositionScope, context: TaskContextInput = {}, explicitConstraints = '', now = Date.now()): Promise<PreparedIntent> {
    const source = itemSchema.parse(task);
    scopeSchema.parse(scope);
    if (source.kind !== 'todo' || source.done)
        throw Error('ineligible_task');
    // No substrings/truncation. An over-limit full intent fails explicitly; the original task is untouched.
    const payload = intentSchema.parse({ ...semanticPayload(source, context), explicitConstraints });
    if (new TextEncoder().encode(JSON.stringify(payload)).length > 16000)
        throw Error('input_budget_exceeded');
    const request = { id: crypto.randomUUID(), scope: { ...scope }, sourceDigest: await digest(source), payload, payloadDigest: await digest(payload), createdAt: now };
    prepared.set(request, { snapshot: JSON.stringify(request), context: structuredClone(context), cancel: new AbortController(), grantIssued: false });
    return request;
}
/** Display request.payload + exact provider/model/destination before calling this per-request authorization. */
export function authorizeIntent(request: PreparedIntent, adapter: ProviderAdapter, approved: boolean, now = Date.now()): TransmissionGrant | null {
    const state = prepared.get(request);
    if (!approved || !state || state.grantIssued || state.cancel.signal.aborted || JSON.stringify(request) !== state.snapshot || adapter.runtime === 'disabled' || now < request.createdAt || now - request.createdAt > 300000)
        return null;
    const grant = Object.freeze({ id: crypto.randomUUID(), requestId: request.id, provider: adapter.id, model: adapter.model, destination: adapter.runtime, approvedAt: now });
    state.grantIssued = true;
    grants.set(grant, { request, adapter, descriptor: descriptor(adapter), used: false });
    return grant;
}
export function cancelIntent(request: PreparedIntent) { prepared.get(request)?.cancel.abort(); }
export function explainTrace(raw: unknown): string {
    const trace = traceSchema.parse(raw);
    if(trace.mechanism === 'model_clarification_requires_review')return '这是所选模型提出的澄清问题；你可以跳过并使用本地方案，没有修改任务。';
    return trace.mechanism === 'model_candidates_require_review' ? '这是所选模型生成的候选，格式与有限边界检查已通过，仍需你核对和确认；不是已学习的个人偏好或成功率预测。' :
        ({ authorization_missing: '未授权这次调用，保留本地规则。', grounding_rejected: '候选触发范围或约束检查，保留本地规则。', timeout: '本次生成超时，保留本地规则。', cancelled: '本次生成已取消；没有更改任务。', stale: '任务或账号已变化，旧候选不再可用。' } as Record<string, string>)[trace.reason] ?? '当前使用本地固定规则；没有依据行为历史作出预测。';
}
export async function runIntent(request: PreparedIntent, task: Item, scope: DecompositionScope, adapter: ProviderAdapter | null, grant: TransmissionGrant | null, isCurrent: () => boolean, budget: RequestBudget = defaultBudget()): Promise<IntelligencePreview> {
    const start = Date.now(), state = prepared.get(request);
    if (!state)
        throw Error('unknown_request');
    const baseline = await generateBreakdownPreview(task, scope, undefined, 2000, state.context);
    // An additional full constraint may exceed the old context schema. Keep it exact in the
    // prepared intent; never drop it merely to reuse a broader work template on failure.
    if (request.payload.explicitConstraints) {
        baseline.candidates = validateCandidates([
            { granularity: 'micro', steps: ['阅读原任务及完整补充限制，先确认允许做什么', '找到相关现有对象或材料；只查看当前状态，不改变内容', '选择一个符合全部限制的最小行动；不确定时先手动编辑'] },
            { granularity: 'balanced', steps: ['核对原目标与全部补充限制；只定位相关现有材料', '按完整限制手动选定本轮允许的行动，不追加其他工作'] },
            { granularity: 'coarse', steps: ['核对原目标和完整限制，选定允许推进的范围；不自动执行或追加工作'] },
        ]);
    }
    const live = async () => !state.cancel.signal.aborted && isCurrent() && JSON.stringify(request) === state.snapshot && JSON.stringify(request.scope) === JSON.stringify(scope) && request.sourceDigest === await digest(task) && request.payloadDigest === await digest(request.payload);
    let candidates = baseline.candidates, reason: IntelligenceTrace['reason'] = 'rules_default', transfer: IntelligenceTrace['transfer'] = 'none', schemaStatus: IntelligenceTrace['schemaStatus'] = 'not_applicable', modelCandidate = false, clarification: string | null = null, tokens: number | null = null, modelDigest: string | null = null;
    const bound = grant && grants.get(grant);
    let timer: ReturnType<typeof setTimeout> | undefined, remove = () => { };
    if (!await live())
        reason = state.cancel.signal.aborted ? 'cancelled' : 'stale';
    else if (adapter) {
        if (adapter.runtime === 'disabled')
            reason = 'provider_unavailable';
        else if (!bound || bound.request !== request || bound.adapter !== adapter || bound.descriptor !== descriptor(adapter) || bound.used || Date.now() < grant!.approvedAt || Date.now() - grant!.approvedAt > 300000)
            reason = 'authorization_missing';
        else if (!budgetSchema.safeParse(budget).success || new TextEncoder().encode(JSON.stringify(request.payload)).length > budget.maxInputBytes)
            reason = 'budget_exceeded';
        else {
            bound.used = true;
            budget.remaining--; // debit synchronously, before any provider request; never auto retry/fail over
            const controller = new AbortController();
            let timedOut = false;
            const cancel = () => controller.abort();
            state.cancel.signal.addEventListener('abort', cancel, { once: true });
            remove = () => state.cancel.signal.removeEventListener('abort', cancel);
            try {
                transfer = adapter.runtime;
                const reply = replySchema.parse(await Promise.race([adapter.generate(structuredClone(request.payload), controller.signal, budget.maxOutputTokens),
                    new Promise<never>((_, reject) => { timer = setTimeout(() => { timedOut = true; controller.abort(); reject(Error('timeout')); }, budget.timeoutMs); }),
                    new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(Error('cancelled')), { once: true })),
                ]));
                tokens = reply.outputTokens;
                modelDigest = reply.modelDigest ?? null;
                if (!await live())
                    reason = state.cancel.signal.aborted ? 'cancelled' : 'stale';
                else if (new TextEncoder().encode(JSON.stringify(reply.output)).length > budget.maxOutputBytes)
                    reason = 'invalid_output';
                else {
                    const reviewed = reviewGrounding(request.payload, reply.output);
                    schemaStatus = 'passed';
                    if (reviewed.review.violations.length)
                        reason = 'grounding_rejected';
                    else if (reviewed.output.status === 'clarification') {
                        clarification = reviewed.output.question;
                        reason = 'model_candidate';
                    }
                    else {
                        candidates = validateCandidates(toCandidates(reviewed.output));
                        modelCandidate = true;
                        reason = 'model_candidate';
                    }
                }
            }
            catch {
                reason = state.cancel.signal.aborted ? 'cancelled' : timedOut ? 'timeout' : 'invalid_output';
            }
            finally {
                clearTimeout(timer);
                controller.abort();
                remove();
            }
        }
    }
    if (!await live()) {
        candidates = baseline.candidates;
        clarification = null;
        modelCandidate = false;
        reason = state.cancel.signal.aborted ? 'cancelled' : 'stale';
    }
    const selection = safeCandidatePolicy.choose(candidates, scope);
    const trace = traceSchema.parse({ version: INTELLIGENCE_VERSION, decisionId: crypto.randomUUID(), timestamp: Date.now(), scope, sourceDigest: request.sourceDigest, payloadDigest: request.payloadDigest, outputDigest: await digest({candidates,clarification}), selectionPolicy: POLICY_VERSION, selectedGranularity: selection.granularity,
        provider: adapter?.id ?? 'local_rules', providerVersion: adapter?.version ?? DECOMPOSITION_VERSION, model: adapter?.model ?? '', promptVersion: PROMPT_VERSION, inputSchema: INPUT_SCHEMA, outputSchema: OUTPUT_SCHEMA,
        transfer, authorizationId: transfer === 'none' ? null : grant!.id, mechanism: modelCandidate ? 'model_candidates_require_review' : clarification ? 'model_clarification_requires_review' : 'local_rules', featureInputs: ['explicit_task_title', 'voluntary_context', 'explicit_constraints'], excluded: ['task_notes', 'checkpoint', 'vault', 'behavior_history'], reliability: 'not_validated_for_personalization', calibration: 'unsupported', schemaStatus, semanticStatus: 'human_review_required', reason, elapsedMs: Date.now() - start, outputTokens: tokens, modelDigest });
    const preview = { request, baseline, candidates: structuredClone(candidates), selection, trace, clarification };
    previews.set(preview, { canonical: JSON.stringify(preview), consumed: false, adapter });
    return preview;
}
export async function validateIntelligencePreview(preview: IntelligencePreview, task: Item, scope: DecompositionScope, now = Date.now()) {
    const entry = previews.get(preview), state = prepared.get(preview.request);
    return !!entry && !entry.consumed && !!state && !state.cancel.signal.aborted && JSON.stringify(preview) === entry.canonical &&
        JSON.stringify(scope) === JSON.stringify(preview.request.scope) && await digest(task) === preview.request.sourceDigest &&
        now >= preview.trace.timestamp && now - preview.trace.timestamp <= 900000 && !['cancelled', 'stale'].includes(preview.trace.reason) && traceSchema.safeParse(preview.trace).success;
}
/** Returns an ordinary proposed Task Core transition only. The caller still needs Session/CAS to save it. */
export async function approveIntelligencePlan(preview: IntelligencePreview, candidate: BreakdownCandidate, task: Item, scope: DecompositionScope, confirmed: boolean, isCurrent: () => boolean) {
    if (!confirmed || !isCurrent() || !await validateIntelligencePreview(preview, task, scope))
        throw Error('approval_or_scope_required');
    const plan = candidateSchema.parse(candidate);
    const trace = await createDecompositionTrace(preview.baseline, plan, task, scope, crypto.randomUUID(), new Date().toISOString());
    if (!isCurrent() || !await validateIntelligencePreview(preview, task, scope))
        throw Error('stale_request');
    const result = await applyApprovedPlan(task, scope, preview.baseline, plan, trace, true);
    const entry = previews.get(preview)!;
    if (entry.consumed || !isCurrent())
        throw Error('stale_request');
    entry.consumed = true;
    const candidateEdited = await digest(plan) !== await digest(preview.candidates.find(c => c.granularity === plan.granularity));
    return { ...result, coreApprovalReceipt: trace, intelligenceTrace: preview.trace, userOverride: { selectedGranularity: plan.granularity, candidateEdited, policyOverridden: plan.granularity !== preview.selection.granularity } };
}
