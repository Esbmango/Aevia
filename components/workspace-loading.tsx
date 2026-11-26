import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import type {ReactNode} from 'react';

/** Same data-free first frame for origin, identity and task loading; no second splash. */
export function WorkspaceLoading({title=tr("正在连接工作台"),detail=tr("正在安全读取你的记录…"),children}:{title?:string;detail?:string;children?:ReactNode}) {useLocale();
  return <main className="workspace-loading" aria-live="polite"><div>
    <h2><span className="connection-indicator" aria-hidden="true"/>{title}</h2>
    <p>{detail}</p>{children}
  </div></main>;
}
