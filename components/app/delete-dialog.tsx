'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction
} from '@/components/ui/alert-dialog';
import type {Item} from '@/lib/life';
import type {HomeScope} from './types';

export function DeleteDialog({
  deleting,
  remove,
  busy,
  setDeleting
}: {deleting: Item | null; remove: () => void} & Pick<HomeScope, 'busy' | 'setDeleting'>) {
  useLocale();
  return (
    <AlertDialog
      open={!!deleting}
      onOpenChange={v => {
        if (!v && !busy) setDeleting(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {tr('删除「')}
            {deleting?.title}
            {tr('」？')}
          </AlertDialogTitle>
          <AlertDialogDescription>{tr('这条记录将被移除。过去日期的每日任务历史仍会保留。')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{tr('取消')}</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={e => {
              e.preventDefault();
              remove();
            }}
          >
            {tr('删除')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
