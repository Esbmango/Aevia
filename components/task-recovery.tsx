"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect, useRef, useState} from 'react';
import type {Item} from '@/lib/life';
import {recoveryDraftSchema, recoveryStatus, sameRecoveryRevision, saveRecoveryPoint, type RecoveryDraft} from '@/lib/task-recovery';
import {Button} from './ui/button';
import {Textarea} from './ui/textarea';
import {createRecoveryCandidate, overrideRecoveryDecision, recoveryPresentation, validateRecoveryDecision} from '@/lib/recovery-policy';
import type {RecoveryDecisionTrace} from '@/lib/behavior/decision-schema';
import {useVisibleDecision} from './use-visible-decision';
import {useBehavior, type RecoveryHistoryTicket} from './behavior-provider';

const fields = [
  ['doneSummary', '我已经做了什么'],
  ['blockingReason', '卡在哪里'],
  ['nextPhysicalAction', '回来先做什么'],
] as const;

export function TaskRecovery({task, busy, onSave, onResume, accountId, accountEpoch, editRequest=0}: {
  task: Item; busy: boolean; onSave: (opened: Item, updated: Item) => Promise<boolean>;
  onResume: (expected: Item) => Promise<boolean>; accountId: string; accountEpoch: number; editRequest?:number;
}) {useLocale();
  const behavior = useBehavior();
  const [opened, setOpened] = useState<Item | null>(null);
  const [draft, setDraft] = useState<RecoveryDraft>(() => recoveryDraftSchema.parse({}));
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const pending = useRef(false);
  const [decision, setDecision] = useState<{task: Item; trace: RecoveryDecisionTrace} | null>(null);
  const point = task.recoveryCheckpoint, status = recoveryStatus(task);
  const editable = task.kind === 'todo' && !task.done && task.execution === 'blocked';
  const changed = !!opened && !sameRecoveryRevision(task, opened);
  const context = {task, userId: accountId, accountEpoch, requested: true};
  // No cached prose: recompute the gate and resolve the current field only when rendering.
  const recommendation = decision && sameRecoveryRevision(task, decision.task) ? recoveryPresentation(decision.trace, context, Date.now()) : null;
  const history=useRef<RecoveryHistoryTicket|null>(null);
  const presented=editable&&!opened&&!deleting&&recommendation&&!recommendation.trace.userOverride?recommendation.trace:undefined;
  const exposure=useVisibleDecision(presented?.decisionId,at=>{
    if(presented)history.current=behavior.beginRecovery(presented,context,at);
  });
  const ticket=()=>decision&&history.current?.decisionId===decision.trace.decisionId?history.current:null;
  function requestRecommendation() {
    if (!editable || busy || saving) return;
    setError('');
    try {
      const now = Date.now();
      const checked = validateRecoveryDecision(createRecoveryCandidate(context, {decisionId: crypto.randomUUID(), timestamp: new Date(now).toISOString()}), context, now);
      if (!checked.trace) throw new Error('unavailable');
      history.current=null;setDecision({task, trace: checked.trace});
    } catch {setDecision(null); setError(tr("这条建议暂时无法验证。你仍可编辑恢复点或直接继续任务。"));}
  }
  async function choose(choice: 'accepted' | 'dismissed' | 'correction_requested') {
    if (!decision || pending.current || busy || !sameRecoveryRevision(task, decision.task)) return;
    const trace = overrideRecoveryDecision(decision.trace, context, choice, Date.now());
    if (!trace) {setDecision(null); setError(tr("任务或恢复点已变化，请重新查看建议。")); return;}
    if (choice === 'accepted') {
      pending.current = true; setSaving(true); setError('');
      try {
        // Explicit button action only; the ordinary task core decides whether resume can commit.
        if (!await onResume(task)) throw new Error(tr("任务未确认恢复，建议仍保留。请检查连接或页面提示。"));
        behavior.recoveryChoice(ticket(), 'accepted');
        setDecision({...decision, task, trace});
      } catch (e) {setError(e instanceof Error ? e.message : tr("暂时无法继续任务，请重试。"));}
      finally {pending.current = false; setSaving(false);}
    } else {
      behavior.recoveryChoice(ticket(), choice);
      setDecision({...decision, task, trace});
      if (choice === 'correction_requested') edit();
    }
  }
  function edit() {
    setOpened(task); setDeleting(false); setError('');
    setDraft({doneSummary: point?.doneSummary ?? '', blockingReason: point?.blockingReason ?? '', nextPhysicalAction: point?.nextPhysicalAction ?? ''});
  }
  useEffect(()=>{if(editRequest&&editable)edit();},[editRequest]);
  async function commit(remove = false) {
    if (pending.current || busy) return;
    const base = remove ? task : opened;
    if (!base || !sameRecoveryRevision(task, base)) {setError(tr("任务已变化，请取消后重新打开恢复点。输入仍保留在这里。")); return;}
    pending.current = true; setSaving(true); setError('');
    try {
      const updated = remove ? {...task, recoveryCheckpoint: null} : saveRecoveryPoint(task, draft, crypto.randomUUID(), new Date().toISOString());
      if (updated !== task && !await onSave(base, updated)) throw new Error(tr("保存未成功。输入仍保留，请检查连接或页面提示后重试。"));
      if (!remove && decision?.trace.userOverride?.choice === 'correction_requested') behavior.recoveryChoice(ticket(), 'corrected');
      setOpened(null); setDeleting(false); setDecision(null);
    } catch (e) {setError(e instanceof Error ? e.message : tr("保存未成功，输入仍保留。"));}
    finally {pending.current = false; setSaving(false);}
  }
  if (!editable && !point) return null;
  return <section className={'task-recovery ' + status} aria-label={tr("恢复点 · ") + task.title}>
    {point && <>
      <p className="recovery-caption">{status === 'current' ? tr("上次停在这里") : tr("历史上下文")} <span>{tr("· 你手动保存的内容")}</span></p>
      <p className="meta">{status === 'current' ? tr("恢复点") : tr("历史恢复点 · 任务状态已变化")}{tr(" · 你手动保存于 ")}<time dateTime={point.savedAt}>{new Date(point.savedAt).toLocaleString()}</time></p>
      {status === 'stale' && <p className="meta">{tr("仅供回顾，不会替换当前进度或已完成步骤。")}</p>}
      <dl>{fields.map(([key, label]) => point[key] && <div key={key}><dt>{tr(label)}</dt><dd>{point[key]}</dd></div>)}</dl>
      {!fields.some(([key]) => point[key]) && <p className="meta">{tr("保存时未填写内容。")}</p>}
    </>}
    {editable && !opened && !deleting && <div className="recovery-recommendation" aria-label={tr("本地恢复建议")}>
      {recommendation && !recommendation.trace.userOverride ? <>
        <p className="meta">{tr("本地固定规则 · 由你主动查看")}</p>
        {recommendation.suggestedAction && <><h4>{recommendation.trace.output.action === 'review_history' ? tr("建议先核对历史信息") : tr("建议的下一步")}</h4><p className="recovery-next">{recommendation.suggestedAction}</p></>}
        <div ref={exposure}><p className="recovery-reason"><b>{tr("为什么这样建议？")}</b> {recommendation.trace.explanation.text}</p></div>
        {recommendation.suggestedAction && <div className="toolbar">
          <Button variant="ghost" disabled={busy || saving} onClick={() => void choose('accepted')}>{saving ? tr("正在继续…") : tr("采用并继续任务")}</Button>
          <Button variant="ghost" disabled={busy || saving} onClick={() => void choose('correction_requested')}>{tr("更正下一步")}</Button>
          <Button variant="ghost" disabled={busy || saving} onClick={() => void choose('dismissed')}>{tr("暂不采用")}</Button>
        </div>}
        <details><summary>{tr("数据与规则依据")}</summary>
          <p>{tr("只检查当前任务状态、恢复点版本和字段是否填写。")}{recommendation.trace.output.action === 'use_saved_next_action' ? tr("动作原文直接来自你保存的下一步。") : tr("通用回顾动作来自固定规则，没有补写你的进度或下一步。")}{tr("不会推断进度、理解阻碍原因或给出成功率。")}</p>
          <p>{tr("建议在本机生成，不使用行为历史，也不调用外部 AI。恢复点是随任务同步的普通备注，不在加密行为数据区中。")}</p>
          <p>{tr("只有数据区已解锁，且开启本地个性化与「恢复建议历史」授权时，才保存规则、来源引用和选择；不保存备注正文。可在偏好设置检查或清空，最多 50 条／7 天。")}</p>
          <p>{tr("采用只会在你点击后继续任务，不会完成任务或发放积分。不采纳不会记作失败；你也可以用任务上方的「继续任务」。")}</p>
          <details><summary>{tr("查看本次审计记录（仅内存）")}</summary><pre>{JSON.stringify(recommendation.trace, null, 2)}</pre></details>
        </details>
      </> : <>
        {decision && <p className="meta" role="status">{recommendation?.trace.userOverride?.choice === 'dismissed' ? tr("已收起本次建议，不影响任务或积分。") : recommendation?.trace.userOverride?.choice === 'correction_requested' ? tr("你可以修正恢复点，再重新查看建议。") : tr("任务或恢复点已变化，旧建议已收起。")}</p>}
        <Button variant="ghost" disabled={busy || saving} onClick={requestRecommendation}>{decision ? tr("重新查看恢复建议") : point?tr("返回上次进度"):tr("查看继续建议")}</Button>
        <p className="meta">{tr("只使用这条任务备注 · 无需开启行为采集")}</p>
      </>}
    </div>}
    {!opened && !deleting && <div className="toolbar">
      {editable && <Button variant="ghost" disabled={busy || saving} onClick={edit}>{point ? tr("编辑恢复点") : tr("留个恢复点（可跳过）")}</Button>}
      {point && <Button variant="ghost" disabled={busy || saving} onClick={() => {setDeleting(true); setError('');}}>{tr("删除恢复点")}</Button>}
    </div>}
    {opened && <form onSubmit={e => {e.preventDefault(); void commit();}}>
      <p className="meta">{tr("这是普通任务备注，会随任务发送并保存到 AETIVA，不属于加密行为数据区。请勿填写敏感信息；需要联网保存。不会自动生成内容。")}</p>
      <fieldset disabled={busy || saving}>
        <legend className="sr-only">{tr("手动恢复点（各项均可留空）")}</legend>
        {fields.map(([key, label]) => <label className="field" key={key}><span>{tr(label)}{tr("（可留空）")}</span><Textarea rows={2} maxLength={1000} value={draft[key]} onChange={e => setDraft({...draft, [key]: e.target.value})}/></label>)}
        {changed && <p role="status">{tr("任务已变化，请取消后重新打开。当前输入未被替换。")}</p>}
        <div className="toolbar"><Button type="submit" variant="ghost" disabled={changed}>{saving ? tr("正在保存…") : tr("保存恢复点")}</Button><Button type="button" variant="ghost" onClick={() => {setOpened(null); setError('');}}>{tr("取消")}</Button></div>
      </fieldset>
    </form>}
    {deleting && <><p className="meta">{tr("删除这段备注及相关恢复建议历史，保留任务与其他行为记录。数据区锁定时，相关历史会在下次解锁后显示前清除。")}</p><div className="toolbar"><Button variant="ghost" disabled={busy || saving} onClick={() => void commit(true)}>{tr("确认删除恢复点")}</Button><Button variant="ghost" disabled={busy || saving} onClick={() => setDeleting(false)}>{tr("取消")}</Button></div></>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
