import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveLocale, matchLanguage, translate, interpolate, DEFAULT_LOCALE, type MessageKey} from '../../lib/i18n';
import {en} from '../../lib/i18n/en';

test('I18N language priority: saved preference, then system language, then Chinese', () => {
  assert.equal(resolveLocale('en', ['zh-CN']), 'en', 'a saved choice wins over the system language');
  assert.equal(resolveLocale('zh-CN', ['en-US']), 'zh-CN');
  assert.equal(resolveLocale(null, ['en-GB', 'zh-CN']), 'en', 'first supported system language');
  assert.equal(resolveLocale(null, ['zh-TW']), 'zh-CN', 'any Chinese variant uses the Chinese UI');
  assert.equal(resolveLocale(null, []), DEFAULT_LOCALE);
  assert.equal(DEFAULT_LOCALE, 'zh-CN');
});

test('I18N unsupported or corrupted values fall through instead of failing', () => {
  assert.equal(resolveLocale('fr', ['fr-FR', 'de-DE', 'en-AU']), 'en', 'unsupported saved value is ignored');
  assert.equal(resolveLocale('', ['ja-JP', 'ko']), 'zh-CN', 'no supported language falls back to Chinese');
  assert.equal(resolveLocale('{"x":1}', ['']), 'zh-CN');
  assert.equal(matchLanguage('EN'), 'en');
  assert.equal(matchLanguage('english'), null, 'only BCP 47 language tags match');
  assert.equal(matchLanguage('zh-Hant-HK'), 'zh-CN');
});

test('I18N English catalog keeps every placeholder and leaves no Chinese text', () => {
  const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
  const keys = Object.keys(en) as MessageKey[];
  assert.ok(keys.length > 800, 'catalog covers the UI');
  for (const key of keys) {
    assert.equal(typeof en[key], 'string', key);
    assert.equal(placeholders(en[key]), placeholders(key), 'placeholders differ for ' + key);
    assert.ok(!/[㐀-鿿]/.test(en[key]), 'Chinese left in English value for ' + key);
    // Only measure-word fragments may translate to nothing (English counts need no classifier).
    if (en[key] === '') assert.match(key, /^\s*[项步]\s*$/, 'empty translation for ' + key);
  }
});

test('I18N translation and interpolation', () => {
  assert.equal(translate('zh-CN', '{0} 第 {1} 组', ['深蹲', 2]), '深蹲 第 2 组', 'Chinese renders the source text');
  assert.equal(translate('en', '{0} 第 {1} 组', ['Squat', 2]), 'Squat set 2');
  assert.equal(translate('en', '已保存'), 'Saved');
  assert.equal(interpolate('{a} / {b} / {c}', {a: 1, b: 'x'}), '1 / x / {c}', 'missing params stay visible');
  assert.equal(translate('zh-CN', '项目#section'), '项目', 'context suffix is never shown in Chinese');
  assert.equal(translate('en', '项目#section'), 'Projects');
  assert.equal(translate('en', '项目'), 'Project');
});

test('I18N language preference is device-only: no network and no account data in the module', () => {
  const source = readFileSync('lib/i18n/index.ts', 'utf8') + readFileSync('components/i18n.tsx', 'utf8');
  assert.ok(!/\bfetch\s*\(|sendBeacon|XMLHttpRequest|session\.write|\/api\//.test(source));
  assert.ok(source.includes("LOCALE_STORAGE_KEY = 'aetiva-locale'"));
});
