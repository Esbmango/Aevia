import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {SYMBOL_GEOMETRY} from '../../components/brand-geometry';

/** Runs scripts/brand-geometry.mjs (the single brand source) and returns what the asset builder would produce. */
const source = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `
  import * as g from './scripts/brand-geometry.mjs';
  const M = g.symbolGeometry('M'), S = g.symbolGeometry('S'), w = g.wordmarkGeometry();
  console.log(JSON.stringify({M, S, w, symbolM: g.symbolSvgBody('M'), symbolS: g.symbolSvgBody('S'), wordmark: g.wordmarkSvgBody()}));
`], {encoding: 'utf8'}));

test('BRAND runtime mark and published SVGs are generated from the single geometry source', () => {
  const {M} = source;
  assert.deepEqual({...SYMBOL_GEOMETRY}, {viewBox: M.viewBox, stroke: M.stroke, orbit: M.orbit, core: M.core, nodeLarge: M.nodeLarge, nodeSmall: M.nodeSmall});
  assert.ok(readFileSync('public/branding/aetiva-symbol.svg', 'utf8').includes(source.symbolM));
  assert.ok(readFileSync('public/branding/aetiva-symbol-small.svg', 'utf8').includes(source.symbolS));
  assert.ok(readFileSync('public/branding/aetiva-wordmark.svg', 'utf8').includes(source.wordmark));
  assert.ok(readFileSync('public/favicon.svg', 'utf8').includes(source.symbolS), 'favicon uses Symbol S');
});

test('BRAND approved proportions: Symbol M / S strokes, E2 gap = 1.00 × stroke', () => {
  assert.equal(source.M.stroke, 10.5);
  assert.equal(source.S.stroke, 20);
  const {w} = source;
  assert.equal(w.stroke, 6);
  // E glyph: stem centre at x0 + s/2, middle bar starts at x0 + s + gap. Second glyph starts after A (50) + 17.
  const x0 = 50 + 17, middleStart = Number(/M([\d.]+) 29\.2H/.exec(w.path)![1]);
  assert.equal(Math.round((middleStart - (x0 + w.stroke)) * 100) / 100, w.stroke * 1.0);
});

test('BRAND lockups keep orbit diameter = 1.40 × cap height (Symbol S at 32 px and below)', () => {
  const css = readFileSync('app/styles/interface.css', 'utf8');
  // The cascade uses the last matching rule.
  const px = (re: RegExp) => Number([...css.matchAll(new RegExp(re.source, 'g'))].at(-1)![1]);
  const cap = (wordmarkHeight: number) => (wordmarkHeight * (source.w.baseline - source.w.capTop)) / source.w.height;
  const ratio = (symbolBox: number, size: 'M' | 'S', wordmarkHeight: number) => (symbolBox * source[size].orbitDiameter) / 320 / cap(wordmarkHeight);
  const sidebar = ratio(px(/\.brand \.aevia-symbol\{width:(\d+)px/), 'M', px(/\.brand \.aevia-wordmark\{width:\d+px;height:(\d+)px/));
  const topline = ratio(px(/\.topline-brand \.aevia-symbol\{width:(\d+)px;height:\d+px;color/), 'M', px(/\.topline-brand \.aevia-wordmark\{width:\d+px;height:(\d+)px;color/));
  const mobile = ratio(px(/@media\(max-width:767px\)\{\.topline-brand \.aevia-brand\{gap:8px\}\.topline-brand \.aevia-symbol\{width:(\d+)px/), 'S', px(/\.topline-brand \.aevia-wordmark\{width:87px;height:(\d+)px/));
  for (const [name, value] of [['sidebar', sidebar], ['topline', topline], ['mobile topline', mobile]] as const)
    assert.ok(Math.abs(value - 1.4) <= 0.05, `${name} ratio ${value.toFixed(3)}`);
  assert.ok(/max-width:767px\)\{[^}]*\}\.topline-brand \.aevia-symbol\{width:22px;height:22px;mask-image:url\('\/branding\/aetiva-symbol-small\.svg'\)/.test(css), 'small mark uses Symbol S');
});

test('BRAND app icons follow the platform allocation', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  const any = manifest.icons.filter((i: {purpose: string}) => i.purpose === 'any').map((i: {src: string}) => i.src);
  assert.deepEqual(any, ['/icons/icon-192.png', '/icons/icon-512.png']);
  assert.ok(manifest.icons.some((i: {purpose: string; src: string}) => i.purpose === 'maskable' && i.src === '/icons/maskable-icon-512.png'));
  const builder = readFileSync('scripts/build-brand-assets.mjs', 'utf8');
  assert.ok(builder.includes("'icons/icon-512.png', await png(navyPlate, 512)"), 'any icon = Navy plate');
  assert.ok(builder.includes("'icons/apple-touch-icon-180.png', await png(fullBleed(C.ivory, C.navy"), 'apple-touch = Ivory');
  assert.ok(builder.includes("'icons/maskable-icon-512.png', await png(fullBleed(C.navy, C.ivory"), 'maskable = Navy full bleed');
});
