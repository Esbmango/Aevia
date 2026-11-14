import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itemSchema } from '../../lib/life';
import { prepareIntent, authorizeIntent, runIntent, cancelIntent, approveIntelligencePlan, validateIntelligencePreview, defaultBudget, explainTrace } from '../../lib/intelligence/engine';
import { mockProvider, cloudProvider } from '../../lib/intelligence/providers';
import { reviewGrounding, boundedResponseText, type ProviderAdapter } from '../../lib/intelligence/contracts';
import { safeCandidatePolicy } from '../../lib/learning/policy';
import { saveRecoveryPoint } from '../../lib/task-recovery';
const scope = { userId: 'u_' + 'a'.repeat(64), accountEpoch: 1 };
const task = () => saveRecoveryPoint(itemSchema.parse({ id: 'SYNTHETIC-task', kind: 'todo', title: 'SYNTHETIC Python 编程作业', execution: 'blocked', points: 9, subtasks: [{ title: 'SYNTHETIC 已完成', done: true }, { title: 'SYNTHETIC 待处理', done: false }], notes: 'SYNTHETIC PRIVATE NOTES' }), { doneSummary: 'SYNTHETIC PRIVATE CHECKPOINT', blockingReason: '', nextPhysicalAction: '' }, '50000000-0000-4000-8000-000000000001', new Date().toISOString());
const plans = () => ({ schemaVersion: 1, status: 'plans', candidates: [{ granularity: 'micro', steps: [{ action: '打开任务说明', doneWhen: '说明可见' }, { action: '定位当前目标', doneWhen: '能指出目标' }] }, { granularity: 'balanced', steps: [{ action: '核对任务说明与范围', doneWhen: '能说明范围' }] }, { granularity: 'coarse', steps: [{ action: '按原目标推进并检查结果', doneWhen: '可核对原目标的结果' }] }] });
function provider(fn: ProviderAdapter['generate']): ProviderAdapter { return { id: 'local_qwen', model: 'SYNTHETIC-test', version: 'test-v1', runtime: 'synthetic_mock', generate: fn }; }
test('0708 rules stay independent; disabled cloud providers never call a network or need a key', async () => {
    const t = task(), r = await prepareIntent(t, scope), preview = await runIntent(r, t, scope, null, null, () => true);
    assert.equal(preview.trace.transfer, 'none');
    assert.equal(preview.trace.mechanism, 'local_rules');
    for (const id of ['openai', 'doubao', 'claude'] as const) {
        const request = await prepareIntent(t, scope), a = cloudProvider(id, 'UNCONFIGURED');
        assert.equal(authorizeIntent(request, a, true), null);
        assert.equal((await runIntent(request, t, scope, a, null, () => true)).trace.reason, 'provider_unavailable');
    }
});
test('0708 exact one-shot grant binds payload/provider; repeated clicks cannot generate twice', async () => {
    let calls = 0;
    const a = provider(async () => { calls++; return { output: plans(), outputTokens: 12 }; }), t = task(), r = await prepareIntent(t, scope), g = authorizeIntent(r, a, true);
    assert.equal(authorizeIntent(r, a, true), null);
    const [x, y] = await Promise.all([runIntent(r, t, scope, a, g, () => true), runIntent(r, t, scope, a, g, () => true)]);
    assert.equal(calls, 1);
    assert.equal([x, y].filter(v => v.trace.reason === 'model_candidate').length, 1);
    assert.ok(!JSON.stringify(x.trace).includes('PRIVATE'));
    assert.ok(explainTrace(x.trace));
});
test('0708 denial, tampered payload/model, cross-account and expired requests do not invoke provider', async () => {
    let calls = 0;
    const a = provider(async () => { calls++; return { output: plans(), outputTokens: null }; }), t = task();
    let r = await prepareIntent(t, scope);
    assert.equal(authorizeIntent(r, a, false), null);
    await runIntent(r, t, scope, a, null, () => true);
    r = await prepareIntent(t, scope);
    const g = authorizeIntent(r, a, true);
    r.payload.goal = 'SYNTHETIC changed';
    assert.equal((await runIntent(r, t, scope, a, g, () => true)).trace.reason, 'stale');
    r = await prepareIntent(t, scope);
    const grant = authorizeIntent(r, a, true);
    (a as unknown as {
        model: string;
    }).model = 'SYNTHETIC other';
    assert.equal((await runIntent(r, t, scope, a, grant, () => true)).trace.reason, 'authorization_missing');
    r = await prepareIntent(t, scope);
    await runIntent(r, t, { ...scope, accountEpoch: 2 }, a, null, () => true);
    r = await prepareIntent(t, scope, {}, '', Date.now() - 400000);
    assert.equal(authorizeIntent(r, a, true), null);
    assert.equal(calls, 0);
});
test('0708 timeout, cancellation, invalid output and bytes budget preserve source/fallback', async () => {
    const t = task(), original = structuredClone(t);
    const slow = provider(async (_i, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('aborted')), { once: true })));
    let r = await prepareIntent(t, scope);
    let result = await runIntent(r, t, scope, slow, authorizeIntent(r, slow, true), () => true, { ...defaultBudget(), timeoutMs: 3 });
    assert.equal(result.trace.reason, 'timeout');
    r = await prepareIntent(t, scope);
    const pending = runIntent(r, t, scope, slow, authorizeIntent(r, slow, true), () => true);
    cancelIntent(r);
    assert.equal((await pending).trace.reason, 'cancelled');
    const bad = provider(async () => ({ output: { status: 'invented', confidence: .99 }, outputTokens: 7 }));
    r = await prepareIntent(t, scope);
    result = await runIntent(r, t, scope, bad, authorizeIntent(r, bad, true), () => true);
    assert.equal(result.trace.reason, 'invalid_output');
    assert.equal(result.trace.outputTokens, 7);
    r = await prepareIntent(t, scope);
    assert.equal((await runIntent(r, t, scope, bad, authorizeIntent(r, bad, true), () => true, { ...defaultBudget(), maxInputBytes: 1 })).trace.reason, 'budget_exceeded');
    assert.deepEqual(t, original);
});
test('0708 long constraints and tail prohibitions stay exact; insufficient capacity never silently slices', async () => {
    const t = task(), tail = 'SYNTHETIC ' + '核对'.repeat(900) + '；只查看，不修改代码', r = await prepareIntent(t, scope, {}, tail);
    assert.equal(r.payload.explicitConstraints, tail);
    await assert.rejects(prepareIntent(t, scope, {}, 'SYNTHETIC ' + '长'.repeat(4001)));
    const output = plans();
    output.candidates[0].steps[0] = { action: '修改代码', doneWhen: '改动可见' };
    assert.ok(reviewGrounding(r.payload, output).review.violations.includes('read_only_violation'));
});
test('0708 unsupported filenames, numbers, hard requirements and schema extras are rejected', async () => {
    const r = await prepareIntent(task(), scope);
    for (const action of ['创建 solution.py', '写出 17 个要点', '必须提交 PDF']) {
        const p = plans();
        p.candidates[0].steps[0].action = action;
        assert.ok(reviewGrounding(r.payload, p).review.violations.length > 0);
    }
    const p = plans();
    assert.throws(() => reviewGrounding(r.payload, { ...p, confidence: .99 }));
    assert.equal(reviewGrounding(r.payload, p).review.semantic, 'manual_review_required');
});
test('0708 candidate → conservative policy → explicit review → original Task Core, no automatic writes/rewards', async () => {
    const t = task(), before = structuredClone(t), a = provider(async (intent) => { assert.ok(!JSON.stringify(intent).includes('PRIVATE')); return { output: plans(), outputTokens: 22 }; }), r = await prepareIntent(t, scope), preview = await runIntent(r, t, scope, a, authorizeIntent(r, a, true), () => true);
    assert.equal(preview.trace.reason, 'model_candidate');
    assert.deepEqual(t, before);
    const decision = safeCandidatePolicy.choose(preview.candidates, scope);
    assert.equal(decision.probability, null);
    assert.equal(decision.source, 'rule');
    const candidate = preview.candidates.find(c => c.granularity === decision.granularity)!;
    await assert.rejects(approveIntelligencePlan(preview, candidate, t, scope, false, () => true));
    const result = await approveIntelligencePlan(preview, candidate, t, scope, true, () => true);
    assert.equal(result.task.title, t.title);
    assert.equal(result.task.done, t.done);
    assert.equal(result.task.points, t.points);
    assert.deepEqual(result.task.recoveryCheckpoint, t.recoveryCheckpoint);
    assert.deepEqual(result.task.subtasks[0], t.subtasks[0]);
    assert.equal(result.task.executionRevision, t.executionRevision + 1);
    await assert.rejects(approveIntelligencePlan(preview, candidate, t, scope, true, () => true));
});
test('0708 late model response and stale confirmation cannot replace a newer task or another account', async () => {
    const t = task();
    let live = true;
    const a = provider(async () => { live = false; return { output: plans(), outputTokens: 1 }; }), r = await prepareIntent(t, scope), preview = await runIntent(r, t, scope, a, authorizeIntent(r, a, true), () => live);
    assert.equal(preview.trace.reason, 'stale');
    assert.equal(await validateIntelligencePreview(preview, t, scope), false);
    assert.equal(await validateIntelligencePreview(preview, { ...t, executionRevision: t.executionRevision + 1 }, scope), false);
});
test('0708 bounded response streaming cancels oversized or aborted output instead of truncating', async () => {
    let cancelled = false;
    const response = new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('123456789')); }, cancel() { cancelled = true; } }));
    await assert.rejects(boundedResponseText(response, 4, new AbortController().signal));
    assert.equal(cancelled, true);
});
test('0708 all cloud proxy contracts are explicitly mock; protected production imports remain unchanged', async () => {
    for (const id of ['openai', 'doubao', 'claude'] as const) {
        let calls = 0;
        const a = mockProvider(id, 'SYNTHETIC-model', { invoke: async (provider, model, intent) => { calls++; assert.equal(provider, id); assert.equal(model, 'SYNTHETIC-model'); assert.ok(!JSON.stringify(intent).includes('PRIVATE')); return { output: plans(), outputTokens: null }; } }), t = task(), r = await prepareIntent(t, scope);
        assert.equal((await runIntent(r, t, scope, a, authorizeIntent(r, a, true), () => true)).trace.transfer, 'synthetic_mock');
        assert.equal(calls, 1);
    }
    assert.ok(!readFileSync('app/page.tsx', 'utf8').includes('intelligence'));
});
test('0708 constraints also govern rules fallback; numeric units cannot silently change', async () => {
    const t = task(), r = await prepareIntent(t, scope, { availableMinutes: 5 }, 'SYNTHETIC 只查看，不修改，不创建文档；只有 5 分钟');
    const preview = await runIntent(r, t, scope, null, null, () => true);
    assert.ok(!preview.candidates.some(c => c.steps.some(s => /最小实现|写出这个功能|运行一次/.test(s))));
    const p = plans();
    p.candidates[0].steps[0] = { action: '写出 5 页说明', doneWhen: '5 页可见' };
    assert.ok(reviewGrounding(r.payload, p).review.violations.includes('unsupported_numeric_unit'));
    p.candidates[0].steps[0] = { action: '在 ５ 分钟内查看说明', doneWhen: '能指出当前要看的位置' };
    assert.ok(!reviewGrounding(r.payload, p).review.violations.includes('unsupported_numeric_unit'));
});

test('0708 model clarification is attributed to the model, never to the rules',async()=>{
  const t=task(),a=provider(async()=>({output:{schemaVersion:1,status:'clarification',question:'你希望先核对哪部分？'},outputTokens:11}));
  const r=await prepareIntent(t,scope),p=await runIntent(r,t,scope,a,authorizeIntent(r,a,true),()=>true);
  assert.equal(p.trace.mechanism,'model_clarification_requires_review');assert.ok(explainTrace(p.trace).includes('模型提出'));
  assert.equal(p.clarification,'你希望先核对哪部分？');
});
