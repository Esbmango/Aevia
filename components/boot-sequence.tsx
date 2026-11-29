"use client";
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {useEffect,useState,type CSSProperties} from 'react';
import {BrandMark} from './brand-mark';
import symbol from '../public/branding/aetiva-symbol.svg?inline';
import wordmark from '../public/branding/aetiva-wordmark.svg?inline';

/** Cold-start brand motion (560 ms): the orbit draws once, the large node lands last, the wordmark fades in, with the
 *  original two-sided connecting rails and the two-line track that joins under the brand.
 *  Readiness ends it at any point; there is no minimum display time. The exit fade is 200 ms. */
export function BootSequence({ready,failed}:{ready:boolean;failed:boolean}){useLocale();
  const [released,setReleased]=useState(ready),[hidden,setHidden]=useState(ready);
  useEffect(()=>{if(ready)setReleased(true);},[ready]);
  useEffect(()=>{
    if(!released)return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setHidden(true);return;}
    // Exit-fade cleanup only: ready content is interactive immediately; no minimum play time.
    const timer=setTimeout(()=>setHidden(true),200);
    return ()=>clearTimeout(timer);
  },[released]);
  if(hidden||failed)return null;
  const exit=ready||released;
  return <div className={'boot-sequence'+(exit?' boot-exit':'')} role="status" aria-label={tr("AETIVA 正在载入")} aria-hidden={exit||undefined}>
    <div className="boot-rail boot-left"/><div className="boot-rail boot-right"/>
    <div className="boot-center" style={{'--boot-symbol':`url("${symbol}")`,'--boot-wordmark':`url("${wordmark}")`} as CSSProperties}>
      <span className="aevia-brand boot-brand" role="img" aria-label="AETIVA"><BrandMark launch className="boot-mark"/><span className="aevia-brand-text"><span className="aevia-wordmark" aria-hidden="true"/><span className="aevia-tagline">YOUR LIFE. ADAPTIVELY.</span></span></span>
      <div className="boot-track"><i/><i/></div>
      <small>{tr("正在连接…")}</small>
    </div>
  </div>;
}
