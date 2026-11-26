// Computed-style snapshot of ~60 key selectors (committed JSON). Detects unintended visual drift in refactors.
import {test, expect, openHarness, gotoView, openQuickAdd, jsonBaseline, type Theme, type View} from '../helpers';

const PROPS = ['color', 'background-color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'border-top-color', 'border-bottom-width',
  'border-bottom-color', 'border-top-left-radius', 'box-shadow', 'min-height', 'opacity', 'transition-duration', 'animation-name'] as const;

const GROUPS: [View | 'Dialog', string[]][] = [
  ['Today', ['html', 'body', '[data-slot=sidebar-inner]', '.brand .aevia-symbol', '.brand .aevia-wordmark', '.brand .aevia-tagline',
    '[data-slot=sidebar-menu-button][data-active=true]', '[data-slot=sidebar-menu-button]:not([data-active=true])', '.nav-index',
    '.sidebar-life-line', '.side-note', '.topline', '.page-heading .eyebrow', '.page-heading h1', '.today-position',
    '.quick-task label', '.quick-task input', '.quick-task button[type=submit]', '.quick-task .meta', '.today-columns .section-heading h2',
    '.todo-row', '.todo-row h3', '.todo-row .meta', '.meta .danger', '.priority.high', '.priority.medium', '[data-slot=checkbox]',
    '.adaptive-execution .meta', '.execution-next', '.flow-primary', '.flow-secondary button', '.item-actions button', '.event-row',
    '.today-focus > summary', '.today-signals > button', '.today-signals strong', '.reward-strip', '.mission', '.mission-meta',
    '.mission h3', '.claim', '.mobile-nav', '.mobile-nav button']],
  ['Timeline', ['.life-line-day', '.line-entry', '.line-date strong']],
  ['Life', ['.life-module-nav button[aria-current=page]', '.horizon-grid > .panel', '.horizon-value']],
  ['Time', ['.time-start', '.timer-controls button']],
  ['Calendar', ['.calendar', '.day-cell.is-today']],
  ['Finance', ['.finance-summary strong']],
  ['Settings', ['.workspace .panel', 'input:not([type=checkbox])', 'select']],
  ['Dialog', ['[data-slot=dialog-content]', '[data-slot=dialog-overlay]', '.quick-grid > button']],
];

for (const theme of ['light', 'dark'] as Theme[]) {
  test(`computed styles ${theme}`, async ({page}, testInfo) => {
    test.skip(!['w1280', 'w390'].includes(testInfo.project.name), 'styles are sampled at desktop and phone widths');
    await openHarness(page, {theme});
    const result: Record<string, Record<string, Record<string, string> | null>> = {};
    for (const [group, selectors] of GROUPS) {
      if (group === 'Dialog') await openQuickAdd(page); else await gotoView(page, group);
      result[group] = await page.evaluate(({selectors, props}) => Object.fromEntries(selectors.map(sel => {
        const el = [...document.querySelectorAll(sel)].find(e => e.getClientRects().length > 0) ?? document.querySelector(sel);
        if (!el) return [sel, null];
        const cs = getComputedStyle(el);
        return [sel, Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)]))];
      })), {selectors, props: PROPS as unknown as string[]});
    }
    const expected = jsonBaseline('computed-styles', `${theme}-${testInfo.project.name}`, result, testInfo);
    if (expected) expect(result).toEqual(expected);
  });
}
