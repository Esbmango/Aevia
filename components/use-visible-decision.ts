"use client";
import {useEffect,useRef} from 'react';
import type {ChoiceResponse,ChoiceScope} from '@/lib/behavior/choice-contract';
import {useBehavior} from './behavior-provider';

/** Fire once for a rendered recommendation in an open, visible document. Never backfill on unlock. */
export function useVisibleDecision(id:string|undefined,onShown:(at:string)=>void) {
  const element=useRef<HTMLDivElement>(null), seen=useRef<string|null>(null);
  const callback=useRef(onShown);callback.current=onShown;
  useEffect(()=>{
    const node=element.current;
    if (!node || !id || seen.current===id || typeof IntersectionObserver==='undefined')return;
    let live=true;
    const observer=new IntersectionObserver(entries=>{
      if(!live || document.hidden || seen.current===id || !entries.some(e=>e.target===node&&e.isIntersecting&&e.intersectionRatio>0))return;
      if(!node.isConnected || node.closest('details:not([open])') || !node.getClientRects().length)return;
      seen.current=id;observer.disconnect();callback.current(new Date().toISOString());
    });
    observer.observe(node);
    const recheck=()=>{if(!document.hidden && seen.current!==id){observer.unobserve(node);observer.observe(node);}};
    document.addEventListener('visibilitychange',recheck);
    return ()=>{live=false;observer.disconnect();document.removeEventListener('visibilitychange',recheck);};
  },[id]);
  return element;
}

export function useChoiceExposure(scope:ChoiceScope|null, visible=true) {
  const behavior=useBehavior(), ticket=useRef<ReturnType<typeof behavior.beginChoice>>(null);
  const element=useVisibleDecision(visible?scope?.decisionId:undefined,at=>{
    ticket.current=scope?behavior.beginChoice(scope,at):null;
  });
  function respond(choice:ChoiceResponse){
    if(scope && ticket.current?.scope.decisionId===scope.decisionId)behavior.answerChoice(ticket.current,choice);
  }
  return {element,respond};
}
