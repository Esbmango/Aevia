"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect,useId,useRef,useState,useSyncExternalStore,type FormEvent} from 'react';
import type {Item} from '@/lib/life';
import {resolveQuickAttempt,type QuickAttempt} from '@/lib/quick-task';
import {Button} from './ui/button';
import {Input} from './ui/input';

/** First-use hint: shown on a device until the first task is added here; the flag is device-only UI state, no task data. */
const HINT_KEY='aetiva-hint-quick-task-v1';
function hintSeen(){try{return localStorage.getItem(HINT_KEY)==='seen'}catch{return true}}
function markHintSeen(){try{localStorage.setItem(HINT_KEY,'seen')}catch{}}
function subscribeHint(onChange:()=>void){window.addEventListener('storage',onChange);return()=>window.removeEventListener('storage',onChange);}

/** UI draft only. All writes remain owned by Home's authenticated/CAS save path. */
export function QuickTask({accountId,accountEpoch,busy,onCreate}:{accountId:string;accountEpoch:number;busy:boolean;onCreate:(task:Item)=>Promise<boolean>}) {useLocale();
  const id=useId(),scope=accountId+':'+accountEpoch;
  const [title,setTitle]=useState(''),[error,setError]=useState(''),[working,setWorking]=useState(false);
  const pending=useRef(false),attempt=useRef<QuickAttempt|null>(null),epoch=useRef(0),live=useRef(scope);
  const [hintDismissed,setHintDismissed]=useState(false);
  const hint=!useSyncExternalStore(subscribeHint,hintSeen,()=>true)&&!hintDismissed;
  live.current=scope;
  useEffect(()=>{epoch.current++;setTitle('');setError('');setWorking(false);pending.current=false;attempt.current=null;return()=>{epoch.current++;};},[scope]);
  async function submit(event:FormEvent){
    event.preventDefault();if(pending.current||busy)return;
    let task:Item;
    try{task=resolveQuickAttempt(title,attempt.current,crypto.randomUUID()).task;}
    catch{setError(tr("请填写单行任务标题，最多 200 字。"));return;}
    attempt.current={title,task};pending.current=true;setWorking(true);setError('');const at=epoch.current;
    const current=()=>at===epoch.current&&scope===live.current;
    try{
      const saved=await onCreate(task);if(!current())return;
      if(!saved)throw Error(tr("任务未确认保存，标题仍保留。请重试；若提示冲突，请先重新读取并核对。"));
      setTitle('');attempt.current=null;if(hint){markHintSeen();setHintDismissed(true);}
    }catch(e){if(current())setError(e instanceof Error?e.message:tr("保存失败，标题仍保留。"));}
    finally{if(current()){pending.current=false;setWorking(false);}}
  }
  return <form className="quick-task" aria-label={tr("快速创建任务")} aria-busy={working} onSubmit={submit}>
    <label htmlFor={id}>{tr("现在想做什么？")}</label>
    <div className="quick-task-input"><Input id={id} aria-label={tr("新任务标题")} aria-describedby={[hint&&id+'-help',error&&id+'-error'].filter(Boolean).join(' ')||undefined} aria-invalid={!!error} placeholder={tr("写下一个任务，按 Enter 添加")} maxLength={200} value={title} disabled={busy||working} onChange={e=>{setTitle(e.target.value);setError('');}} onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.preventDefault();}}/><Button type="submit" disabled={busy||working||!title.trim()}>{working?tr("正在保存…"):tr("添加任务")}</Button></div>
    {hint&&<p id={id+'-help'} className="meta">{tr("只写标题即可。创建后点击开始；需要时再拆解。")}</p>}
    {error&&<p id={id+'-error'} role="alert" className="error">{error}</p>}
  </form>;
}
