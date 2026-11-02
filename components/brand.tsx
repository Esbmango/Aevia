import {cn} from '@/lib/utils';
/** Assets are centralized: replace the SVGs without changing navigation or motion. */
export function Brand({symbolOnly=false,tagline=false,className=''}:{symbolOnly?:boolean;tagline?:boolean;className?:string}){
 return <span className={cn('aevia-brand',symbolOnly&&'aevia-brand-symbol',className)} role="img" aria-label="AETIVA · Your life. Adaptively."><span className="aevia-symbol" aria-hidden="true"/>{!symbolOnly&&<span className="aevia-brand-text"><span className="aevia-wordmark" aria-hidden="true"/>{tagline&&<span className="aevia-tagline">YOUR LIFE. ADAPTIVELY.</span>}</span>}</span>;
}
