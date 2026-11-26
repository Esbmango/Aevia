'use client';
import {Select} from '@/components/life-editor';
import {BookOpen} from 'lucide-react';
import {ProgressMotion as Progress} from '@/components/motion';
import {statusLabels, Empty} from '../shared';
import {Button} from '@/components/ui/button';
import type {HomeScope} from '../types';

export function ReadingView({
  filter,
  setFilter,
  state,
  actions,
  setEditor,
  add
}: Pick<HomeScope, 'filter' | 'setFilter' | 'state' | 'actions' | 'setEditor' | 'add'>) {
  return (
    <>
      <div className="toolbar">
        <Select
          value={filter}
          onChange={setFilter}
          options={[
            ['all', '全部书籍'],
            ['not-started', '未开始'],
            ['reading', '阅读中'],
            ['finished', '已读完'],
            ['paused', '暂停']
          ]}
        />
      </div>
      <div className="cards">
        {state.items
          .filter(i => i.kind === 'book' && (filter === 'all' || (i.status || 'not-started') === filter))
          .map(b => (
            <article className="panel book-card" key={b.id}>
              <div className="card-top">
                <BookOpen size={28} />
                {actions(b)}
              </div>
              <p className="eyebrow">{b.category || 'MY LIBRARY'}</p>
              <h2>{b.title}</h2>
              <p className="muted">{b.author || '未填写作者'}</p>
              <Progress value={b.status === 'finished' ? 100 : b.pages ? (b.page / b.pages) * 100 : 0} />
              <p className="meta">
                {b.page} / {b.pages || '—'} 页 · {statusLabels[b.status] || '未开始'}
              </p>
              <p className="meta">目标日期 {b.endDate || '未设置'}</p>
              <p className="note-text">{b.notes}</p>
              <Button variant="outline" onClick={() => setEditor(b)}>
                更新阅读进度
              </Button>
            </article>
          ))}
      </div>
      {!state.items.some(i => i.kind === 'book') && <Empty text="下一本想读什么？" action={() => add('book')} />}
    </>
  );
}
