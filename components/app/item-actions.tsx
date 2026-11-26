'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Button} from '@/components/ui/button';
import {Pencil, Trash2} from 'lucide-react';
import type {Item} from '@/lib/life';
import type {HomeScope} from './types';

export function ItemActions({
  item: i,
  busy,
  setEditor,
  setDeleting
}: {item: Item} & Pick<HomeScope, 'busy' | 'setEditor' | 'setDeleting'>) {
  useLocale();
  return (
    <div className="item-actions">
      <Button
        size="icon"
        variant="ghost"
        aria-label={tr('编辑 ') + i.title}
        disabled={busy}
        onClick={() => setEditor(i)}
      >
        <Pencil size={15} />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={tr('删除 ') + i.title}
        disabled={busy}
        onClick={() => setDeleting(i)}
      >
        <Trash2 size={15} />
      </Button>
    </div>
  );
}
