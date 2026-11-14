"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import type {Item} from '@/lib/life';
import {createQuickTodo} from '@/lib/quick-task';
import {Button} from './ui/button';
import {Input} from './ui/input';

/** UI draft only. All writes remain owned by Home's authenticated/CAS save path. */
export function QuickTask({accountId,accountEpoch,busy,onCreate}:{accountId:string;accountEpoch:number;busy:boolean;onCreate:(task:Item)=>Promise<boolean>}) {
  const id=useId(),scope=accountId+':'+accountEpoch;
  const [title,setTitle]=useState(''),[error,setError]=useState(''),[working,setWorking]=useState(false);
  const pending=useRef(false),attempt=useRef<{title:string;task:Item}|null>(null),epoch=useRef(0),live=useRef(scope);
  live.current=scope;
  useEffect(()=>{epoch.current++;setTitle('');setError('');setWorking(false);pending.current=false;attempt.current=null;return()=>{epoch.current++;};},[scope]);
  async function submit(event:FormEvent){
    event.preventDefault();if(pending.current||busy)return;
    let task:Item;
    try{task=attempt.current?.title===title?attempt.current.task:createQuickTodo(title,crypto.randomUUID());}
    catch{setError('请填写单行任务标题，最多 200 字。');return;}
    attempt.current={title,task};pending.current=true;setWorking(true);setError('');const at=epoch.current;
    const current=()=>at===epoch.current&&scope===live.current;
    try{
      const saved=await onCreate(task);if(!current())return;
      if(!saved)throw Error('任务未确认保存，标题仍保留。请重试；若提示冲突，请先重新读取并核对。');
      setTitle('');attempt.current=null;
    }catch(e){if(current())setError(e instanceof Error?e.message:'保存失败，标题仍保留。');}
    finally{if(current()){pending.current=false;setWorking(false);}}
  }
  return <form className="quick-task" aria-label="快速创建任务" aria-busy={working} onSubmit={submit}>
    <label htmlFor={id}>现在想做什么？</label>
    <div className="quick-task-input"><Input id={id} aria-label="新任务标题" aria-describedby={id+'-help'+(error?' '+id+'-error':'')} aria-invalid={!!error} placeholder="写下一个任务，按 Enter 添加" maxLength={200} value={title} disabled={busy||working} onChange={e=>{setTitle(e.target.value);setError('');}} onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.preventDefault();}}/><Button type="submit" disabled={busy||working||!title.trim()}>{working?'正在保存…':'添加任务'}</Button></div>
    <p id={id+'-help'} className="meta">只写标题即可。创建后点击开始；需要时再拆解。</p>
    {error&&<p id={id+'-error'} role="alert" className="error">{error}</p>}
  </form>;
}
