/** Release-003.1 POC only. Not imported by application routes. No Vault payloads. */
import {z} from 'zod';
import {validExecutionState} from '../execution-loop';
import {stateSchema,type State} from '../life';

const limit=2_000_000;
const encoder=new TextEncoder();
export const uuid=z.string().uuid();
export const revision=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER-1);
const hex=z.string().regex(/^[a-f0-9]{64}$/);
export const sourceSchema=z.object({site:z.string().max(100).refine(s=>s.startsWith('SYNTHETIC-')||s.startsWith('STAGING-')&&uuid.safeParse(s.slice(8)).success),
  account:z.string().regex(/^u_[a-f0-9]{64}$/),database:uuid,revision,generation:uuid}).strict();
export type Source=z.infer<typeof sourceSchema>;
export function canonical(value:unknown):string {
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical((value as Record<string,unknown>)[k])).join(',')+'}';
  const result=JSON.stringify(value);if(result===undefined)throw Error('invalid_json');return result;
}
export async function hash(value:unknown){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(canonical(value))))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export function exactState(raw:unknown):State {
  // Normal schemas insert defaults/strip unknown fields. A restore must never do that silently.
  if(encoder.encode(canonical(raw)).length>limit)throw Error('backup_too_large');
  const state=stateSchema.parse(raw);
  if(!validExecutionState(state))throw Error('invalid_execution_checkpoint');
  if(canonical(state)!==canonical(raw))throw Error('unsupported_state_fields');
  if(new Set(state.items.map(t=>t.id)).size!==state.items.length||state.items.some(t=>t.recoveryCheckpoint&&(t.kind!=='todo'||t.recoveryCheckpoint.taskId!==t.id)))throw Error('invalid_task_reference');
  return state;
}
const payloadSchema=z.object({format:z.literal('aetiva-task-backup-poc'),version:z.literal(1),
  contract:z.enum(['v15-taskWriteVersion-1','p1-taskWriteVersion-2']),backupId:uuid,createdAt:z.string().datetime(),
  source:sourceSchema,state:z.unknown()}).strict();
const packageSchema=z.object({payload:payloadSchema,sha256:hex}).strict();
export type TaskBackup={payload:Omit<z.infer<typeof payloadSchema>,'state'>&{state:State};sha256:string};
/** Preserve historic import receipt digests for untouched v15 files. */
export function backupContract(state: State) {
  const hasExecution = (task:State['items'][number]) =>
    !!task.executionClock || task.execution === 'cancelled' || task.subtasks.some(step=>step.id);
  return state.items.some(hasExecution) || Object.values(state.days).some(day=>day.missions.some(hasExecution))
    ? 'p1-taskWriteVersion-2' as const : 'v15-taskWriteVersion-1' as const;
}
export async function makeBackup(state:State,source:Source,consented:boolean,now:number):Promise<TaskBackup>{
  if(consented!==true)throw Error('export_consent_required');
  const payload={format:'aetiva-task-backup-poc' as const,version:1 as const,contract:backupContract(state),
    backupId:crypto.randomUUID(),createdAt:new Date(now).toISOString(),source:sourceSchema.parse(source),state:exactState(state)};
  return {payload,sha256:await hash(payload)};
}
export async function validateBackup(raw:unknown,owner:{site:string;account:string},now:number):Promise<TaskBackup>{
  if(encoder.encode(canonical(raw)).length>limit+10_000)throw Error('backup_too_large');
  const b=packageSchema.parse(raw);
  if(b.payload.source.site!==owner.site||b.payload.source.account!==owner.account)throw Error('backup_owner_mismatch');
  if(Date.parse(b.payload.createdAt)>now)throw Error('future_backup');
  if(await hash(b.payload)!==b.sha256)throw Error('integrity_failed');
  const state = exactState(b.payload.state);
  if (b.payload.contract === 'v15-taskWriteVersion-1' && backupContract(state) !== b.payload.contract) throw Error('unsupported_state_fields');
  return {...b,payload:{...b.payload,state}};
}
const envelopeSchema=z.object({format:z.literal('aetiva-task-backup-encrypted-poc'),version:z.literal(1),
  algorithm:z.literal('AES-256-GCM'),kdf:z.literal('PBKDF2-SHA-256'),iterations:z.literal(600_000),
  salt:z.string().regex(/^[a-f0-9]{32}$/),iv:z.string().regex(/^[a-f0-9]{24}$/),
  ciphertext:z.string().min(32).max(4_100_000).regex(/^(?:[a-f0-9]{2})+$/)}).strict();
const toHex=(v:Uint8Array)=>Array.from(v,n=>n.toString(16).padStart(2,'0')).join('');
const bytes=(s:string)=>new Uint8Array(s.match(/../g)!.map(v=>parseInt(v,16)));
const aad=encoder.encode('aetiva-task-backup-poc:1:NOT-A-VAULT');
async function key(password:string,salt:Uint8Array<ArrayBuffer>){
  if(password.length<12||password.length>1024)throw Error('invalid_backup_passphrase');
  const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600_000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealBackup(b:TaskBackup,password:string){
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const text=canonical(b);if(encoder.encode(text).length>limit+10_000)throw Error('backup_too_large');
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},await key(password,salt),encoder.encode(text));
  return JSON.stringify({format:'aetiva-task-backup-encrypted-poc',version:1,algorithm:'AES-256-GCM',kdf:'PBKDF2-SHA-256',iterations:600_000,
    salt:toHex(salt),iv:toHex(iv),ciphertext:toHex(new Uint8Array(ciphertext))});
}
export async function openBackup(text:string,password:string,owner:{site:string;account:string},now:number){
  if(text.length>4_110_000)throw Error('backup_too_large');
  const e=envelopeSchema.parse(JSON.parse(text));
  let plaintext:ArrayBuffer;
  try {plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(e.iv),additionalData:aad},await key(password,bytes(e.salt)),bytes(e.ciphertext));}
  catch {throw Error('cannot_decrypt_backup');}
  return validateBackup(JSON.parse(new TextDecoder().decode(plaintext)),owner,now);
}

export function restoredState(before:State,backup:State):State {
  // Running focus timers need a separate explicit reconciliation design, never silent replay.
  if([...before.timeTracking.sessions,...backup.timeTracking.sessions].some(s=>s.end===null))throw Error('active_timer_requires_resolution');
  const next=structuredClone(backup);
  for(const task of next.items){
    const prior=before.items.find(t=>t.id===task.id);
    const value=Math.max(task.executionRevision,prior?.executionRevision??0)+1;
    revision.parse(value);task.executionRevision=value;
    // A restored session is historical. Preserve the chosen step and measured intervals.
    if (task.executionClock?.activeSessionId) {
      task.execution='blocked';
      task.executionClock={...task.executionClock,activeSessionId:null,pauseReason:'pause'};
    }
    // Checkpoint text/revision is preserved, not relabelled as fresh progress.
  }
  return exactState(next);
}
export function difference(before:State,after:State){
  const a=new Map(before.items.map(t=>[t.id,t])),b=new Map(after.items.map(t=>[t.id,t]));
  return {items:[...new Set([...a.keys(),...b.keys()])].filter(id=>canonical(a.get(id)??null)!==canonical(b.get(id)??null)).map(id=>({id,
    change:!a.has(id)?'added':!b.has(id)?'removed':'changed',doneBefore:a.get(id)?.done??null,doneAfter:b.get(id)?.done??null,
    checkpointChanged:canonical(a.get(id)?.recoveryCheckpoint??null)!==canonical(b.get(id)?.recoveryCheckpoint??null)})),
    sections:['days','growth','identity','settings','timeTracking'].filter(k=>canonical(before[k as keyof State])!==canonical(after[k as keyof State])),
    warning:'Whole-account replacement, including deletions and historical rewards. Restored checkpoints remain historical. Review full before/after; no new rewards are issued.'};
}

// Migration packages retain original+converted state; distinct AAD/format prevents treating these as Vault or restore backups.
const migrationEnvelope=envelopeSchema.extend({format:z.literal('aetiva-migration-encrypted'),ciphertext:z.string().min(32).max(8_300_000).regex(/^(?:[a-f0-9]{2})+$/)});
const migrationAAD=encoder.encode('aetiva-migration-preparation:1:NOT-A-VAULT');
export async function sealMigrationDocument(document:unknown,password:string){
 const text=canonical(document);if(encoder.encode(text).length>4_110_000)throw Error('migration_too_large');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:migrationAAD},await key(password,salt),encoder.encode(text));
 return JSON.stringify({format:'aetiva-migration-encrypted',version:1,algorithm:'AES-256-GCM',kdf:'PBKDF2-SHA-256',iterations:600_000,salt:toHex(salt),iv:toHex(iv),ciphertext:toHex(new Uint8Array(ciphertext))});
}
export async function openMigrationDocument(text:string,password:string):Promise<unknown>{
 if(text.length>8_310_000)throw Error('migration_too_large');const e=migrationEnvelope.parse(JSON.parse(text));
 try{const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(e.iv),additionalData:migrationAAD},await key(password,bytes(e.salt)),bytes(e.ciphertext));
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{throw Error('cannot_decrypt_migration');}
}
