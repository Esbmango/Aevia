// SYNTHETIC visual / accessibility / interaction QA. Loopback dev server, in-memory backend, no real data.
// Screenshot baselines are environment-specific and are NOT committed: they are regenerated from a base commit
// into work/visual/baseline/<label>/ and compared in the same environment (see tests/visual/README.md).
import {defineConfig} from '@playwright/test';

const port = Number(process.env.AETIVA_QA_PORT || 5187);
const baselineDir = process.env.AETIVA_SCREENSHOT_DIR || 'work/visual/baseline/local';
const executablePath = process.env.AETIVA_QA_CHROME || undefined;

export default defineConfig({
  testDir: './specs',
  outputDir: '../../work/visual/test-results',
  snapshotPathTemplate: `../../${baselineDir}/{testFileName}/{arg}-{projectName}{ext}`,
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  workers: Number(process.env.AETIVA_QA_WORKERS || 2),
  reporter: [['list'], ['html', {outputFolder: '../../work/visual/report', open: 'never'}]],
  timeout: 60_000,
  expect: {toHaveScreenshot: {animations: 'disabled', caret: 'hide', scale: 'css', maxDiffPixels: 0, threshold: 0}},
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    timezoneId: 'America/New_York',
    locale: 'zh-CN',
    colorScheme: 'light',
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    deviceScaleFactor: 1,
    launchOptions: {executablePath, args: ['--font-render-hinting=none', '--disable-lcd-text',
      // No browser-level background traffic (sync, component updates, pings) during QA.
      '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-pings', '--disable-domain-reliability', '--no-first-run',
      // Hard egress block: no proxy, and every hostname except loopback fails to resolve. System Chrome otherwise
      // still asks accounts.google.com for signed-in accounts at startup, which the flags above do not stop.
      '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
      // Deterministic raster: partial raster redraws only invalidated rects into existing tiles, and under parallel
      // load the anti-aliasing of rounded corners then varies by a few levels (seen in the task editor dialog).
      '--disable-partial-raster']},
    trace: 'retain-on-failure',
  },
  projects: [
    {name: 'w1280', use: {viewport: {width: 1280, height: 900}}},
    {name: 'w1024', use: {viewport: {width: 1024, height: 768}}},
    {name: 'w768', use: {viewport: {width: 768, height: 1024}}},
    {name: 'w390', use: {viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true}},
  ],
  webServer: {
    command: 'node tests/visual/server.mjs',
    cwd: '../../',
    url: `http://127.0.0.1:${port}/tests/visual/harness.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
