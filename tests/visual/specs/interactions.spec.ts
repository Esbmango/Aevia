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
  // The page title keeps its original staggered entrance (restored 2026-11-29); everything else stays within 250 ms.
  const inTitle = (a: Animation) => !!((a.effect as KeyframeEffect | null)?.target as Element | null)?.closest('.page-heading');
  const end = (list: Animation[]) => Math.max(0, ...list.map(a => Number(a.effect?.getComputedTiming().endTime)));
  const maxEnd = end(running.filter(a => !inTitle(a))), titleEnd = end(running.filter(inTitle));
  if (Number.isFinite(maxEnd)) await Promise.all(running.map(a => a.finished.catch(() => undefined)));
  return {synchronous, maxEndMs: Math.round(maxEnd), titleEndMs: Math.round(titleEnd), settledMs: Math.round(performance.now() - t0), animations: running.length};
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
      expect(sample.titleEndMs, 'page title: the original 70 ms + 360 ms entrance').toBeLessThanOrEqual(430);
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

/** Records whether a selector ever appears in the DOM while `action` runs (and for `watchMs` after). */
async function everAppears(page: Page, selector: string, action: () => Promise<void>, watchMs = 1200) {
  await page.evaluate(sel => {
    const w = window as unknown as {__seen?: boolean; __observer?: MutationObserver};
    w.__seen = !!document.querySelector(sel);
    w.__observer = new MutationObserver(() => {if (document.querySelector(sel)) w.__seen = true;});
    w.__observer.observe(document.body, {subtree: true, childList: true, attributes: true});
  }, selector);
  await action();
  await page.waitForTimeout(watchMs);
  return page.evaluate(() => {const w = window as unknown as {__seen?: boolean; __observer?: MutationObserver}; w.__observer?.disconnect(); return !!w.__seen;});
}

test.describe('state-change motion (Phase 4c)', () => {
  test.use({reducedMotion: 'no-preference'});

  test('completion: exit row appears only after the confirmed save, never delays state or points, then leaves', async ({page}) => {
    await openHarness(page);
    // Snapshot everything at the instant the exit row first appears (it only lives 600 ms).
    await page.evaluate(() => {
      const w = window as unknown as {__exit?: Record<string, unknown>; __exitObserver?: MutationObserver};
      w.__exitObserver = new MutationObserver(() => {
        const el = document.querySelector<HTMLElement>('.completion-exit');
        if (!el || w.__exit) return;
        const stored = window.__aetivaQA!.snapshot() as {state: {items: {id: string; done: boolean}[]}};
        w.__exit = {
          ariaHidden: el.getAttribute('aria-hidden'),
          pointerEvents: getComputedStyle(el).pointerEvents,
          storedDone: stored.state.items.find(i => i.id === 'qa-todo-email')?.done,
          topline: document.querySelector('.topline > span:last-child')?.textContent,
          realRowPresent: [...document.querySelectorAll('.today-columns .todo-row:not(.completion-exit) h3')].some(h => h.textContent === '回复导师邮件')
        };
      });
      w.__exitObserver.observe(document.body, {subtree: true, childList: true});
    });
    await page.getByRole('checkbox', {name: '完成 回复导师邮件'}).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as {__exit?: unknown}).__exit ?? null)).not.toBeNull();
    const seen = await page.evaluate(() => (window as unknown as {__exit: Record<string, unknown>}).__exit);
    expect(seen.ariaHidden).toBe('true');
    expect(seen.pointerEvents).toBe('none');
    expect(seen.storedDone, 'saved before the exit row exists').toBe(true);
    expect(String(seen.topline), 'points already credited').toContain('3.0 PT');
    expect(seen.realRowPresent, 'the real row is already gone').toBe(false);
    await expect(page.locator('.completion-exit')).toHaveCount(0, {timeout: 2000});
  });

  test('completion: the exit row stays for its whole 600 ms animation, even when rendering is slow', async ({page, context}) => {
    await openHarness(page);
    // 6x CPU delays the row's first frame; it must still be removed only after its own animation has ended.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', {rate: 6});
    await page.evaluate(() => {
      const w = window as unknown as {__exitTiming: {duration?: number; ended?: number; removed?: number}};
      w.__exitTiming = {};
      new MutationObserver(() => {
        const el = document.querySelector<HTMLElement>('.completion-exit'), t = w.__exitTiming;
        if (el && t.duration === undefined) {
          const animation = el.getAnimations().find(a => (a as CSSAnimation).animationName === 'completion-exit');
          t.duration = Number(animation?.effect?.getTiming().duration);
          el.addEventListener('animationend', e => {if (e.target === el && e.animationName === 'completion-exit') t.ended = performance.now();});
        }
        if (!el && t.duration !== undefined && t.removed === undefined) t.removed = performance.now();
      }).observe(document.body, {subtree: true, childList: true});
    });
    await page.getByRole('checkbox', {name: '完成 回复导师邮件'}).click();
    await expect(page.locator('.completion-exit')).toHaveCount(1, {timeout: 6000});
    await expect(page.locator('.completion-exit')).toHaveCount(0, {timeout: 6000});
    await cdp.send('Emulation.setCPUThrottlingRate', {rate: 1});
    const t = await page.evaluate(() => (window as unknown as {__exitTiming: {duration?: number; ended?: number; removed?: number}}).__exitTiming);
    expect(t.duration, 'visible feedback lasts the approved 600 ms').toBe(600);
    expect(t.ended, 'the animation ran to its end').toBeDefined();
    expect(t.removed!, 'removed only after the animation finished').toBeGreaterThanOrEqual(t.ended!);
    expect((await todo(page, 'qa-todo-email'))?.done).toBe(true);
  });

  test('completion: a failed save never shows an exit row', async ({page}) => {
    await openHarness(page);
    await page.evaluate(() => window.__aetivaQA!.failNextWrite());
    const seen = await everAppears(page, '.completion-exit', () => page.getByRole('checkbox', {name: '完成 回复导师邮件'}).click());
    expect(seen).toBe(false);
    await expect(page.locator('[role=alert].error')).toBeVisible();
    expect((await todo(page, 'qa-todo-email'))?.done).toBe(false);
  });

  test('completion: reduced motion updates immediately with no exit row', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await openHarness(page);
    const seen = await everAppears(page, '.completion-exit', () => page.getByRole('checkbox', {name: '完成 回复导师邮件'}).click());
    expect(seen).toBe(false);
    expect((await todo(page, 'qa-todo-email'))?.done).toBe(true);
  });

  test('start: status line re-enters and a running task gets the drawn edge; saving is not delayed', async ({page}) => {
    await openHarness(page);
    const thesis = row(page, '写论文第二节初稿');
    await expect(thesis).toHaveAttribute('data-execution', 'ready');
    await thesis.getByRole('button', {name: '开始这一步'}).click();
    await expect.poll(async () => (await todo(page, 'qa-todo-thesis'))?.execution).toBe('running');
    await expect(thesis).toHaveAttribute('data-execution', 'running');
    await expect(thesis.locator('.execution-status')).toHaveText('进行中');
    expect(await thesis.evaluate(el => getComputedStyle(el, '::before').content)).not.toBe('none');
  });

  test('launch: brand motion plays while loading and readiness ends it with no minimum wait', async ({page}) => {
    await page.goto('/tests/visual/harness.html?theme=light&bootDemo=1500', {waitUntil: 'commit'});
    const boot = page.locator('.boot-sequence');
    await expect(boot).toBeVisible();
    await expect(boot).toHaveAttribute('role', 'status');
    const orbit = boot.locator('svg.brand-mark-launch .brand-orbit');
    await expect(orbit).toHaveCount(2);
    // Brand motion: the orbit draw and the large node landing finish within the 560 ms brand duration. (The restored
    // connecting rails and track keep their original 850 ms / 1 s and are cut short by readiness like the rest.)
    const timing = await page.evaluate(() => document.getAnimations().filter(a => (a.effect as KeyframeEffect | null)?.target?.closest('.boot-brand')).map(a => Number(a.effect?.getComputedTiming().endTime)));
    expect(Math.max(...timing)).toBeLessThanOrEqual(560);
    const gap = await page.evaluate(() => new Promise<number>(resolve => {
      let readyAt = 0;
      const tick = () => {
        const now = performance.now();
        if (!readyAt && document.querySelector('.boot-demo-ready')) readyAt = now;
        if (readyAt && !document.querySelector('.boot-sequence')) return resolve(Math.round(now - readyAt));
        requestAnimationFrame(tick);
      };
      tick();
    }));
    expect(gap, 'only the 200 ms exit fade remains after readiness').toBeLessThan(400);
  });

  test('launch: readiness before the brand motion ends cuts it short', async ({page}) => {
    await page.goto('/tests/visual/harness.html?theme=light&bootDemo=100', {waitUntil: 'commit'});
    await expect(page.locator('.boot-demo-ready')).toBeAttached();
    await expect(page.locator('.boot-sequence')).toHaveCount(0, {timeout: 400});
  });
});

// Restored visual features (2026-11-29): the original connecting lines, title entrance and liquid-glass material.
test.describe('restored visual features', () => {
  test.use({reducedMotion: 'no-preference'});
  for (const theme of ['light', 'dark'] as const) {
    test(`launch (${theme}): two rails and a two-line track that joins in the middle, in the brand colour`, async ({page}) => {
      await page.goto(`/tests/visual/harness.html?theme=${theme}&bootDemo=600000`, {waitUntil: 'commit'});
      const boot = page.locator('.boot-sequence');
      await expect(boot.locator('.boot-rail')).toHaveCount(2);
      await expect(boot.locator('.boot-track i')).toHaveCount(2);
      const r = await page.evaluate(() => {
        const anim = (el: Element) => el.getAnimations().map(a => ({name: (a as CSSAnimation).animationName, ms: Number(a.effect?.getTiming().duration)}))[0];
        const rails = [...document.querySelectorAll('.boot-rail')], halves = [...document.querySelectorAll('.boot-track i')];
        const named = [...rails, ...halves].map(anim);
        for (const a of document.getAnimations()) a.finish();
        const [L, R] = halves.map(h => h.getBoundingClientRect()), T = document.querySelector('.boot-track')!.getBoundingClientRect();
        const accent = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
        const probe = document.createElement('i'); probe.style.color = accent; document.body.append(probe);
        const accentRgb = getComputedStyle(probe).color; probe.remove();
        return {named, join: Math.abs(L.right - R.left), fill: Math.abs(L.left - T.left) + Math.abs(R.right - T.right),
          halfColor: getComputedStyle(halves[0]).backgroundColor, accentRgb, railImage: getComputedStyle(rails[0]).backgroundImage};
      });
      expect(r.named).toEqual([{name: 'boot-left', ms: 850}, {name: 'boot-right', ms: 850}, {name: 'boot-left', ms: 1000}, {name: 'boot-right', ms: 1000}]);
      expect(r.join, 'the two halves meet').toBeLessThanOrEqual(0.5);
      expect(r.fill, 'together they span the track').toBeLessThanOrEqual(0.5);
      expect(r.halfColor).toBe(r.accentRgb);
      expect(r.railImage).toContain('linear-gradient');
    });
  }

  test('title: the original entrance slides in from the left with a short stagger', async ({page}) => {
    await openHarness(page);
    const t = await page.evaluate(() => {
      const pick = (sel: string) => { const s = getComputedStyle(document.querySelector(sel)!); return [s.animationName, s.animationDuration, s.animationDelay]; };
      const frames = (document.querySelector('.page-heading h1')!.getAnimations()[0]?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
      return {eyebrow: pick('.page-heading .eyebrow'), h1: pick('.page-heading h1'), from: frames[0]?.transform};
    });
    expect(t.eyebrow).toEqual(['aevia-title-flow', '0.3s', '0.035s']);
    expect(t.h1).toEqual(['aevia-title-flow', '0.36s', '0.07s']);
    if (t.from) expect(t.from).toBe('translateX(-8px)');
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`liquid glass (${theme}): floating layers use the original blur, saturation and translucency`, async ({page}) => {
      await openHarness(page, {theme});
      // Computed colours arrive as rgb()/rgba() or, from color-mix(), as color(srgb r g b / a).
      const alpha = (c: string) => { const m = c.match(/\/\s*([0-9.]+)\s*\)$/) || c.match(/^rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)$/); return m ? Number(m[1]) : 1; };
      const side = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('[data-slot=sidebar-inner]')!); return [s.backdropFilter, s.backgroundColor]; });
      expect(side[0]).toBe('blur(28px) saturate(1.2)');
      expect(alpha(side[1])).toBeLessThan(1);
      // A regular dialog (the command-palette placement keeps a solid surface for positioning, as in the original).
      await page.getByRole('button', {name: /编辑/}).first().click();
      await expect(page.locator('[data-slot=dialog-content]')).toBeVisible();
      const dlg = await page.evaluate(() => {
        const c = getComputedStyle(document.querySelector('[data-slot=dialog-content]')!), o = getComputedStyle(document.querySelector('[data-slot=dialog-overlay]')!);
        return [c.backdropFilter, c.backgroundColor, o.backdropFilter];
      });
      expect(dlg[0]).toBe('blur(32px)');
      expect(alpha(dlg[1])).toBeLessThan(1);
      expect(dlg[2]).toBe('blur(6px)');
      await page.keyboard.press('Escape');
      await page.setViewportSize({width: 390, height: 844});
      await expect(page.locator('.mobile-nav')).toBeVisible();
      const nav = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.mobile-nav')!); return [s.backdropFilter, s.backgroundColor]; });
      expect(nav[0]).toBe('blur(28px)');
      expect(alpha(nav[1])).toBeLessThan(1);
    });
  }

  test('liquid glass: reduced transparency falls back to solid surfaces', async ({page, context}) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-transparency', value: 'reduce'}]});
    await openHarness(page);
    const side = await page.evaluate(() => getComputedStyle(document.querySelector('[data-slot=sidebar-inner]')!).backdropFilter);
    expect(side).toBe('none');
  });
});
