// Goal: the Languages panel (src/features/siteLocales/LanguagesPanel.tsx) adds, removes and promotes a language by
// changing astro.config's `i18n` the way a person would: a new language written after the last one, a removed one
// taken out with its own line and comment, the default language replaced in place, and every other byte kept. A
// config whose languages are code is refused and left untouched. Method: the edits go through the same planner the
// Config screen uses (`plannedOptions`), over an ODA-like config with comments around and inside its `i18n` block,
// and each result is compared with the exact text expected. The engine's own list edit (`setAt`) is held for the
// layouts a list can be written in: one line, one item per line, a trailing comma or none, a comment beside an item.
import assert from 'node:assert/strict';
import test from 'node:test';
import { setAt } from '#dist/electron/project/astroConfig/configPaths.js';
import { plannedOptions } from '#dist/electron/project/configOptions/configOptionsPlan.js';

const ODA_LIKE = [
  '// @ts-check',
  'import { defineConfig } from "astro/config";',
  '',
  '// https://astro.build/config',
  'export default defineConfig({',
  '  site: "https://www.example.com",',
  '  /* Two languages: German at the root, English under /en. */',
  '  i18n: {',
  '    locales: ["de", "en"], // the order of the switcher',
  '    defaultLocale: "de",',
  '    routing: { prefixDefaultLocale: false },',
  '  },',
  '  // Pages stay static.',
  '  build: { format: "directory" },',
  '});',
  '',
].join('\n');

function planned(text: string, changes: Parameters<typeof plannedOptions>[1]): string {
  const result = plannedOptions(text, changes);
  assert.ok(result.ok, `the change is planned: ${JSON.stringify(result)}`);
  return result.ok ? result.value : '';
}

test('adding a language writes it after the last one and keeps every comment', () => {
  const after = planned(ODA_LIKE, [{ id: 'i18n.locales', value: ['de', 'en', 'fr'] }]);
  assert.equal(after, ODA_LIKE.replace('locales: ["de", "en"],', 'locales: ["de", "en", "fr"],'));
});

test('removing a language takes out only that language; its content files are not part of the config', () => {
  const three = ODA_LIKE.replace('["de", "en"]', '["de", "en", "fr"]');
  assert.equal(planned(three, [{ id: 'i18n.locales', value: ['de', 'fr'] }]), ODA_LIKE.replace('["de", "en"]', '["de", "fr"]'));
  assert.equal(planned(three, [{ id: 'i18n.locales', value: ['de', 'en'] }]), ODA_LIKE);
});

test('the primary language is replaced in place, and a primary outside the list is refused', () => {
  assert.equal(planned(ODA_LIKE, [{ id: 'i18n.defaultLocale', value: 'en' }]), ODA_LIKE.replace('defaultLocale: "de"', 'defaultLocale: "en"'));
  const refused = plannedOptions(ODA_LIKE, [{ id: 'i18n.defaultLocale', value: 'fr' }]);
  assert.deepEqual(refused, { ok: false, error: { code: 'invalid' } });
});

// A site without languages sets its first one in the Languages panel: both keys in one change, in a new `i18n` block.
test('the first language of a site without i18n writes its locales and primary language together', () => {
  const plain = ODA_LIKE.replace(/ {2}\/\* Two languages[\s\S]*?\n {2}\},\n/, '');
  assert.ok(!plain.includes('i18n'), 'the fixture has no i18n block');
  const after = planned(plain, [
    { id: 'i18n.locales', value: ['de'] },
    { id: 'i18n.defaultLocale', value: 'de' },
  ]);
  assert.ok(after.includes('  i18n: { defaultLocale: "de", locales: ["de"] },\n'), after);
  assert.ok(after.includes('// Pages stay static.') && after.includes('site: "https://www.example.com"'), 'the rest is kept');
  // Alone, the primary language is refused: the list does not hold it.
  assert.equal(plannedOptions(plain, [{ id: 'i18n.defaultLocale', value: 'de' }]).ok, false);
});

test('languages written as code are refused, and the text is not touched', () => {
  const coded = ODA_LIKE.replace('locales: ["de", "en"],', 'locales: LOCALES,').replace('// @ts-check', '// @ts-check\nconst LOCALES = ["de", "en"];');
  assert.deepEqual(plannedOptions(coded, [{ id: 'i18n.locales', value: ['de', 'en', 'fr'] }]), { ok: false, error: { code: 'set-in-code' } });
  const spread = ODA_LIKE.replace('["de", "en"]', '[...base, "en"]').replace('// @ts-check', '// @ts-check\nconst base = ["de"];');
  assert.equal(plannedOptions(spread, [{ id: 'i18n.locales', value: ['de', 'en', 'fr'] }]).ok, false);
});

const LINES = [
  'export default {',
  '  i18n: {',
  '    locales: [',
  "      'de', // German, the primary",
  "      'en',",
  '    ],',
  "    defaultLocale: 'de',",
  '  },',
  '};',
  '',
].join('\n');

function written(text: string, value: readonly string[]): string {
  const result = setAt(text, ['i18n', 'locales'], value);
  assert.equal(result.kind, 'written', `the list is written:\n${text}`);
  return result.kind === 'written' ? result.text : '';
}

test('a list of one item per line gets a line per new item, in its own quotes and with its trailing comma', () => {
  assert.equal(written(LINES, ['de', 'en', 'fr']), LINES.replace("      'en',\n", "      'en',\n      'fr',\n"));
  const noTrailing = LINES.replace("      'en',\n", "      'en' // English\n");
  assert.equal(written(noTrailing, ['de', 'en', 'fr']), noTrailing.replace("      'en' // English\n", "      'en', // English\n      'fr'\n"));
});

test('a removed item takes its own line and comment, and never a neighbour’s', () => {
  assert.equal(written(LINES, ['en']), LINES.replace("      'de', // German, the primary\n", ''));
  assert.equal(written(LINES, ['de']), LINES.replace("      'en',\n", ''));
  const noTrailing = LINES.replace("      'en',\n", "      'en'\n");
  assert.equal(written(noTrailing, ['de']), noTrailing.replace("      'de', // German, the primary\n      'en'\n", "      'de' // German, the primary\n"));
});

test('a list on one line gains and loses items on that line, a trailing comma kept', () => {
  const inline = "export default { i18n: { locales: ['de', 'en',], defaultLocale: 'de' } };\n";
  assert.equal(written(inline, ['de', 'en', 'fr']), inline.replace("'en',]", "'en', 'fr',]"));
  assert.equal(written(inline, ['en']), inline.replace("['de', 'en',]", "['en',]"));
  assert.equal(written(inline, ['de']), inline.replace("['de', 'en',]", "['de',]"));
});

test('a block comment running on from the last item is never entered: the list is then replaced whole', () => {
  const open = LINES.replace("      'en',\n", "      'en' /* English,\n         the second */\n");
  const after = written(open, ['de', 'en', 'fr']);
  assert.ok(after.includes("locales: ['de', 'en', 'fr'],"), after);
});

test('any other change to the list replaces it whole, as before', () => {
  assert.equal(written(LINES, ['en', 'de']), LINES.replace(/locales: \[[\s\S]*?\],/, "locales: ['en', 'de'],"));
});
