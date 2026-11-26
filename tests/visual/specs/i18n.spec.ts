// Language switching (device-only), system-language detection and English layout checks.
import type {Page} from '@playwright/test';
import {test, expect, openHarness, gotoView, settle, VIEWS, isNarrow} from '../helpers';

const backendWrites = (page: Page) => page.evaluate(() => window.__aetivaQA!.writes.length);

test.describe('language switch', () => {
  test.beforeEach(({}, testInfo) => {test.skip(testInfo.project.name !== 'w1280', 'switch is tested at desktop width');});

  test('sidebar 中 / EN switch changes the UI on this device only and survives a reload', async ({page}) => {
    await openHarness(page);
    const writes = await backendWrites(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await page.getByRole('group', {name: '界面语言'}).getByRole('button', {name: 'English'}).click();
    await expect(page.getByRole('heading', {name: "Today's tasks"})).toBeVisible();
    await expect(page.getByRole('button', {name: 'English'})).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    expect(await page.evaluate(() => localStorage.getItem('aetiva-locale'))).toBe('en');
    expect(await backendWrites(page), 'language is not account data').toBe(writes);
    // In-progress UI state survives the switch (no remount): the quick-task draft is kept.
    await page.getByRole('textbox', {name: 'New task title'}).fill('draft stays');
    await page.getByRole('group', {name: 'Interface language'}).getByRole('button', {name: '中文'}).click();
    await expect(page.getByRole('textbox', {name: '新任务标题'})).toHaveValue('draft stays');
    await page.getByRole('group', {name: '界面语言'}).getByRole('button', {name: 'English'}).click();
    await openHarness(page, {keepStorage: true});
    await expect(page.getByRole('heading', {name: "Today's tasks"})).toBeVisible();
  });

  test('settings language selector applies immediately and is not part of the saved preferences form', async ({page}) => {
    await openHarness(page);
    await gotoView(page, 'Settings');
    const writes = await backendWrites(page);
    await page.locator('.language-settings select').selectOption('en');
    await expect(page.getByRole('heading', {name: 'Interface language'})).toBeVisible();
    await expect(page.getByText('Some explanations are still in Chinese.')).toBeVisible();
    expect(await backendWrites(page)).toBe(writes);
    await page.locator('.language-settings select').selectOption('zh-CN');
    await expect(page.getByRole('heading', {name: '界面语言'})).toBeVisible();
    await expect(page.getByText('Some explanations are still in Chinese.')).toHaveCount(0);
  });
});

for (const [locale, expected, heading] of [['en-GB', 'en-US', "Today's tasks"], ['fr-FR', 'zh-CN', '今天的任务'], ['zh-TW', 'zh-CN', '今天的任务']] as const) {
  test.describe(`system language ${locale}`, () => {
    test.use({locale});
    test(`first visit with ${locale} and no saved choice`, async ({page}, testInfo) => {
      test.skip(testInfo.project.name !== 'w1280', 'detection is tested at desktop width');
      await openHarness(page);
      await expect(page.locator('html')).toHaveAttribute('lang', expected);
      await expect(page.getByRole('heading', {name: heading})).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('aetiva-locale')), 'detection does not save a choice').toBeNull();
    });
  });
}

/** Controls whose text is clipped (content wider than the box) plus page-level horizontal overflow. */
async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > window.innerWidth + 1) out.push(`page scrolls horizontally: ${doc.scrollWidth} > ${window.innerWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>('button, a, label, summary, h1, h2, h3, th, [data-slot=badge], .meta span, .priority')) {
      if (!el.getClientRects().length || el.closest('[aria-hidden=true],[hidden]')) continue;
      const style = getComputedStyle(el);
      if (style.overflow === 'visible' && style.textOverflow !== 'ellipsis' && style.whiteSpace !== 'nowrap') continue;
      if (el.scrollWidth > el.clientWidth + 1) out.push(`${el.tagName.toLowerCase()} clipped: ${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 50)}`);
    }
    return [...new Set(out)];
  });
}

for (const view of VIEWS) {
  test(`English layout ${view}: no overflow beyond what Chinese already has`, async ({page}, testInfo) => {
    test.skip(!['w1280', 'w390'].includes(testInfo.project.name), 'layout checked at desktop and phone widths');
    await openHarness(page, {lang: 'zh-CN'});
    await gotoView(page, view);
    const zh = await layoutProblems(page);
    await openHarness(page, {lang: 'en'});
    await gotoView(page, view);
    await settle(page);
    const en = await layoutProblems(page);
    await testInfo.attach('layout.json', {body: JSON.stringify({zh, en}, null, 2), contentType: 'application/json'});
    expect(en.filter(p => p.startsWith('page scrolls'))).toEqual([]);
    expect(en.filter(p => !p.startsWith('page scrolls')).length, 'clipped controls: ' + en.join(' | ')).toBeLessThanOrEqual(zh.filter(p => !p.startsWith('page scrolls')).length);
    if (isNarrow(page)) await expect(page.locator('.mobile-nav')).toBeVisible();
  });
}
