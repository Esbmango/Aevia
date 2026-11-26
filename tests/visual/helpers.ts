// Shared SYNTHETIC QA helpers: network guard, fixed clock, harness navigation and JSON baselines.
import {test as base, expect, type Page, type TestInfo} from '@playwright/test';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {QA_NOW} from './fixture';

export type Theme = 'light' | 'dark';
export const VIEWS = ['Today', 'Timeline', 'Life', 'To-Do', 'Time', 'Calendar', 'Goals', 'Projects', 'Reading', 'Workout', 'Finance', 'Notes', 'Settings'] as const;
export type View = typeof VIEWS[number];
const HEADINGS: Record<View, string> = {Today: 'Today', Timeline: 'Timeline', Life: 'Life', 'To-Do': '待办', Time: '时间记录', Calendar: '日历',
  Goals: '季度目标', Projects: '项目', Reading: '阅读', Workout: '训练', Finance: '收支', Notes: '笔记', Settings: '设置'};
const LIFE_LABELS: Partial<Record<View, string>> = {Goals: '季度目标', Projects: '项目', Reading: '阅读', Workout: '训练', Finance: '收支', Notes: '笔记', Settings: '设置'};
// English UI (lib/i18n/en.ts): headings and navigation labels used to reach each view.
const HEADINGS_EN: Record<View, string> = {Today: 'Today', Timeline: 'Timeline', Life: 'Life', 'To-Do': 'To-dos', Time: 'Time', Calendar: 'Calendar',
  Goals: 'Quarterly goals', Projects: 'Projects', Reading: 'Reading', Workout: 'Training', Finance: 'Finances', Notes: 'Notes', Settings: 'Settings'};
const NAV_TEXT = {zh: {all: '全部', time: /Focus & 时间周报/, month: '月历'}, en: {all: 'All', time: /Focus & weekly time/, month: 'Month'}};
const isEnglish = (page: Page) => page.evaluate(() => document.documentElement.lang.startsWith('en'));

type Guard = {external: string[]; pageErrors: string[]; consoleErrors: string[]};

/** Every test: only the loopback QA origin is reachable; any other request is aborted and fails the test. */
export const test = base.extend<{guard: Guard}>({
  guard: [async ({context, page, baseURL}, use, testInfo) => {
    const allowed = new URL(baseURL!).host;
    const guard: Guard = {external: [], pageErrors: [], consoleErrors: []};
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.host !== allowed) {guard.external.push(url.href); return route.abort('blockedbyclient');}
      return route.continue();
    });
    page.on('pageerror', error => guard.pageErrors.push(String(error)));
    page.on('console', message => {if (message.type() === 'error') guard.consoleErrors.push(message.text());});
    await page.clock.setFixedTime(new Date(QA_NOW));
    await use(guard);
    if (guard.consoleErrors.length) await testInfo.attach('console-errors.txt', {body: guard.consoleErrors.join('\n')});
    expect(guard.external, 'external network requests').toEqual([]);
    expect(guard.pageErrors, 'uncaught page errors').toEqual([]);
  }, {auto: true}],
});
export {expect};

export const isNarrow = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

export async function openHarness(page: Page, opts: {theme?: Theme; fixture?: 'rich' | 'empty'; timer?: boolean; keepStorage?: boolean; lang?: 'en' | 'zh-CN'} = {}) {
  const q = new URLSearchParams({theme: opts.theme ?? 'light', fixture: opts.fixture ?? 'rich', ...(opts.timer ? {timer: 'running'} : {}), ...(opts.keepStorage ? {keepStorage: '1'} : {}), ...(opts.lang ? {lang: opts.lang} : {})});
  await page.goto(`/tests/visual/harness.html?${q}`);
  await expect(page.locator('.page-heading h1')).toHaveText('Today', {timeout: 20_000});
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
}

/** Wait until the synthetic backend is idle and the DOM stops changing for two frames. */
export async function settle(page: Page) {
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
  // Let finite CSS animations/transitions (view entrances, dialog fades) end so sampled styles are final values.
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter(a => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
    await Promise.race([Promise.all(finite.map(a => a.finished.catch(() => undefined))), new Promise(resolve => setTimeout(resolve, 3000))]);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function primary(page: Page, name: 'Today' | 'Timeline' | 'Life') {
  if (isNarrow(page)) await page.locator('.mobile-nav button', {hasText: name}).click();
  else await page.locator('[data-slot=sidebar-menu-button]', {hasText: name}).click();
}

export async function gotoView(page: Page, view: View) {
  const en = await isEnglish(page), text = NAV_TEXT[en ? 'en' : 'zh'], headings = en ? HEADINGS_EN : HEADINGS;
  if (view === 'Today' || view === 'Timeline' || view === 'Life') await primary(page, view);
  else if (view === 'To-Do') {await primary(page, 'Today'); await page.locator('.today-columns .section-heading button', {hasText: new RegExp(`^${text.all}$`)}).click();}
  else if (view === 'Time') {await primary(page, 'Timeline'); await page.getByRole('button', {name: text.time}).first().click();}
  else if (view === 'Calendar') {await gotoView(page, 'Time'); await page.locator('.toolbar button', {hasText: new RegExp(`^${text.month}$`)}).click();}
  else {await primary(page, 'Life'); await page.locator('.life-module-nav button', {hasText: new RegExp(`^${en ? HEADINGS_EN[view] : LIFE_LABELS[view]!}$`)}).click();}
  await expect(page.locator('.page-heading h1')).toHaveText(headings[view]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
}

export async function openQuickAdd(page: Page) {
  const en = await isEnglish(page);
  if (isNarrow(page)) await page.getByRole('button', {name: en ? 'Quick add anywhere' : '全局快速新增'}).click();
  else await page.locator('[data-slot=sidebar-menu-button]', {hasText: en ? 'Quick add' : '快速新增'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await settle(page);
}

// ---------------------------------------------------------------- committed JSON baselines
export const updating = () => process.env.AETIVA_UPDATE_BASELINE === '1';

/** Each test writes its own key file; a merge step is unnecessary and parallel workers never contend. */
export function jsonBaseline<T>(name: string, key: string, actual: T, testInfo: TestInfo): T | undefined {
  const dir = path.join(testInfo.project.testDir, '..', 'baseline', name);
  const file = path.join(dir, key.replace(/[^a-zA-Z0-9_.-]+/g, '_') + '.json');
  if (updating() || !existsSync(file)) {
    mkdirSync(dir, {recursive: true});
    writeFileSync(file, JSON.stringify(actual, null, 2) + '\n');
    testInfo.annotations.push({type: 'baseline', description: `wrote ${path.relative(process.cwd(), file)}`});
    return undefined;
  }
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}
