// Key interaction coverage for refactors: saves, task execution, recovery, timer, failure paths and navigation.
// Runs against the SYNTHETIC in-memory backend; asserts both the UI and what the backend actually stored.
import type {Page} from '@playwright/test';
import {test, expect, openHarness, gotoView, settle, VIEWS} from '../helpers';
import type {State} from '../../../lib/life';

test.beforeEach(({}, testInfo) => {test.skip(testInfo.project.name !== 'w1280', 'interaction suite runs once, at desktop width');});

const backend = (page: Page) => page.evaluate(() => window.__aetivaQA!.snapshot()) as Promise<{revision: number; state: State}>;
const writes = (page: Page) => page.evaluate(() => window.__aetivaQA!.writes);
const todo = async (page: Page, id: string) => (await backend(page)).state.items.find(i => i.id === id);
const row = (page: Page, title: string) => page.locator('.todo-row').filter({has: page.getByRole('heading', {name: title, exact: true})});
const topline = (page: Page) => page.locator('.topline > span').last();

test('load reads identity and state only from the synthetic backend', async ({page}) => {
  await openHarness(page);
  const requests = await page.evaluate(() => window.__aetivaQA!.requests);
  expect(requests).toEqual(expect.arrayContaining(['GET /api/behavior-identity', 'GET /api/state']));
  expect(requests.filter(r => !r.startsWith('GET '))).toEqual([]);
  await expect(topline(page)).toContainText('2.0 PT');
});

test('quick task: Enter creates exactly one task and saves it', async ({page}) => {
  await openHarness(page);
  const input = page.getByRole('textbox', {name: '新任务标题'});
  await input.fill('QA 新任务一');
  await input.press('Enter');
  await expect(row(page, 'QA 新任务一')).toBeVisible();
  const stored = (await backend(page)).state.items.filter(i => i.title === 'QA 新任务一');
  expect(stored).toHaveLength(1);
  expect(stored[0].kind).toBe('todo');
  expect((await writes(page)).at(-1)).toMatchObject({path: '/api/state', method: 'PUT', status: 200});
});

test('quick task: first-use hint shows until the first task is added on this device', async ({page}) => {
  const hint = page.getByText('只写标题即可。创建后点击开始；需要时再拆解。');
  const input = page.getByRole('textbox', {name: '新任务标题'});
  await openHarness(page);
  await expect(hint).toBeVisible();
  await expect(input).toHaveAttribute('aria-describedby', /-help$/);
  await input.fill('QA 首次提示');
  await input.press('Enter');
  await expect(row(page, 'QA 首次提示')).toBeVisible();
  await expect(hint).toHaveCount(0);
  await expect(input).not.toHaveAttribute('aria-describedby', /.+/);
  // Only a device flag is stored: no task content, nothing sent to the backend.
  const stored: Record<string, string> = await page.evaluate(() => ({...localStorage}));
  expect(stored['aetiva-hint-quick-task-v1']).toBe('seen');
  expect(Object.keys(stored).sort()).toEqual(['aetiva-hint-quick-task-v1', 'aevia-appearance']); // appearance cache pre-exists
  expect(JSON.stringify(stored)).not.toContain('QA 首次提示');
  await openHarness(page, {keepStorage: true});
  await expect(hint).toHaveCount(0);
});

test('quick task: a failed save keeps the first-use hint', async ({page}) => {
  await openHarness(page);
  await page.evaluate(() => window.__aetivaQA!.failNextWrite());
  const input = page.getByRole('textbox', {name: '新任务标题'});
  await input.fill('QA 保存失败');
  await input.press('Enter');
  await expect(page.locator('.quick-task [role=alert]')).toBeVisible();
  await expect(page.getByText('只写标题即可。创建后点击开始；需要时再拆解。')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('aetiva-hint-quick-task-v1'))).toBeNull();
});

test('quick task: repeated submits during a slow save do not duplicate', async ({page}) => {
  await openHarness(page);
  await page.evaluate(() => window.__aetivaQA!.setWriteDelay(800));
  const input = page.getByRole('textbox', {name: '新任务标题'});
  await input.fill('QA 防重复');
  const submit = page.getByRole('button', {name: '添加任务'});
  await submit.click();
  await submit.click({force: true}).catch(() => {});
  await input.press('Enter').catch(() => {});
  await expect(row(page, 'QA 防重复')).toBeVisible({timeout: 10_000});
  await settle(page);
  expect((await backend(page)).state.items.filter(i => i.title === 'QA 防重复')).toHaveLength(1);
});

test('task steps: start, complete current step, then stuck', async ({page}) => {
  await openHarness(page);
  const thesis = row(page, '写论文第二节初稿');
  await thesis.getByRole('button', {name: '开始这一步'}).click();
  await expect(thesis.getByRole('button', {name: '完成当前步骤并继续'})).toBeVisible();
  let t = await todo(page, 'qa-todo-thesis');
  expect(t?.execution).toBe('running');
  expect(t?.executionClock?.currentStepId).toBe('11111111-1111-4111-8111-000000000001');

  await thesis.getByRole('button', {name: '完成当前步骤并继续'}).click();
  await expect.poll(async () => (await todo(page, 'qa-todo-thesis'))?.subtasks[0].done).toBe(true);
  t = await todo(page, 'qa-todo-thesis');
  expect(t?.done).toBe(false);

  await thesis.getByRole('button', {name: /开始这一步|继续这一步/}).first().click();
  await expect(thesis.getByRole('button', {name: '我卡住了'})).toBeVisible();
  await thesis.getByRole('button', {name: '我卡住了'}).click();
  await expect.poll(async () => (await todo(page, 'qa-todo-thesis'))?.execution).toBe('blocked');
  expect((await todo(page, 'qa-todo-thesis'))?.executionClock?.pauseReason).toBe('stuck');
  expect((await todo(page, 'qa-todo-thesis'))?.done).toBe(false);
});

test('task steps: pause saves state and opens the recovery editor', async ({page}) => {
  await openHarness(page);
  const thesis = row(page, '写论文第二节初稿');
  await thesis.getByRole('button', {name: '开始这一步'}).click();
  await thesis.getByRole('button', {name: '暂停 / 保存恢复点'}).click();
  await expect.poll(async () => (await todo(page, 'qa-todo-thesis'))?.execution).toBe('blocked');
  expect((await todo(page, 'qa-todo-thesis'))?.executionClock?.pauseReason).toBe('pause');
  await expect(thesis.locator('.task-recovery')).toBeVisible();
});

test('recovery: saved checkpoint is shown and the blocked task resumes', async ({page}) => {
  await openHarness(page);
  const resume = row(page, '修改简历');
  await expect(resume.getByText('你记录的下一步：先把岗位描述里的三个关键词抄下来。')).toBeVisible();
  await resume.getByText('返回上次进度 / 查看恢复点').click();
  await expect(resume.locator('.task-recovery').getByText('不确定摘要该突出哪一段。')).toBeVisible();
  await resume.getByRole('button', {name: '继续这一步'}).click();
  await expect.poll(async () => (await todo(page, 'qa-todo-resume'))?.execution).toBe('running');
  expect((await todo(page, 'qa-todo-resume'))?.subtasks.map(s => s.done)).toEqual([true, false]);
});

test('complete task: checkbox saves, credits points and can be undone', async ({page}) => {
  await openHarness(page);
  await page.getByRole('checkbox', {name: '完成 回复导师邮件'}).click();
  await expect.poll(async () => (await todo(page, 'qa-todo-email'))?.done).toBe(true);
  await expect(topline(page)).toContainText('3.0 PT');
  await gotoView(page, 'To-Do');
  await page.getByRole('checkbox', {name: '完成 回复导师邮件'}).click();
  await expect.poll(async () => (await todo(page, 'qa-todo-email'))?.done).toBe(false);
  await expect(topline(page)).toContainText('2.0 PT');
});

test('save failure: no false completion, error shown, stored state unchanged', async ({page}) => {
  await openHarness(page);
  const before = await backend(page);
  await page.evaluate(() => window.__aetivaQA!.failNextWrite());
  const box = page.getByRole('checkbox', {name: '完成 回复导师邮件'});
  await box.click();
  await expect(page.locator('[role=alert].error')).toBeVisible();
  await expect(box).not.toBeChecked();
  await expect(page.locator('.completion-motion')).toHaveCount(0);
  const after = await backend(page);
  expect(after.revision).toBe(before.revision);
  expect(after.state.items.find(i => i.id === 'qa-todo-email')?.done).toBe(false);
  await expect(topline(page)).toContainText('2.0 PT');
});

test('daily mission: claim and undo update stored claims', async ({page}) => {
  await openHarness(page);
  const card = page.locator('.mission').filter({hasText: 'Duolingo / Daily Game'});
  await card.getByRole('button', {name: '记录'}).click();
  await expect.poll(async () => Object.keys((await backend(page)).state.days['2026-11-25'].claims)).toContain('mission-2');
  await card.getByRole('button', {name: '撤销 Duolingo / Daily Game'}).click();
  await expect.poll(async () => Object.keys((await backend(page)).state.days['2026-11-25'].claims)).not.toContain('mission-2');
});

test('activity timer: start and stop are saved independently of tasks', async ({page}) => {
  await openHarness(page);
  await page.locator('.today-focus > summary').click();
  await page.locator('.today-focus').getByRole('button', {name: '开始计时'}).click();
  await expect(page.locator('.active-timer')).toBeVisible();
  let tracking = (await backend(page)).state.timeTracking;
  expect(tracking.sessions.filter(s => !s.end)).toHaveLength(1);
  expect((await todo(page, 'qa-todo-thesis'))?.execution).toBe('ready');
  await page.locator('.active-timer').getByRole('button', {name: '结束并保存'}).click();
  await expect(page.locator('.active-timer')).toHaveCount(0);
  tracking = (await backend(page)).state.timeTracking;
  expect(tracking.sessions.filter(s => !s.end)).toHaveLength(0);
  expect(tracking.sessions).toHaveLength(3);
});

test('editor: edit and save a task title', async ({page}) => {
  await openHarness(page);
  await page.getByRole('button', {name: '编辑 预约下周体检'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').first().fill('预约下周体检（已改）');
  await dialog.getByRole('button', {name: '保存'}).click();
  await expect(dialog).toHaveCount(0);
  expect((await todo(page, 'qa-todo-checkup'))?.title).toBe('预约下周体检（已改）');
});

test('delete: cancel keeps the task, confirm removes it', async ({page}) => {
  await openHarness(page);
  await page.getByRole('button', {name: '删除 预约下周体检'}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: '取消'}).click();
  expect(await todo(page, 'qa-todo-checkup')).toBeTruthy();
  await page.getByRole('button', {name: '删除 预约下周体检'}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: '删除'}).click();
  await expect.poll(async () => await todo(page, 'qa-todo-checkup')).toBeUndefined();
  await expect(row(page, '预约下周体检')).toHaveCount(0);
});

test('settings: theme change is saved and applied', async ({page}) => {
  await openHarness(page, {theme: 'light'});
  await gotoView(page, 'Settings');
  const form = page.locator('form').filter({has: page.getByRole('button', {name: '保存设置'})});
  await form.getByRole('combobox').first().selectOption('dark');
  await form.getByRole('button', {name: '保存设置'}).click();
  await expect.poll(async () => (await backend(page)).state.settings.theme).toBe('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('navigation: every view is reachable and reads no extra data', async ({page}) => {
  await openHarness(page);
  const before = (await page.evaluate(() => window.__aetivaQA!.requests)).length;
  for (const view of VIEWS) await gotoView(page, view);
  const after = await page.evaluate(() => window.__aetivaQA!.requests);
  expect(after.slice(before).filter(r => !r.startsWith('GET /api/behavior-identity'))).toEqual([]);
});

/** Click a primary nav item and report: did the view switch within the click's own task (no timer, no frame
 *  wait), the longest end time of the entrance animations it started, and wall-clock time until they settled. */
const measureNavigation = (page: Page, name: string, heading: string) => page.evaluate(async ({name, heading}) => {
  const button = [...document.querySelectorAll<HTMLElement>('[data-slot=sidebar-menu-button]')].find(b => b.textContent?.includes(name))!;
  const workspace = document.querySelector('.workspace')!;
  const t0 = performance.now();
  button.click();
  // React flushes discrete updates in a microtask at the end of the event: still the same task, no timer, no frame.
  for (let i = 0; i < 3; i++) await Promise.resolve();
  const synchronous = document.querySelector('.page-heading h1')?.textContent === heading;
  const running = document.getAnimations().filter(a => {
    const target = (a.effect as KeyframeEffect | null)?.target;
    return target instanceof Element && workspace.contains(target) && a.playState === 'running';
  });
  const maxEnd = Math.max(0, ...running.map(a => Number(a.effect?.getComputedTiming().endTime)));
  await Promise.all(running.filter(a => Number.isFinite(maxEnd)).map(a => a.finished.catch(() => undefined)));
  return {synchronous, maxEndMs: Math.round(maxEnd), settledMs: Math.round(performance.now() - t0), animations: running.length};
}, {name, heading});

test.describe('navigation motion (Phase 4b)', () => {
  test.use({reducedMotion: 'no-preference'});
  test('views switch inside the click and the entrance lasts at most 250 ms', async ({page}, testInfo) => {
    await openHarness(page);
    const samples = [];
    for (const [name, heading] of [['Timeline', 'Timeline'], ['Life', 'Life'], ['Today', 'Today'], ['Timeline', 'Timeline'], ['Today', 'Today']] as const) {
      samples.push(await measureNavigation(page, name, heading));
      await settle(page);
    }
    await testInfo.attach('navigation-motion.json', {body: JSON.stringify({samples}, null, 2), contentType: 'application/json'});
    for (const sample of samples) {
      expect(sample.synchronous, 'no timer or frame wait before the view switches').toBe(true);
      expect(sample.animations, 'the entrance runs').toBeGreaterThan(0);
      expect(sample.maxEndMs, 'entrance (delay + duration) within 250 ms').toBeLessThanOrEqual(250);
    }
  });
  test('the new view is interactive while its entrance runs', async ({page}) => {
    await openHarness(page);
    await page.locator('[data-slot=sidebar-menu-button]', {hasText: 'Timeline'}).click();
    // Clicked straight away, before the 200 ms entrance ends.
    await page.getByRole('button', {name: /Focus & 时间周报/}).first().click({timeout: 1000});
    await expect(page.locator('.page-heading h1')).toHaveText('时间记录');
  });
  test('reduced motion switches views inside the click with no entrance animation', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await openHarness(page);
    const sample = await measureNavigation(page, 'Timeline', 'Timeline');
    expect(sample.synchronous).toBe(true);
    expect(sample.maxEndMs).toBeLessThanOrEqual(1);
  });
});
