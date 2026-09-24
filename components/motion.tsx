"use client";
import {useEffect,useRef,useState} from 'react';
import {Check} from 'lucide-react';
import {Progress} from '@/components/ui/progress';
import {cn} from '@/lib/utils';
export function PageReveal({children,timeline=false}:{children:React.ReactNode;timeline?:boolean}){return <div className={cn('page-reveal',timeline&&'page-reveal-timeline')}>{children}</div>}
export function LineReveal(){return <span className="line-reveal" aria-hidden="true"/>}
export function AnimatedNumber({value,digits=0}:{value:number;digits?:number}){
 const [display,setDisplay]=useState(value);const current=useRef(value);
 useEffect(()=>{let frame=0;const initial=current.current,start=performance.now(),reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;const tick=(now:number)=>{const t=reduced?1:Math.min(1,(now-start)/420),eased=1-Math.pow(1-t,3);current.current=initial+(value-initial)*eased;setDisplay(current.current);if(t<1)frame=requestAnimationFrame(tick)};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame)},[value]);
 return <><span aria-hidden="true">{display.toFixed(digits)}</span><span className="sr-only">{value.toFixed(digits)}</span></>;
}
export function ProgressMotion({value=0,className}:{value?:number;className?:string}){
 const safe=Math.max(0,Math.min(100,value));
 return <div className={cn('progress-motion',className)}><Progress value={safe}/><span className="progress-node-track" style={{transform:`translateX(${safe-100}%)`}} aria-hidden="true"><i/></span></div>;
}
export function CompletionMotion({message}:{message:string}){
 const complete=message.startsWith('Objective Complete');
 return <div className={cn('toast',complete&&'completion-motion')} role="status">{complete?<><span className="completion-title"><Check size={15}/>OBJECTIVE COMPLETE</span><LineReveal/><span>{message.replace('Objective Complete · ','')}</span></>:<><Check size={16}/>{message}</>}</div>;
}
