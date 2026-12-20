// Goal: the Languages panel's translation status counts each language other than the primary one as Stacki's own
// translation reading sees it: a text with words of its own is translated; one with no entry, or an entry left empty,
// inherits the primary language's words; a text the primary language has no words for is not counted. A language
// newly added to the config (here `fr`, with no entry anywhere) inherits every text instead of showing nothing or
// failing. The inheriting texts are grouped by dictionary file or CMS document, and each keeps the place it is
// edited at. Method: bundle the pure modules through the renderer's bundler and run the inventory
// (src/editor/translationInventory.ts) over a small project held in memory, key first and one file per language, then
// count it (src/features/siteLocales/translationStatus.ts); CMS documents are given as the CMS panel reads them.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import type * as InventoryModule from '../../../src/editor/translationInventory.ts';
import type * as StatusModule from '../../../src/features/siteLocales/translationStatus.ts';
import type { RemoteDocument } from '../../../shared/properties/cmsRemote.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isInventory = (value: unknown): value is typeof InventoryModule => isRecord(value) && typeof value['translationInventory'] === 'function';
const isStatus = (value: unknown): value is typeof StatusModule => isRecord(value) && typeof value['languageStatus'] === 'function';

function load<T>(file: string, check: (value: unknown) => value is T): T {
  assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
  const loaded = loadRenderer(file);
  assert.ok(check(loaded), `${file} exports what this test calls`);
  return loaded;
}

const { translationInventory, translationCallCandidates } = load('src/editor/translationInventory.ts', isInventory);
const { dictionaryItems, cmsItems, languageStatus, lineAt } = load('src/features/siteLocales/translationStatus.ts', isStatus);

type Files = Readonly<Record<string, string>>;
const EXTENSIONS = ['', '.ts', '.js', '.json', '/index.ts'];
const LOCALES = [
  { code: 'de', names: ['de'] },
  { code: 'en', names: ['en'] },
  { code: 'fr', names: ['fr'] },
];

function inventory(files: Files, astro: readonly string[]) {
  return translationInventory({
    files: astro,
    readFile: (file) => Promise.resolve(files[file]),
    readModule: (fromFile, spec) => {
      const base = spec.startsWith('.') ? path.posix.join(path.posix.dirname(fromFile), spec) : undefined;
      const file = base === undefined ? undefined : EXTENSIONS.map((extension) => base + extension).find((candidate) => files[candidate] !== undefined);
      const text = file === undefined ? undefined : files[file];
      return Promise.resolve(file === undefined || text === undefined ? undefined : { file, text });
    },
    locales: { all: LOCALES, primary: 'de' },
    settings: undefined,
  });
}

const UI = [
  'export const ui = {',
  '  "nav.home": { de: "Start", en: "Home" },',
  '  "nav.about": { de: "Über uns" },',
  '  "nav.empty": { de: "Leer", en: "" },',
  '  "nav.none": { de: "" },',
  '} as const;',
  '',
  'export function useTranslations(locale: string) {',
  '  return (key: keyof typeof ui) => ui[key][locale] || ui[key].de;',
  '}',
  '',
].join('\n');

const PAGE = [
  '---',
  "import { useTranslations } from '../i18n/ui';",
  'const t = useTranslations(Astro.currentLocale);',
  "const title = t('nav.home');",
  '---',
  '<h1>{title}</h1>',
  '<a>{t("nav.about")}</a> <p>{t("nav.empty")}</p> <p>{t("nav.none")}</p> <p>{t("nav.home")}</p>',
  '<p>{other("nav.home")}</p> <p>{t(`nav.${dynamic}`)}</p>',
  '',
].join('\n');

const NAV = [
  '---',
  "import { useTranslations } from '../i18n/ui';",
  'const t = useTranslations(Astro.currentLocale);',
  '---',
  '<nav>{t("nav.about")}</nav>',
  '',
].join('\n');

const project: Files = { 'src/i18n/ui.ts': UI, 'src/pages/index.astro': PAGE, 'src/components/Nav.astro': NAV };

test('calls are found as written, each once; the resolver decides which are translations', () => {
  assert.deepEqual(translationCallCandidates('{t("a")} {t("a")} {t(\'b\', locale)} {x.t("c")} {t(`d`)} {t(`e${f}`)} {g(getLocale(Astro.url))}'), [
    't("a")',
    "t('b', locale)",
    't(`d`)',
  ]);
  assert.deepEqual(translationCallCandidates('{t("a", getLocale(Astro.url))}'), ['t("a", getLocale(Astro.url))']);
});

test('each language is counted as translated, empty or missing, and a text without primary words is left out', async () => {
  const entries = await inventory(project, ['src/pages/index.astro', 'src/components/Nav.astro']);
  assert.deepEqual(
    entries.map((entry) => [
      entry.key,
      entry.dictionary,
      entry.words,
      entry.usedIn,
      Object.fromEntries([...entry.languages].map(([code, value]) => [code, value.state])),
    ]),
    [
      ['nav.home', 'src/i18n/ui.ts', 'Start', ['src/pages/index.astro'], { en: 'translated', fr: 'missing' }],
      ['nav.about', 'src/i18n/ui.ts', 'Über uns', ['src/pages/index.astro', 'src/components/Nav.astro'], { en: 'missing', fr: 'missing' }],
      ['nav.empty', 'src/i18n/ui.ts', 'Leer', ['src/pages/index.astro'], { en: 'empty', fr: 'missing' }],
    ],
  );
  // A place to edit is kept for each language: the entry itself, or where it would be added.
  const about = entries.find((entry) => entry.key === 'nav.about');
  const place = about?.languages.get('en')?.place;
  assert.ok(place !== undefined);
  assert.equal(place.file, 'src/i18n/ui.ts');
  assert.equal(lineAt(UI, place.offset), 3);
});

test('the counts per language: a language just added inherits everything and shows no empty text', async () => {
  const items = dictionaryItems(await inventory(project, ['src/pages/index.astro', 'src/components/Nav.astro']));
  const english = languageStatus(items, 'en');
  assert.deepEqual([english.translated, english.inherits, english.total], [1, 2, 3]);
  assert.deepEqual(
    english.missing.map((group) => [group.source, group.items.map((item) => item.label)]),
    [[{ kind: 'dictionary', file: 'src/i18n/ui.ts' }, ['nav.about', 'nav.empty']]],
  );
  const french = languageStatus(items, 'fr');
  assert.deepEqual([french.translated, french.inherits, french.total], [0, 3, 3]);
  const target = french.missing[0]?.items[0]?.languages.get('fr')?.target;
  assert.equal(target?.kind, 'code');
});

test('one file per language: a language with no file of its own inherits every key', async () => {
  const files: Files = {
    'src/i18n/index.ts': [
      "import de from './de.json';",
      "import en from './en.json';",
      'const messages = { de, en };',
      'export const t = (key: string) => messages[currentLocale()][key] ?? messages.de[key];',
      '',
    ].join('\n'),
    'src/i18n/de.json': '{\n  "nav": { "home": "Start", "about": "Über uns" }\n}\n',
    'src/i18n/en.json': '{\n  "nav": { "home": "Home" }\n}\n',
    'src/pages/index.astro': ['---', "import { t } from '../i18n';", '---', '<p>{t("nav.home")}</p><p>{t("nav.about")}</p>', ''].join('\n'),
  };
  const items = dictionaryItems(await inventory(files, ['src/pages/index.astro']));
  assert.deepEqual(
    ['en', 'fr'].map((code) => {
      const status = languageStatus(items, code);
      return [code, status.translated, status.inherits, status.total];
    }),
    [
      ['en', 1, 1, 2],
      ['fr', 0, 2, 2],
    ],
  );
});

const LOCALIZED = {
  kind: 'localized',
  storage: { shape: 'array', valueType: 'internationalizedArrayStringValue', languageIn: 'field' },
  languages: [
    { id: 'de', title: 'Deutsch' },
    { id: 'en', title: 'English' },
  ],
  of: { kind: 'string', options: [] },
} as const;

function entry(language: string, value: string) {
  return { _key: language, _type: 'internationalizedArrayStringValue', language, value };
}

test('CMS fields: a translated field per document, counted with the dictionaries and grouped by document', async () => {
  const field = { description: '', required: false, rules: [] };
  const document = {
    id: 'apartment-1',
    fields: [
      { ...field, name: 'title', title: 'Title', type: LOCALIZED, value: [entry('de', 'Suite am See'), entry('en', 'Lake suite')] },
      { ...field, name: 'teaser', title: 'Teaser', type: LOCALIZED, value: [entry('de', 'Ruhig gelegen'), entry('en', '  ')] },
      { ...field, name: 'note', title: 'Note', type: LOCALIZED, value: [entry('en', 'Only English')] },
      { ...field, name: 'slug', title: 'Slug', type: { kind: 'string', options: [] }, value: 'suite' },
    ],
  } satisfies Pick<RemoteDocument, 'id' | 'fields'>;
  const items = cmsItems(document, { connection: 'sanity-1', collection: 'apartment', title: 'Suite am See' }, { primary: 'de', others: ['en', 'fr'] });
  assert.deepEqual(
    items.map((item) => [item.label, item.words, Object.fromEntries([...item.languages].map(([code, value]) => [code, value.state]))]),
    [
      ['Title', 'Suite am See', { en: 'translated', fr: 'missing' }],
      ['Teaser', 'Ruhig gelegen', { en: 'empty', fr: 'missing' }],
    ],
  );
  const all = [...dictionaryItems(await inventory(project, ['src/pages/index.astro'])), ...items];
  const english = languageStatus(all, 'en');
  assert.deepEqual([english.translated, english.inherits, english.total], [2, 3, 5]);
  assert.deepEqual(
    english.missing.map((group) => (group.source.kind === 'cms' ? group.source.title : group.source.file)),
    ['src/i18n/ui.ts', 'Suite am See'],
  );
  const target = english.missing[1]?.items[0]?.languages.get('en')?.target;
  assert.deepEqual(target, { kind: 'cms', connection: 'sanity-1', collection: 'apartment', document: 'apartment-1', title: 'Suite am See', language: 'en' });
});
