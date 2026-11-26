"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect,useRef,useState} from 'react';
import {readSiriFragment,siriTask,siriDraft} from '@/lib/integrations/siri';
import {z} from 'zod';
import type {Item} from '@/lib/life';
import {Button} from './ui/button';
import {Input} from './ui/input';

/** Mount only inside the verified account workspace; no device/server secret in a shortcut. */
export function AssistantHandoff({busy,onCreate,onRecheck}:{busy:boolean;onCreate:(task:Item)=>Promise<boolean>;onRecheck:()=>Promise<unknown>}){useLocale();
  const [draft,setDraft]=useState<z.infer<typeof siriDraft>|null>(null),[error,setError]=useState(''),[done,setDone]=useState(false),[pending,setPending]=useState(false);
  const lock=useRef(false),draftVersion=useRef(0);
  useEffect(()=>{
    function consume(){try{const d=readSiriFragment(location.hash);if(d){draftVersion.current++;setDraft(d);setDone(false);setError('');history.replaceState(null,'',location.pathname+location.search);}}catch{setError(tr("语音草稿无效或过长，没有创建任务。"));history.replaceState(null,'',location.pathname+location.search);}}
    consume();window.addEventListener('hashchange',consume);return()=>{draftVersion.current++;window.removeEventListener('hashchange',consume);};
  },[]);
  if(!draft&&!error)return null;
  return <section className="panel" aria-label={tr("Siri 任务草稿")}><h2>{tr("从 Siri 添加到 AETIVA")}</h2><p className="muted">{tr("这是待确认的文字，不会自动解析“明天”等日期或自动保存。使用当前已登录账号。")}</p>
    {draft&&!done&&<form onSubmit={async e=>{e.preventDefault();if(busy||lock.current)return;const version=draftVersion.current;let task:Item;try{task=siriTask(draft);}catch{setError(tr("请填写合法的任务内容和日期，尚未保存。"));return;}lock.current=true;setPending(true);setError('');try{const saved=await onCreate(task);if(version!==draftVersion.current)return;if(saved)setDone(true);else setError(tr("保存未确认，草稿保留。先读取最新状态核对，再使用同一草稿重试。"));}catch{if(version===draftVersion.current)setError(tr("保存未确认，草稿保留。"));}finally{lock.current=false;setPending(false);}}}>
      <label className="field">{tr("任务内容")}<Input required maxLength={200} value={draft.title} disabled={pending} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      <label className="field">{tr("日期（可留空）")}<Input type="date" value={draft.date} disabled={pending} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
      <Button disabled={busy||pending}>{tr("确认添加任务")}</Button><Button type="button" variant="ghost" disabled={busy||pending} onClick={()=>void onRecheck()}>{tr("读取最新状态并保留草稿")}</Button>
    </form>}
    {done&&<p role="status">{tr("任务已保存。可在 Today / Timeline 中查看。")}</p>}{error&&<p role="alert">{error}</p>}
    <Button variant="ghost" disabled={pending} onClick={()=>{setDraft(null);setError('');setDone(false);}}>{tr("关闭草稿")}</Button>
  </section>;
}
