"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useBehavior} from './behavior-provider';
import {useState} from 'react';
import {ShieldCheck, LockKeyhole, Download, Trash2, ArrowUpRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {BehavioralSession} from '@/lib/behavior/browser-session';
import {type Preferences} from '@/lib/behavior/schema';
import {type Result} from '@/lib/behavior/store';
import {type DecisionTrace} from '@/lib/behavior/decision-schema';
import {localReadiness} from '@/lib/behavior/readiness';
import {type ReadTaskInventory} from './behavior-provider';

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(tr("本地数据无法读取或保存。未生成个性化建议，任务功能仍可照常使用。"));
  return result.value;
}
function download(value: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], {type: 'application/json'}));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function BehaviorPrivacy({readInventory,accountId}: {readInventory: ReadTaskInventory;accountId:string}) {useLocale();
  const {active,snapshot,setSnapshot,trace,setTrace,passphrase,setPassphrase,busy,setBusy,message,setMessage,lock,unlock,eraseVault} = useBehavior();
  const [confirmErase,setConfirmErase]=useState(false);
  const [confirmHistoryErase,setConfirmHistoryErase]=useState(false);
  const [showReadiness,setShowReadiness]=useState(false);
  const readiness=showReadiness?localReadiness(snapshot,active.current?.userId,Date.now()):null;
  async function operate(action: (session: BehavioralSession) => Promise<void>) {
    const session = active.current;
    if (!session || busy) return;
    setBusy(true); setMessage('');
    try {await action(session);}
    catch (error) {lock(); setMessage(error instanceof Error ? error.message : tr("本地操作失败；任务功能不受影响。"));}
    finally {setBusy(false);}
  }
  async function refresh(session: BehavioralSession) {
    const next = unwrap(await session.run(store => store.read()));
    if (active.current === session) setSnapshot(next);
  }
  function configure(patch: Partial<Preferences>) {
    if (!snapshot) return;
    void operate(async session => {
      unwrap(await session.run(store => store.configure({...snapshot.preferences, ...patch})));
      await refresh(session); setTrace(null); setMessage(tr("设置已更新，先前的建议记录已失效并移除。"));
    });
  }
  async function erase() {
    lock(); setBusy(true);
    try {await eraseVault(); setMessage(tr("本账号在此设备的行为历史、同意设置和建议记录已删除。现有任务和积分保留。"));}
    catch {setMessage(tr("删除未完成，请确认登录及浏览器存储可用后重试。"));}
    finally {setBusy(false);}
  }
  function override(correction: NonNullable<DecisionTrace['userOverride']>['correction']) {
    if (!trace) return;
    const userOverride = {action: 'none' as const, correction, timestamp: new Date().toISOString()};
    if (!snapshot?.decisions.some(item => item.decisionId === trace.decisionId)) {
      setTrace({...trace, userOverride}); setMessage(tr("已按你的选择处理；没有保存额外记录，也不影响任务或积分。")); return;
    }
    void operate(async session => {
      const next = unwrap(await session.run(store => store.overrideDecision(trace.decisionId, userOverride)));
      if (active.current === session) setTrace(next);
      await refresh(session); setMessage(tr("已记录你的更正；不修改任务、降低积分或惩罚你的选择。"));
    });
  }
  return <section className="panel behavior-privacy" aria-labelledby="behavior-privacy-title">
    <div className="section-heading"><h2 id="behavior-privacy-title"><ShieldCheck size={20}/>{tr(" 隐私与个性化")}</h2><span className="meta">{snapshot ? tr("本地已解锁") : tr("本地已锁定")}</span></div>
    <p className="muted">{tr("你的行为数据由你决定。学习模型、训练和对外传输尚未开放；仅在解锁并授权后，记录你明确执行的任务动作。")}</p>
    <p className="meta">{tr("关闭或锁定这里，不影响任务、时间线和积分。日常任务仍按现有方式同步到 AETIVA；此处的行为历史单独留在本设备。")}</p>
    {!snapshot ? <form className="privacy-unlock" onSubmit={event => {event.preventDefault(); void unlock(readInventory,accountId);}}>
      <label htmlFor="behavior-passphrase">{tr("本地数据口令")}</label>
      <Input id="behavior-passphrase" type="password" autoComplete="current-password" minLength={12} maxLength={1024} required value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder={tr("至少 12 个字符，建议使用较长的独立口令")} disabled={busy}/>
      <p className="meta">{tr("首次使用会创建加密数据区。口令无法找回；忘记后只能删除此设备的行为数据。关闭页面、切到后台或闲置 5 分钟会锁定；在应用内切换栏目不锁定。")}</p>
      <Button type="submit" disabled={busy}><LockKeyhole size={16}/>{busy ? tr("正在处理…") : tr("创建 / 解锁本地数据")}</Button>
    </form> : <>
      <div className="privacy-consents">
        {([
          ['collectionEnabled', tr("事件收集"), tr("记录新建、开始、完成、受阻、继续和重新打开任务；不收集标题，不把闲置算作失败。")],
          ['personalizationEnabled', tr("使用本地历史提供建议"), tr("行为规则建议需要同时开启事件收集和规则提示；恢复建议历史只需另行授权，无需事件收集。")],
          ['interventionsEnabled', tr("规则提示"), tr("仅在你请求建议时检查已有规则；任务旁也可查看，不会主动通知。与另外两项授权同时开启时，本设备可记录实际展示的策略和你的选择。")],
          ['recoveryHistoryEnabled', tr("恢复建议历史（本机）"), tr("额外允许保存恢复规则、来源引用与选择，需要同时开启本地个性化。最多 50 条／7 天；不复制备注正文，不要求开启事件收集。")],
        ] as const).map(([key, title, description]) => <label className="privacy-consent" key={key}><input type="checkbox" checked={snapshot.preferences[key]} disabled={busy} onChange={event => configure({[key]: event.target.checked})}/><span><b>{title}</b><small>{description}</small></span></label>)}
        <label className="privacy-consent"><input type="checkbox" checked={false} disabled/><span><b>{tr("模型训练 · 尚未开放")}</b><small>{tr("独立授权，默认关闭。不会因开启事件收集而启用。")}</small></span></label>
        <label className="privacy-consent"><input type="checkbox" checked={false} disabled/><span><b>{tr("外部数据传输 · 尚未开放")}</b><small>{tr("行为历史不会自动发送给 Laurentina、LLM 提供商或分析服务。")}</small></span></label>
      </div>
      <div className="toolbar privacy-actions"><label>{tr("保留天数 ")}<Input aria-label={tr("行为数据保留天数")} type="number" min={1} max={365} defaultValue={snapshot.preferences.retentionDays} key={snapshot.preferences.retentionDays} disabled={busy} onBlur={event => {const days = Number(event.target.value); if (Number.isInteger(days) && days >= 1 && days <= 365 && days !== snapshot.preferences.retentionDays) configure({retentionDays: days}); else event.target.value = String(snapshot.preferences.retentionDays);}}/></label>
        <Button variant="ghost" disabled={busy} onClick={() => void operate(async session => {unwrap(await session.run(store => store.revoke())); await refresh(session); setTrace(null); setMessage(tr("全部授权已撤回，建议记录已移除。历史事件仍可检查或删除。"));})}>{tr("撤回全部授权")}</Button>
        <Button variant="ghost" disabled={busy} onClick={lock}><LockKeyhole size={15}/>{tr("立即锁定")}</Button>
      </div>
      <p className="meta">{tr("保留期限在下次访问时执行。删除历史也会移除依赖它的建议记录；没有单独保存的特征缓存或训练模型。")}</p>
      <details className="privacy-details" onToggle={e=>setShowReadiness(e.currentTarget.open)}><summary>{tr("本机观察准备度")}</summary>
        {readiness?.status==='available'?<>
          <p>{tr("仅统计当前授权期间在本设备实际展示的建议和已确认的执行记录。其他设备、锁定期间或离线未确认的动作可能缺失。")}</p>
          {(['start','granularity','recovery'] as const).map(area=>{const r=readiness.rows[area];return <p key={area}><b>{{start:tr("开始方式"),granularity:tr("步骤粒度"),recovery:tr("恢复方式")}[area]}</b>{tr(" · 展示 ")}{r.eligible}{tr("（")}{Object.entries(r.coverage).map(([k,v])=>k+' × '+v).join(tr("，"))||tr("无")}{tr("），采用 ")}{r.accepted}{tr("，改选 ")}{r.overridden}{tr("，不采纳 ")}{r.dismissed}{tr("。成熟窗口内观察到达成 ")}{r.matureSuccess}{tr("、明确受阻 ")}{r.matureUnsuccessful}{tr("，缺失 ")}{r.missing}{tr("，窗口未结束或无法归因 ")}{r.censored}{tr("。")}{area==='start'?tr("直接开始没有策略建议，暂无可用样本。"):tr("缺少独立验证，当前证据不足以启用个性化模型。")}</p>;})}
          <p className="meta">{tr("排除记录 · 旧格式 ")}{readiness.excluded.legacy}{tr("，合成 ")}{readiness.excluded.synthetic}{tr("，失效或过期 ")}{readiness.excluded.stale}{tr("，缺少范围 ")}{readiness.excluded.unscoped}{tr("，无法匹配 ")}{readiness.excluded.unmatched}{tr("。沉默和拒绝均不计为失败。")}</p>
        </>:<p>{tr("需要在本设备解锁，并分别授权事件收集、本地个性化和规则提示。")}</p>}
      </details>
      <details className="privacy-details"><summary>{tr("检查本地记录 · ")}{snapshot.events.length}{tr(" 个事件 / ")}{snapshot.decisions.length}{tr(" 条建议")}</summary>
        <p className="meta">{tr("仅保存必要的时间、事件类型和允许的结构化信息，不包含任务标题或笔记。")}</p>
        {snapshot.events.length ? <pre>{JSON.stringify(snapshot.events.slice(-20), null, 2)}</pre> : <p>{tr("暂无行为记录。这里不会从现有任务反推过去的行为。")}</p>}
        {snapshot.events.length > 20 && <p className="meta">{tr("显示最近 20 个事件；完整记录可通过本地导出查看。")}</p>}
      </details>
      <details className="privacy-details"><summary>{tr("恢复建议历史 · ")}{snapshot.recoveryHistory.length}{tr(" 条")}</summary>
        <p className="meta">{tr("以下是历史依据和选择，不是当前任务建议。原文仍只在普通同步任务备注中；这里没有保存副本。与其他建议合计最多 50 条，保留不超过 7 天（按更短的设置执行）。")}</p>
        {!snapshot.recoveryHistory.length && <p>{tr("暂无保留的恢复记录。未授权或锁定期间的选择不会事后补录。")}</p>}
        {snapshot.recoveryHistory.slice().reverse().map(record => <article key={record.decisionId} className="recovery-history-entry">
          <p><time dateTime={record.timestamp}>{new Date(record.timestamp).toLocaleString()}</time> · {({viewed:tr("已查看"),accepted:tr("采用并继续"),dismissed:tr("未采用"),correction_requested:tr("请求更正（尚未确认保存）"),corrected:tr("更正已保存")})[record.userAction.choice]}</p>
          <p>{record.explanation.text}</p><p className="meta">{tr("本地固定规则 · ")}{record.version}{tr(" · 当时通过验证；不代表当前状态或成功率")}</p>
          <details><summary>{tr("来源与审计元数据（无正文）")}</summary><pre>{JSON.stringify(record, null, 2)}</pre></details>
        </article>)}
        {!confirmHistoryErase ? <Button variant="ghost" disabled={busy} onClick={() => setConfirmHistoryErase(true)}>{tr("清空恢复建议历史")}</Button> : <div className="toolbar">
          <span>{tr("仅清空恢复建议历史，保留任务、备注与其他行为记录。")}</span>
          <Button variant="ghost" disabled={busy} onClick={() => void operate(async session => {unwrap(await session.run(store => store.clearRecoveryHistory())); await refresh(session); setConfirmHistoryErase(false); setMessage(tr("恢复建议历史已清空，延迟写入已失效。"));})}>{tr("确认清空恢复历史")}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => setConfirmHistoryErase(false)}>{tr("取消")}</Button>
        </div>}
      </details>
      <details className="privacy-details"><summary>{tr("导出 / 更换口令")}</summary><p className="meta">{tr("导出由你主动发起，下载的是未加密 JSON。下载后的副本不再受本地数据口令或这里的删除功能保护。")}</p>
        <Button variant="ghost" disabled={busy} onClick={() => void operate(async session => {const latest = unwrap(await session.run(store => store.read())); if (active.current === session) download(latest, 'aetiva-behavior-local.json');})}><Download size={15}/>{tr("下载未加密 JSON")}</Button>
        <form className="privacy-unlock" onSubmit={event => {event.preventDefault(); const password = passphrase; setPassphrase(''); void operate(async session => {await session.changePassphrase(password); setMessage(tr("口令已更换。其他已打开的数据区需要重新解锁。"));});}}>
          <label htmlFor="new-behavior-passphrase">{tr("新的本地口令")}</label><Input id="new-behavior-passphrase" type="password" autoComplete="new-password" minLength={12} maxLength={1024} required value={passphrase} onChange={event => setPassphrase(event.target.value)} disabled={busy}/><Button variant="ghost" type="submit" disabled={busy}>{tr("更换口令")}</Button>
        </form>
      </details>
      <div className="privacy-recommendation"><Button variant="ghost" disabled={busy} onClick={() => void operate(async session => {const next = unwrap(await session.run(store => store.decide())); await refresh(session); if (active.current === session) setTrace(next);})}>{tr("查看当前规则建议 ")}<ArrowUpRight size={15}/></Button><span className="meta">{tr("不是 ML 预测，不会改变你的任务。")}</span></div>
      {trace && <DecisionTransparency trace={trace} busy={busy} onOverride={override}/>}
    </>}
    <details className="privacy-details"><summary>{tr("删除本设备的行为数据")}</summary><p className="meta">{tr("仅删除当前账号的行为历史、建议审计记录和同意设置。任务、财务记录、积分及你已下载的副本不在删除范围内。")}</p>
      {!confirmErase ? <Button variant="ghost" disabled={busy} onClick={() => setConfirmErase(true)}><Trash2 size={15}/>{tr("删除行为数据")}</Button> : <div className="toolbar"><span>{tr("确认删除当前账号的本地行为数据？")}</span><Button variant="destructive" disabled={busy} onClick={() => void erase()}>{tr("确认删除")}</Button><Button variant="ghost" onClick={() => setConfirmErase(false)}>{tr("取消")}</Button></div>}
    </details>
    <p className="meta">{tr("加密用于保护锁定时的存储副本，不能阻止恶意脚本或浏览器扩展读取已解锁的数据。")}</p>
    {message && <p className="privacy-status" role="status">{message}</p>}
  </section>;
}
export function DecisionTransparency({trace, busy, onOverride, onPrivacy}: {trace: DecisionTrace; busy: boolean; onPrivacy?:()=>void; onOverride: (correction: NonNullable<DecisionTrace['userOverride']>['correction']) => void}) {useLocale();
  return <div className="decision-transparency">
    <p className="eyebrow">{trace.audit.status === 'passed' ? tr("规则检查已通过 · 不是成功率预测") : tr("已回退 · 未提供个性化判断")}</p>
    <h3>{tr("为什么这样建议？")}</h3><p>{trace.explanation.text}</p>
    {trace.audit.status === 'fallback' && trace.audit.codes.length > 0 && <p className="meta">{trace.audit.codes.includes('consent_missing') ? tr("尚未开启所需授权，因此没有提供个性化建议。") : tr("候选结果未通过数据或版本检查，因此已停止使用它。")}</p>}
    <details><summary>{tr("使用了什么信息？")}</summary><p>{trace.provenance.source === 'none' ? tr("这次回退没有使用行为历史。") : tr("仅使用{0}最近一周的步骤受阻次数：{1} 次。", [trace.scope?tr("这项任务当前执行周期"):tr("本地记录"), trace.featureInputs.blockedCount ?? 0])}</p><p className="meta">{tr("没有使用任务文本、笔记、精力状态或敏感特征推断。缺失信息不会被补成模型结论。")}</p></details>
    <details><summary>{tr("信息离开我的设备了吗？")}</summary><p>{tr("此规则在本设备计算，没有发送行为数据。登录身份检查会访问 AETIVA 自己的服务，不附带行为历史。")}</p></details>
    <details><summary>{tr("这是规则还是模型？有多可靠？")}</summary><p>{trace.mechanism==='rule'?tr("这是可重复检查的固定规则，没有经过验证的成功率或置信度。规则通过检查，表示输入和计算相符，不表示建议一定适合你。"):tr("学习模型目前未启用。")}</p></details>
    <details><summary>{tr("如何更正或覆盖建议？")}</summary><p>{tr("你始终可以按自己的计划行动。选择不会降低积分，也不会被记录为任务失败。")}</p><div className="toolbar"><Button variant="ghost" disabled={busy} onClick={() => onOverride('not_relevant')}>{tr("不采纳")}</Button><Button variant="ghost" disabled={busy} onClick={() => onOverride('prefer_own_plan')}>{tr("按自己的计划")}</Button><Button variant="ghost" disabled={busy} onClick={() => onOverride('wrong_context')}>{tr("依据不符合实际")}</Button></div>{trace.userOverride && <p role="status">{tr("已采用你的选择。")}</p>}</details>
    <details><summary>{tr("如何关闭个性化或删除历史？")}</summary><p>{tr("在“偏好设置 → 隐私与个性化”使用“撤回全部授权”停止使用历史并清除建议记录；使用“删除本设备的行为数据”同时清除事件历史。任务管理继续可用。")}</p>{onPrivacy&&<Button variant="ghost" onClick={onPrivacy}>{tr("管理隐私与历史")}</Button>}</details>
    <details><summary>{tr("机器可读审计记录")}</summary><pre>{JSON.stringify(trace, null, 2)}</pre></details>
  </div>;
}
