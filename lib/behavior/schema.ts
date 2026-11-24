import {z} from 'zod';
import {lineageSchema,offerSchema,responseSchema} from './choice-contract';
import {decisionTraceSchema, recoveryHistorySchema} from './decision-schema';

export const EVENT_VERSION = 1 as const;
export const EVENT_TYPES = ['task_paused','task_resumed','task_reopened','task_created','task_started','task_completed','task_abandoned','step_generated','step_started','step_completed','step_blocked','step_resumed','intervention_shown','intervention_accepted','intervention_dismissed','task_breakdown_modified'] as const;
export const INTERVENTIONS = ['gentle_encouragement','direct_action','smaller_step','short_session','break','replanning','neutral_reminder','none'] as const;
export const userIdSchema = z.string().regex(/^u_[a-f0-9]{64}$/);
const id = z.string().min(1).max(120).regex(/^[a-zA-Z0-9_:@.-]+$/);
const version = z.string().min(1).max(80).regex(/^[a-zA-Z0-9_.:/-]+$/);
const timestamp = z.string().datetime();

/** Allowlisted metadata only. No titles, notes, raw prompts, locations or free-form state. */
export const contextSchema = z.object({
 category:z.enum(['work','study','household','creative','personal','other']).optional(),
 estimatedMinutes:z.number().finite().positive().max(10080).optional(),
 actualMinutes:z.number().finite().nonnegative().max(525600).optional(),
 complexity:z.enum(['low','medium','high']).optional(),
 localHour:z.number().int().min(0).max(23).optional(),
 utcOffsetMinutes:z.number().int().min(-840).max(840).optional(),
 deadlineMinutes:z.number().finite().min(-525600).max(525600).optional(),
 energy:z.enum(['low','medium','high']).optional(),
 energySource:z.literal('voluntary').optional(),
 granularity:z.enum(['micro','balanced','coarse']).optional(),
}).strict().superRefine((value,ctx)=>{
 if((value.energy!==undefined)!==(value.energySource!==undefined))ctx.addIssue({code:'custom',message:'Energy requires explicit voluntary provenance'});
});
const fields = {
 observation:z.object({scope:z.literal('action_only'),actionId:z.string().uuid(),cycleId:id,taskRevision:z.number().int().nonnegative()}).strict().optional(),
 eventId:z.string().uuid(),
 type:z.enum(EVENT_TYPES),
 taskId:id.optional(),stepId:id.optional(),
 timestamp,
 context:contextSchema.default({}),
 decisionTraceId:z.string().uuid().optional(),
 interventionId:z.string().uuid().optional(),
 interventionType:z.enum(INTERVENTIONS).optional(),
 modelVersion:version.optional(),policyVersion:version.optional(),
 breakdownRevision:id.optional(),parentStepId:id.optional(),
 source:z.enum(['user_action','system','synthetic']),
};
function relationships(value:z.infer<z.ZodObject<typeof fields>>,ctx:z.RefinementCtx){
 if(!value.type.startsWith('intervention_')&&!value.taskId)ctx.addIssue({code:'custom',message:'Task ID required'});
 if(value.type.startsWith('step_')&&!value.stepId)ctx.addIssue({code:'custom',message:'Step ID required'});
 if(value.stepId&&!value.taskId)ctx.addIssue({code:'custom',message:'Step must belong to a task'});
 if(value.type.startsWith('intervention_')&&(!value.interventionId||!value.interventionType||!value.policyVersion))ctx.addIssue({code:'custom',message:'Intervention ID, action and policy version required'});
 if(['step_generated','task_breakdown_modified'].includes(value.type)&&!value.breakdownRevision)ctx.addIssue({code:'custom',message:'Breakdown revision required'});
 if(value.context.actualMinutes!==undefined&&!['task_completed','task_abandoned','step_completed','step_blocked'].includes(value.type))ctx.addIssue({code:'custom',message:'Actual duration requires an observed outcome'});
}
export const eventInputSchema=z.object(fields).strict().superRefine(relationships);
export const eventSchema=z.object({...fields,schemaVersion:z.literal(EVENT_VERSION),userId:userIdSchema,recordedAt:timestamp,lineage:lineageSchema.optional(),offer:offerSchema.optional(),response:responseSchema.optional()}).strict().superRefine((value,ctx)=>{
 relationships(value,ctx);
 if (value.offer && (value.type!=='intervention_shown' || !value.lineage || !value.observation || !value.taskId || value.decisionTraceId!==value.interventionId || Date.parse(value.offer.decidedAt)>Date.parse(value.timestamp))) ctx.addIssue({code:'custom',message:'Invalid exposure'});
 if (value.response && (!value.lineage || !value.observation || !value.taskId || value.decisionTraceId!==value.interventionId || value.type!==(value.response.kind==='applied'?'intervention_accepted':'intervention_dismissed'))) ctx.addIssue({code:'custom',message:'Invalid response'});
 if(Date.parse(value.timestamp)>Date.parse(value.recordedAt))ctx.addIssue({code:'custom',message:'Event cannot occur after ingestion'});
});
/** Stricter contract for prospective execution-loop observations. Historical events stay readable. */
const executionObservationTypes = new Set<EventInput['type']>([
 'task_started','task_paused','task_resumed','step_started','step_blocked','step_resumed','step_completed','task_completed',
 'intervention_shown','intervention_accepted','intervention_dismissed',
]);
export const executionObservationSchema = eventSchema.superRefine((event,ctx)=>{
 if (!executionObservationTypes.has(event.type) || !event.taskId || !event.observation)
   ctx.addIssue({code:'custom',message:'Scoped execution observation required'});
 if (event.type.startsWith('step_') && !z.string().uuid().safeParse(event.stepId).success)
   ctx.addIssue({code:'custom',message:'Persistent step identity required'});
 if (event.type.startsWith('intervention_') && (!event.decisionTraceId || event.decisionTraceId!==event.interventionId))
   ctx.addIssue({code:'custom',message:'Validated intervention decision reference required'});
});

export const preferencesSchema=z.object({
 collectionEnabled:z.boolean().default(false),
 interventionsEnabled:z.boolean().default(false),
 personalizationEnabled:z.boolean().default(false),
 recoveryHistoryEnabled:z.boolean().default(false),
 trainingEnabled:z.boolean().default(false),
 externalTransferEnabled:z.boolean().default(false),
 retentionDays:z.number().int().min(1).max(365).default(90),
 maxEvents:z.number().int().min(10).max(5000).default(2000),
}).strict();
export const snapshotSchema=z.object({
 schemaVersion:z.literal(1),userId:userIdSchema,
 preferences:preferencesSchema,createdAt:timestamp,
 historyTruncated:z.boolean(),events:z.array(eventSchema).max(5000),
 consentRevision:z.number().int().nonnegative().default(0),
 dataEpoch:z.number().int().nonnegative().default(0),
 decisions:z.array(decisionTraceSchema).max(50).default([]),
 recoveryHistory:z.array(recoveryHistorySchema).max(50).default([]),
 recoveryHistoryEpoch:z.number().int().nonnegative().default(0),
}).strict().superRefine((value,ctx)=>{
 if(value.recoveryHistory.some(d=>d.userId!==value.userId))ctx.addIssue({code:'custom',message:'Mixed recovery partition'});
 const decisions=[...value.decisions,...value.recoveryHistory];
 if(decisions.length>50||new Set(decisions.map(d=>d.decisionId)).size!==decisions.length)ctx.addIssue({code:'custom',message:'Invalid bounded decision history'});
 if(value.decisions.some(d=>d.userId!==value.userId))ctx.addIssue({code:'custom',message:'Mixed decision partition'});
 if(new Set(value.decisions.map(d=>d.decisionId)).size!==value.decisions.length)ctx.addIssue({code:'custom',message:'Duplicate decision IDs'});
 if(value.events.some(e=>e.userId!==value.userId))ctx.addIssue({code:'custom',message:'Mixed user partition'});
 if(new Set(value.events.map(e=>e.eventId)).size!==value.events.length)ctx.addIssue({code:'custom',message:'Duplicate event IDs'});
});
export type BehavioralEvent=z.infer<typeof eventSchema>;
export type EventInput=z.input<typeof eventInputSchema>;
export type BehavioralContext=z.infer<typeof contextSchema>;
export type Preferences=z.infer<typeof preferencesSchema>;
export type Snapshot=z.infer<typeof snapshotSchema>;
