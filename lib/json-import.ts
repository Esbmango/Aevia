// Complete model2 state only. No network, Vault, defaults, migration or logging.
import {exactState,canonical,type TaskBackup,validateBackup} from './recovery-poc/backup';
import {STAGING_STATE_BYTES,STAGING_BODY_BYTES} from './staging-capacity';
import type {State} from './life';
export function importState(raw:unknown):State {
  if(new TextEncoder().encode(JSON.stringify(raw)).length>STAGING_STATE_BYTES)throw Error('payload_too_large');
  const state=exactState(raw),items=new Map(state.items.map(t=>[t.id,t]));
  const validItem=(t:State['items'][number])=>{
    if(!t.id||t.recoveryCheckpoint&&(t.kind!=='todo'||t.recoveryCheckpoint.taskId!==t.id))throw Error('invalid_task_reference');
    if(t.link&&(!items.has(t.link)||!['goal','project'].includes(items.get(t.link)!.kind)))throw Error('invalid_task_reference');
  };
  state.items.forEach(validItem);
  for(const [date,day]of Object.entries(state.days)){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Set(day.missions.map(m=>m.id)).size!==day.missions.length)throw Error('invalid_history_reference');
    // Historical mission snapshots need not exist in today's items (deleted missions stay deleted).
    day.missions.forEach(m=>{if(m.kind!=='mission')throw Error('invalid_history_reference');if(!m.id)throw Error('invalid_history_reference');});
    if(Object.keys(day.claims).some(id=>!day.missions.some(m=>m.id===id)))throw Error('invalid_history_reference');
  }
  const activities=new Set(state.timeTracking.activities.map(a=>a.id));
  if(state.timeTracking.sessions.some(s=>!activities.has(s.activityId)))throw Error('invalid_timer_reference');
  // Growth references are historical. Deleted sources are allowed only when retained in history.
  const historical=new Set([...items.keys(),...Object.values(state.days).flatMap(d=>d.missions.map(m=>m.id))]);
  if(state.growth.some(g=>!historical.has(g.sourceId)||!items.has(g.targetId)))throw Error('invalid_growth_reference');
  return state;
}
export function importCounts(s:State){return {items:s.items.length,todos:s.items.filter(t=>t.kind==='todo').length,
  completed:s.items.filter(t=>t.done).length,steps:s.items.reduce((n,t)=>n+t.subtasks.length,0),
  completedSteps:s.items.reduce((n,t)=>n+t.subtasks.filter(x=>x.done).length,0),
  days:Object.keys(s.days).length,missions:Object.values(s.days).reduce((n,d)=>n+d.missions.length,0),
  sessions:s.timeTracking.sessions.length,activities:s.timeTracking.activities.length,growth:s.growth.length};}
export async function readImportFile(file:Pick<File,'size'|'text'>){
  if(file.size>STAGING_BODY_BYTES)throw Error('payload_too_large');
  let raw:unknown;try{raw=JSON.parse(await file.text());}catch{throw Error('invalid_json');}
  // Our pre-import recovery file can itself be restored through this same flow.
  if(raw&&typeof raw==='object'&&'payload'in raw){
    const b=raw as TaskBackup;
    if(!b.payload?.source)throw Error('invalid_json');
    await validateBackup(b,{site:b.payload.source.site,account:b.payload.source.account},Date.now());
    importState(b.payload.state);return b;
  }
  return importState(raw);
}
/** Reselect the downloaded pre-import backup, not merely a checkbox claiming it was saved. */
export async function verifySavedBackup(text:string,expected:TaskBackup){
  if(new TextEncoder().encode(text).length>STAGING_BODY_BYTES)throw Error('payload_too_large');
  const value=await validateBackup(JSON.parse(text),{site:expected.payload.source.site,account:expected.payload.source.account},Date.now());
  if(canonical(value)!==canonical(expected))throw Error('saved_backup_mismatch');
  return value.sha256;
}
export function importError(error:unknown){
  const code=error instanceof Error?error.message:'';
  const labels:Record<string,string>={payload_too_large:'完整文件或请求超过容量限制，未导入，也不会截断。',
    invalid_json:'文件不是有效 JSON。',invalid_request:'字段类型、版本或完整结构不符合当前模型，未修改数据。',unsupported_state_fields:'字段缺失、未知或需要转换；未自动填充或删改。',
    invalid_task_reference:'任务关联或恢复点引用无效，请复核源文件。',invalid_history_reference:'历史快照或积分引用无效。',
    invalid_timer_reference:'计时记录引用了不存在的活动分类。',invalid_growth_reference:'成长记录的关联无效，请复核源文件。',
    active_timer_requires_resolution:'请先结束当前活动计时；源文件也不能包含运行中的计时。',
    saved_backup_mismatch:'选择的备份与本次云端预览不一致。',backup_already_restored:'该文件已导入过，未重复写入。',
    revision_conflict:'云端数据已变化，请重新预览并保存新备份。',restore_conflict:'云端版本或账号已变化，请重新预览。',
    scope_changed:'会话已变化，请重新连接后预览。',preview_expired:'预览已过期，请重新预览。',
    response_unconfirmed:'结果尚未确认，请重新读取核对，不要重复提交。',backup_confirmation_required:'请下载并重新选择本次云端备份。'};
  return labels[code]??'校验或服务未通过，未确认导入。请保留文件并重新读取核对；系统不会自动重试。';
}
