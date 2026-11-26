'use client';
import {Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription} from '@/components/ui/dialog';
import type {Item} from '@/lib/life';
import {Button} from '@/components/ui/button';
import {Plus, Timer} from 'lucide-react';
import type {HomeScope} from './types';

export function QuickAddDialog({
  quick,
  setQuick,
  add,
  go
}: {quick: boolean} & Pick<HomeScope, 'setQuick' | 'add' | 'go'>) {
  return (
    <Dialog open={quick} onOpenChange={setQuick}>
      <DialogContent placement="command" className="quick-add-dialog">
        <DialogHeader>
          <DialogTitle>快速新增</DialogTitle>
          <DialogDescription>把新的计划和记录放进你的工作台。</DialogDescription>
        </DialogHeader>
        <div className="quick-grid">
          {(
            [
              ['todo', '任务'],
              ['event', '事件'],
              ['mission', '每日行动'],
              ['goal', '季度目标'],
              ['project', '项目'],
              ['book', '阅读'],
              ['plan', '训练计划'],
              ['transaction', '收支'],
              ['note', '笔记']
            ] as [Item['kind'], string][]
          ).map(([kind, label]) => (
            <Button variant="outline" key={kind} onClick={() => add(kind)}>
              <Plus size={16} />
              {label}
            </Button>
          ))}
          <Button
            variant="outline"
            onClick={() => {
              setQuick(false);
              go('Time');
            }}
          >
            <Timer size={16} />
            Focus 计时
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
