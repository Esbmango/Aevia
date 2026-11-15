import {z} from 'zod';
import {accessConfigSchema} from '../access';

export const TARGET_ORIGIN='https://aetiva-staging.esbmango.workers.dev';
export const CASES=['small','medium','large'] as const;
export const PHASES=['baseline','schema','canonical','digest','exact'] as const;
export const MAX_CONTROL_BYTES=128;
export const MAX_SAMPLES=30;
export const MAX_WINDOW_MS=20*60_000;
export const MAX_BYTE_PASSES=40_000_000;
export const MAX_FIXTURE_BYTES=920_000;
export const commandSchema=z.object({scenario:z.enum(CASES),phase:z.enum(PHASES),sample:z.number().int().min(0).max(1)}).strict();
export type Command=z.infer<typeof commandSchema>;
export type CatalogEntry={id:typeof CASES[number];text:string;bytes:number;sha256:string};
export type Catalog=readonly CatalogEntry[];
export const configSchema=z.object({
  origin:z.enum([TARGET_ORIGIN,'https://aetiva-staging.synthetic.workers.dev']),
  notBefore:z.number().int().nonnegative().safe(),expires:z.number().int().nonnegative().safe(),
  access:accessConfigSchema.nullable(),
}).strict().refine(c=>c.access===null?c.notBefore===0&&c.expires===0:c.expires>c.notBefore&&c.expires-c.notBefore<=MAX_WINDOW_MS);
export type ProbeConfig=z.infer<typeof configSchema>;
export const CLOSED_CONFIG:ProbeConfig={origin:TARGET_ORIGIN,notBefore:0,expires:0,access:null};
export const cost=(c:Command,bytes:number)=>bytes*({baseline:1,schema:2,canonical:2,digest:1,exact:6}[c.phase]);

// A plan is operator evidence, not an automatic assertion that real identities were tested.
export const approvedPlanSchema=z.object({
  config:configSchema,
  evidence:z.object({abcPassed:z.literal(true),effectiveAudVerified:z.literal(true),allTrafficVerified:z.literal(true),
    freePlanVerified:z.literal(true),noGlobalQuotaAcknowledged:z.literal(true),
    bootstrapVersion:z.literal('bb2ce58f-387d-4084-bb1d-11716e550af1')}).strict(),
}).strict().refine(p=>p.config.origin===TARGET_ORIGIN&&p.config.access!==null&&
  p.config.access.issuer!=='https://synthetic-test.cloudflareaccess.com'&&p.config.access.subjects.every(s=>!s.startsWith('SYNTHETIC-')));
