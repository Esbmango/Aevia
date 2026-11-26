"use client";
import {tr} from '@/lib/i18n';
import {createContext, useContext, useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {BehavioralSession,eraseCurrentBehavioralVault} from '@/lib/behavior/browser-session';
import type {ChoiceResponse,ChoiceScope} from '@/lib/behavior/choice-contract';
import {type Snapshot} from '@/lib/behavior/schema';
import {type DecisionTrace} from '@/lib/behavior/decision-schema';
import {type Result} from '@/lib/behavior/store';
import {committedActionId,taskActionEvents, type ActionLease, type TaskReceipt} from '@/lib/behavior/lifecycle';
import {type RecoveryDecisionTrace, type RecoveryHistory} from '@/lib/behavior/decision-schema';
import {recoveryHistoryAllowed, type RecoveryLease, type RecoverySource} from '@/lib/behavior/recovery-history';
import {type RecoveryContext} from '@/lib/recovery-policy';
export type ReadTaskInventory=()=>Promise<{account:string;asOf:number;taskIds:string[];sources:RecoverySource[]}>;
export type RecoveryHistoryTicket = {session: BehavioralSession; generation: number; lease: RecoveryLease; decisionId: string; pending: Promise<boolean>};
export function unwrap<T>(result: Result<T>): T {if (!result.ok) throw new Error(tr("本地行为记录不可用；任务功能不受影响。")); return result.value;}
function useController(transport?:typeof fetch) {
  const active = useRef<BehavioralSession | null>(null);
  const generation = useRef(0);
  const [snapshot, updateSnapshot] = useState<Snapshot | null>(null);
  // A slower operation may not resurrect an earlier consent/deletion generation.
  const setSnapshot = useCallback((next: Snapshot | null) => updateSnapshot(current => {
    if (current && next && current.userId === next.userId &&
      (next.consentRevision < current.consentRevision || next.dataEpoch < current.dataEpoch || next.recoveryHistoryEpoch < current.recoveryHistoryEpoch)) return current;
    return next;
  }), []);
  const [trace, setTrace] = useState<DecisionTrace | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const dispose = useCallback(() => {generation.current++; active.current?.lock(); active.current = null;}, []);
  const lock = useCallback(() => {
    dispose();
    setSnapshot(null); setTrace(null); setPassphrase('');
  }, [dispose]);
  useEffect(() => {
    const hidden = () => {if (document.hidden) lock();};
    const changed = (event: StorageEvent) => {if (event.key === null || event.key === 'aetiva.behavior.v1.' + active.current?.userId) lock();};
    let timeout: ReturnType<typeof setTimeout>;
    const reset = () => {clearTimeout(timeout); timeout = setTimeout(lock, 5 * 60_000);};
    reset();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', lock);
    window.addEventListener('storage', changed);
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      dispose(); clearTimeout(timeout);
      document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', lock);
      window.removeEventListener('storage', changed); window.removeEventListener('pointerdown', reset); window.removeEventListener('keydown', reset);
    };
  }, [lock, dispose]);
  async function unlock(readInventory: ReadTaskInventory, expectedAccount:string) {
    const attempt = ++generation.current;
    setBusy(true); setMessage('');
    const password = passphrase; setPassphrase('');
    try {
      const session = await BehavioralSession.unlock(password,transport);
      if (attempt !== generation.current || document.hidden) {session.lock(); return;}
      if(session.userId!==expectedAccount){session.lock();throw Error('account_changed');}
      active.current = session;
      const inventory=await readInventory();
      if(inventory.account!==expectedAccount || active.current!==session || generation.current!==attempt)throw Error('scope_changed');
      unwrap(await session.run(store => store.reconcileRecovery(inventory.sources,inventory)));
      const state = unwrap(await session.run(store => store.read()));
      if (attempt !== generation.current) return;
      setSnapshot(state); setTrace(state.decisions.at(-1) ?? null);
      setMessage(tr("已在本设备解锁。口令不会上传，也没有保存在浏览器存储中。"));
    } catch {if (attempt === generation.current) {lock(); setMessage(tr("无法解锁：请检查口令、登录状态或浏览器存储。原有内容未被覆盖。"));}}
    finally {setBusy(false);}
  }

  async function capture(userId: string): Promise<{session:BehavioralSession;lease:ActionLease} | null> {
    const session = active.current;
    if (!session || session.userId !== userId || document.hidden) return null;
    if (!snapshot || snapshot.userId !== userId || !snapshot.preferences.collectionEnabled) return null;
    return {session,lease:{userId,consentRevision:snapshot.consentRevision,dataEpoch:snapshot.dataEpoch}};
  }
  async function record(receipt: Omit<TaskReceipt,'actionId'>, ticket: Awaited<ReturnType<typeof capture>>, revision: number) {
    if (!ticket || active.current !== ticket.session || receipt.userId !== ticket.lease.userId || document.hidden) return;
    try {
      const actionId = await committedActionId(receipt.userId,revision,receipt.after.id);
      const inputs = await taskActionEvents({...receipt,actionId});
      if (!inputs.length) return;
      unwrap(await ticket.session.run(store => store.recordAction(inputs,ticket.lease)));
      const next = unwrap(await ticket.session.run(store => store.read()));
      if (active.current === ticket.session) setSnapshot(next);
    } catch {lock(); setMessage(tr("任务已保存；本地行为记录未保存。没有补录或推断遗漏行为。"));}
  }
  async function forgetTask(taskId: string, expectedAccount:string) {
    const session=active.current;
    if (session?.userId!==expectedAccount || !session) return;
    try {unwrap(await session.run(store=>store.deleteTask(taskId))); const next=unwrap(await session.run(store=>store.read())); if(active.current===session)setSnapshot(next);}
    catch {lock();}
  }
  function beginChoice(scope:ChoiceScope,at:string) {
    const session=active.current, p=snapshot?.preferences;
    if(!session || session.userId!==scope.userId || snapshot?.userId!==scope.userId || document.hidden ||
       !p?.collectionEnabled || !p.personalizationEnabled || !p.interventionsEnabled)return null;
    const lease={userId:scope.userId,consentRevision:snapshot.consentRevision,dataEpoch:snapshot.dataEpoch};
    const pending=session.run(s=>s.observeChoice(scope,lease,at)).then(unwrap).catch(()=>false);
    const ticket={session,scope,lease,pending};
    void pending.then(async saved=>{if(saved && active.current===session){
      const next=await session.run(s=>s.read());if(next.ok && active.current===session)setSnapshot(next.value);
    }}).catch(()=>{});
    return ticket;
  }
  function answerChoice(ticket:NonNullable<ReturnType<typeof beginChoice>>,response:ChoiceResponse) {
    const at=new Date().toISOString();
    void ticket.pending.then(async saved=>{
      if(!saved || active.current!==ticket.session || document.hidden)return;
      const answer=await ticket.session.run(s=>s.observeChoice(ticket.scope,ticket.lease,at,response));
      if(answer.ok && answer.value && active.current===ticket.session){
        const next=await ticket.session.run(s=>s.read());if(next.ok && active.current===ticket.session)setSnapshot(next.value);
      }
    }).catch(()=>{});
  }
  function beginRecovery(trace: RecoveryDecisionTrace, context: RecoveryContext, at:string): RecoveryHistoryTicket | null {
    const session = active.current;
    if (!session || session.userId !== context.userId || !snapshot || !recoveryHistoryAllowed(snapshot) || document.hidden) return null;
    const ticket: RecoveryHistoryTicket = {session, generation: generation.current, decisionId: trace.decisionId,
      lease: {userId: session.userId, consentRevision: snapshot.consentRevision, recoveryHistoryEpoch: snapshot.recoveryHistoryEpoch}, pending: Promise.resolve(false)};
    ticket.pending = (async () => {
      try {
        const saved = unwrap(await session.run(store => store.recordRecovery(trace, context, ticket.lease,{at,lease:{userId:session.userId,consentRevision:snapshot.consentRevision,dataEpoch:snapshot.dataEpoch}})));
        if (active.current !== session || generation.current !== ticket.generation) return false;
        const next = unwrap(await session.run(store => store.read()));
        if (active.current === session) setSnapshot(next);
        return saved;
      } catch {if (active.current === session) {lock(); setMessage(tr("恢复建议仍可使用；这次历史未能保存，没有补录。"));} return false;}
    })();
    return ticket;
  }
  function recoveryChoice(ticket: RecoveryHistoryTicket | null, choice: Exclude<RecoveryHistory['userAction']['choice'], 'viewed'>) {
    if (!ticket) return;
    const prior = ticket.pending, timestamp = new Date().toISOString();
    ticket.pending = (async () => {
      if (!await prior || active.current !== ticket.session || generation.current !== ticket.generation || document.hidden) return false;
      try {
        const saved = unwrap(await ticket.session.run(store => store.recoveryChoice(ticket.decisionId, {choice, timestamp}, ticket.lease)));
        const next = unwrap(await ticket.session.run(store => store.read()));
        if (active.current === ticket.session) setSnapshot(next);
        return saved;
      } catch {if (active.current === ticket.session) {lock(); setMessage(tr("任务操作不受影响；本次恢复选择未保存到历史。"));} return false;}
    })();
  }
  async function forgetRecovery(taskId: string, expectedAccount:string) {
    const session = active.current;
    if (!session || session.userId!==expectedAccount) return; // Deleted source references are reconciled before history is shown on next unlock.
    try {unwrap(await session.run(store => store.clearRecoveryHistory(taskId))); const next = unwrap(await session.run(store => store.read())); if (active.current === session) setSnapshot(next);}
    catch {lock();}
  }
  const eraseVault=()=>eraseCurrentBehavioralVault(transport);
  return {active,generation,snapshot,setSnapshot,trace,setTrace,passphrase,setPassphrase,busy,setBusy,message,setMessage,lock,unlock,capture,record,forgetTask,beginChoice,answerChoice,beginRecovery,recoveryChoice,forgetRecovery,eraseVault};
}
type Controller = ReturnType<typeof useController>;
const BehaviorContext=createContext<Controller|null>(null);
export function BehaviorProvider({children,transport}:{children:ReactNode;transport?:typeof fetch}) {const controller=useController(transport); return <BehaviorContext.Provider value={controller}>{children}</BehaviorContext.Provider>;}
export function useBehavior() {const controller=useContext(BehaviorContext);if(!controller)throw new Error('BehaviorProvider required');return controller;}
