// Goal: the title bar's language switcher (Webflow's locale switcher) knows the site's languages from its astro.config
// `i18n` block, tells which language a route is written in, and finds the same page in another language — the
// default language at the root unless `prefixDefaultLocale` is set, `{ path, codes }` languages by their folder.
// Method: bundle the pure module through the renderer's bundler and call it with Config option views shaped as the
// Config screen reads them, valid and invalid.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type * as SiteLocalesModule from '../../../src/features/siteLocales/siteLocales.ts';
import type { OptionView } from '../../../shared/properties/configOptions/configOptionsContract.ts';
import type { ConfigLiteral } from '../../../shared/properties/configOptions/optionTypes.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isModule = (value: unknown): value is typeof SiteLocalesModule =>
  isRecord(value) && typeof value['siteLocalesOf'] === 'function' && typeof value['routeInLocale'] === 'function';

assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
const loaded = loadRenderer('src/features/siteLocales/siteLocales.ts');
assert.ok(isModule(loaded), 'the module exports what this test calls');
const { siteLocalesOf, localeOfRoute, routeInLocale } = loaded;

const set = (id: string, value: ConfigLiteral): OptionView => ({ id, state: 'value', value, code: JSON.stringify(value) });

function site(options: readonly OptionView[]): SiteLocalesModule.SiteLocales {
  const read = siteLocalesOf(options);
  assert.ok(read !== undefined, 'the options name a multilingual site');
  return read;
}

const plain = site([set('i18n.locales', ['de', 'en', 'fr']), set('i18n.defaultLocale', 'de')]);

test('a site in several languages is read in the order its config lists them', () => {
  assert.deepEqual(plain, {
    locales: [
      { code: 'de', folder: 'de' },
      { code: 'en', folder: 'en' },
      { code: 'fr', folder: 'fr' },
    ],
    defaultCode: 'de',
    prefixDefault: false,
  });
});

test('one language, no default, a default that is not listed or locales written as code read as no switcher', () => {
  assert.equal(siteLocalesOf([]), undefined);
  assert.equal(siteLocalesOf([set('i18n.locales', ['de']), set('i18n.defaultLocale', 'de')]), undefined);
  assert.equal(siteLocalesOf([set('i18n.locales', ['de', 'en'])]), undefined);
  assert.equal(siteLocalesOf([set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'it')]), undefined);
  assert.equal(siteLocalesOf([{ id: 'i18n.locales', state: 'code', code: 'LOCALES' }, set('i18n.defaultLocale', 'de')]), undefined);
});

test('a language written as { path, codes } is named by its first code and found by its folder', () => {
  const read = site([set('i18n.locales', ['en', { path: 'spanish', codes: ['es', 'es-CR'] }]), set('i18n.defaultLocale', 'en')]);
  assert.deepEqual(read.locales[1], { code: 'es', folder: 'spanish' });
  assert.equal(localeOfRoute('/spanish/about', read).code, 'es');
});

test('a folder that is not one path segment is never a language', () => {
  assert.equal(siteLocalesOf([set('i18n.locales', ['de', '../x']), set('i18n.defaultLocale', 'de')]), undefined);
});

test('a route without a language folder is the default language', () => {
  assert.equal(localeOfRoute('/', plain).code, 'de');
  assert.equal(localeOfRoute('/about', plain).code, 'de');
  assert.equal(localeOfRoute('/en/about', plain).code, 'en');
  assert.equal(localeOfRoute('/english/about', plain).code, 'de', 'only a whole segment names a language');
});

test('the same page in another language swaps the folder and keeps the rest', () => {
  const en = { code: 'en', folder: 'en' };
  const de = { code: 'de', folder: 'de' };
  assert.equal(routeInLocale('/about', plain, en), '/en/about');
  assert.equal(routeInLocale('/', plain, en), '/en');
  assert.equal(routeInLocale('/en/apartment/suite/', plain, de), '/apartment/suite/');
  assert.equal(routeInLocale('/en', plain, de), '/');
  assert.equal(routeInLocale('/en/about', plain, { code: 'fr', folder: 'fr' }), '/fr/about');
});

test('with prefixDefaultLocale the default language has its folder too', () => {
  const prefixed = site([set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'de'), set('i18n.routing', { prefixDefaultLocale: true })]);
  assert.equal(prefixed.prefixDefault, true);
  assert.equal(routeInLocale('/en/about', prefixed, { code: 'de', folder: 'de' }), '/de/about');
  const byCode = site([
    set('i18n.locales', ['de', 'en']),
    set('i18n.defaultLocale', 'de'),
    { id: 'i18n.routing', state: 'code', code: '{ prefixDefaultLocale: true, redirectToDefaultLocale: false }' },
  ]);
  assert.equal(byCode.prefixDefault, true);
});
