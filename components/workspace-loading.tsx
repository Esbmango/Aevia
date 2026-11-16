import type {ReactNode} from 'react';

/** Same data-free first frame for origin, identity and task loading; no second splash. */
export function WorkspaceLoading({title='正在连接工作台',detail='正在安全读取你的记录…',children}:{title?:string;detail?:string;children?:ReactNode}) {
  return <main className="workspace-loading" aria-live="polite"><div>
    <h2><span className="connection-indicator" aria-hidden="true"/>{title}</h2>
    <p>{detail}</p>{children}
  </div></main>;
}
