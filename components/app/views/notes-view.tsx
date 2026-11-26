'use client';
import {Input} from '@/components/ui/input';
import {Empty} from '../shared';
import type {HomeScope} from '../types';

export function NotesView({
  query,
  setQuery,
  state,
  actions,
  add
}: Pick<HomeScope, 'query' | 'setQuery' | 'state' | 'actions' | 'add'>) {
  return (
    <>
      <div className="toolbar">
        <Input
          placeholder="搜索笔记、正文或标签"
          aria-label="搜索笔记"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>
      <div className="cards">
        {state.items
          .filter(i => i.kind === 'note' && (i.title + i.notes + i.tags).toLowerCase().includes(query.toLowerCase()))
          .slice()
          .reverse()
          .map(n => (
            <article className="panel note-card" key={n.id}>
              <div className="card-top">
                <p className="eyebrow">{n.date}</p>
                {actions(n)}
              </div>
              <h2>{n.title}</h2>
              <p className="note-text">{n.notes || '暂时没有正文。'}</p>
              <p className="meta">{n.tags}</p>
              {n.link && <p className="meta">关联：{state.items.find(i => i.id === n.link)?.title || '对象已删除'}</p>}
            </article>
          ))}
      </div>
      {!state.items.some(i => i.kind === 'note') && (
        <Empty text="给想法、总结和灵感留一个位置。" action={() => add('note')} />
      )}
    </>
  );
}
