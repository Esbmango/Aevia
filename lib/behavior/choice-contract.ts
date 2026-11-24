import {z} from 'zod';

export const lineageSchema = z.object({
  version:z.literal(1), consentRevision:z.number().int().nonnegative(), dataEpoch:z.number().int().nonnegative(),
}).strict();
const grain = z.enum(['micro','balanced','coarse']);
const granularity = z.object({
  area:z.literal('granularity'), offered:grain, candidates:z.tuple([z.literal('micro'),z.literal('balanced'),z.literal('coarse')]),
  decidedAt:z.string().datetime(),
}).strict();
const smaller = z.object({
  area:z.literal('recovery'), offered:z.literal('smaller_step'), candidates:z.tuple([z.literal('smaller_step')]),
  decidedAt:z.string().datetime(),
}).strict();
export const offerSchema = z.discriminatedUnion('area',[granularity,smaller]);
export const responseSchema = z.discriminatedUnion('kind',[
  z.object({kind:z.literal('applied'),selected:grain,approvalId:z.string().uuid()}).strict(),
  z.object({kind:z.literal('dismissed')}).strict(),z.object({kind:z.literal('overridden')}).strict(),
]);
export type Offer = z.infer<typeof offerSchema>;
export type ChoiceResponse = z.infer<typeof responseSchema>;
export type ChoiceScope = {userId:string;decisionId:string;taskId:string;cycleId:string;taskRevision:number;stepId?:string;policyVersion:string;offer:Offer};
