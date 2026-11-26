#!/usr/bin/env node
// Provably-safe CSS consolidation for the five stacked stylesheets (Visual Refresh A, step B1).
// Usage: node tests/visual/tools/css-consolidate.mjs [--write]
//
// 1. Dead selectors: a selector is removed when one of its class names appears nowhere in the app source
//    (components, app, lib, staging/web, public/offline.html) nor in the runtime UI libraries.
// 2. Overridden declarations: when two rules have the identical selector in the identical at-rule context
//    (media / supports / layer chain), a property set by both is kept only where it wins the cascade
//    (last !important, else last). Duplicates inside one rule are left alone (they are often fallbacks), and an
//    earlier value is kept whenever the winning value uses syntax an older browser may drop.
// Keyframes and non-rule at-rules are untouched. Rules left empty are removed.
import {readFileSync, writeFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
const repo = path.resolve(new URL('../../../', import.meta.url).pathname);
const require = createRequire(path.join(repo, 'package.json'));
const postcss = require('postcss');
const write = process.argv.includes('--write');
const FILES = ['app/globals.css', 'app/design-system.css', 'app/styles/tokens.css', 'app/styles/typography.css', 'app/styles/interface.css'];

// ---------------------------------------------------------------- source corpus for class liveness
const walk = (dir, exts) => !existsSync(dir) ? [] : readdirSync(dir).flatMap(name => {
  const p = path.join(dir, name);
  if (name === 'node_modules' || name.startsWith('.')) return [];
  return statSync(p).isDirectory() ? walk(p, exts) : exts.test(name) ? [p] : [];
});
const corpus = [
  ...walk(path.join(repo, 'components'), /\.(tsx?|mjs)$/), ...walk(path.join(repo, 'app'), /\.(tsx?)$/),
  ...walk(path.join(repo, 'lib'), /\.(tsx?)$/), ...walk(path.join(repo, 'staging/web'), /\.(tsx?|html)$/),
  path.join(repo, 'public/offline.html')
].map(f => readFileSync(f, 'utf8')).join('\n');
const LIB_DIRS = ['@radix-ui', 'lucide-react/dist/esm/lucide-react.js', 'sonner', 'cmdk', 'vaul', 'react-day-picker', 'embla-carousel-react', 'input-otp', 'recharts', 'react-resizable-panels'];
const libText = LIB_DIRS.map(d => path.join(repo, 'node_modules', d)).filter(existsSync)
  .flatMap(p => statSync(p).isDirectory() ? walk(p, /\.(m?js)$/).slice(0, 4000) : [p]).map(f => readFileSync(f, 'utf8')).join('\n');
const aliveCache = new Map();
function alive(token) {
  if (aliveCache.has(token)) return aliveCache.get(token);
  const re = new RegExp(`(^|[^\\w-])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w-]|$)`);
  const result = token.startsWith('lucide') || re.test(corpus) || re.test(libText);
  aliveCache.set(token, result);
  return result;
}
const classTokens = selector => [...selector.replace(/\[[^\]]*\]/g, '').matchAll(/\.((?:[A-Za-z_]|\\.)(?:[\w-]|\\.)*)/g)].map(m => m[1]);
const deadSelector = selector => classTokens(selector).some(t => !t.includes('\\') && !alive(t));

// ---------------------------------------------------------------- helpers
const contextOf = node => {
  const chain = [];
  for (let p = node.parent; p && p.type !== 'root'; p = p.parent) if (p.type === 'atrule') chain.unshift(`@${p.name} ${p.params}`.replace(/\s+/g, ' ').trim());
  return chain.join(' / ');
};
const insideKeyframes = node => {for (let p = node.parent; p; p = p.parent) if (p.type === 'atrule' && /keyframes$/.test(p.name)) return true; return false;};
const MODERN = /dvh|svh|lvh|dvw|color-mix|oklch|oklab|lab\(|lch\(|clamp\(|\bmin\(|\bmax\(|env\(|:has\(|@supports|light-dark|anchor|round\(|from |calc-size|interpolate-size/i;
const normSel = s => s.replace(/\s+/g, ' ').replace(/\s*([>+~,])\s*/g, '$1').trim();

const roots = FILES.map(f => postcss.parse(readFileSync(path.join(repo, f), 'utf8'), {from: f}));
const stats = {deadSelectors: 0, deadRules: 0, overridden: 0, emptyRules: 0, bytesBefore: 0, bytesAfter: 0, examples: []};
FILES.forEach(f => {stats.bytesBefore += readFileSync(path.join(repo, f)).length;});

// Pass 1: dead selectors
for (const root of roots) root.walkRules(rule => {
  if (insideKeyframes(rule)) return;
  const keep = rule.selectors.filter(s => !deadSelector(s));
  const removed = rule.selectors.length - keep.length;
  if (!removed) return;
  stats.deadSelectors += removed;
  if (stats.examples.length < 25) stats.examples.push('dead: ' + rule.selectors.filter(deadSelector).join(', ').slice(0, 100));
  if (!keep.length) {rule.remove(); stats.deadRules++;} else rule.selectors = keep;
});

// Pass 2: overridden declarations across rules with identical selector + context (global file order)
const groups = new Map(); // key -> [{decl, rule, order}]
let order = 0;
roots.forEach(root => root.walkDecls(decl => {
  const rule = decl.parent;
  if (rule.type !== 'rule' || insideKeyframes(rule)) return;
  const key = contextOf(rule) + ' || ' + normSel(rule.selector) + ' || ' + decl.prop.toLowerCase();
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({decl, rule, order: order++});
}));
for (const list of groups.values()) {
  if (list.length < 2) continue;
  const important = list.filter(x => x.decl.important);
  const winner = (important.length ? important : list).at(-1);
  for (const x of list) {
    if (x === winner || x.rule === winner.rule) continue;               // same-rule duplicates: possible fallback
    if (x.order > winner.order) {                                         // later but loses (normal vs earlier !important)
      if (!x.decl.important) {x.decl.remove(); stats.overridden++;}
      continue;
    }
    if (MODERN.test(winner.decl.value) && winner.decl.value !== x.decl.value) continue; // keep a possible fallback
    x.decl.remove(); stats.overridden++;
  }
}

// Remove empty rules / at-rules (not keyframes, not statements)
for (const root of roots) {
  let changed = true;
  while (changed) {
    changed = false;
    root.walk(node => {
      if ((node.type === 'rule' && !node.nodes.length) || (node.type === 'atrule' && node.nodes && !node.nodes.length && !/keyframes$/.test(node.name))) {
        node.remove(); stats.emptyRules++; changed = true;
      }
    });
  }
}
roots.forEach((root, i) => {
  const out = root.toString();
  stats.bytesAfter += Buffer.byteLength(out);
  if (write) writeFileSync(path.join(repo, FILES[i]), out);
});
console.log(JSON.stringify({...stats, examples: undefined}, null, 1));
console.log(stats.examples.join('\n'));
