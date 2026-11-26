// axe-core WCAG 2.x A/AA scan per view and theme. Committed JSON baseline; a refactor may remove findings, never add them.
import AxeBuilder from '@axe-core/playwright';
import {test, expect, openHarness, gotoView, openQuickAdd, jsonBaseline, VIEWS, type Theme} from '../helpers';

type Finding = {id: string; impact: string | null; help: string; targets: string[]};

for (const theme of ['light', 'dark'] as Theme[]) {
  for (const view of [...VIEWS, 'QuickAdd'] as const) {
    test(`axe ${theme} ${view}`, async ({page}, testInfo) => {
      test.skip(!['w1280', 'w390'].includes(testInfo.project.name), 'axe runs at desktop and phone widths');
      await openHarness(page, {theme});
      if (view === 'QuickAdd') await openQuickAdd(page); else await gotoView(page, view);
      const results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      const findings: Finding[] = results.violations.map(v => ({id: v.id, impact: v.impact ?? null, help: v.help,
        targets: v.nodes.map(n => n.target.join(' ')).sort()})).sort((a, b) => a.id.localeCompare(b.id));
      await testInfo.attach('axe.json', {body: JSON.stringify(findings, null, 2), contentType: 'application/json'});
      const baseline = jsonBaseline<Finding[]>('axe', `${theme}-${view}-${testInfo.project.name}`, findings, testInfo);
      if (!baseline) return;
      const known = new Set(baseline.flatMap(f => f.targets.map(t => f.id + ' @ ' + t)));
      const added = findings.flatMap(f => f.targets.map(t => f.id + ' @ ' + t)).filter(k => !known.has(k));
      expect(added, 'new accessibility violations').toEqual([]);
    });
  }
}
