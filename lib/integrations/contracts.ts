import {z} from 'zod';
import {itemSchema} from '../life';
import {createQuickTodo} from '../quick-task';

export const INTEGRATION_VERSION='aetiva.tasks.v1';
export const INTEGRATION_ROOT='/api/integrations/v1';
export const INTEGRATION_TASKS=INTEGRATION_ROOT+'/tasks';
export const INTEGRATION_CREDENTIALS=INTEGRATION_ROOT+'/credentials';
export const INTEGRATION_BODY_BYTES=32_768;
export const credentialId=z.union([z.string().uuid(),z.string().refine(s=>s.startsWith('i2_')&&z.string().uuid().safeParse(s.slice(3)).success)]);
export const idempotencyKey=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$/);
export function isIntegrationPath(path:string){
  return path===INTEGRATION_TASKS||path===INTEGRATION_CREDENTIALS||new RegExp('^'+INTEGRATION_CREDENTIALS+'/(?:i2_)?[a-f0-9-]{36}/(revoke|rotate)$').test(path);
}
export function validDate(value:string){
  if(!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value))return false;
  const [y,m,d]=value.split('-').map(Number),date=new Date(Date.UTC(y,m-1,d));
  return date.getUTCFullYear()===y&&date.getUTCMonth()===m-1&&date.getUTCDate()===d;
}
export const timeZoneSchema=z.string().min(1).max(100).refine(value=>{
  try{new Intl.DateTimeFormat('en',{timeZone:value});return true;}catch{return false;}
},'A valid, explicitly selected IANA time zone is required');
export const integrationTaskSchema=z.object({
  title:itemSchema.shape.title.refine(s=>!/[\u0000-\u001f\u007f]/.test(s)),
  notes:itemSchema.shape.notes.optional(),
  date:z.string().refine(s=>s==='today'||validDate(s)).optional(),
  time:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),
  priority:itemSchema.shape.priority.optional(),
  estimatedMinutes:z.number().int().min(1).max(1440).optional(),
}).strict().refine(task=>!task.time||!!task.date,{message:'A time requires an explicit date',path:['date']});
export const createTaskRequest=z.object({apiVersion:z.literal(INTEGRATION_VERSION),task:integrationTaskSchema}).strict();
export type IntegrationTask=z.infer<typeof integrationTaskSchema>;
export const issueCredentialRequest=z.object({revision:z.number().int().nonnegative().safe(),confirmed:z.literal(true),
  label:z.string().trim().min(1).max(80).refine(s=>!/[\u0000-\u001f\u007f]/.test(s)),
  timeZone:timeZoneSchema,expiresInDays:z.number().int().min(1).max(30).default(7),
}).strict();
export const credentialActionRequest=issueCredentialRequest.pick({revision:true,confirmed:true}).extend({expiresInDays:z.number().int().min(1).max(30).default(7)}).strict();
export const credentialView=z.object({id:credentialId,label:z.string(),scope:z.enum(['tasks:create','tasks:read_today','tasks:update']),scopes:z.array(z.enum(['tasks:create','tasks:read_today','tasks:update'])).optional(),timeZone:z.string(),createdAt:z.number(),expiresAt:z.number(),revokedAt:z.number().nullable()}).strict();
export type CredentialView=z.infer<typeof credentialView>;
export const taskCreatedView=z.object({id:z.string().uuid(),date:z.string(),time:z.string(),priority:z.enum(['none','low','medium','high'])}).strict();

export function normalizedIntegrationTask(task:IntegrationTask,id:string,timeZone:string,now:number){
  const parts=task.date==='today'?new Intl.DateTimeFormat('en',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now)):[];
  const date=task.date==='today'?['year','month','day'].map(type=>parts.find(p=>p.type===type)!.value).join('-'):task.date??'';
  // duration is used for actual workout minutes in the current model. Do not repurpose it.
  const estimate=task.estimatedMinutes===undefined?'':`预计用时：${task.estimatedMinutes} 分钟（创建时提供）`;
  const notes=[task.notes??'',estimate].filter(Boolean).join('\n\n');
  return itemSchema.parse({...createQuickTodo(task.title,id),notes,date,time:task.time??'',priority:task.priority??'none'});
}

/** Stable assistant contract. This does not run an LLM, grant access or permit arbitrary state writes. */
export const AETIVA_CREATE_TASK_TOOL={name:'aetiva.create_task',description:'Create one task only after the user explicitly asks. Dates use the owner-confirmed integration time zone; omit unknown times.',
  parameters:{type:'object',additionalProperties:false,required:['title'],properties:{
    title:{type:'string',minLength:1,maxLength:200},notes:{type:'string',maxLength:30000},
    date:{type:'string',description:'today or an explicit YYYY-MM-DD calendar date'},time:{type:'string',pattern:'^(?:[01]\\d|2[0-3]):[0-5]\\d$'},
    priority:{type:'string',enum:['none','low','medium','high']},estimatedMinutes:{type:'integer',minimum:1,maximum:1440,description:'Saved explicitly in the new task notes; does not start a timer'},
  }}} as const;
