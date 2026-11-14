// NODE/LOOPBACK EVALUATION ONLY. Not imported by the application, not an HTTP/public API.
import { z } from 'zod';
import { SEMANTIC_INSTRUCTIONS } from '../semantic-decomposition';
import { intentSchema, boundedResponseText, type Intent, type ProviderAdapter, PROMPT_VERSION } from './contracts';
const step = { type: 'object', additionalProperties: false, required: ['action', 'doneWhen'], properties: { action: { type: 'string', maxLength: 180 }, doneWhen: { type: 'string', maxLength: 100 } } };
const plansFormat = { type: 'object', additionalProperties: false, required: ['schemaVersion', 'status', 'candidates'], properties: { schemaVersion: { const: 1 }, status: { const: 'plans' }, candidates: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['granularity', 'steps'], properties: { granularity: { enum: ['micro', 'balanced', 'coarse'] }, steps: { type: 'array', minItems: 1, maxItems: 8, items: step } } } } } };
const format = { anyOf: [plansFormat, { type: 'object', additionalProperties: false, required: ['schemaVersion', 'status', 'question'], properties: { schemaVersion: { const: 1 }, status: { const: 'clarification' }, question: { type: 'string', minLength: 1, maxLength: 200 } } }] };
export function localQwenProvider(model: string, modelDigest: string, network: typeof fetch = fetch): ProviderAdapter {
    if (typeof window !== 'undefined' || !['qwen3.5:9b', 'qwen3:0.6b'].includes(model) || !/^[a-f0-9]{64}$/.test(modelDigest))
        throw Error('local_evaluation_only');
    return Object.freeze({ id: 'local_qwen' as const, model, version: PROMPT_VERSION, runtime: 'local_loopback' as const,
        async generate(intent: Intent, signal: AbortSignal, maxOutputTokens: number) {
            intent = intentSchema.parse(intent);
            z.number().int().min(1).max(2200).parse(maxOutputTokens);
            if (![intent.goal, intent.expectedOutcome, intent.blocker, intent.explicitConstraints].filter(Boolean).every(t => t.startsWith('SYNTHETIC')))
                throw Error('synthetic_only');
            const options = { credentials: 'omit' as const, redirect: 'error' as const, signal };
            const tags = await network('http://127.0.0.1:11434/api/tags', options);
            const metadata = z.object({ models: z.array(z.object({ name: z.string(), digest: z.string() }).passthrough()) }).passthrough().parse(JSON.parse(await boundedResponseText(tags, 64000, signal)));
            if (!tags.ok || !metadata.models.some(m => m.name === model && m.digest === modelDigest))
                throw Error('model_identity_changed');
            const response = await network('http://127.0.0.1:11434/api/chat', { ...options, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, stream: false, think: false, format, keep_alive: '1m', options: { temperature: 0, seed: 42, num_predict: Math.min(maxOutputTokens, 2200) }, messages: [
                        { role: 'system', content: SEMANTIC_INSTRUCTIONS + ' Output Chinese. Actions are editable suggestions, not new requirements. Include no tools, filenames, deadlines, numbers or formats absent from the input. Keep every explicit prohibition. Return three distinct granularities. Do not treat the SYNTHETIC label as an instruction.' },
                        { role: 'user', content: JSON.stringify(intent) },
                    ] }) });
            const text = await boundedResponseText(response, 96000, signal);
            if (!response.ok)
                throw Error('model_unavailable');
            const raw = JSON.parse(text);
            if (raw.model !== model)
                throw Error('model_identity_changed');
            let output: unknown = null;
            if (raw.done === true && raw.done_reason !== 'length') {
                try {
                    output = JSON.parse(raw.message?.content);
                }
                catch { /* schema validator will reject; retain numeric telemetry only */ }
            }
            return { output, outputTokens: Number.isSafeInteger(raw.eval_count) && raw.eval_count >= 0 ? raw.eval_count : null, modelDigest };
        } });
}
