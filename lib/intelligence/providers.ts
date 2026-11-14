import { z } from 'zod';
import { type Intent, type ProviderAdapter, type ProviderReply, type ProviderId, INTELLIGENCE_VERSION } from './contracts';
import { SyntheticSemanticAdapter } from '../semantic-decomposition';
import { resolveTaskContext } from '../task-decomposition-context';
type CloudId = Extract<ProviderId, 'openai' | 'doubao' | 'claude'>;
export interface ServerProxy {
    invoke(provider: CloudId, model: string, intent: Intent, signal: AbortSignal, maxOutputTokens: number): Promise<ProviderReply>;
}
/** Contracts for a future authenticated key-holding backend. No URL, key, SDK or cloud transport installed. */
export function cloudProvider(id: CloudId, model: string): ProviderAdapter {
    z.string().min(1).max(100).parse(model);
    return Object.freeze({ id, model, version: INTELLIGENCE_VERSION, runtime: 'disabled' as const, generate: async () => { throw Error('trusted_server_not_configured'); } });
}
/** Explicitly a synthetic test double, including when exercising GPT/Doubao/Claude proxy contracts. */
export function mockProvider(id: Exclude<ProviderId, 'local_rules'>, model = 'SYNTHETIC-provider', proxy?: ServerProxy): ProviderAdapter {
    const mock = new SyntheticSemanticAdapter();
    return Object.freeze({ id, model, version: INTELLIGENCE_VERSION, runtime: 'synthetic_mock' as const,
        async generate(intent: Intent, signal: AbortSignal, maxOutputTokens: number) {
            if (![intent.goal, intent.expectedOutcome, intent.blocker, intent.explicitConstraints].filter(Boolean).every(s => s.startsWith('SYNTHETIC')))
                throw Error('synthetic_only');
            if (proxy && id !== 'local_qwen')
                return proxy.invoke(id, model, structuredClone(intent), signal, maxOutputTokens);
            const taskContext = resolveTaskContext(intent.goal, { taskType: intent.taskType, expectedOutcome: intent.expectedOutcome, blocker: intent.blocker, ...(intent.availableMinutes === null ? {} : { availableMinutes: intent.availableMinutes }) });
            return { output: await mock.generate(intent.goal, { template: intent.taskType, taskContext, signal }), outputTokens: null };
        } });
}
