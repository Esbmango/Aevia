// Pointer-target sizes. Records every visible control smaller than 44×44 CSS px (AETIVA's own rule; WCAG 2.5.8 AA is 24×24).
// Committed JSON baseline; a change may fix undersized targets, never add new ones.
import {test, expect, openHarness, gotoView, jsonBaseline, VIEWS} from '../helpers';

type Target = {name: string; tag: string; w: number; h: number; under24: boolean};

for (const view of VIEWS) {
  test(`targets ${view}`, async ({page}, testInfo) => {
    test.skip(!['w1280', 'w390'].includes(testInfo.project.name), 'targets are measured at desktop and phone widths');
    await openHarness(page, {theme: 'light'});
    await gotoView(page, view);
    const small: Target[] = await page.evaluate(() => {
      const selector = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=checkbox],[role=tab],[tabindex]:not([tabindex="-1"])';
      const out: Target[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden' || el.closest('[hidden],[aria-hidden=true]')) continue;
        // A checkbox inside a sized <label> target is activated through the label.
        const host = el.closest('label') ?? el;
        const r = host.getBoundingClientRect();
        const w = Math.round(r.width), h = Math.round(r.height);
        if (w >= 44 && h >= 44) continue;
        const name = (el.getAttribute('aria-label') || el.textContent || (el as HTMLInputElement).placeholder || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
        out.push({name, tag: el.tagName.toLowerCase(), w, h, under24: w < 24 || h < 24});
      }
      return out.sort((a, b) => (a.name + a.tag).localeCompare(b.name + b.tag) || a.w - b.w || a.h - b.h);
    });
    const baseline = jsonBaseline<Target[]>('targets', `${view}-${testInfo.project.name}`, small, testInfo);
    if (!baseline) return;
    const key = (t: Target) => `${t.tag}|${t.name}|${t.w}x${t.h}`;
    const remaining = new Map<string, number>();
    for (const t of baseline) remaining.set(key(t), (remaining.get(key(t)) ?? 0) + 1);
    const added: string[] = [];
    for (const t of small) {const k = key(t), n = remaining.get(k) ?? 0; if (n) remaining.set(k, n - 1); else added.push(k);}
    expect(added, 'new undersized targets').toEqual([]);
  });
}
