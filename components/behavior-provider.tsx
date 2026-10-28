"use client";
import {createContext, useContext, useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import {BehavioralSession} from '@/lib/behavior/browser-session';
import {type Snapshot} from '@/lib/behavior/schema';
import {type DecisionTrace} from '@/lib/behavior/decision-schema';
import {type Result} from '@/lib/behavior/store';
import {taskActionEvents, type ActionLease, type TaskReceipt} from '@/lib/behavior/lifecycle';
export function unwrap<T>(result: Result<T>): T {if (!result.ok) throw new Error('本地行为记录不可用；任务功能不受影响。'); return result.value;}
function useController() {
  const active = useRef<BehavioralSession | null>(null);
  const generation = useRef(0);
  const [snapshot, updateSnapshot] = useState<Snapshot | null>(null);
  // A slower operation may not resurrect an earlier consent/deletion generation.
  const setSnapshot = useCallback((next: Snapshot | null) => updateSnapshot(current => {
    if (current && next && current.userId === next.userId &&
      (next.consentRevision < current.consentRevision || next.dataEpoch < current.dataEpoch)) return current;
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
  async function unlock() {
    const attempt = ++generation.current;
    setBusy(true); setMessage('');
    const password = passphrase; setPassphrase('');
    try {
      const session = await BehavioralSession.unlock(password);
      if (attempt !== generation.current || document.hidden) {session.lock(); return;}
      active.current = session;
      const state = unwrap(await session.run(store => store.read()));
      if (attempt !== generation.current) return;
      setSnapshot(state); setTrace(state.decisions.at(-1) ?? null);
      setMessage('已在本设备解锁。口令不会上传，也没有保存在浏览器存储中。');
    } catch {if (attempt === generation.current) {lock(); setMessage('无法解锁：请检查口令、登录状态或浏览器存储。原有内容未被覆盖。');}}
    finally {setBusy(false);}
  }

  async function capture(userId: string): Promise<{session:BehavioralSession;lease:ActionLease} | null> {
    const session = active.current;
    if (!session || session.userId !== userId || document.hidden) return null;
    if (!snapshot || snapshot.userId !== userId || !snapshot.preferences.collectionEnabled) return null;
    return {session,lease:{userId,consentRevision:snapshot.consentRevision,dataEpoch:snapshot.dataEpoch}};
  }
  async function record(receipt: TaskReceipt, ticket: Awaited<ReturnType<typeof capture>>) {
    if (!ticket || active.current !== ticket.session || receipt.userId !== ticket.lease.userId || document.hidden) return;
    try {
      const inputs = await taskActionEvents(receipt);
      if (!inputs.length) return;
      unwrap(await ticket.session.run(store => store.recordAction(inputs,ticket.lease)));
      const next = unwrap(await ticket.session.run(store => store.read()));
      if (active.current === ticket.session) setSnapshot(next);
    } catch {lock(); setMessage('任务已保存；本地行为记录未保存。没有补录或推断遗漏行为。');}
  }
  async function forgetTask(taskId: string) {
    const session=active.current;
    if (!session) return;
    try {unwrap(await session.run(store=>store.deleteTask(taskId))); const next=unwrap(await session.run(store=>store.read())); if(active.current===session)setSnapshot(next);}
    catch {lock();}
  }
  return {active,generation,snapshot,setSnapshot,trace,setTrace,passphrase,setPassphrase,busy,setBusy,message,setMessage,lock,unlock,capture,record,forgetTask};
}
type Controller = ReturnType<typeof useController>;
const BehaviorContext=createContext<Controller|null>(null);
export function BehaviorProvider({children}:{children:ReactNode}) {const controller=useController(); return <BehaviorContext.Provider value={controller}>{children}</BehaviorContext.Provider>;}
export function useBehavior() {const controller=useContext(BehaviorContext);if(!controller)throw new Error('BehaviorProvider required');return controller;}
