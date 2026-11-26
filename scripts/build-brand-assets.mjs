// Brand assets from scripts/brand-geometry.mjs (approved round-2 geometry). Deterministic: run `node scripts/build-brand-assets.mjs`.
// PNGs are rendered with sharp, already installed with the build toolchain; no generated imagery.
// Platform allocation (PWA icons cannot follow the system appearance):
//   manifest "any" 192/512  -> Navy rounded plate on the macOS grid (Windows, Chrome on macOS)
//   manifest "maskable" 512 -> Navy full bleed, symbol inside the 80 % safe zone (Android / ChromeOS)
//   apple-touch-icon 180    -> Ivory full bleed (iOS home screen, Safari "Add to Dock")
//   favicon.svg             -> adapts to prefers-color-scheme; PNG favicons 16/32 use the Navy plate and Symbol S
import {writeFile} from 'node:fs/promises';
import sharp from 'sharp';
import {symbolSvgBody, symbolGeometry, wordmarkSvgBody, wordmarkGeometry, symbolBoxForCap, LOCKUP_RATIO, BRAND_COLORS as C} from './brand-geometry.mjs';

const root = new URL('../public/', import.meta.url);
const save = (name, value) => writeFile(new URL(name, root), value);
const svg = (viewBox, color, content, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" style="color:${color}"${extra}>${content}</svg>\n`;
const png = async (source, size) => sharp(Buffer.from(source), {density: 384}).resize(size, size).png({compressionLevel: 9}).toBuffer();
const placed = (body, box, x, y) => `<g transform="translate(${x} ${y}) scale(${box / 320})">${body}</g>`;

// ---------------------------------------------------------------- symbol + wordmark masks (used by CSS)
const wm = wordmarkGeometry();
await save('branding/aetiva-symbol.svg', svg('0 0 320 320', C.navy, symbolSvgBody('M')));
await save('branding/aetiva-symbol-small.svg', svg('0 0 320 320', C.navy, symbolSvgBody('S')));
await save('branding/aetiva-wordmark.svg', svg(`0 0 ${wm.width} ${wm.height}`, C.navy, wordmarkSvgBody()));

// ---------------------------------------------------------------- horizontal lockups (orbit = 1.40 × cap height)
const lockup = color => {
  const cap = 48, box = symbolBoxForCap(cap, LOCKUP_RATIO.standard, 'M'), gap = cap * 0.62;
  const wmScale = cap / (wm.baseline - wm.capTop), wmW = wm.width * wmScale, h = Math.max(box, 60 * wmScale) + 24;
  const wmY = (h - 60 * wmScale) / 2, symY = (h - box) / 2, W = 12 + box + gap + wmW + 12;
  return svg(`0 0 ${W.toFixed(1)} ${h.toFixed(1)}`, color,
    placed(symbolSvgBody('M'), box, 12, symY) + `<g transform="translate(${(12 + box + gap).toFixed(2)} ${wmY.toFixed(2)}) scale(${wmScale.toFixed(4)})">${wordmarkSvgBody()}</g>`,
    ' role="img" aria-label="AETIVA"');
};
await save('branding/aetiva-logo-dark.svg', lockup(C.navy));   // navy figure, for light backgrounds
await save('branding/aetiva-logo-light.svg', lockup(C.ivory)); // ivory figure, for dark backgrounds

// ---------------------------------------------------------------- app icons
// macOS grid: 1024 canvas, 824 rounded square (≈10 % margin, 22 % radius); orbit outer diameter ≈ 56 % of the plate.
const orbitM = symbolGeometry('M').orbitDiameter, orbitS = symbolGeometry('S').orbitDiameter;
const plate = (bg, fg, size = 'M') => {
  const box = (824 * 0.56 * 320) / (size === 'M' ? orbitM : orbitS);
  return svg('0 0 1024 1024', fg, `<rect x="100" y="100" width="824" height="824" rx="181" fill="${bg}"/>` + placed(symbolSvgBody(size), box, 512 - box / 2, 512 - box / 2));
};
const fullBleed = (bg, fg, orbitShare, size = 'M') => {
  const box = (1024 * orbitShare * 320) / (size === 'M' ? orbitM : orbitS);
  return svg('0 0 1024 1024', fg, `<rect width="1024" height="1024" fill="${bg}"/>` + placed(symbolSvgBody(size), box, 512 - box / 2, 512 - box / 2));
};
const navyPlate = plate(C.navy, C.ivory), ivoryPlate = plate(C.ivory, C.navy);
await save('branding/aetiva-icon-dark.svg', navyPlate);   // Navy edition
await save('branding/aetiva-icon-light.svg', ivoryPlate); // Ivory edition
await save('icons/aetiva-dark-512.png', await png(navyPlate, 512));
await save('icons/aetiva-light-512.png', await png(ivoryPlate, 512));
await save('icons/icon-192.png', await png(navyPlate, 192));
await save('icons/icon-512.png', await png(navyPlate, 512));
// Maskable: orbit ≈ 50 % of the canvas, well inside the 80 % safe circle.
await save('icons/maskable-icon-512.png', await png(fullBleed(C.navy, C.ivory, 0.5), 512));
await save('icons/apple-touch-icon-180.png', await png(fullBleed(C.ivory, C.navy, 0.56), 180));
// Tiny favicons: Symbol S on a full-size rounded Navy tile (no macOS margin at 16/32 px).
const smallBox = (1024 * 0.74 * 320) / orbitS;
const smallPlate = svg('0 0 1024 1024', C.ivory, `<rect width="1024" height="1024" rx="220" fill="${C.navy}"/>` + placed(symbolSvgBody('S'), smallBox, 512 - smallBox / 2, 512 - smallBox / 2));
await save('icons/favicon-32.png', await png(smallPlate, 32));
await save('icons/favicon-16.png', await png(smallPlate, 16));
await save('favicon.svg', svg('0 0 320 320', C.navy, `<style>svg{color:${C.navy}}@media(prefers-color-scheme:dark){svg{color:${C.ivory}!important}}</style>${symbolSvgBody('S')}`));

// ---------------------------------------------------------------- runtime geometry for the inline (animated) mark
const M = symbolGeometry('M');
/** Repo-style TS literal (single quotes, bare keys, 2-space indent) so the generated file is stable byte for byte. */
function tsLiteral(value, indent = '') {
  const next = indent + '  ';
  if (Array.isArray(value)) return `[\n${value.map(v => next + tsLiteral(v, next)).join(',\n')}\n${indent}]`;
  if (value && typeof value === 'object') return `{\n${Object.entries(value).map(([k, v]) => `${next}${k}: ${tsLiteral(v, next)}`).join(',\n')}\n${indent}}`;
  return typeof value === 'string' ? `'${value.replace(/[\\']/g, c => '\\' + c)}'` : String(value);
}
await writeFile(new URL('../components/brand-geometry.ts', import.meta.url),
  `// Generated by scripts/build-brand-assets.mjs from scripts/brand-geometry.mjs. Do not edit by hand.\n` +
  `export const SYMBOL_GEOMETRY = ${tsLiteral({viewBox: M.viewBox, stroke: M.stroke, orbit: M.orbit, core: M.core, nodeLarge: M.nodeLarge, nodeSmall: M.nodeSmall})} as const;\n`);
console.log('brand assets written');
