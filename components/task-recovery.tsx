"use client";
import {useRef, useState} from 'react';
import type {Item} from '@/lib/life';
import {recoveryDraftSchema, recoveryStatus, sameRecoveryRevision, saveRecoveryPoint, type RecoveryDraft} from '@/lib/task-recovery';
import {Button} from './ui/button';
import {Textarea} from './ui/textarea';

const fields = [
  ['doneSummary', '我已经做了什么'],
  ['blockingReason', '卡在哪里'],
  ['nextPhysicalAction', '回来先做什么'],
] as const;

export function TaskRecovery({task, busy, onSave}: {
  task: Item; busy: boolean; onSave: (opened: Item, updated: Item) => Promise<boolean>;
}) {
  const [opened, setOpened] = useState<Item | null>(null);
  const [draft, setDraft] = useState<RecoveryDraft>(() => recoveryDraftSchema.parse({}));
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const pending = useRef(false);
  const point = task.recoveryCheckpoint, status = recoveryStatus(task);
  const editable = task.kind === 'todo' && !task.done && task.execution === 'blocked';
  const changed = !!opened && !sameRecoveryRevision(task, opened);
  function edit() {
    setOpened(task); setDeleting(false); setError('');
    setDraft({doneSummary: point?.doneSummary ?? '', blockingReason: point?.blockingReason ?? '', nextPhysicalAction: point?.nextPhysicalAction ?? ''});
  }
  async function commit(remove = false) {
    if (pending.current || busy) return;
    const base = remove ? task : opened;
    if (!base || !sameRecoveryRevision(task, base)) {setError('任务已变化，请取消后重新打开恢复点。输入仍保留在这里。'); return;}
    pending.current = true; setSaving(true); setError('');
    try {
      const updated = remove ? {...task, recoveryCheckpoint: null} : saveRecoveryPoint(task, draft, crypto.randomUUID(), new Date().toISOString());
      if (updated !== task && !await onSave(base, updated)) throw new Error('保存未成功。输入仍保留，请检查连接或页面提示后重试。');
      setOpened(null); setDeleting(false);
    } catch (e) {setError(e instanceof Error ? e.message : '保存未成功，输入仍保留。');}
    finally {pending.current = false; setSaving(false);}
  }
  if (!editable && !point) return null;
  return <section className={'task-recovery ' + status} aria-label={'恢复点 · ' + task.title}>
    {point && <>
      <p className="meta">{status === 'current' ? '恢复点' : '历史恢复点 · 任务状态已变化'} · 你手动保存于 <time dateTime={point.savedAt}>{new Date(point.savedAt).toLocaleString()}</time></p>
      {status === 'stale' && <p className="meta">仅供回顾，不会替换当前进度或已完成步骤。</p>}
      <dl>{fields.map(([key, label]) => point[key] && <div key={key}><dt>{label}</dt><dd>{point[key]}</dd></div>)}</dl>
      {!fields.some(([key]) => point[key]) && <p className="meta">保存时未填写内容。</p>}
    </>}
    {!opened && !deleting && <div className="toolbar">
      {editable && <Button variant="ghost" disabled={busy || saving} onClick={edit}>{point ? '编辑恢复点' : '留个恢复点（可跳过）'}</Button>}
      {point && <Button variant="ghost" disabled={busy || saving} onClick={() => {setDeleting(true); setError('');}}>删除恢复点</Button>}
    </div>}
    {opened && <form onSubmit={e => {e.preventDefault(); void commit();}}>
      <p className="meta">这是普通任务备注，会随任务发送并保存到 AETIVA，不属于加密行为数据区。请勿填写敏感信息；需要联网保存。不会自动生成内容。</p>
      <fieldset disabled={busy || saving}>
        <legend className="sr-only">手动恢复点（各项均可留空）</legend>
        {fields.map(([key, label]) => <label className="field" key={key}><span>{label}（可留空）</span><Textarea rows={2} maxLength={1000} value={draft[key]} onChange={e => setDraft({...draft, [key]: e.target.value})}/></label>)}
        {changed && <p role="status">任务已变化，请取消后重新打开。当前输入未被替换。</p>}
        <div className="toolbar"><Button type="submit" variant="ghost" disabled={changed}>{saving ? '正在保存…' : '保存恢复点'}</Button><Button type="button" variant="ghost" onClick={() => {setOpened(null); setError('');}}>取消</Button></div>
      </fieldset>
    </form>}
    {deleting && <><p className="meta">仅删除这段任务备注，保留任务与行为历史。</p><div className="toolbar"><Button variant="ghost" disabled={busy || saving} onClick={() => void commit(true)}>确认删除恢复点</Button><Button variant="ghost" disabled={busy || saving} onClick={() => setDeleting(false)}>取消</Button></div></>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
