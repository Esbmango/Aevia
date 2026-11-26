'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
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
  useLocale();
  return (
    <>
      <div className="toolbar">
        <Select
          value={filter}
          onChange={setFilter}
          options={[
            ['all', tr('全部书籍')],
            ['not-started', tr('未开始')],
            ['reading', tr('阅读中')],
            ['finished', tr('已读完')],
            ['paused', tr('暂停')]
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
              <p className="muted">{b.author || tr('未填写作者')}</p>
              <Progress value={b.status === 'finished' ? 100 : b.pages ? (b.page / b.pages) * 100 : 0} />
              <p className="meta">
                {b.page} / {b.pages || '—'}
                {tr(' 页 · ')}
                {tr(statusLabels[b.status] || '未开始')}
              </p>
              <p className="meta">
                {tr('目标日期 ')}
                {b.endDate || tr('未设置')}
              </p>
              <p className="note-text">{b.notes}</p>
              <Button variant="outline" onClick={() => setEditor(b)}>
                {tr('更新阅读进度')}
              </Button>
            </article>
          ))}
      </div>
      {!state.items.some(i => i.kind === 'book') && <Empty text={tr('下一本想读什么？')} action={() => add('book')} />}
    </>
  );
}
