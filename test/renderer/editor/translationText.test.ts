// Goal: a translation call on a multilingual page (`t("nav.home")`) is read as the words of the language the canvas
// shows and written back to that language's entry, for the three ways a site keeps its dictionary: keyed by key
// (`{ "nav.home": { de, en } }`), keyed by language (`{ en: { … }, de: { … } }`) and one file per language (JSON, YAML).
// A language without its own entry inherits the primary's words, typing creates its entry, Reset removes it.
// Method: bundle the pure modules through the renderer's bundler and run them over small projects held in memory
// (a map of file to text, relative imports resolved by hand). Every write is compared with the exact file text
// expected, byte for byte, and every refusal (a dynamic key, an unbound function, a spread, a file that changed, an
// entry that is not one plain string) is pinned beside the shape it belongs to.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import type * as TranslationTextModule from '../../../src/editor/translationText.ts';
import type * as TranslationSettingsModule from '../../../src/editor/translationSettings.ts';
import type * as TranslationSourceModule from '../../../src/editor/translationSource.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is typeof TranslationTextModule =>
  isRecord(value) && typeof value['createTranslationResolver'] === 'function' && typeof value['writeTranslationText'] === 'function';
const isSource = (value: unknown): value is typeof TranslationSourceModule => isRecord(value) && typeof value['translationPageUnit'] === 'function';
const isSettings = (value: unknown): value is typeof TranslationSettingsModule => isRecord(value) && typeof value['parseTranslationSettings'] === 'function';

function load<T>(file: string, check: (value: unknown) => value is T): T {
  assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
  const loaded = loadRenderer(file);
  assert.ok(check(loaded), `${file} exports what this test calls`);
  return loaded;
}

const { createTranslationResolver, parseTranslationCall, translationCallsIn, requestNames, writeTranslationText, removeTranslationText, shownWords } = load(
  'src/editor/translationText.ts',
  isText,
);
const { translationPageUnit } = load('src/editor/translationSource.ts', isSource);
const { parseTranslationSettings, readTranslationSettings } = load('src/editor/translationSettings.ts', isSettings);

type Files = Readonly<Record<string, string>>;
type Text = TranslationTextModule.TranslationText;

const LOCALES: readonly TranslationTextModule.TranslationLocale[] = [
  { code: 'de', names: ['de'] },
  { code: 'en', names: ['en'] },
  { code: 'fr', names: ['fr'] },
];

const EXTENSIONS = ['', '.ts', '.js', '.json', '/index.ts'];

// A project in memory: relative imports resolve against the importing file, `@/` against `src/`.
function resolver(files: Files, current: string, options: { readonly page?: string; readonly settings?: TranslationSettingsModule.TranslationSettings } = {}) {
  const pageFile = options.page ?? 'src/pages/index.astro';
  const pageText = files[pageFile];
  assert.ok(pageText !== undefined, 'the project has the page');
  return createTranslationResolver({
    page: { file: pageFile, text: pageText },
    readModule: (fromFile, spec) => {
      const base = spec.startsWith('@/') ? `src/${spec.slice(2)}` : spec.startsWith('.') ? path.posix.join(path.posix.dirname(fromFile), spec) : undefined;
      const file = base === undefined ? undefined : EXTENSIONS.map((extension) => base + extension).find((candidate) => files[candidate] !== undefined);
      const text = file === undefined ? undefined : files[file];
      return Promise.resolve(file === undefined || text === undefined ? undefined : { file, text });
    },
    readFile: (file) => Promise.resolve(files[file]),
    locales: { all: LOCALES, primary: 'de', current },
    settings: options.settings,
  });
}

async function resolved(files: Files, current: string, expression: string, options?: Parameters<typeof resolver>[2]): Promise<Text> {
  const text = await resolver(files, current, options).resolve(expression);
  assert.ok(text !== undefined, `${expression} is a translation text`);
  return text;
}

function written(files: Files, text: Text, value: string): string {
  assert.ok(text.write !== undefined, 'the text can be written');
  const before = files[text.file];
  assert.ok(before !== undefined, 'the file to write exists');
  const after = writeTranslationText(before, text.write, value);
  assert.ok(after !== undefined, 'the write is made');
  return after;
}

function removed(files: Files, text: Text): string {
  assert.ok(text.reset !== undefined, 'the text can be reset');
  const before = files[text.file];
  assert.ok(before !== undefined, 'the file to write exists');
  const after = removeTranslationText(before, text.reset);
  assert.ok(after !== undefined, 'the removal is made');
  return after;
}

const FACTORY_PAGE = [
  '---',
  "import { uebersetzer } from '../i18n/ui';",
  'const txt = uebersetzer(Astro.currentLocale);',
  '---',
  '<h1>{txt("nav.home")}</h1>',
  '',
].join('\n');

const KEY_FIRST = [
  'export const ui = {',
  '  "nav.home": { de: "Start", en: "Home" },',
  '  "nav.about": { de: "Über uns" },',
  '  "nav.rooms": {',
  '    de: "Zimmer",',
  '  },',
  "  'nav.single': { de: 'Einzel', en: '' },",
  '  count: { de: 3 },',
  '} as const;',
  '',
  'export function uebersetzer(locale: string) {',
  '  return (key: keyof typeof ui) => ui[key][locale] ?? ui[key].de;',
  '}',
  '',
].join('\n');

const keyFirst: Files = { 'src/pages/index.astro': FACTORY_PAGE, 'src/i18n/ui.ts': KEY_FIRST };

test('a translation call is a plain name called with a string literal, alone or followed by a name for the language', () => {
  assert.deepEqual(parseTranslationCall('t("nav.home")'), { callee: 't', key: 'nav.home', language: undefined });
  assert.deepEqual(parseTranslationCall(" txt('a.b') "), { callee: 'txt', key: 'a.b', language: undefined });
  // A template without a hole is a string like any other.
  assert.deepEqual(parseTranslationCall('translate(`x`)'), { callee: 'translate', key: 'x', language: undefined });
  assert.deepEqual(parseTranslationCall('t("features.karte1", locale)'), { callee: 't', key: 'features.karte1', language: 'locale' });
  assert.deepEqual(parseTranslationCall('t("a", Astro.currentLocale)'), { callee: 't', key: 'a', language: 'Astro.currentLocale' });
  assert.deepEqual(parseTranslationCall('t("a", (lang as Locale))'), { callee: 't', key: 'a', language: 'lang' });
  for (const code of [
    't(key)',
    't("a", 1)',
    // A language written out fixes one language: not the text of the language the canvas shows.
    't("a", "en")',
    't("a", getLocale())',
    't("a", locale, extra)',
    't(locale, "a")',
    // Joined strings are code: no one entry holds their words.
    't("a") + " " + t("b")',
    '`${t("a")} ${t("b")}`',
    't("a" + b)',
    't(`a${b}`)',
    'i18n.t("a")',
    't("a").toUpperCase()',
    't()',
    't("")',
    'card.title',
    '"text"',
    't("a"); u("b")',
  ]) {
    assert.equal(parseTranslationCall(code), undefined, code);
  }
});

test('key first: the canvas language reads its own entry and writes only that string', async () => {
  const primary = await resolved(keyFirst, 'de', 'txt("nav.home")');
  assert.deepEqual([primary.value, primary.state, primary.file, primary.reset], ['Start', 'primary', 'src/i18n/ui.ts', undefined]);
  assert.equal(written(keyFirst, primary, 'Startseite'), KEY_FIRST.replace('de: "Start"', 'de: "Startseite"'));

  const english = await resolved(keyFirst, 'en', 'txt("nav.home")');
  assert.deepEqual([english.value, english.state, english.locale, english.primary], ['Home', 'own', 'en', 'de']);
  assert.equal(written(keyFirst, english, 'Say "hi"'), KEY_FIRST.replace('en: "Home"', 'en: "Say \\"hi\\""'));
});

test('key first: a language without an entry inherits, and typing adds its entry in the entry’s own layout', async () => {
  const inline = await resolved(keyFirst, 'en', 'txt("nav.about")');
  assert.deepEqual([inline.value, inline.state, inline.write?.kind, inline.reset], ['Über uns', 'inherited', 'insert', undefined]);
  assert.equal(written(keyFirst, inline, 'About us'), KEY_FIRST.replace('{ de: "Über uns" }', '{ de: "Über uns", en: "About us" }'));

  const lines = await resolved(keyFirst, 'en', 'txt("nav.rooms")');
  assert.equal(lines.state, 'inherited');
  assert.equal(written(keyFirst, lines, 'Rooms'), KEY_FIRST.replace('    de: "Zimmer",\n', '    de: "Zimmer",\n    en: "Rooms",\n'));

  // A third language is added after the last entry, whichever that is.
  const french = await resolved(keyFirst, 'fr', 'txt("nav.home")');
  assert.equal(written(keyFirst, french, 'Accueil'), KEY_FIRST.replace('en: "Home" }', 'en: "Home", fr: "Accueil" }'));
});

test('key first: an empty string is the language’s own entry: empty, over the primary’s words, with Reset', async () => {
  const text = await resolved(keyFirst, 'en', 'txt("nav.single")');
  assert.deepEqual([text.value, text.inherited, text.state, text.write?.kind], ['', 'Einzel', 'own', 'replace']);
  // This site falls back with `??`, which an empty string does not fall through: the page shows nothing there.
  assert.deepEqual([text.fallback, shownWords(text)], ['nullish', '']);
  const falsy: Files = { ...keyFirst, 'src/i18n/ui.ts': KEY_FIRST.replace('ui[key][locale] ?? ui[key].de', 'ui[key][locale] || ui[key].de') };
  const shown = await resolved(falsy, 'en', 'txt("nav.single")');
  assert.deepEqual([shown.fallback, shownWords(shown)], ['falsy', 'Einzel'], 'with || the page shows the primary’s words in its place');
  assert.equal(written(keyFirst, text, "It's single"), KEY_FIRST.replace("en: ''", "en: 'It\\'s single'"));
  assert.equal(removed(keyFirst, text), KEY_FIRST.replace("{ de: 'Einzel', en: '' }", "{ de: 'Einzel' }"));
});

test('key first: Reset takes the language’s entry out and leaves every other byte', async () => {
  const text = await resolved(keyFirst, 'en', 'txt("nav.home")');
  assert.equal(removed(keyFirst, text), KEY_FIRST.replace('{ de: "Start", en: "Home" }', '{ de: "Start" }'));
  const files: Files = { ...keyFirst, 'src/i18n/ui.ts': KEY_FIRST.replace('    de: "Zimmer",\n', '    de: "Zimmer",\n    en: "Rooms",\n') };
  const lines = await resolved(files, 'en', 'txt("nav.rooms")');
  assert.equal(removed(files, lines), KEY_FIRST);
  // The primary language is the source: it has nothing to reset to.
  assert.equal((await resolved(keyFirst, 'de', 'txt("nav.home")')).reset, undefined);
});

test('key first: what is not one plain string per language stays code', async () => {
  const project = resolver(keyFirst, 'en');
  assert.equal(await project.resolve('txt("count")'), undefined, 'a number is not text');
  assert.equal(await project.resolve('txt("nav.missing")'), undefined, 'a key no dictionary holds');
  assert.equal(await project.resolve('txt(key)'), undefined, 'a dynamic key');
  assert.equal(await project.resolve('other("nav.home")'), undefined, 'a name the frontmatter does not bind');
  const spread: Files = { ...keyFirst, 'src/i18n/ui.ts': KEY_FIRST.replace('{ de: "Über uns" }', '{ de: "Über uns", ...rest }') };
  assert.equal(await resolver(spread, 'en').resolve('txt("nav.about")'), undefined, 'a spread may supply the entry');
  const mixed: Files = { ...keyFirst, 'src/i18n/ui.ts': KEY_FIRST.replace('{ de: "Über uns" }', '{ de: "Über uns", icon: "x" }') };
  assert.equal(await resolver(mixed, 'en').resolve('txt("nav.about")'), undefined, 'an entry with a field that is no language');
});

test('a write is refused when the file no longer holds what was read', async () => {
  const english = await resolved(keyFirst, 'en', 'txt("nav.home")');
  const inherited = await resolved(keyFirst, 'en', 'txt("nav.about")');
  const changed = KEY_FIRST.replace('"Über uns"', '"Über uns alle"').replace('"Home"', '"Homepage"');
  assert.ok(english.write !== undefined && inherited.write !== undefined && english.reset !== undefined);
  assert.equal(writeTranslationText(changed, english.write, 'x'), undefined);
  assert.equal(writeTranslationText(changed, inherited.write, 'x'), undefined);
  assert.equal(removeTranslationText(changed, english.reset), undefined);
});

const RECIPE_PAGE = [
  '---',
  "import { useTranslations } from '@/i18n/utils';",
  'const t = useTranslations(lang);',
  "const title = t('page.title');",
  '---',
  '<h1>{title}</h1>',
  '',
].join('\n');
const RECIPE_UTILITIES = [
  "import { ui, defaultLang } from './ui';",
  'export function useTranslations(lang: keyof typeof ui) {',
  '  return function t(key: keyof (typeof ui)[typeof defaultLang]) {',
  '    return ui[lang][key] || ui[defaultLang][key];',
  '  };',
  '}',
  '',
].join('\n');
const RECIPE_UI = [
  "export const defaultLang = 'de';",
  'export const ui = {',
  '  de: {',
  "    'nav.home': 'Start',",
  "    'page.title': 'Willkommen',",
  '  },',
  '  en: {',
  "    'nav.home': 'Home',",
  '  },',
  '  fr: {},',
  '} as const;',
  '',
].join('\n');
const recipe: Files = { 'src/pages/index.astro': RECIPE_PAGE, 'src/i18n/utils.ts': RECIPE_UTILITIES, 'src/i18n/ui.ts': RECIPE_UI };

test('language first (the Astro recipe): read through the function’s imports, written per language', async () => {
  const primary = await resolved(recipe, 'de', "t('nav.home')");
  assert.deepEqual([primary.value, primary.state], ['Start', 'primary']);
  const english = await resolved(recipe, 'en', "t('nav.home')");
  assert.deepEqual([english.value, english.state, english.file], ['Home', 'own', 'src/i18n/ui.ts']);
  assert.equal(written(recipe, english, 'Homepage'), RECIPE_UI.replace("'Home'", "'Homepage'"));
  assert.equal(removed(recipe, english), RECIPE_UI.replace("  en: {\n    'nav.home': 'Home',\n  },", '  en: {},'));
});

test('language first: a missing key inherits and is added with the neighbours’ quotes, indentation and comma', async () => {
  const text = await resolved(recipe, 'en', "t('page.title')");
  assert.deepEqual([text.value, text.state, text.write?.kind], ['Willkommen', 'inherited', 'insert']);
  assert.equal(written(recipe, text, 'Welcome'), RECIPE_UI.replace("    'nav.home': 'Home',\n", "    'nav.home': 'Home',\n    'page.title': 'Welcome',\n"));
  // An empty object takes its first entry, quoted as the rest of the file is.
  const french = await resolved(recipe, 'fr', "t('page.title')");
  assert.equal(written(recipe, french, 'Bienvenue'), RECIPE_UI.replace('fr: {},', "fr: { 'page.title': 'Bienvenue' },"));
});

test('a frontmatter const set to a translation call stands for it', async () => {
  const text = await resolved(recipe, 'de', 'title');
  assert.deepEqual([text.key, text.value], ['page.title', 'Willkommen']);
  assert.equal(await resolver(recipe, 'de').resolve('lang'), undefined, 'a name that is not a const of the frontmatter');
});

test('language first: a language the dictionary has no part for is shown inherited and not written', async () => {
  const files: Files = { ...recipe, 'src/i18n/ui.ts': RECIPE_UI.replace('  fr: {},\n', '') };
  const text = await resolved(files, 'fr', "t('nav.home')");
  assert.deepEqual([text.value, text.state, text.write], ['Start', 'inherited', undefined]);
});

const JSON_PAGE = ['---', "import { t } from '../i18n';", '---', '<p>{t("nav.home")}</p>', ''].join('\n');
const JSON_INDEX = [
  "import de from './locales/de.json';",
  "import en from './locales/en.json';",
  'const messages = { de, en };',
  'export const t = (key: string) => messages[currentLocale()][key] ?? messages.de[key];',
  '',
].join('\n');
const JSON_DE = [
  '{',
  '  "nav": {',
  '    "home": "Start",',
  '    "about": "Über uns"',
  '  },',
  '  "footer": {',
  '    "legal": "Impressum"',
  '  },',
  '  "flat.key": "Flach"',
  '}',
  '',
].join('\n');
const JSON_EN = ['{', '  "nav": {', '    "home": "Home"', '  }', '}', ''].join('\n');
const jsonFiles: Files = {
  'src/pages/index.astro': JSON_PAGE,
  'src/i18n/index.ts': JSON_INDEX,
  'src/i18n/locales/de.json': JSON_DE,
  'src/i18n/locales/en.json': JSON_EN,
};

test('one JSON file per language: nested and flat keys are read, each language in its own file', async () => {
  const primary = await resolved(jsonFiles, 'de', 't("nav.home")');
  assert.deepEqual([primary.value, primary.file], ['Start', 'src/i18n/locales/de.json']);
  assert.equal((await resolved(jsonFiles, 'de', 't("flat.key")')).value, 'Flach');
  const english = await resolved(jsonFiles, 'en', 't("nav.home")');
  assert.deepEqual([english.value, english.state, english.file], ['Home', 'own', 'src/i18n/locales/en.json']);
  assert.equal(written(jsonFiles, english, 'Start "here"'), JSON_EN.replace('"Home"', '"Start \\"here\\""'));
});

test('a language just added to the config inherits the primary words everywhere, never empty (Settings > Languages)', async () => {
  // `fr` is one of the site's languages but has no file, no part and no entry anywhere yet.
  const perFile = await resolved(jsonFiles, 'fr', 't("nav.home")');
  assert.deepEqual([perFile.value, perFile.state, perFile.inherited], ['Start', 'inherited', 'Start']);
  assert.equal(shownWords(perFile), 'Start');
  const keyed = await resolved(keyFirst, 'fr', 'txt("nav.about")');
  assert.deepEqual([keyed.value, keyed.state, shownWords(keyed)], ['Über uns', 'inherited', 'Über uns']);
});

test('one JSON file per language: an added entry keeps the file’s indentation and stays valid JSON', async () => {
  const sibling = await resolved(jsonFiles, 'en', 't("nav.about")');
  assert.deepEqual([sibling.value, sibling.state], ['Über uns', 'inherited']);
  const afterSibling = written(jsonFiles, sibling, 'About us');
  assert.equal(afterSibling, ['{', '  "nav": {', '    "home": "Home",', '    "about": "About us"', '  }', '}', ''].join('\n'));
  assert.deepEqual(JSON.parse(afterSibling), { nav: { home: 'Home', about: 'About us' } });

  // A group the language does not have yet is written with it.
  const group = await resolved(jsonFiles, 'en', 't("footer.legal")');
  const afterGroup = written(jsonFiles, group, 'Legal notice');
  assert.equal(afterGroup, ['{', '  "nav": {', '    "home": "Home"', '  },', '  "footer": {', '    "legal": "Legal notice"', '  }', '}', ''].join('\n'));

  const flat = await resolved(jsonFiles, 'en', 't("flat.key")');
  assert.equal(written(jsonFiles, flat, 'Flat'), ['{', '  "nav": {', '    "home": "Home"', '  },', '  "flat.key": "Flat"', '}', ''].join('\n'));
});

test('one JSON file per language: Reset removes the entry without leaving a trailing comma', async () => {
  const files: Files = {
    ...jsonFiles,
    'src/i18n/locales/en.json': ['{', '  "nav": {', '    "home": "Home",', '    "about": "About us"', '  }', '}', ''].join('\n'),
  };
  const last = await resolved(files, 'en', 't("nav.about")');
  assert.equal(removed(files, last), JSON_EN);
  const first = await resolved(files, 'en', 't("nav.home")');
  assert.equal(removed(files, first), ['{', '  "nav": {', '    "about": "About us"', '  }', '}', ''].join('\n'));
});

test('one file per language is found from a path with a hole for the language, and from a folder per language', async () => {
  const glob: Files = {
    'src/pages/index.astro': JSON_PAGE,
    'src/i18n/index.ts':
      "const all = import.meta.glob('./messages/*/common.json', { eager: true });\nexport const t = (key: string) => all[fileOf(locale)]?.default[key] ?? key;\n",
    'src/i18n/messages/de/common.json': '{ "nav.home": "Start" }\n',
    'src/i18n/messages/en/common.json': '{}\n',
  };
  const text = await resolved(glob, 'en', 't("nav.home")');
  assert.deepEqual([text.value, text.state, text.file], ['Start', 'inherited', 'src/i18n/messages/en/common.json']);
  assert.equal(written(glob, text, 'Home'), '{ "nav.home": "Home" }\n');
});

test('one YAML file per language: an existing scalar is rewritten, a missing one is shown inherited and not added', async () => {
  const yaml: Files = {
    'src/pages/index.astro': JSON_PAGE,
    'src/i18n/index.ts': 'export const t = (key: string) => key;\n',
    'src/locales/de.yaml': 'nav:\n  home: Start # the first link\n  about: Über uns\n',
    'src/locales/en.yaml': 'nav:\n  home: Home\n',
  };
  const settings = { functions: undefined, dictionary: 'src/locales/{locale}.yaml', fallback: undefined };
  const english = await resolved(yaml, 'en', 't("nav.home")', { settings });
  assert.deepEqual([english.value, english.state], ['Home', 'own']);
  assert.equal(written(yaml, english, 'Home: sweet'), 'nav:\n  home: "Home: sweet"\n');
  const missing = await resolved(yaml, 'en', 't("nav.about")', { settings });
  assert.deepEqual([missing.value, missing.state, missing.write, missing.file], ['Über uns', 'inherited', undefined, 'src/locales/en.yaml']);
});

test('.stacki/i18n.json names the functions and the dictionary where the binding says nothing', async () => {
  const files: Files = {
    'src/pages/index.astro': ['---', 'const { t } = Astro.locals;', '---', '<p>{t("nav.home")}</p>', ''].join('\n'),
    'src/i18n/ui.ts': KEY_FIRST,
  };
  assert.equal(await resolver(files, 'en').resolve('t("nav.home")'), undefined, 'unbound without settings');
  const settings = { functions: ['t'], dictionary: 'src/i18n/ui.ts', fallback: undefined };
  assert.equal((await resolved(files, 'en', 't("nav.home")', { settings })).value, 'Home');
  assert.equal(await resolver(files, 'en', { settings }).resolve('tr("nav.home")'), undefined, 'a function the settings do not list');
});

test('the settings file is parsed at the boundary', () => {
  assert.deepEqual(parseTranslationSettings({ functions: ['t', 'txt'], dictionary: 'src/i18n/{locale}.json' }), {
    ok: true,
    value: { functions: ['t', 'txt'], dictionary: 'src/i18n/{locale}.json', fallback: undefined },
  });
  assert.deepEqual(parseTranslationSettings({}), { ok: true, value: { functions: undefined, dictionary: undefined, fallback: undefined } });
  assert.deepEqual(parseTranslationSettings({ fallback: true, dictionary: 'src/i18n/{locale}.yaml' }), {
    ok: true,
    value: { functions: undefined, dictionary: 'src/i18n/{locale}.yaml', fallback: true },
  });
  // One YAML file for every language is not read, so the parser says so instead of accepting a setting that does nothing.
  assert.deepEqual(parseTranslationSettings({ dictionary: 'src/i18n/all.yaml' }), {
    ok: false,
    error: 'i18n.json dictionary: a YAML dictionary is one file per language, so its path needs {locale}',
  });
  assert.deepEqual(readTranslationSettings(undefined), { ok: true, value: undefined });
  const bad: readonly unknown[] = [
    JSON.parse('null'),
    [],
    'text',
    { functions: 't' },
    { functions: [1] },
    { functions: ['a.b'] },
    { dictionary: 3 },
    { dictionary: '' },
    { dictionary: '/etc/passwd.json' },
    { dictionary: '../outside.json' },
    { dictionary: 'src\\i18n.json' },
    { dictionary: 'src/{locale}/{locale}.json' },
    { dictionary: 'src/i18n.txt' },
    { fallback: 'yes' },
  ];
  for (const input of bad) {
    assert.equal(parseTranslationSettings(input).ok, false, JSON.stringify(input));
  }
  assert.equal(readTranslationSettings('{ not json').ok, false);
});

// The cases an independent review found: each is the shape that went wrong, with what must happen instead.

const withUi = (ui: string, utilities = RECIPE_UTILITIES): Files => ({
  'src/pages/index.astro': RECIPE_PAGE,
  'src/i18n/utils.ts': utilities,
  'src/i18n/ui.ts': ui,
});

test('a language that is another language’s object under a second name is shown and never written through', async () => {
  const ui = ["export const defaultLang = 'de';", "const de = { 'nav.home': 'Start' } as const;", 'export const ui = { de, en: de } as const;', ''].join('\n');
  const text = await resolved(withUi(ui), 'en', "t('nav.home')");
  assert.deepEqual([text.value, text.state, text.write, text.reset], ['Start', 'inherited', undefined, undefined]);
  // The primary language still edits its own string.
  const primary = await resolved(withUi(ui), 'de', "t('nav.home')");
  assert.equal(written(withUi(ui), primary, 'Startseite'), ui.replace("'Start'", "'Startseite'"));
});

test('the dictionary is the object the translation function reads, not the first object that holds the key', async () => {
  const ui = [
    "export const defaultLang = 'de';",
    "export const routes = { de: { 'nav.home': '/' }, en: { 'nav.home': '/en/' } };",
    "export const ui = { de: { 'nav.home': 'Start' }, en: { 'nav.home': 'Home' } } as const;",
    '',
  ].join('\n');
  const text = await resolved(withUi(ui), 'en', "t('nav.home')");
  assert.equal(text.value, 'Home');
  assert.equal(written(withUi(ui), text, 'Homepage'), ui.replace("'Home'", "'Homepage'"));
});

test('two objects the function reads into that both hold the key are not chosen between', async () => {
  const ui = [
    "export const defaultLang = 'de';",
    "export const extra = { de: { 'nav.home': 'Anfang' }, en: { 'nav.home': 'Beginning' } };",
    "export const ui = { de: { 'nav.home': 'Start' }, en: { 'nav.home': 'Home' } };",
    '',
  ].join('\n');
  const utilities = [
    "import { ui, extra } from './ui';",
    'export function useTranslations(lang: string) {',
    '  return (key: string) => extra[lang][key] ?? ui[lang][key];',
    '}',
    '',
  ].join('\n');
  assert.equal(await resolver(withUi(ui, utilities), 'en').resolve("t('nav.home')"), undefined);
  // Naming the dictionary settles it.
  const settings = { functions: undefined, dictionary: 'src/i18n/ui.ts', fallback: undefined };
  const one: Files = { ...withUi(ui.replace(/export const extra[^\n]*\n/, ''), utilities) };
  assert.equal((await resolved(one, 'en', "t('nav.home')", { settings })).value, 'Home');
});

test('a function that never reads the object is no translation function, however the object looks', async () => {
  const files: Files = {
    'src/pages/index.astro': ['---', "import { icon } from '../lib/icons';", '---', "<span>{icon('home')}</span>", ''].join('\n'),
    'src/lib/icons.ts':
      "export const labels = { home: { de: 'Start', en: 'Home' } };\nexport const icon = (name: string) => `<svg data-icon=\"${name}\" />`;\n",
  };
  assert.equal(await resolver(files, 'en').resolve("icon('home')"), undefined);
  // The settings can vouch for a function the reading cannot place; then the files around it are searched.
  const settings = { functions: ['icon'], dictionary: undefined, fallback: undefined };
  assert.equal((await resolved(files, 'en', "icon('home')", { settings })).value, 'Home');
});

test('a function that only hands the key to another function is read through to the one that reads the dictionary', async () => {
  const ui = [
    'export const ui = { "nav.home": { de: "Start", en: "Home" } };',
    'export function t(key: keyof typeof ui, locale: string): string {',
    '  const entry = ui[key] as Record<string, string>;',
    '  return entry[locale] || entry.de;',
    '}',
    'export function uebersetzer(locale: string) {',
    '  return (key: keyof typeof ui) => t(key, locale);',
    '}',
    '',
  ].join('\n');
  const files: Files = { 'src/pages/index.astro': FACTORY_PAGE, 'src/i18n/ui.ts': ui };
  const text = await resolved(files, 'en', 'txt("nav.home")');
  // `const entry = ui[key]` then `entry[locale] || entry.de`: the fallback is between two reads of the dictionary's entry.
  assert.deepEqual([text.value, text.fallback, text.reset === undefined], ['Home', 'falsy', false]);
});

test('Reset is offered only where the function reads the dictionary twice with a fallback between', async () => {
  const utilitiesWith = (body: string) =>
    ["import { ui, defaultLang } from './ui';", 'export function useTranslations(lang: keyof typeof ui) {', ...body.split('\n'), '}', ''].join('\n');
  const kindOf = async (body: string) => {
    const text = await resolved(withUi(RECIPE_UI, utilitiesWith(body)), 'en', "t('nav.home')");
    return [text.fallback, text.reset !== undefined];
  };
  // Both sides read the dictionary by the key: a missing entry shows the primary's words.
  assert.deepEqual(await kindOf('  return (key: string) => ui[lang][key] || ui[defaultLang][key];'), ['falsy', true]);
  assert.deepEqual(await kindOf('  return (key: string) => ui[lang]?.[key] ?? ui[defaultLang]?.[key];'), ['nullish', true]);
  assert.deepEqual(await kindOf('  return (key: string) => (ui[lang][key] as string) ?? ui.de[key];'), ['nullish', true]);
  assert.deepEqual(await kindOf('  return (key: string) => {\n    const own = ui[lang];\n    return own[key] || own.fallback;\n  };'), ['falsy', true]);
  // A fallback between anything else says nothing about a missing entry: the reported shape, the key, a call, another object.
  assert.deepEqual(await kindOf('  const l = lang ?? defaultLang;\n  return (key: string) => ui[l][key];'), ['none', false]);
  assert.deepEqual(await kindOf('  return (key: string) => ui[lang][key] || key;'), ['none', false]);
  assert.deepEqual(await kindOf('  return (key: string) => ui[lang][key] ?? missing(key);'), ['none', false]);
  assert.deepEqual(await kindOf('  return (key: string) => ui[lang][key] || other[defaultLang][key];'), ['none', false]);
  assert.deepEqual(await kindOf('  return (key: string) => options.lang || options.fallback ? ui[lang][key] : key;'), ['none', false]);
  assert.deepEqual(await kindOf('  return (key: string) => ui[lang][key];'), ['none', false]);
  // The settings say what the function does where it cannot be read, either way.
  const strict = utilitiesWith('  const l = lang ?? defaultLang;\n  return (key: string) => ui[l][key];');
  const yes = { functions: undefined, dictionary: undefined, fallback: true };
  const no = { functions: undefined, dictionary: undefined, fallback: false };
  assert.ok((await resolved(withUi(RECIPE_UI, strict), 'en', "t('nav.home')", { settings: yes })).reset !== undefined);
  assert.equal((await resolved(withUi(RECIPE_UI), 'en', "t('nav.home')", { settings: no })).reset, undefined);
  // An entry can still be added without a fallback: that only gives the language words.
  assert.equal((await resolved(withUi(RECIPE_UI, strict), 'en', "t('page.title')")).write?.kind, 'insert');
  // The primary language is never reset, whatever the function does.
  assert.equal((await resolved(withUi(RECIPE_UI), 'de', "t('nav.home')")).reset, undefined);
});

const COMMENTED = [
  "export const defaultLang = 'de';",
  'export const ui = {',
  "  de: { 'nav.home': 'Start', 'nav.about': 'Über uns', 'nav.rooms': 'Zimmer' },",
  '  en: {',
  '    // Navigation',
  "    'nav.about': 'About', // keep me",
  "    'nav.home': 'Home', // and me",
  '    /* the last one */',
  "    'nav.rooms': 'Rooms' // no comma",
  '  },',
  '} as const;',
  '',
].join('\n');

test('Reset cuts the entry’s own line, its comma, the comment beside it and a note directly above it, and no neighbour’s', async () => {
  const files = withUi(COMMENTED);
  const middle = await resolved(files, 'en', "t('nav.home')");
  assert.equal(removed(files, middle), COMMENTED.replace("    'nav.home': 'Home', // and me\n", ''));
  // The comment above the first entry of the object is a heading, whatever it says: it stays.
  const first = await resolved(files, 'en', "t('nav.about')");
  assert.equal(removed(files, first), COMMENTED.replace("    'nav.about': 'About', // keep me\n", ''));
  // A note directly above an entry in the middle of its group is about that entry and goes with it. The last entry
  // had no comma, so the comma before it goes too.
  const last = await resolved(files, 'en', "t('nav.rooms')");
  assert.equal(
    removed(files, last),
    COMMENTED.replace("'Home', // and me", "'Home' // and me").replace("    /* the last one */\n    'nav.rooms': 'Rooms' // no comma\n", ''),
  );
  // A comment that shares its line with code is not the entry's.
  const beside = COMMENTED.replace('    /* the last one */\n', "    'nav.x': 'X', /* beside */\n");
  assert.equal(
    removed(withUi(beside), await resolved(withUi(beside), 'en', "t('nav.rooms')")),
    beside.replace("'nav.x': 'X', /* beside */", "'nav.x': 'X' /* beside */").replace("    'nav.rooms': 'Rooms' // no comma\n", ''),
  );
});

test('a group heading above its first key is never removed with that key', async () => {
  const grouped = [
    "export const defaultLang = 'de';",
    'export const ui = {',
    "  de: { 'nav.home': 'Start', 'nav.about': 'Über uns', 'footer.legal': 'Impressum', 'footer.mail': 'E-Mail', 'cta.book': 'Buchen' },",
    '  en: {',
    '    // ── Navigation ───────────────',
    "    'nav.home': 'Home',",
    '    // shown in the header only',
    "    'nav.about': 'About',",
    '',
    '    // Footer',
    "    'footer.legal': 'Legal notice',",
    '    // ===',
    "    'footer.mail': 'Email',",
    '    // a note in two lines,',
    '    // both about the button',
    "    'cta.book': 'Book',",
    '  },',
    '} as const;',
    '',
  ].join('\n');
  const files = withUi(grouped);
  const without = async (key: string, cut: string): Promise<void> => {
    assert.ok(grouped.includes(cut), cut);
    assert.equal(removed(files, await resolved(files, 'en', `t('${key}')`)), grouped.replace(cut, ''), key);
  };
  // The heading with a drawn rule, directly under the opening brace: kept.
  await without('nav.home', "    'nav.home': 'Home',\n");
  // A plain note above a key in the middle of its group: removed with it.
  await without('nav.about', "    // shown in the header only\n    'nav.about': 'About',\n");
  // A plain comment after a blank line starts a group: kept, though it draws no rule.
  await without('footer.legal', "    'footer.legal': 'Legal notice',\n");
  // A rule above a key in the middle of a group is still a heading: kept.
  await without('footer.mail', "    'footer.mail': 'Email',\n");
  // A note of several lines goes whole.
  await without('cta.book', "    // a note in two lines,\n    // both about the button\n    'cta.book': 'Book',\n");
  // A note whose own lines include a rule is kept whole, not cut in half.
  const ruled = grouped.replace('    // a note in two lines,', '    // ---- booking ----');
  assert.equal(removed(withUi(ruled), await resolved(withUi(ruled), 'en', "t('cta.book')")), ruled.replace("    'cta.book': 'Book',\n", ''));
});

test('an entry is added after the last one without moving the comment that stands beside it', async () => {
  const ui = COMMENTED.replace("'nav.rooms': 'Zimmer' }", "'nav.rooms': 'Zimmer', 'nav.new': 'Neu' }");
  const files = withUi(ui);
  const text = await resolved(files, 'en', "t('nav.new')");
  assert.equal(
    written(files, text, 'New'),
    ui.replace("    'nav.rooms': 'Rooms' // no comma\n", "    'nav.rooms': 'Rooms', // no comma\n    'nav.new': 'New'\n"),
  );
  const withComma = ui.replace("'Rooms' // no comma", "'Rooms', // with comma");
  const again = await resolved(withUi(withComma), 'en', "t('nav.new')");
  assert.equal(
    written(withUi(withComma), again, 'New'),
    withComma.replace("    'nav.rooms': 'Rooms', // with comma\n", "    'nav.rooms': 'Rooms', // with comma\n    'nav.new': 'New',\n"),
  );
});

test('a file written with Windows line endings keeps them in what is added and removed', async () => {
  const windows = RECIPE_UI.replaceAll('\n', '\r\n');
  const files = withUi(windows);
  const text = await resolved(files, 'en', "t('page.title')");
  const after = written(files, text, 'Welcome');
  assert.equal(after, windows.replace("    'nav.home': 'Home',\r\n", "    'nav.home': 'Home',\r\n    'page.title': 'Welcome',\r\n"));
  assert.equal(/[^\r]\n/.test(after), false, 'no bare line feed is mixed in');
  const added = withUi(after);
  assert.equal(removed(added, await resolved(added, 'en', "t('page.title')")), windows);
  // Nested groups of a JSON file too.
  const json: Files = { ...jsonFiles, 'src/i18n/locales/en.json': JSON_EN.replaceAll('\n', '\r\n') };
  const group = await resolved(json, 'en', 't("footer.legal")');
  assert.equal(written(json, group, 'Legal'), '{\r\n  "nav": {\r\n    "home": "Home"\r\n  },\r\n  "footer": {\r\n    "legal": "Legal"\r\n  }\r\n}\r\n');
});

test('one JSON file that holds every language is a dictionary, keyed by language or by key', async () => {
  const page = RECIPE_PAGE;
  const byLanguage: Files = {
    'src/pages/index.astro': page,
    'src/i18n/utils.ts':
      "import ui from './ui.json';\nexport function useTranslations(lang: string) { return (key: string) => ui[lang][key] ?? ui.de[key]; }\n",
    'src/i18n/ui.json': '{\n  "de": { "nav.home": "Start", "page.title": "Willkommen" },\n  "en": { "nav.home": "Home" }\n}\n',
  };
  const own = await resolved(byLanguage, 'en', "t('nav.home')");
  assert.deepEqual([own.value, own.file], ['Home', 'src/i18n/ui.json']);
  assert.equal(
    written(byLanguage, own, 'Homepage'),
    '{\n  "de": { "nav.home": "Start", "page.title": "Willkommen" },\n  "en": { "nav.home": "Homepage" }\n}\n',
  );
  const missing = await resolved(byLanguage, 'en', "t('page.title')");
  assert.equal(
    written(byLanguage, missing, 'Welcome'),
    '{\n  "de": { "nav.home": "Start", "page.title": "Willkommen" },\n  "en": { "nav.home": "Home", "page.title": "Welcome" }\n}\n',
  );
  const byKey: Files = {
    ...byLanguage,
    'src/i18n/utils.ts':
      "import ui from './ui.json';\nexport function useTranslations(lang: string) { return (key: string) => ui[key][lang] ?? ui[key].de; }\n",
    'src/i18n/ui.json': '{\n  "nav.home": { "de": "Start" }\n}\n',
  };
  const added = await resolved(byKey, 'en', "t('nav.home')");
  assert.equal(written(byKey, added, 'Home'), '{\n  "nav.home": { "de": "Start", "en": "Home" }\n}\n');
});

test('a JSON file that starts with a byte order mark keeps it, and still takes a new entry', async () => {
  const mark = '\uFEFF';
  const files: Files = { ...jsonFiles, 'src/i18n/locales/en.json': mark + JSON_EN, 'src/i18n/locales/de.json': mark + JSON_DE };
  const own = await resolved(files, 'en', 't("nav.home")');
  assert.equal(written(files, own, 'Homepage'), mark + JSON_EN.replace('"Home"', '"Homepage"'));
  const missing = await resolved(files, 'en', 't("nav.about")');
  const after = written(files, missing, 'About us');
  assert.equal(after, `${mark}${['{', '  "nav": {', '    "home": "Home",', '    "about": "About us"', '  }', '}', ''].join('\n')}`);
  assert.equal(
    removed({ ...files, 'src/i18n/locales/en.json': after }, await resolved({ ...files, 'src/i18n/locales/en.json': after }, 'en', 't("nav.about")')),
    mark + JSON_EN,
  );
});

test('a key one language nests and another writes flat is found under either spelling, and added as the language writes its own', async () => {
  const flatEnglish: Files = {
    ...jsonFiles,
    'src/i18n/locales/de.json': '{\n  "nav": {\n    "home": "Start",\n    "about": "Über uns"\n  }\n}\n',
    'src/i18n/locales/en.json': '{\n  "nav.home": "Home"\n}\n',
  };
  const own = await resolved(flatEnglish, 'en', 't("nav.home")');
  assert.deepEqual([own.value, own.state], ['Home', 'own']);
  assert.equal(written(flatEnglish, own, 'Homepage'), '{\n  "nav.home": "Homepage"\n}\n');
  const missing = await resolved(flatEnglish, 'en', 't("nav.about")');
  assert.equal(written(flatEnglish, missing, 'About us'), '{\n  "nav.home": "Home",\n  "nav.about": "About us"\n}\n');
  const nestedEnglish: Files = {
    ...jsonFiles,
    'src/i18n/locales/de.json': '{\n  "nav.home": "Start",\n  "nav.about": "Über uns"\n}\n',
    'src/i18n/locales/en.json': JSON_EN,
  };
  assert.equal((await resolved(nestedEnglish, 'en', 't("nav.home")')).value, 'Home');
  const nestedMissing = await resolved(nestedEnglish, 'en', 't("nav.about")');
  assert.equal(
    written(nestedEnglish, nestedMissing, 'About us'),
    ['{', '  "nav": {', '    "home": "Home",', '    "about": "About us"', '  }', '}', ''].join('\n'),
  );
});

// A dictionary as a real site keeps one: some five hundred keys, comments between groups, markup, entities and quotes.
function largeDictionary(): { readonly text: string; readonly keys: readonly string[] } {
  const lines: string[] = ["import type { Locale } from './utils';", '', '/* UI texts in both languages. */', 'export const ui = {'];
  const keys: string[] = [];
  for (let group = 0; group < 50; group++) {
    lines.push(`  /* ── Group ${group} ── */`);
    for (let item = 0; item < 10; item++) {
      const key = `gruppe${group}.eintrag${item}`;
      keys.push(key);
      const german = item % 3 === 0 ? `Text&nbsp;${group} <strong>fett</strong> „${item}“` : `Deutscher Text ${group}/${item}`;
      const english = `English text ${group}/${item}`;
      if (item === 7) {
        // Only German: the English text inherits.
        lines.push(`  "${key}": { de: "${german}" },`);
      } else if (item === 4) {
        lines.push(`  "${key}": {`, `    de: "${german}", // Sie-Form`, `    en: "${english}",`, '  },');
      } else {
        lines.push(`  "${key}": { de: "${german}", en: "${english}" },`);
      }
    }
  }
  lines.push(
    '} as const;',
    '',
    'export type UiKey = keyof typeof ui;',
    '',
    'export function t(key: UiKey, locale: Locale): string {',
    '  const entry = ui[key] as Record<Locale, string>;',
    '  return entry[locale] || entry.de;',
    '}',
    '',
    'export function uebersetzer(locale: Locale) {',
    '  return (key: UiKey) => t(key, locale);',
    '}',
    '',
  );
  return { text: lines.join('\n'), keys };
}

test('a dictionary of five hundred keys with comments and markup is edited one string at a time', async () => {
  const large = largeDictionary();
  assert.equal(large.keys.length, 500);
  const files: Files = { 'src/pages/index.astro': FACTORY_PAGE, 'src/i18n/ui.ts': large.text };
  const project = resolver(files, 'en');
  // Every key resolves, in one reading of the file.
  for (const key of large.keys) {
    const text = await project.resolve(`txt("${key}")`);
    assert.ok(text !== undefined, key);
    assert.equal(text.state, key.endsWith('eintrag7') ? 'inherited' : 'own', key);
  }
  const markup = await resolved(files, 'de', 'txt("gruppe12.eintrag3")');
  assert.equal(markup.value, 'Text&nbsp;12 <strong>fett</strong> „3“');
  const typed = 'Neu&nbsp;<em>kursiv</em> "zitiert" & mehr';
  assert.equal(
    written(files, markup, typed),
    large.text.replace('"Text&nbsp;12 <strong>fett</strong> „3“"', '"Neu&nbsp;<em>kursiv</em> \\"zitiert\\" & mehr"'),
  );
  const inherited = await resolved(files, 'en', 'txt("gruppe49.eintrag7")');
  assert.equal(
    written(files, inherited, 'Added'),
    large.text.replace('"gruppe49.eintrag7": { de: "Deutscher Text 49/7" }', '"gruppe49.eintrag7": { de: "Deutscher Text 49/7", en: "Added" }'),
  );
  const commented = await resolved(files, 'en', 'txt("gruppe20.eintrag4")');
  assert.equal(removed(files, commented), large.text.replace('    en: "English text 20/4",\n', ''));
});

// The shapes of a real site (a hotel's, in two languages): one dictionary keyed by key, a `t(key, locale)` that falls
// back to German with `||`, a factory that binds the language, pages that take the language as a prop of a
// `[...lang]` route, and components that default their texts to `t("…", locale)` with the language read from the address.
const SITE_UI = [
  'import type { Locale } from "./utils";',
  '',
  'export const ui = {',
  '  // ── About ─────────────────────────────────────────────',
  '  "about.linien1": { de: "Klare Linien", en: "Clean lines" },',
  '  "about.linien2": { de: "warme Materialien" },',
  '  "alt.essbereich": { de: "Essbereich mit Holztisch", en: "Dining area with a wooden table" },',
  '  "features.karte1": { de: "Zeitloses Interior", en: "Timeless interior" },',
  '  "features.karte2": { de: "Mitten in der Altstadt" },',
  '  "features.zeile1": { de: "Ein Ort", en: "A place" },',
  '} as const;',
  '',
  'export type UiSchluessel = keyof typeof ui;',
  '',
  'export function t(schluessel: UiSchluessel, locale: Locale): string {',
  '  const eintrag = ui[schluessel] as Record<Locale, string>;',
  '  return eintrag[locale] || eintrag.de;',
  '}',
  '',
  'export function uebersetzer(locale: Locale) {',
  '  return (schluessel: UiSchluessel) => t(schluessel, locale);',
  '}',
  '',
].join('\n');

const SITE_PAGE = [
  '---',
  'import type { Locale } from "../../i18n/utils";',
  'const { locale } = Astro.props as { locale: Locale };',
  "import SectionHeadingFeatured from '../../components/SectionHeadingFeatured.astro';",
  'import { bild } from "../../lib/bilder";',
  'import { t, uebersetzer } from "../../i18n/ui";',
  'const LOCALE = locale;',
  'const txt = uebersetzer(locale);',
  'const FIXED = "en";',
  '---',
  '<h1>{txt("about.linien1")}</h1>',
  '<SectionHeadingFeatured segments={[{ type: "text", value: txt("about.linien1") }, { type: "image", value: bild("hero-2", txt("alt.essbereich")) }, { type: "muted", value: txt("about.linien2") }]} />',
  '',
].join('\n');

const SITE_COMPONENT = [
  '---',
  'import { getLocaleFromUrl, type Locale } from "../i18n/utils";',
  'import { t } from "../i18n/ui";',
  'interface Props { headingTop?: string; cardHeadings?: string[]; locale?: Locale; }',
  'const {',
  '  locale = getLocaleFromUrl(Astro.url),',
  '  headingTop = t("features.zeile1", locale),',
  '  cardHeadings = [t("features.karte1", locale), t("features.karte2", locale)],',
  '} = Astro.props;',
  '---',
  '<div>{headingTop}</div>',
  '',
].join('\n');

const SITE_PAGE_FILE = 'src/pages/[...lang]/about.astro';
const SITE_COMPONENT_FILE = 'src/components/SectionFeatures.astro';
const site: Files = { [SITE_PAGE_FILE]: SITE_PAGE, [SITE_COMPONENT_FILE]: SITE_COMPONENT, 'src/i18n/ui.ts': SITE_UI };

function requestNamesOf(file: string, text: string | undefined): { readonly sure: string[]; readonly props: string[] } {
  assert.ok(text !== undefined, 'the site has the file');
  const unit = translationPageUnit({ file, text });
  assert.ok(unit !== undefined, 'the file has a frontmatter');
  const names = requestNames(unit, text);
  return { sure: [...names.sure].sort(), props: [...names.props].map(([name, prop]) => `${name}<${prop.key}${prop.defaulted ? '=request' : ''}`).sort() };
}

test('the request\u2019s own names are sure; a name read from the props is the request\u2019s only as far as the instance says', () => {
  // The page takes its language as a prop of its route and hands it on; the factory's result is a function.
  assert.deepEqual(requestNamesOf(SITE_PAGE_FILE, site[SITE_PAGE_FILE]), { sure: [], props: ['LOCALE<locale', 'locale<locale'] });
  // The component's language is a prop that defaults to the address; its texts are props too, defaulted by calls.
  assert.deepEqual(requestNamesOf(SITE_COMPONENT_FILE, site[SITE_COMPONENT_FILE]), {
    sure: [],
    props: ['cardHeadings<cardHeadings', 'headingTop<headingTop', 'locale<locale=request'],
  });
  const recipe = [
    '---',
    'import { defaultLang, getLangFromUrl, useTranslations } from "../i18n/utils";',
    'const lang = getLangFromUrl(Astro.url);',
    'const current = Astro.currentLocale ?? defaultLang;',
    'const { slug, lang: routeLang } = Astro.params;',
    'const shown = (routeLang || defaultLang) as string;',
    'const fromProp = Astro.props.lang ?? getLangFromUrl(Astro.url);',
    'const count = 3;',
    'const label = String(count);',
    'const made = normalize(lang);',
    'const whole = Astro.props;',
    'const t = useTranslations(lang);',
    'const translate = useTranslations(Astro.currentLocale);',
    '---',
    '<h1>{t("nav.home")} {translate("nav.about")}</h1>',
    '',
  ].join('\n');
  // A call handed a name may return anything; the functions made from the language are called, and are no language.
  assert.deepEqual(requestNamesOf('src/pages/index.astro', recipe), {
    sure: ['current', 'lang', 'routeLang', 'shown', 'slug'],
    props: ['fromProp<lang=request'],
  });
});

test('a component\u2019s language prop is the canvas\u2019s only for an instance that leaves it out or hands on the request\u2019s', async () => {
  const read = (passed: TranslationTextModule.TranslationPassed | undefined, file = SITE_COMPONENT_FILE, files: Files = site) => {
    const text = files[file];
    assert.ok(text !== undefined);
    return createTranslationResolver({
      page: { file, text },
      readModule: (fromFile, spec) => {
        const target = path.posix.join(path.posix.dirname(fromFile), spec) + '.ts';
        const found = files[target];
        return Promise.resolve(found === undefined ? undefined : { file: target, text: found });
      },
      readFile: (name) => Promise.resolve(files[name]),
      locales: { all: LOCALES, primary: 'de', current: 'en' },
      settings: undefined,
      instance: passed === undefined ? undefined : { passes: (prop) => (prop === 'locale' ? passed : 'nothing') },
    }).resolve('t("features.karte1", locale)');
  };
  assert.equal((await read('nothing'))?.value, 'Timeless interior', 'the default reads the address');
  assert.equal((await read('request'))?.value, 'Timeless interior', '`locale={locale}` hands the page\u2019s own on');
  assert.equal(await read('other'), undefined, '`locale="en"` fixes a language: the text is not the canvas\u2019s');
  // A prop without a default from the request says nothing when the instance leaves it out.
  const bare = { ...site, [SITE_COMPONENT_FILE]: SITE_COMPONENT.replace('locale = getLocaleFromUrl(Astro.url),', 'locale,') };
  assert.equal(await read('nothing', SITE_COMPONENT_FILE, bare), undefined);
  assert.equal((await read('request', SITE_COMPONENT_FILE, bare))?.value, 'Timeless interior');
  // The open page's own props are its route's.
  assert.equal((await read(undefined, SITE_COMPONENT_FILE, bare))?.value, 'Timeless interior');
});

test('`t(key, locale)`: the language handed on is the one the canvas shows, read through the real site\u2019s own `t`', async () => {
  const options = { page: SITE_COMPONENT_FILE };
  const german = await resolved(site, 'de', 't("features.karte1", locale)', options);
  assert.deepEqual([german.state, german.value, german.key, german.file], ['primary', 'Zeitloses Interior', 'features.karte1', 'src/i18n/ui.ts']);
  const english = await resolved(site, 'en', 't("features.karte1", locale)', options);
  assert.deepEqual([english.state, english.value, english.inherited, english.fallback], ['own', 'Timeless interior', 'Zeitloses Interior', 'falsy']);
  assert.ok(english.reset !== undefined, '`eintrag[locale] || eintrag.de` falls back, so the entry can be reset');
  assert.equal(
    written(site, english, 'Timeless interiors'),
    SITE_UI.replace('en: "Timeless interior"', 'en: "Timeless interiors"'),
    'only the English string changes',
  );
  const inherited = await resolved(site, 'en', 't("features.karte2", locale)', options);
  assert.deepEqual([inherited.state, inherited.value], ['inherited', 'Mitten in der Altstadt']);
  assert.equal(
    written(site, inherited, 'In the old town'),
    SITE_UI.replace('"features.karte2": { de: "Mitten in der Altstadt" }', '"features.karte2": { de: "Mitten in der Altstadt", en: "In the old town" }'),
    'typing over inherited words adds the entry',
  );
  // On the page the same function is imported too, and the language is the page's prop or a const set to it.
  const page = { page: SITE_PAGE_FILE };
  assert.equal((await resolved(site, 'en', 't("about.linien1", locale)', page)).value, 'Clean lines');
  assert.equal((await resolved(site, 'en', 't("about.linien1", LOCALE)', page)).value, 'Clean lines');
  assert.equal((await resolved(site, 'en', 'txt("about.linien1")', page)).value, 'Clean lines');
  assert.equal((await resolved(site, 'de', 't("about.linien1", Astro.currentLocale)', page)).value, 'Klare Linien');
});

test('a language that is not the request\u2019s stays code: a literal, a const of the file, an import, a function', async () => {
  const page = resolver(site, 'en', { page: SITE_PAGE_FILE });
  for (const code of [
    't("about.linien1", "en")',
    't("about.linien1", FIXED)',
    't("about.linien1", txt)',
    't("about.linien1", bild)',
    't("about.linien1", item)',
    't("about.linien1", item.locale)',
    't("about.linien1", locale, LOCALE)',
    // Joined texts are no one entry.
    'txt("about.linien1") + " " + txt("about.linien2")',
    '`${txt("about.linien1")}!`',
    // The key must be written out.
    't(key, locale)',
    't(`about.${name}`, locale)',
  ]) {
    assert.equal(await page.resolve(code), undefined, code);
  }
});

test('the calls inside a list, an object or another call are found as they are written, each once', () => {
  const segments =
    '[{ type: "text", value: txt("about.linien1") }, { type: "image", value: bild("hero-2", txt("alt.essbereich")), imgClass: "is-large" }, { type: "muted", value: txt("about.linien2") }, { type: "text", value: txt("about.linien1") }]';
  assert.deepEqual(translationCallsIn(segments), ['txt("about.linien1")', 'txt("alt.essbereich")', 'txt("about.linien2")']);
  assert.deepEqual(translationCallsIn('[t("features.karte1", locale), t("features.karte2", locale)]'), [
    't("features.karte1", locale)',
    't("features.karte2", locale)',
  ]);
  assert.deepEqual(translationCallsIn('{ label: t("btn.mehr", locale), href: "/x" }'), ['t("btn.mehr", locale)']);
  // Every call that could be one is listed; whether it is one is the resolver's to say (`bild` reads no dictionary).
  assert.deepEqual(translationCallsIn('[bild("hero-2"), 3, "words", lookup(key), fn()]'), ['bild("hero-2")']);
  assert.deepEqual(translationCallsIn('not ( valid'), []);
});

test('each call of the real page\u2019s segments list reads its own entry; the picture\u2019s helper reads none', async () => {
  const page = resolver(site, 'en', { page: SITE_PAGE_FILE });
  const segments = SITE_PAGE.slice(SITE_PAGE.indexOf('segments={') + 'segments={'.length, SITE_PAGE.lastIndexOf('} />'));
  const read = new Map<string, string | undefined>();
  for (const call of translationCallsIn(segments)) {
    const text = await page.resolve(call);
    read.set(call, text === undefined ? undefined : `${text.state}:${shownWords(text)}`);
  }
  assert.deepEqual(
    [...read],
    [
      ['txt("about.linien1")', 'own:Clean lines'],
      ['txt("alt.essbereich")', 'own:Dining area with a wooden table'],
      ['txt("about.linien2")', 'inherited:warme Materialien'],
    ],
  );
  // The whole list is no translation, and neither is the object of one item.
  assert.equal(await page.resolve(segments), undefined);
});
