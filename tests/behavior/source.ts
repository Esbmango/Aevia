// Source-inspection helpers for assertions about the Home screen.
// The Home screen is app/page.tsx plus the presentational modules split out of it under components/app.
// Matching is token-level: whitespace and formatter-added trailing commas are ignored, nothing else is.
import {readFileSync, readdirSync, existsSync, statSync} from 'node:fs';
import path from 'node:path';

const HOME_ENTRY = 'app/page.tsx';
const HOME_MODULES = 'components/app';

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().flatMap(name => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? filesUnder(file) : /\.tsx?$/.test(name) ? [file] : [];
  });
}

/** Full source of the Home screen: the page entry followed by every module under components/app. */
export function homeSource(): string {
  return [HOME_ENTRY, ...filesUnder(HOME_MODULES)].map(file => readFileSync(file, 'utf8')).join('\n');
}

/** Removes layout-only trivia: all whitespace, and a comma directly before a closing bracket. */
export function compactSource(source: string): string {
  return source.replace(/,(\s*[)\]}>])/g, '$1').replace(/\s+/g, '');
}

/** True when `code` occurs in `source` as the same token sequence, however the formatter laid it out. */
export function hasCode(source: string, code: string): boolean {
  return compactSource(source).includes(compactSource(code));
}
