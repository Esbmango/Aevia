// Structure baselines: keyboard Tab order (committed JSON) and a normalized DOM snapshot per view (environment-local,
// stored with the screenshot baseline). The DOM snapshot is the refactor oracle for Phase 1: same markup, same order.
import {test, expect, openHarness, gotoView, jsonBaseline, VIEWS, type Theme} from '../helpers';

test('keyboard Tab order on Today', async ({page}, testInfo) => {
  test.skip(testInfo.project.name !== 'w1280', 'desktop keyboard order');
  await openHarness(page, {theme: 'light'});
  await page.locator('body').click({position: {x: 1, y: 1}});
  const stops: string[] = [];
  for (let i = 0; i < 45; i++) {
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return 'body';
      const name = (el.getAttribute('aria-label') || el.textContent || (el as HTMLInputElement).placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      return `${el.tagName.toLowerCase()}${el.getAttribute('role') ? '[' + el.getAttribute('role') + ']' : ''}: ${name}`;
    }));
  }
  const baseline = jsonBaseline('keyboard', 'today-w1280', stops, testInfo);
  if (baseline) expect(stops).toEqual(baseline);
});

/** Strip values React/Radix generate from tree position (useId) so a pure refactor compares equal. */
const normalize = () => {
  const root = document.body.cloneNode(true) as HTMLElement;
  root.querySelectorAll('script').forEach(s => s.remove());
  const idLike = /^(radix-|_r_|:r)|«|»/;
  for (const el of root.querySelectorAll('*')) {
    for (const attr of ['id', 'for', 'aria-controls', 'aria-labelledby', 'aria-describedby']) {
      const v = el.getAttribute(attr);
      if (v && v.split(/\s+/).some(t => idLike.test(t) || /^[«:_]/.test(t))) el.setAttribute(attr, '~');
    }
  }
  return root.innerHTML.replace(/></g, '>\n<');
};

for (const theme of ['light', 'dark'] as Theme[]) {
  for (const view of VIEWS) {
    test(`dom ${theme} ${view}`, async ({page}, testInfo) => {
      test.skip(!['w1280', 'w390'].includes(testInfo.project.name), 'DOM sampled at desktop and phone widths');
      await openHarness(page, {theme});
      await gotoView(page, view);
      expect(await page.evaluate(normalize)).toMatchSnapshot(`${theme}-${view}.html`);
    });
  }
}
