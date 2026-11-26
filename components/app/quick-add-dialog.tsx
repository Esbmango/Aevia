'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Dialog, DialogContent, DialogHeader, DialogTitle} from '@/components/ui/dialog';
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
  useLocale();
  return (
    <Dialog open={quick} onOpenChange={setQuick}>
      <DialogContent placement="command" className="quick-add-dialog" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{tr('快速新增')}</DialogTitle>
        </DialogHeader>
        <div className="quick-grid">
          {(
            [
              ['todo', tr('任务')],
              ['event', tr('事件')],
              ['mission', tr('每日行动')],
              ['goal', tr('季度目标')],
              ['project', tr('项目')],
              ['book', tr('阅读')],
              ['plan', tr('训练计划')],
              ['transaction', tr('收支')],
              ['note', tr('笔记')]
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
            {tr('Focus 计时')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
