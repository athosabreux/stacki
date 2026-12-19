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

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is typeof TranslationTextModule =>
  isRecord(value) && typeof value['createTranslationResolver'] === 'function' && typeof value['writeTranslationText'] === 'function';
const isSettings = (value: unknown): value is typeof TranslationSettingsModule => isRecord(value) && typeof value['parseTranslationSettings'] === 'function';

function load<T>(file: string, check: (value: unknown) => value is T): T {
  assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
  const loaded = loadRenderer(file);
  assert.ok(check(loaded), `${file} exports what this test calls`);
  return loaded;
}

const { createTranslationResolver, parseTranslationCall, writeTranslationText, removeTranslationText } = load('src/editor/translationText.ts', isText);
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

test('a translation call is a plain name called with exactly one string literal', () => {
  assert.deepEqual(parseTranslationCall('t("nav.home")'), { callee: 't', key: 'nav.home' });
  assert.deepEqual(parseTranslationCall(" txt('a.b') "), { callee: 'txt', key: 'a.b' });
  assert.deepEqual(parseTranslationCall('translate(`x`)'), { callee: 'translate', key: 'x' });
  for (const code of [
    't(key)',
    't("a", 1)',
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

test('key first: an empty string inherits too, is written in place and keeps its quote', async () => {
  const text = await resolved(keyFirst, 'en', 'txt("nav.single")');
  assert.deepEqual([text.value, text.state, text.write?.kind, text.reset], ['Einzel', 'inherited', 'replace', undefined]);
  assert.equal(written(keyFirst, text, "It's single"), KEY_FIRST.replace("en: ''", "en: 'It\\'s single'"));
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
  // An empty object takes its first entry.
  const french = await resolved(recipe, 'fr', "t('page.title')");
  assert.equal(written(recipe, french, 'Bienvenue'), RECIPE_UI.replace('fr: {},', 'fr: { "page.title": "Bienvenue" },'));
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
  'export const t = (key: string) => key;',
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
    'src/i18n/index.ts': "const all = import.meta.glob('./messages/*/common.json', { eager: true });\nexport const t = (key: string) => key;\n",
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
  const settings = { functions: undefined, dictionary: 'src/locales/{locale}.yaml' };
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
  const settings = { functions: ['t'], dictionary: 'src/i18n/ui.ts' };
  assert.equal((await resolved(files, 'en', 't("nav.home")', { settings })).value, 'Home');
  assert.equal(await resolver(files, 'en', { settings }).resolve('tr("nav.home")'), undefined, 'a function the settings do not list');
});

test('the settings file is parsed at the boundary', () => {
  assert.deepEqual(parseTranslationSettings({ functions: ['t', 'txt'], dictionary: 'src/i18n/{locale}.json' }), {
    ok: true,
    value: { functions: ['t', 'txt'], dictionary: 'src/i18n/{locale}.json' },
  });
  assert.deepEqual(parseTranslationSettings({}), { ok: true, value: { functions: undefined, dictionary: undefined } });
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
  ];
  for (const input of bad) {
    assert.equal(parseTranslationSettings(input).ok, false, JSON.stringify(input));
  }
  assert.equal(readTranslationSettings('{ not json').ok, false);
});
