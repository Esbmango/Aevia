'use client';
// Small presentational helpers shared by the Home screen modules (moved verbatim from app/page.tsx).
import {Plus} from 'lucide-react';
import {Button} from '@/components/ui/button';
export const statusLabels: Record<string, string> = {
  'not-started': '未开始',
  reading: '阅读中',
  finished: '已读完',
  paused: '暂停',
  'in-progress': '进行中',
  completed: '已完成',
  failed: '未达成'
};
export function Empty({text, action}: {text: string; action?: () => void}) {
  return (
    <div className="empty">
      <p>{text}</p>
      {action && (
        <Button variant="outline" onClick={action}>
          <Plus size={16} />
          新增第一条记录
        </Button>
      )}
    </div>
  );
}

export function money(value: number, currency: string) {
  return new Intl.NumberFormat('zh-CN', {style: 'currency', currency}).format(value);
}
