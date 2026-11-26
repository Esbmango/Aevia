#!/usr/bin/env node
// Semantic-equivalence check for formatting-only changes.
// Usage: node tests/visual/tools/ast-equivalence.mjs <before.tsx> <after.tsx>
//
// Parses both files with the project's TypeScript compiler and compares a structural dump that ignores trivia only:
//  - whitespace, line breaks, semicolons (ASI) and redundant parentheses (the tree already encodes precedence);
//  - string-literal quote style (compares cooked values);
//  - trailing commas;
//  - JSX text whitespace, normalized with React's JSX whitespace rule, merging adjacent literal children
//    so `a{' '}b` and `a b` compare equal (both render one text run).
// Also compares the ordered list of comments. Exits 1 with the first differing path on any difference.
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const ts = require('typescript');

const [beforeFile, afterFile] = process.argv.slice(2);
if (!beforeFile || !afterFile) {console.error('usage: ast-equivalence.mjs <before> <after>'); process.exit(2);}

/** React/Babel JSX text rule: split lines, trim, drop empty lines, join with one space (edges keep inner spaces). */
function jsxText(raw) {
  const lines = raw.split(/\r\n|\n|\r/);
  if (lines.length === 1) return raw;
  let out = '';
  lines.forEach((line, i) => {
    let s = line.replace(/\t/g, ' ');
    if (i !== 0) s = s.replace(/^[ ]+/, '');
    if (i !== lines.length - 1) s = s.replace(/[ ]+$/, '');
    if (s) out += (out ? ' ' : '') + s;
  });
  return out;
}

function dump(file) {
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const comments = [];
  const seen = new Set();
  const collect = pos => {
    for (const r of [...(ts.getLeadingCommentRanges(text, pos) ?? []), ...(ts.getTrailingCommentRanges(text, pos) ?? [])]) {
      if (seen.has(r.pos)) continue; seen.add(r.pos);
      comments.push(text.slice(r.pos, r.end).replace(/\s+/g, ' ').trim());
    }
  };
  const children = node => {
    const kids = [];
    ts.forEachChild(node, c => {kids.push(c);});
    return kids;
  };
  const jsxChildren = nodes => {
    const out = [];
    for (const c of nodes) {
      let lit;
      if (ts.isJsxText(c)) lit = jsxText(c.text);
      else if (ts.isJsxExpression(c) && c.expression && (ts.isStringLiteral(c.expression) || ts.isNoSubstitutionTemplateLiteral(c.expression))) lit = c.expression.text;
      else if (ts.isJsxExpression(c) && !c.expression) continue; // {/* comment */}
      if (lit !== undefined) {
        if (lit === '') continue;
        if (typeof out.at(-1) === 'string') out[out.length - 1] += lit; else out.push(lit);
      } else out.push(c);
    }
    return out;
  };
  const walk = node => {
    collect(node.getFullStart());
    if (ts.isParenthesizedExpression(node) || ts.isParenthesizedTypeNode?.(node)) return walk(node.expression ?? node.type);
    const kind = ts.SyntaxKind[node.kind];
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return `${kind}(${node.text})`;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return `Str(${JSON.stringify(node.text)})`;
    if (ts.isNumericLiteral(node) || ts.isBigIntLiteral(node)) return `Num(${node.text})`;
    if (ts.isRegularExpressionLiteral(node)) return `Re(${node.text})`;
    if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) return `${kind}(${JSON.stringify(node.text)})`;
    if (ts.isJsxText(node)) return `Text(${JSON.stringify(jsxText(node.text))})`;
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      const open = ts.isJsxElement(node) ? walk(node.openingElement) : 'Frag';
      const kids = jsxChildren(node.children).map(c => typeof c === 'string' ? `Text(${JSON.stringify(c)})` : walk(c));
      return `${kind}[${open};${kids.join(',')}]`;
    }
    // Operator/modifier tokens carry meaning; keep their kind.
    const kids = children(node).map(walk);
    if (ts.isBinaryExpression(node)) return `${kind}<${ts.SyntaxKind[node.operatorToken.kind]}>[${kids.join(',')}]`;
    if (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) return `${kind}<${ts.SyntaxKind[node.operator]}>[${kids.join(',')}]`;
    if (node.modifiers === undefined && 'questionDotToken' in node && node.questionDotToken) return `${kind}<?.>[${kids.join(',')}]`;
    if ('questionDotToken' in node && node.questionDotToken) return `${kind}<?.>[${kids.join(',')}]`;
    if ('asteriskToken' in node && node.asteriskToken) return `${kind}<*>[${kids.join(',')}]`;
    if ('questionToken' in node && node.questionToken) return `${kind}<?>[${kids.join(',')}]`;
    if ('exclamationToken' in node && node.exclamationToken) return `${kind}<!>[${kids.join(',')}]`;
    if ('dotDotDotToken' in node && node.dotDotDotToken) return `${kind}<...>[${kids.join(',')}]`;
    if (ts.isVariableDeclarationList(node)) return `${kind}<${node.flags & ts.NodeFlags.Const ? 'const' : node.flags & ts.NodeFlags.Let ? 'let' : 'var'}>[${kids.join(',')}]`;
    if (ts.isTypeOperatorNode(node)) return `${kind}<${ts.SyntaxKind[node.operator]}>[${kids.join(',')}]`;
    if (ts.isImportClause(node) && node.isTypeOnly || ts.isImportSpecifier(node) && node.isTypeOnly || ts.isExportDeclaration(node) && node.isTypeOnly) return `${kind}<type>[${kids.join(',')}]`;
    if (ts.isJsxAttribute(node) && !node.initializer) return `${kind}<bool>[${kids.join(',')}]`;
    return kids.length ? `${kind}[${kids.join(',')}]` : kind;
  };
  const tree = sf.statements.map(walk);
  collect(sf.endOfFileToken.getFullStart());
  return {tree, comments, diagnostics: sf.parseDiagnostics.length};
}

const a = dump(beforeFile), b = dump(afterFile);
let ok = true;
if (a.diagnostics || b.diagnostics) {console.error(`parse diagnostics: before ${a.diagnostics}, after ${b.diagnostics}`); ok = false;}
if (a.tree.length !== b.tree.length) {console.error(`top-level statement count differs: ${a.tree.length} vs ${b.tree.length}`); ok = false;}
for (let i = 0; i < Math.max(a.tree.length, b.tree.length); i++) {
  if (a.tree[i] === b.tree[i]) continue;
  const x = a.tree[i] ?? '', y = b.tree[i] ?? '';
  let p = 0; while (p < x.length && x[p] === y[p]) p++;
  console.error(`statement ${i} differs at char ${p}:\n  before …${x.slice(Math.max(0, p - 120), p + 120)}\n  after  …${y.slice(Math.max(0, p - 120), p + 120)}`);
  ok = false; break;
}
if (JSON.stringify(a.comments) !== JSON.stringify(b.comments)) {
  const i = a.comments.findIndex((c, k) => c !== b.comments[k]);
  console.error(`comments differ at #${i}: ${JSON.stringify(a.comments[i])} vs ${JSON.stringify(b.comments[i])}`); ok = false;
}
const nodes = a.tree.join('').length;
console.log(ok ? `AST-equivalent: ${a.tree.length} statements, ${a.comments.length} comments, ${nodes} dump chars` : 'NOT equivalent');
process.exit(ok ? 0 : 1);
