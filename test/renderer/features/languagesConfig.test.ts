// Goal: the Languages panel's table and changes (src/features/siteLocales/languagesConfig.ts) read astro.config's
// `i18n` as the Config screen describes it: each language's own name, its code, the folder its pages sit in (`/` for a
// primary language at the root unless `prefixDefaultLocale` is set) and the primary mark; they offer changes only for
// a config of plain codes, and say why for any other (code, `{ path, codes }` entries, a blocked config). A typed code
// is checked as the Config screen checks one, and the add picker finds languages by code or by either name.
// Method: bundle the pure module through the renderer's bundler and call it with option views shaped as the Config
// screen sends them, valid and invalid.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import type * as LanguagesConfigModule from '../../../src/features/siteLocales/languagesConfig.ts';
import type { OptionView } from '../../../shared/properties/configOptions/configOptionsContract.ts';
import type { ConfigLiteral } from '../../../shared/properties/configOptions/optionTypes.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isModule = (value: unknown): value is typeof LanguagesConfigModule =>
  isRecord(value) && typeof value['languagesTableOf'] === 'function' && typeof value['languageChoices'] === 'function';

assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
const loaded = loadRenderer('src/features/siteLocales/languagesConfig.ts');
assert.ok(isModule(loaded), 'the module exports what this test calls');
const { languagesTableOf, withLanguageAdded, withLanguageRemoved, withPrimary, languageCodeOf, languageChoices, sameCode, languageInUse } = loaded;

const set = (id: string, value: ConfigLiteral): OptionView => ({ id, state: 'value', value, code: JSON.stringify(value) });
const code = (id: string, written: string): OptionView => ({ id, state: 'code', code: written });

type Table = LanguagesConfigModule.LanguagesTable;

function editable(table: Table): Extract<Table, { kind: 'editable' }> {
  assert.equal(table.kind, 'editable', JSON.stringify(table));
  assert.ok(table.kind === 'editable');
  return table;
}

const ODA = [set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'de'), set('i18n.routing', { prefixDefaultLocale: false })];

test('an ODA-like config lists each language with its name, code, folder and the primary mark', () => {
  const table = editable(languagesTableOf({ options: ODA, block: undefined }));
  assert.deepEqual(table.rows, [
    { code: 'de', name: 'Deutsch', folder: '/', primary: true },
    { code: 'en', name: 'English', folder: '/en/', primary: false },
  ]);
  assert.deepEqual([table.codes, table.primary], [['de', 'en'], 'de']);
});

test('with prefixDefaultLocale the primary language has a folder too', () => {
  const prefixed = [set('i18n.locales', ['en', 'fr']), set('i18n.defaultLocale', 'en'), set('i18n.routing', { prefixDefaultLocale: true })];
  assert.deepEqual(
    editable(languagesTableOf({ options: prefixed, block: undefined })).rows.map((row) => row.folder),
    ['/en/', '/fr/'],
  );
});

test('the three changes are Config changes of the two i18n options, and nothing else', () => {
  const table = editable(languagesTableOf({ options: ODA, block: undefined }));
  assert.deepEqual(withLanguageAdded(table, 'fr'), [{ id: 'i18n.locales', value: ['de', 'en', 'fr'] }]);
  assert.deepEqual(withLanguageRemoved(table, 'en'), [{ id: 'i18n.locales', value: ['de'] }]);
  assert.deepEqual(withPrimary(table, 'en'), [{ id: 'i18n.defaultLocale', value: 'en' }]);
  assert.throws(() => withLanguageRemoved(table, 'de'), /The primary language is not removed/);
  assert.throws(() => withLanguageAdded(table, 'EN'), /not one of the site’s/);
  assert.throws(() => withPrimary(table, 'fr'), /one of the site’s/);
});

test('a config the panel cannot change safely is shown, locked, with the reason', () => {
  assert.deepEqual(languagesTableOf({ options: [], block: undefined }), { kind: 'none' });
  const coded = languagesTableOf({ options: [code('i18n.locales', 'locales: LOCALES'), set('i18n.defaultLocale', 'de')], block: undefined });
  assert.deepEqual(coded, { kind: 'locked', reason: 'code', rows: [] });
  const paths = languagesTableOf({
    options: [set('i18n.locales', ['en', { path: 'spanish', codes: ['es', 'es-CR'] }]), set('i18n.defaultLocale', 'en')],
    block: undefined,
  });
  assert.equal(paths.kind, 'locked');
  assert.ok(paths.kind === 'locked');
  assert.equal(paths.reason, 'paths');
  assert.deepEqual(
    paths.rows.map((row) => [row.code, row.folder, row.primary]),
    [
      ['en', '/', true],
      ['es', '/spanish/', false],
    ],
  );
  assert.equal(languagesTableOf({ options: ODA, block: 'config-code' }).kind, 'locked');
  // A primary that is not one of the languages: Astro refuses the config, so the panel changes nothing.
  const stray = languagesTableOf({ options: [set('i18n.locales', ['de', 'en']), set('i18n.defaultLocale', 'fr')], block: undefined });
  assert.deepEqual([stray.kind, stray.kind === 'locked' ? stray.reason : undefined], ['locked', 'code']);
});

test('a typed code is trimmed and checked; a listed one is refused whatever its case or separator', () => {
  assert.deepEqual(languageCodeOf(' fr ', ['de', 'en']), { ok: true, value: 'fr' });
  assert.deepEqual(languageCodeOf('pt-BR', ['de']), { ok: true, value: 'pt-BR' });
  assert.deepEqual(languageCodeOf('', ['de']), { ok: false, error: 'empty' });
  for (const bad of ['français', 'f', 'en/us', 'en us', '../en']) {
    assert.deepEqual(languageCodeOf(bad, ['de']), { ok: false, error: 'invalid' }, bad);
  }
  assert.deepEqual(languageCodeOf('EN', ['de', 'en']), { ok: false, error: 'taken' });
  assert.equal(sameCode('pt_BR', 'pt-br'), true);
});

test('the picker finds a language by code or by either name, leaves out listed ones, and offers a typed code', () => {
  const french = languageChoices('franz', ['de', 'en'], 'de');
  assert.deepEqual(
    french.map((choice) => [choice.code, choice.name, choice.nameShown]),
    [
      ['fr', 'Français', 'Französisch'],
      ['fr-CA', 'Français canadien', 'Französisch (Kanada)'],
    ],
  );
  assert.ok(!languageChoices('', ['de', 'en'], 'en').some((choice) => choice.code === 'en'), 'a listed language is not offered');
  const typed = languageChoices('rm', ['de'], 'de');
  assert.deepEqual(typed[0], { code: 'rm', name: 'Rumantsch', nameShown: 'Rätoromanisch', typed: true });
});

test('a language named by i18n.fallback or i18n.domains is not removed or promoted, so astro.config stays valid', () => {
  const options = [...ODA, set('i18n.fallback', { fr: 'en' }), set('i18n.domains', { it: 'https://example.it' })];
  assert.equal(languageInUse(options, 'fr', 'remove'), true, 'a fallback from it');
  assert.equal(languageInUse(options, 'EN', 'remove'), true, 'a fallback to it, whatever its case');
  assert.equal(languageInUse(options, 'it', 'remove'), true, 'a domain for it');
  assert.equal(languageInUse(options, 'fr', 'primary'), true, 'the default language cannot fall back');
  assert.equal(languageInUse(options, 'en', 'primary'), false);
  assert.equal(languageInUse(ODA, 'en', 'remove'), false);
  assert.equal(languageInUse([...ODA, code('i18n.fallback', 'fallback: FALLBACK')], 'en', 'remove'), false, 'code is Astro’s to judge');
});
