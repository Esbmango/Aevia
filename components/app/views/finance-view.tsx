'use client';
import {tr} from '@/lib/i18n';
import {useLocale} from '@/components/i18n';
import {Select} from '@/components/life-editor';
import {money, Empty} from '../shared';
import {ProgressMotion as Progress} from '@/components/motion';
import {Input} from '@/components/ui/input';
import {Button} from '@/components/ui/button';
import type {HomeScope} from '../types';

export function FinanceView({
  monthControl,
  currency,
  setCurrency,
  income,
  expense,
  limit,
  budget,
  save,
  state,
  month,
  setBudget,
  busy,
  monthTransactions,
  actions,
  add
}: Pick<
  HomeScope,
  | 'monthControl'
  | 'currency'
  | 'setCurrency'
  | 'income'
  | 'expense'
  | 'limit'
  | 'budget'
  | 'save'
  | 'state'
  | 'month'
  | 'setBudget'
  | 'busy'
  | 'monthTransactions'
  | 'actions'
  | 'add'
>) {
  useLocale();
  return (
    <>
      <div className="toolbar">
        {monthControl}
        <Select value={currency} onChange={setCurrency} options={['USD', 'CNY']} />
      </div>
      <div className="finance-summary">
        <div className="panel">
          <p className="eyebrow">{tr('收入')}</p>
          <strong>{money(income, currency)}</strong>
        </div>
        <div className="panel">
          <p className="eyebrow">{tr('支出')}</p>
          <strong>{money(expense, currency)}</strong>
        </div>
        <div className="panel">
          <p className="eyebrow">{tr('结余')}</p>
          <strong className={income - expense < 0 ? 'danger' : 'positive'}>{money(income - expense, currency)}</strong>
        </div>
      </div>
      <div className="two-columns">
        <section className="panel">
          <h2>{tr('本月预算')}</h2>
          <p className="meta">
            {limit
              ? tr('{0} / {1} · 剩余 {2}', [
                  money(expense, currency),
                  money(limit, currency),
                  money(limit - expense, currency)
                ])
              : tr('本月尚未设置预算')}
          </p>
          <Progress value={limit ? Math.min(100, (expense / limit) * 100) : 0} />
          <form
            className="toolbar"
            onSubmit={e => {
              e.preventDefault();
              const n = Number(budget);
              if (Number.isFinite(n) && n >= 0)
                save({
                  ...state,
                  settings: {
                    ...state.settings,
                    budgets: {...state.settings.budgets, [month + '-' + currency]: n}
                  }
                });
            }}
          >
            <Input
              type="number"
              step=".01"
              min="0"
              max="1000000000"
              required
              aria-label={tr('月度预算')}
              placeholder={tr('设置本月预算')}
              value={budget}
              onChange={e => setBudget(e.target.value)}
            />
            <Button disabled={busy}>{tr('保存预算')}</Button>
          </form>
        </section>
        <section className="panel">
          <h2>{tr('支出分类')}</h2>
          {Object.entries(
            monthTransactions
              .filter(t => t.direction === 'expense')
              .reduce(
                (a, t) => ({...a, [t.category || 'Other']: (a[t.category || 'Other'] || 0) + t.amount}),
                {} as Record<string, number>
              )
          )
            .sort((a, b) => b[1] - a[1])
            .map(([category, n]) => (
              <div className="category-row" key={category}>
                <p>
                  {category}
                  <b>{money(n, currency)}</b>
                </p>
                <Progress value={expense ? (n / expense) * 100 : 0} />
              </div>
            ))}
          {!expense && <p className="muted">{tr('这个月还没有支出。')}</p>}
        </section>
      </div>
      <section className="panel">
        <h2>{tr('收支明细')}</h2>
        {monthTransactions
          .slice()
          .sort((a, b) => b.date.localeCompare(a.date))
          .map(t => (
            <div className="transaction" key={t.id}>
              <div>
                <b>{t.title}</b>
                <p className="meta">
                  {t.date} · {t.category || 'Other'}
                </p>
              </div>
              <strong className={t.direction === 'income' ? 'positive' : ''}>
                {t.direction === 'income' ? '+' : '−'}
                {money(t.amount, currency)}
              </strong>
              {actions(t)}
            </div>
          ))}
        {!monthTransactions.length && (
          <Empty
            text={tr('记录这个月的第一笔收支。')}
            action={() => add('transaction', {currency: currency as 'USD' | 'CNY'})}
          />
        )}
      </section>
    </>
  );
}
