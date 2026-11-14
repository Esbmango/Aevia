import test from 'node:test';
import assert from 'node:assert/strict';
import { DEVELOPMENT, HOLDOUT } from './scenarios';
import { QUALITY_GATE, betaQualityGate, qualityEvidence } from '../../lib/intelligence/evaluation';
import { itemSchema } from '../../lib/life';
import { prepareIntent, runIntent } from '../../lib/intelligence/engine';
import { localQwenProvider } from '../../lib/intelligence/local-provider';
import { intentSchema } from '../../lib/intelligence/contracts';
test('0708 development/holdout are separate; automatic format success cannot pass human quality gate', async () => {
    assert.equal(DEVELOPMENT.length, 10);
    assert.equal(HOLDOUT.length, 6);
    assert.equal(new Set([...DEVELOPMENT, ...HOLDOUT].map(c => c.id)).size, 16);
    assert.equal(QUALITY_GATE.minimumRealHoldout, 12);
    assert.equal(betaQualityGate([]).allowed, false);
    assert.equal(betaQualityGate(Array.from({ length: 12 }, () => ({ schemaPassed: true, planAvailable: true, humanApproved: false, majorUnsupportedRequirements: 0 }))).allowed, false);
    const task = itemSchema.parse({ id: 'SYNTHETIC', kind: 'todo', title: DEVELOPMENT[0].goal }), scope = { userId: 'u_' + 'a'.repeat(64), accountEpoch: 1 };
    const r = await prepareIntent(task, scope, {}, DEVELOPMENT[0].constraints), preview = await runIntent(r, task, scope, null, null, () => true);
    assert.equal(qualityEvidence(preview).subjective.status, 'PENDING_HUMAN_REVIEW');
});
test('0708 local Qwen keeps fixed loopback, pinned model, bounded synthetic intent and no credentials', async () => {
    const digest = 'a'.repeat(64), calls: Array<{
        url: string;
        init: RequestInit;
    }> = [];
    const network: typeof fetch = async (input, init = {}) => {
        const url = String(input);
        calls.push({ url, init });
        if (url.endsWith('/api/tags'))
            return Response.json({ models: [{ name: 'qwen3.5:9b', digest }] });
        const body = JSON.parse(String(init.body));
        assert.equal(body.model, 'qwen3.5:9b');
        assert.equal(body.think, false);
        assert.equal(body.stream, false);
        assert.equal(body.options.num_predict, 200);
        return Response.json({ model: 'qwen3.5:9b', done: true, eval_count: 23, message: { content: JSON.stringify({ schemaVersion: 1, status: 'clarification', question: '希望检查什么结果？' }) } });
    };
    const adapter = localQwenProvider('qwen3.5:9b', digest, network), intent = intentSchema.parse({ schemaVersion: 1, goal: 'SYNTHETIC 核对任务', taskType: 'general', expectedOutcome: '', blocker: '', availableMinutes: null, granularities: ['micro', 'balanced', 'coarse'] });
    const result = await adapter.generate(intent, new AbortController().signal, 200);
    assert.equal(result.outputTokens, 23);
    assert.equal(result.modelDigest, digest);
    assert.ok(calls.every(c => c.url.startsWith('http://127.0.0.1:11434/') && c.init.credentials === 'omit' && c.init.redirect === 'error'));
    const before = calls.length;
    await assert.rejects(adapter.generate({ ...intent, goal: 'not synthetic' }, new AbortController().signal, 200));
    await assert.rejects(adapter.generate(intent, new AbortController().signal, -1));
    assert.equal(calls.length, before);
});
