import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {THEME_COLOR} from '../../lib/theme';

const tokens = readFileSync('app/styles/tokens.css', 'utf8');
const block = (selector: string) => {
  const start = tokens.indexOf(selector + '{');
  assert.ok(start >= 0, selector);
  return tokens.slice(start, tokens.indexOf('}', start));
};
const value = (css: string, name: string) => {
  const m = css.match(new RegExp(`${name}:(#[0-9A-Fa-f]{6})`));
  assert.ok(m, name);
  return m![1].toUpperCase();
};
const light = block(':root,:root[data-theme=light]'), dark = block(':root[data-theme=dark]');

test('THEME one colour source: theme-color, manifest and startup HTML match the token canvas', () => {
  assert.equal(value(light, '--aetiva-bg'), THEME_COLOR.light);
  assert.equal(value(dark, '--aetiva-bg'), THEME_COLOR.dark);
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.theme_color, THEME_COLOR.dark);
  assert.equal(manifest.background_color, THEME_COLOR.dark);
  const staging = readFileSync('staging/web/index.html', 'utf8');
  assert.ok(staging.includes(`content="${THEME_COLOR.dark}"`));
});

test('THEME no retired brand colours or JS colour copies remain in the app', () => {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css|html)$/.test(name) ? [p] : [];
  });
  // lib/life.ts and lib/time.ts are release-protected and hold default *user data* colours (module accent, activity
  // colours); data semantics are not migrated, so they are excluded here.
  const data = new Set([path.join('lib', 'life.ts'), path.join('lib', 'time.ts')]);
  const files = [...walk('app'), ...walk('components'), ...walk('lib'), ...walk('staging/web'), 'public/offline.html', 'public/manifest.webmanifest']
    .filter(file => !data.has(file));
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!/#205FDF|#6A8CFF|#F3F0E9|#1D1C1A|#dafa68|#ebc171/i.test(text), 'retired colour in ' + file);
    assert.ok(!/setProperty\(\s*['"]--primary['"]/.test(text), '--primary must come from CSS tokens only: ' + file);
  }
});

// WCAG relative luminance contrast, computed from the token file.
const luminance = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('THEME token contrast meets WCAG AA in light and Midnight dark', () => {
  for (const [name, css] of [['light', light], ['dark', dark]] as const) {
    const bg = value(css, '--aetiva-bg'), surface = value(css, '--aetiva-surface-1'), stone = value(css, '--aetiva-surface-2');
    const text = value(css, '--aetiva-text-1'), muted = value(css, '--aetiva-text-2');
    for (const base of [bg, surface, stone]) {
      assert.ok(contrast(text, base) >= 7, `${name} body text on ${base}`);
      assert.ok(contrast(muted, base) >= 4.5, `${name} secondary text on ${base}`);
    }
    assert.ok(contrast(value(css, '--aetiva-navy'), value(css, '--aetiva-on-navy')) >= 7, `${name} primary button text`);
    assert.ok(contrast(value(css, '--aetiva-line-strong'), surface) >= 3, `${name} input border (non-text 3:1)`);
    assert.ok(contrast(value(css, '--aetiva-mineral'), bg) >= 3, `${name} focus ring`);
    // Functional text also sits on the stone hover background of rows.
    for (const role of ['--aetiva-success', '--aetiva-warning', '--aetiva-error'])
      for (const base of [bg, surface, stone]) assert.ok(contrast(value(css, role), base) >= 4.5, `${name} ${role} on ${base}`);
  }
});
