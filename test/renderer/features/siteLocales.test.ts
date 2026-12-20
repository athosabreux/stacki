// Goal: the title bar's language switcher (Webflow's locale switcher) knows the site's languages from its astro.config
// `i18n` block, tells which language a route is written in, and finds the same page in another language — the
// default language at the root unless `prefixDefaultLocale` is set, `{ path, codes }` languages by their folder.
// A site's `base`, its `trailingSlash`, a default language written by its path and a code with an underscore are
// held too: each was a case the first version got wrong.
// Method: bundle the pure module through the renderer's bundler and call it with Config option views shaped as the
// Config screen reads them, valid and invalid.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type * as CanvasLocalesModule from '../../../src/features/siteLocales/canvasLocales.ts';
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
const { siteLocalesOf, localeOfRoute, routeInLocale, routeLocalesOf, siteRouteOf, localeName } = loaded;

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
    base: '',
    trailingSlash: 'ignore',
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

test('a route reads a language by its folder or its code, and a site in one language has none', () => {
  const read = site([set('i18n.locales', ['en', { path: 'spanish', codes: ['es', 'es-CR'] }]), set('i18n.defaultLocale', 'en')]);
  assert.deepEqual(routeLocalesOf(read), { folders: ['en', 'spanish', 'es'] });
  assert.deepEqual(routeLocalesOf(undefined), { folders: [] });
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

test('a default language written as the path of a { path, codes } language is found, and named by its code', () => {
  const byPath = site([set('i18n.locales', [{ path: 'deutsch', codes: ['de', 'de-CH'] }, 'en']), set('i18n.defaultLocale', 'deutsch')]);
  assert.equal(byPath.defaultCode, 'de');
  assert.equal(localeOfRoute('/about', byPath).code, 'de');
  assert.equal(routeInLocale('/en/about', byPath, { code: 'de', folder: 'deutsch' }), '/about');
  // A code is taken too, since that is what a person reading the config would write.
  const byCode = site([set('i18n.locales', [{ path: 'deutsch', codes: ['de'] }, 'en']), set('i18n.defaultLocale', 'de')]);
  assert.equal(byCode.defaultCode, 'de');
  assert.equal(siteLocalesOf([set('i18n.locales', [{ path: 'deutsch', codes: ['de'] }, 'en']), set('i18n.defaultLocale', 'german')]), undefined);
});

test('the site’s base is left out before the language folder is read; the route swapped is the site’s own', () => {
  const based = site([set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'de'), set('base', '/docs/')]);
  assert.equal(based.base, '/docs');
  assert.equal(siteRouteOf('/docs/en/about', based), '/en/about');
  assert.equal(siteRouteOf('/docs', based), '/');
  assert.equal(siteRouteOf('/docs/', based), '/');
  assert.equal(siteRouteOf('/documents/en', based), '/documents/en', 'only whole segments are the base');
  assert.equal(localeOfRoute(siteRouteOf('/docs/en/about', based), based).code, 'en');
  assert.equal(routeInLocale(siteRouteOf('/docs/en/about', based), based, { code: 'de', folder: 'de' }), '/about');
  assert.equal(routeInLocale(siteRouteOf('/docs', based), based, { code: 'en', folder: 'en' }), '/en');
  for (const written of ['docs', '/docs', 'docs/']) {
    assert.equal(site([set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'de'), set('base', written)]).base, '/docs', written);
  }
  assert.equal(site([set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'de'), set('base', '/')]).base, '');
});

test('trailingSlash decides how an address ends, and a language’s root follows it', () => {
  const sited = (choice: string) => site([set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'de'), set('trailingSlash', choice)]);
  const en = { code: 'en', folder: 'en' };
  const de = { code: 'de', folder: 'de' };
  assert.equal(routeInLocale('/', sited('always'), en), '/en/');
  assert.equal(routeInLocale('/about', sited('always'), en), '/en/about/');
  assert.equal(routeInLocale('/en/about/', sited('never'), de), '/about');
  assert.equal(routeInLocale('/', sited('never'), en), '/en');
  assert.equal(routeInLocale('/en/', sited('always'), de), '/');
  assert.equal(routeInLocale('/about/', sited('ignore'), en), '/en/about/');
  assert.equal(routeInLocale('/about', sited('ignore'), en), '/en/about');
  assert.equal(sited('sometimes').trailingSlash, 'ignore', 'a value Astro does not know is its default');
  const based = site([set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'de'), set('base', '/docs'), set('trailingSlash', 'never')]);
  assert.equal(routeInLocale(siteRouteOf('/docs/en/about/', based), based, de), '/about');
});

test('a language is named in its own words whatever its code looks like, and nothing throws', () => {
  assert.equal(localeName('de'), 'Deutsch');
  assert.equal(localeName('en'), 'English');
  assert.equal(localeName('pt_BR'), localeName('pt-BR'));
  assert.notEqual(localeName('pt_BR'), 'pt_BR', 'an underscore is read as the tag it means');
  for (const code of ['', 'x', 'not a code', '123', 'zz_ZZ_zz_zz', '-']) {
    assert.doesNotThrow(() => localeName(code), code);
    assert.equal(typeof localeName(code), 'string');
  }
  const underscored = site([set('i18n.locales', ['en', 'pt_BR']), set('i18n.defaultLocale', 'en')]);
  assert.equal(localeOfRoute('/pt_BR/sobre', underscored).code, 'pt_BR');
});

const isStore = (value: unknown): value is typeof CanvasLocalesModule =>
  isRecord(value) && typeof value['setCanvasSite'] === 'function' && typeof value['setCanvasAddress'] === 'function';
const store: unknown = isLoader(loadRenderer) ? loadRenderer('src/features/siteLocales/canvasLocales.ts') : undefined;

test('the store says the canvas’s language from the site and the address alone, with no switcher on screen', () => {
  assert.ok(isStore(store), 'the store module exports what this test calls');
  const { setCanvasSite, setCanvasAddress, canvasLocales, canvasSite } = store;
  const heard: (string | undefined)[] = [];
  const stop = canvasLocales.subscribe(() => heard.push(canvasLocales.get()?.current));
  assert.equal(canvasLocales.get(), undefined, 'nothing is known before a project says its languages');
  setCanvasAddress('/docs/en/about');
  assert.equal(canvasLocales.get(), undefined, 'an address alone names no language');
  setCanvasSite(site([set('i18n.locales', ['de', { path: 'english', codes: ['en'] }]), set('i18n.defaultLocale', 'de'), set('base', '/docs')]));
  assert.equal(canvasLocales.get()?.current, 'de', '/docs/en is no language folder of this site');
  setCanvasAddress('/docs/english/about');
  assert.deepEqual(canvasLocales.get(), {
    all: [
      { code: 'de', names: ['de'] },
      { code: 'en', names: ['en', 'english'] },
    ],
    primary: 'de',
    current: 'en',
  });
  assert.equal(canvasSite.get()?.route, '/english/about', 'the route is the site’s own, without its base');
  // Another page of the same language tells no one; another language does.
  setCanvasAddress('/docs/english/contact');
  setCanvasAddress('/docs/kontakt');
  assert.deepEqual(heard, ['de', 'en', 'de']);
  setCanvasSite(undefined);
  assert.equal(canvasLocales.get(), undefined, 'a site in one language has no language to edit text for');
  setCanvasAddress(undefined);
  stop();
});
