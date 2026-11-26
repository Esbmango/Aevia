'use client';
import {tr, setLocale, isLocale} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {InstallAETIVA} from '@/components/pwa';
import {BehaviorPrivacy} from '@/components/behavior-privacy';
import {Button} from '@/components/ui/button';
import {Field, Select} from '@/components/life-editor';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {Download} from 'lucide-react';
import type {HomeScope} from '../types';

export function SettingsView({
  syncNotice,
  accountId,
  readTaskInventory,
  state,
  setMottoOpen,
  settingsDraft,
  save,
  setSettingsDraft,
  busy,
  add,
  actions,
  date,
  backupActions
}: Pick<
  HomeScope,
  | 'syncNotice'
  | 'accountId'
  | 'readTaskInventory'
  | 'state'
  | 'setMottoOpen'
  | 'settingsDraft'
  | 'save'
  | 'setSettingsDraft'
  | 'busy'
  | 'add'
  | 'actions'
  | 'date'
  | 'backupActions'
>) {
  const locale = useLocale();
  return (
    <>
      {syncNotice}
      <InstallAETIVA />
      <section className="panel language-settings">
        <h2>{tr('界面语言')}</h2>
        <Field label={tr('语言')}>
          <Select
            value={locale}
            onChange={v => {
              if (isLocale(v)) setLocale(v);
            }}
            options={[
              ['zh-CN', '中文'],
              ['en', 'English']
            ]}
          />
        </Field>
        <p className="muted">{tr('仅保存在本设备，不会同步到账号。')}</p>
        {locale === 'en' && <p className="meta">{tr('部分说明暂为中文。')}</p>}
      </section>
      <BehaviorPrivacy accountId={accountId} readInventory={readTaskInventory} />
      <section className="panel">
        <h2>{tr('个人标语')}</h2>
        <p className="note-text">{state.identity.motto || tr('尚未设置标语')}</p>
        <Button variant="outline" onClick={() => setMottoOpen(true)}>
          {tr('编辑标语 / 查看历史')}
        </Button>
      </section>
      <section className="panel">
        <h2>{tr('偏好设置')}</h2>
        {settingsDraft && (
          <form
            onSubmit={async e => {
              e.preventDefault();
              await save({...state, settings: settingsDraft});
            }}
          >
            <div className="form-grid">
              <Field label={tr('主题')}>
                <Select
                  value={settingsDraft.theme}
                  onChange={v => setSettingsDraft({...settingsDraft, theme: v as 'dark' | 'light'})}
                  options={[
                    ['dark', tr('深色')],
                    ['light', tr('浅色')]
                  ]}
                />
              </Field>
              <Field label={tr('模块标记色')}>
                <Input
                  type="color"
                  value={settingsDraft.accent}
                  onChange={e => setSettingsDraft({...settingsDraft, accent: e.target.value})}
                />
              </Field>
              <Field label={tr('收支分类（英文逗号分隔）')}>
                <Textarea
                  value={settingsDraft.financeCategories}
                  onChange={e => setSettingsDraft({...settingsDraft, financeCategories: e.target.value})}
                />
              </Field>
              <Field label={tr('日程分类（英文逗号分隔）')}>
                <Textarea
                  value={settingsDraft.eventCategories}
                  onChange={e => setSettingsDraft({...settingsDraft, eventCategories: e.target.value})}
                />
              </Field>
            </div>
            <Button disabled={busy}>{tr('保存设置')}</Button>
          </form>
        )}
      </section>
      <section className="panel">
        <div className="section-heading">
          <h2>{tr('每日任务管理')}</h2>
          <Button variant="outline" onClick={() => add('mission')}>
            {tr('＋ 新增')}
          </Button>
        </div>
        <p className="muted">{tr('修改影响今天和之后的任务；过去日期的记录保留。')}</p>
        {state.items
          .filter(i => i.kind === 'mission')
          .map(m => (
            <div className="settings-mission" key={m.id}>
              <div>
                <b>{m.title}</b>
                <p className="meta">
                  {m.enabled ? tr('已启用') : tr('已停用')} · {'★'.repeat(m.difficulty)} · {m.partial} / {m.points} /{' '}
                  {m.bonus} PT
                </p>
              </div>
              {actions(m)}
            </div>
          ))}
      </section>
      <section className="panel">
        <h2>{tr('数据备份')}</h2>
        <p className="muted">{tr('导出你的全部任务、历史与记录。')}</p>
        <Button
          variant="outline"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type: 'application/json'}));
            const a = document.createElement('a');
            a.href = url;
            a.download = `aetiva-${date}.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          <Download size={16} />
          {tr('导出 JSON')}
        </Button>
        {backupActions}
      </section>
    </>
  );
}
