// Every subject, task, note, clock and resource UUID here is SYNTHETIC.
import {createRequire} from 'node:module';
import {mkdtempSync, mkdirSync, rmSync} from 'node:fs';
import path from 'node:path';
import {LocalDatabase} from './sqlite.mjs';
const require=createRequire(import.meta.url), modules=process.env.AETIVA_RECOVERY_MODULES;
if(!modules)throw Error('Run node scripts/run-recovery-poc.mjs test|demo');
export const backup=require(path.join(modules,'lib/recovery-poc/backup.js'));
export const {RecoveryRepository}=require(path.join(modules,'lib/recovery-poc/repository.js'));
export const {RecoveryService}=require(path.join(modules,'lib/recovery-poc/service.js'));
export const {initialState,itemSchema,TASK_WRITE_VERSION}=require(path.join(modules,'lib/life.js'));
export const {saveRecoveryPoint,recoveryStatus}=require(path.join(modules,'lib/task-recovery.js'));
export const {behavioralAccountId}=require(path.join(modules,'lib/behavior/account.js'));
export const SITE='SYNTHETIC-release0031', A='SYNTHETIC-account-A', B='SYNTHETIC-account-B';
export const SOURCE='00000000-0000-4000-8000-000000003101', TARGET='00000000-0000-4000-8000-000000003102';
export const NOW=Date.parse('2026-11-07T12:00:00.000Z');
export const PASS='SYNTHETIC-disposable-backup-only';
export function taskState(label='source') {
  const state=initialState();
  const blocked=itemSchema.parse({id:'SYNTHETIC-task',kind:'todo',title:'SYNTHETIC '+label,execution:'blocked',executionRevision:4,
    executionCycle:'SYNTHETIC-cycle',points:5,subtasks:[{title:'SYNTHETIC complete',done:true},{title:'SYNTHETIC pending',done:false}]});
  state.items=[saveRecoveryPoint(blocked,{doneSummary:'SYNTHETIC progress',blockingReason:'SYNTHETIC blocker',nextPhysicalAction:'SYNTHETIC next action'},'00000000-0000-4000-8000-000000003103',new Date(NOW-1000).toISOString()),
    itemSchema.parse({id:'SYNTHETIC-done',kind:'todo',title:'SYNTHETIC completed',done:true,points:7,completedAt:'2026-11-06'})];
  state.days={'2026-11-06':{missions:[],claims:{'SYNTHETIC-claim':{level:2,points:9}}}};
  state.identity.motto='SYNTHETIC motto';
  state.timeTracking.sessions=[{id:'SYNTHETIC-timer',activityId:'study',name:'SYNTHETIC study',color:'#205fdf',start:'2026-11-06T10:00:00.000Z',end:'2026-11-06T10:10:00.000Z'}];
  return state;
}
export function request(body){return new Request('https://synthetic.invalid/api/state',{method:'PUT',headers:{origin:'https://synthetic.invalid'},body:JSON.stringify(body)});}
export async function apiBody(repo,subject=A){const row=await repo.read(subject);return {state:JSON.parse(row.data),accountId:await behavioralAccountId(subject),revision:row.revision,taskWriteVersion:TASK_WRITE_VERSION};}
export async function fixture() {
  mkdirSync('work',{recursive:true});
  const directory=mkdtempSync(path.resolve('work/recovery-drill-'));
  const sourceDB=new LocalDatabase(path.join(directory,'staging.sqlite'),SOURCE),targetDB=new LocalDatabase(path.join(directory,'restore.sqlite'),TARGET);
  const source=new RecoveryRepository(sourceDB,SITE,SOURCE),target=new RecoveryRepository(targetDB,SITE,TARGET);
  for(const repo of [source,target])for(const subject of [A,B]) {
    const generation=crypto.randomUUID();
    await repo.db.prepare('INSERT INTO recovery_guards VALUES (?,?,?)').bind(SITE,subject,generation).run();
    await repo.lease(subject,generation).initialize(subject,JSON.stringify(taskState(subject===B?'B':repo===source?'source':'target')));
  }
  const state={subject:A,time:NOW}, key=await RecoveryService.newSigningKey();
  const identity=async()=>state.subject;
  const service=repo=>new RecoveryService(repo,identity,key,()=>state.time);
  return {directory,sourceDB,targetDB,source,target,state,key,identity,exporter:service(source),restorer:service(target),service,
    cleanup(){sourceDB.close();targetDB.close();rmSync(directory,{recursive:true,force:true});}};
}
