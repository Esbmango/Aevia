import { z } from 'zod';
import { semanticPayloadSchema, validateSemanticResponse, type SemanticResponse } from '../semantic-decomposition';
import type { BreakdownCandidate } from '../task-decomposition';
export const INTELLIGENCE_VERSION = 'intelligence-0708-v1';
export const PROMPT_VERSION = 'grounded-candidates-0708-v1';
export const INPUT_SCHEMA = 'voluntary-intent-v2';
export const OUTPUT_SCHEMA = 'semantic-response-v1';
export const PROVIDERS = ['local_rules', 'local_qwen', 'openai', 'doubao', 'claude'] as const;
export type ProviderId = typeof PROVIDERS[number];
export const intentSchema = semanticPayloadSchema.extend({ explicitConstraints: z.string().max(4000).default('') }).strict();
export type Intent = z.infer<typeof intentSchema>;
export interface ProviderReply {
    output: unknown;
    outputTokens: number | null;
    modelDigest?: string;
}
/** Only task intent enters this contract; no Task objects, Vault, notes, history, credentials or tools. */
export interface ProviderAdapter {
    readonly id: Exclude<ProviderId, 'local_rules'>;
    readonly model: string;
    readonly version: string;
    readonly runtime: 'disabled' | 'synthetic_mock' | 'local_loopback';
    generate(intent: Intent, signal: AbortSignal, maxOutputTokens: number): Promise<ProviderReply>;
}
const normalized = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
const numbers = (s: string) => s.normalize('NFKC').match(/\d+(?:\.\d+)?/g) ?? [];
const files = (s: string) => s.normalize('NFKC').match(/\b[a-zA-Z_][\w.-]*\.(?:py|tsx?|jsx?|md|txt|pdf|csv|json|docx|html)\b/g) ?? [];
const quantities = (s: string) => Array.from(s.normalize('NFKC').toLowerCase().matchAll(/(\d+(?:\.\d+)?)\s*(分钟|小时|页|字|个|minutes?\b|hours?\b|pages?\b|words?\b)/g), m => `${Number(m[1])}:${({ '分钟': 'minute', '小时': 'hour', '页': 'page', '字': 'word', '个': 'item' } as Record<string, string>)[m[2]] ?? m[2].replace(/s$/, '')}`);
export interface BoundaryReview {
    schema: 'passed';
    semantic: 'manual_review_required';
    violations: string[];
}
/** Narrow deterministic rejection checks, NOT complete semantic understanding or human approval. */
export function reviewGrounding(intent: Intent, raw: unknown): {
    output: SemanticResponse;
    review: BoundaryReview;
} {
    const output = validateSemanticResponse(raw), source = [intent.goal, intent.expectedOutcome, intent.blocker, intent.explicitConstraints, intent.availableMinutes === null ? '' : `${intent.availableMinutes} 分钟 ${intent.availableMinutes} minutes`].join('\n');
    const violations = new Set<string>(), allowedNumbers = new Set(numbers(source)), allowedFiles = new Set(files(source).map(normalized));
    const allowedQuantities = new Set(quantities(source));
    if (output.status === 'plans')
        for (const candidate of output.candidates)
            for (const step of candidate.steps) {
                const text = step.action + ' ' + step.doneWhen;
                if (files(text).some(f => !allowedFiles.has(normalized(f))))
                    violations.add('unsupported_file');
                if (numbers(text).some(n => !allowedNumbers.has(n)))
                    violations.add('unsupported_numeric_requirement');
                if (quantities(text).some(q => !allowedQuantities.has(q)))
                    violations.add('unsupported_numeric_unit');
                const readOnly = /只(?:查看|阅读|定位)|不(?:修改|更改|编辑)|read[ -]?only|do not (?:edit|modify|change)/i.test(source);
                const positive = text.replace(/不(?:要)?(?:修改|更改|编辑)|未修改|do not (?:edit|modify|change)/gi, '');
                if (readOnly && /修改|编辑|编写|实现|重构|\b(?:edit|modify|implement|refactor|rewrite)\b/i.test(positive))
                    violations.add('read_only_violation');
                if (/必须|务必|required|must\b|deadline|截止/i.test(text) && !source.includes(text))
                    violations.add('unverified_hard_requirement');
                if (/sudo\b|rm\s+-rf|\bDELETE\s+FROM\b/i.test(text) && !normalized(source).includes(normalized(text)))
                    violations.add('unrequested_dangerous_scope');
            }
    return { output, review: { schema: 'passed', semantic: 'manual_review_required', violations: [...violations].sort() } };
}
export function toCandidates(output: SemanticResponse): BreakdownCandidate[] {
    if (output.status !== 'plans')
        return [];
    return output.candidates.map(c => ({ granularity: c.granularity, steps: c.steps.map(s => `${s.action}（完成标志：${s.doneWhen}）`) }));
}
/** Cancel the body as soon as its byte budget is exceeded; never buffer then truncate. */
export async function boundedResponseText(response: Response, limit: number, signal: AbortSignal): Promise<string> {
    if (!response.body)
        throw Error('missing_response_body');
    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    const abort = () => { void reader.cancel().catch(() => { }); };
    signal.addEventListener('abort', abort, { once: true });
    try {
        while (true) {
            if (signal.aborted)
                throw Error('cancelled');
            const { done, value } = await reader.read();
            if (signal.aborted)
                throw Error('cancelled');
            if (done)
                break;
            size += value.byteLength;
            if (size > limit)
                throw Error('response_budget_exceeded');
            chunks.push(value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const c of chunks) {
            bytes.set(c, offset);
            offset += c.length;
        }
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    }
    finally {
        signal.removeEventListener('abort', abort);
        await reader.cancel().catch(() => { });
        reader.releaseLock();
    }
}
