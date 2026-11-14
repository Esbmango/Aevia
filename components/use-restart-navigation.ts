"use client";
import {useContext,useEffect,useRef,useState} from 'react';
import type {Item} from '@/lib/life';
import {TaskAccountVisible} from './task-account-boundary';
import {RestartNavigationStore,RESTART_KEY,RESTART_TTL,type NavigationRead,type RestartHint} from '@/lib/restart-navigation';

/** Optional navigation metadata only. Home remains the sole owner of task state and writes. */
export function useRestartNavigation({accountId,accountEpoch,loaded,items}:{accountId:string;accountEpoch:number;loaded:boolean;items:Item[]}) {
  const ready=useContext(TaskAccountVisible);
  const context=useRef({ready,loaded,accountId,accountEpoch,items});
  context.current={ready,loaded,accountId,accountEpoch,items};
  const [store]=useState(()=>new RestartNavigationStore(()=>window.localStorage,()=>context.current));
  const [result,setResult]=useState<NavigationRead>({status:'none'}),[tick,setTick]=useState(0);
  const [saving,setSaving]=useState(false);
  const [request,setRequest]=useState<{task:Item;index:number}|null>(null);
  const sequence=useRef(0),lastScope=useRef('');
  useEffect(()=>{
    const at=++sequence.current,scope=accountId+':'+accountEpoch+':'+ready+':'+loaded;
    if(lastScope.current!==scope){store.invalidateSelection();lastScope.current=scope;}else store.invalidate();
    setResult({status:'none'});setSaving(false);
    void store.read().then(value=>{if(sequence.current===at)setResult(value);});
    return()=>{sequence.current++;store.invalidate();};
  },[store,ready,loaded,accountId,accountEpoch,items,tick]);
  useEffect(()=>{
    if(!request)return;
    const at=++sequence.current;setSaving(true);
    void store.record(request.task,request.index).then(async status=>{
      if(sequence.current!==at)return;
      const value:NavigationRead=status==='unavailable'?{status:'unavailable'}:await store.read();
      if(sequence.current===at){setResult(value);setSaving(false);}
    });
    return()=>{sequence.current++;store.invalidate();};
  },[store,request]);
  useEffect(()=>{
    const changed=(event:StorageEvent)=>{if(event.key===null||event.key===RESTART_KEY){sequence.current++;store.invalidateSelection();setResult({status:'none'});setTick(t=>t+1);}};
    window.addEventListener('storage',changed);return()=>window.removeEventListener('storage',changed);
  },[store]);
  useEffect(()=>{
    if(result.status!=='valid')return;
    const id=setTimeout(()=>setTick(t=>t+1),Math.max(0,result.hint.savedAt+RESTART_TTL-Date.now()));
    return()=>clearTimeout(id);
  },[result]);
  return {
    hint:ready&&loaded&&result.status==='valid'&&result.hint.accountId===accountId&&JSON.stringify(items.find(task=>task.id===result.hint.taskId))===JSON.stringify(result.source)?result.hint:null,
    lease:(hint:RestartHint)=>store.lease(hint),
    leaseCurrent:(lease:NonNullable<ReturnType<RestartNavigationStore['lease']>>)=>store.leaseCurrent(lease),
    saving,
    unavailable:result.status==='unavailable',
    record:(task:Item,index:number)=>{setSaving(true);setResult({status:'none'});setRequest({task:structuredClone(task),index});},
    dismiss:(hint:RestartHint)=>{sequence.current++;store.dismiss(hint);setSaving(false);setRequest(null);setResult({status:'none'});},
  };
}
