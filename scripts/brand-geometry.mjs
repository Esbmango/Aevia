// AETIVA brand geometry — single source for the symbol, the wordmark and the lockup ratios.
// Approved in the round-2 brand review (Visual Refresh A):
//   Symbol M (orbit stroke 10.5 / 320) for 40 px and up; Symbol S (stroke 20 / 320) for 32 px and down.
//   Wordmark E2: open middle bar, gap = 1.00 × stroke, stroke 6.0, optical spacing.
//   Lockup: symbol orbit diameter = 1.40 × cap height (standard), 1.55 × (small, cap height under 12 px).
// Consumed by scripts/build-brand-assets.mjs, which writes the SVG/PNG assets and components/brand-geometry.ts.

const f = x => (Math.round(x * 100) / 100).toString();
const pt = (cx, cy, R, deg) => {
  const a = (deg * Math.PI) / 180;
  return [cx + R * Math.cos(a), cy + R * Math.sin(a)];
};
/** Clockwise SVG arc from a0 to a1 degrees (a1 > a0). */
const arc = (cx, cy, R, a0, a1) => {
  const [x0, y0] = pt(cx, cy, R, a0), [x1, y1] = pt(cx, cy, R, a1);
  const large = (a1 - a0) % 360 > 180 ? 1 : 0;
  return `M${f(x0)} ${f(y0)}A${f(R)} ${f(R)} 0 ${large} 1 ${f(x1)} ${f(y1)}`;
};
const halfGap = (R, rn, c) => (2 * Math.asin((rn + c) / (2 * R)) * 180) / Math.PI;

export const SYMBOL_SPECS = {
  // R orbit radius, s orbit stroke, core radius, big/small = [angle°, radius], c = clearance around each node
  M: {R: 124, s: 10.5, core: 56, big: [-50, 19], small: [178, 12], c: 14},
  S: {R: 118, s: 20, core: 58, big: [-50, 26], small: [178, 18], c: 18}
};

/** Geometry in a 320 × 320 box: two orbit arcs (open at each node), solid core, two nodes. */
export function symbolGeometry(size) {
  const {R, s, core, big, small, c} = SYMBOL_SPECS[size];
  const [tb, rb] = big, [ts, rs] = small;
  const gb = halfGap(R, rb, c), gs = halfGap(R, rs, c);
  const [bx, by] = pt(160, 160, R, tb), [sx, sy] = pt(160, 160, R, ts);
  return {
    viewBox: '0 0 320 320',
    stroke: s,
    orbit: [arc(160, 160, R, tb + gb, ts - gs), arc(160, 160, R, ts + gs, tb + 360 - gb)],
    core: {cx: 160, cy: 160, r: core},
    nodeLarge: {cx: Number(f(bx)), cy: Number(f(by)), r: rb},
    nodeSmall: {cx: Number(f(sx)), cy: Number(f(sy)), r: rs},
    /** Outer diameter of the orbit, used for lockup ratios. */
    orbitDiameter: 2 * (R + s / 2)
  };
}

export function symbolSvgBody(size, color = 'currentColor') {
  const g = symbolGeometry(size);
  return `<path d="${g.orbit.join('')}" fill="none" stroke="${color}" stroke-width="${g.stroke}"/>` +
    `<g fill="${color}"><circle cx="160" cy="160" r="${g.core.r}"/>` +
    `<circle cx="${g.nodeLarge.cx}" cy="${g.nodeLarge.cy}" r="${g.nodeLarge.r}"/>` +
    `<circle cx="${g.nodeSmall.cx}" cy="${g.nodeSmall.cy}" r="${g.nodeSmall.r}"/></g>`;
}

// ---------------------------------------------------------------- wordmark E2
const T = 6, B = 54; // cap top / baseline (cap height 48 in a 60-unit box)
const glyphA = (x, s, w = 50) => {
  const half = w / 2, ang = Math.atan(half / (B - T)), over = s / 2 / Math.sin(ang);
  return [`M${f(x)} ${f(B + s)}L${f(x + half)} ${f(T - 1.2 + over)}L${f(x + w)} ${f(B + s)}`, w];
};
const glyphV = (x, s, w = 50) => {
  const half = w / 2, ang = Math.atan(half / (B - T)), over = s / 2 / Math.sin(ang);
  return [`M${f(x)} ${f(T - s)}L${f(x + half)} ${f(B + 1.2 - over)}L${f(x + w)} ${f(T - s)}`, w];
};
const glyphT = (x, s, w = 44) => [`M${f(x)} ${f(T + s / 2)}H${f(x + w)}M${f(x + w / 2)} ${f(T)}V${f(B)}`, w];
const glyphI = (x, s) => [`M${f(x + s / 2)} ${f(T)}V${f(B)}`, s];
/** E2: closed top and bottom, the middle bar starts one gap (= gapRatio × stroke) away from the stem. */
const glyphE = (x, s, gapRatio, w = 38) => {
  const st = x + s / 2, yt = T + s / 2, yb = B - s / 2, ym = (T + B) / 2 - 0.8, g = s * gapRatio;
  return [`M${f(x + w)} ${f(yt)}H${f(st)}V${f(yb)}H${f(x + w)}M${f(x + s + g)} ${f(ym)}H${f(x + w * 0.8 + s * 0.3)}`, w];
};
const OPTICAL_GAPS = [17, 15, 21, 22, 13];

export function wordmarkGeometry({stroke = 6, gapRatio = 1} = {}) {
  let x = 0;
  const d = [];
  ['A', 'E', 'T', 'I', 'V', 'A'].forEach((glyph, i) => {
    const [p, w] = glyph === 'A' ? glyphA(x, stroke) : glyph === 'E' ? glyphE(x, stroke, gapRatio)
      : glyph === 'T' ? glyphT(x, stroke) : glyph === 'I' ? glyphI(x, stroke) : glyphV(x, stroke);
    d.push(p);
    x += w + (i < 5 ? OPTICAL_GAPS[i] : 0);
  });
  return {width: Number(f(x)), height: 60, capTop: T, baseline: B, stroke, path: d.join('')};
}

export function wordmarkSvgBody(color = 'currentColor', options) {
  const g = wordmarkGeometry(options);
  // Clip the overshooting A/V miters to the cap band so the mark sits exactly on its box.
  return `<defs><clipPath id="aetiva-cap"><rect x="-10" y="${g.capTop - 3}" width="${g.width + 20}" height="${g.baseline - g.capTop + 6}"/></clipPath></defs>` +
    `<g clip-path="url(#aetiva-cap)"><path d="${g.path}" fill="none" stroke="${color}" stroke-width="${g.stroke}" stroke-linejoin="miter" stroke-miterlimit="8" stroke-linecap="butt"/></g>`;
}

/** Lockup proportions: orbit diameter = ratio × cap height. Returns symbol box size for a given cap height. */
export const LOCKUP_RATIO = {standard: 1.4, small: 1.55};
export function symbolBoxForCap(cap, ratio = LOCKUP_RATIO.standard, size = 'M') {
  return (cap * ratio * 320) / symbolGeometry(size).orbitDiameter;
}

export const BRAND_COLORS = {navy: '#233D62', ivory: '#F5F1E8', canvas: '#F9F7F2', midnight: '#0E1624', ink: '#1B2A44'};
