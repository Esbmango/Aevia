'use client';
import {Select} from '@/components/life-editor';
import {Input} from '@/components/ui/input';
import {Empty} from '../shared';
import type {HomeScope} from '../types';

export function TodoListView({
  filter,
  setFilter,
  query,
  setQuery,
  todos,
  date,
  todoRow,
  add
}: Pick<HomeScope, 'filter' | 'setFilter' | 'query' | 'setQuery' | 'todos' | 'date' | 'todoRow' | 'add'>) {
  return (
    <>
      <div className="toolbar">
        <Select
          value={filter}
          onChange={setFilter}
          options={[
            ['all', '全部待办'],
            ['open', '未完成'],
            ['today', '今天'],
            ['overdue', '逾期'],
            ['done', '已完成']
          ]}
        />
        <Input
          placeholder="搜索标题、分类或标签"
          aria-label="搜索待办"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>
      <div className="panel">
        {(() => {
          const list = todos
            .filter(
              t =>
                (t.title + t.tags + t.category).toLowerCase().includes(query.toLowerCase()) &&
                (filter === 'all' ||
                  (filter === 'open' && !t.done && t.execution !== 'cancelled') ||
                  (filter === 'done' && t.done) ||
                  (filter === 'today' && t.date === date) ||
                  (filter === 'overdue' &&
                    !t.done &&
                    t.execution !== 'cancelled' &&
                    !!t.date &&
                    (t.date < date || (t.date === date && !!t.time && t.time < new Date().toTimeString().slice(0, 5)))))
            )
            .sort((a, b) => Number(a.done) - Number(b.done) || (a.date || '9999').localeCompare(b.date || '9999'));
          return list.length ? list.map(todoRow) : <Empty text="这里还没有待办。" action={() => add('todo')} />;
        })()}
      </div>
    </>
  );
}
