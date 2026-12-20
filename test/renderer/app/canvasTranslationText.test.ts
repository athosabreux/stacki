// Goal: a translation call a page prints (`{txt("nav.home")}`, `set:html={txt("hero.title")}`) or feeds a prop with
// (`heading={t("card.title")}`, a list of them, a component's own default `t("card.title", locale)`) is a
// text of the canvas in the language the canvas shows; typing writes that language's entry of the dictionary as one
// undo step, an inherited text typed over gets its own entry, the same words write nothing, and a language the editor
// cannot add an entry for is refused by name. The Settings panel's field says the same about the same text.
// Method: the real canvas planner (canvasTranslationText.ts) over a project held in memory, with a host that keeps an
// undo history the way Desktop's does. The page's tree is written by hand (an expression node inside its element, at
// its place in the source), so the suite needs no parser build. Every write is compared with the exact file text.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import type * as CanvasTranslationModule from '../../../src/app/model/canvasTranslationText.ts';
import type * as FieldModule from '../../../src/app/model/translationFieldModel.ts';
import type { BoundTextHost } from '../../../src/app/model/canvasBoundText.ts';
import type { TranslationLocales, TranslationText } from '../../../src/editor/translationText.ts';
import type { CanvasSourceNode } from '../../../src/features/preview/canvasTextSource.ts';
import type { CanvasTextDocument } from '../../../src/features/preview/useCanvasText.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isCanvas = (value: unknown): value is typeof CanvasTranslationModule =>
  isRecord(value) && typeof value['canvasTranslationEdits'] === 'function' && typeof value['translationPropReader'] === 'function';
const isField = (value: unknown): value is typeof FieldModule => isRecord(value) && typeof value['translationField'] === 'function';

function load<T>(file: string, check: (value: unknown) => value is T): T {
  assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
  const loaded = loadRenderer(file);
  assert.ok(check(loaded), `${file} exports what this test calls`);
  return loaded;
}

const {
  canvasTranslationEdits,
  translationPropReader,
  translationSession,
  besideTranslationDocument,
  instancePasses,
  resetTranslation,
  commitTranslation,
  commitFreshTranslation,
  resetFreshTranslation,
} = load('src/app/model/canvasTranslationText.ts', isCanvas);
const { translationField, expressionProps, pageSourceNow, defaultExpressionProps, readPropTranslations, translationPlainWords } = load(
  'src/app/model/translationFieldModel.ts',
  isField,
);

const PAGE = 'src/pages/index.astro';
const DICTIONARY = 'src/i18n/ui.ts';

const WORDS: CanvasTranslationModule.TranslationWords = {
  place: (text) => (text.state === 'inherited' ? `${text.key} · ${text.locale} < ${text.primary}` : `${text.key} · ${text.locale}`),
  saved: (place, file) => `Updated ${place} in ${file}`,
  undo: 'Undo',
  sourceChanged: 'changed',
  readOnly: (text) => `${text.locale} cannot be added in ${text.file}`,
  settingsInvalid: (reason) => `settings: ${reason}`,
};

const UI = [
  'export const ui = {',
  '  "nav.home": { de: "Start", en: "Home" },',
  '  "nav.about": { de: "Über uns" },',
  '  "card.title": { de: "Karte", en: "Card" },',
  '};',
  'export const uebersetzer = (locale: string) => (key: keyof typeof ui) => ui[key][locale] ?? ui[key].de;',
  '',
].join('\n');

const FRONTMATTER = ['---', "import { uebersetzer } from '../i18n/ui';", 'const txt = uebersetzer(Astro.currentLocale);', '---', ''].join('\n');

function locales(current: string, codes: readonly string[] = ['de', 'en']): TranslationLocales {
  return { all: codes.map((code) => ({ code, names: [code] })), primary: 'de', current };
}

// A page of paragraphs, each printing one expression: the source, and the tree the canvas would be given for it.
function pageOf(expressions: readonly string[], frontmatter = FRONTMATTER): { readonly source: string; readonly nodes: readonly CanvasSourceNode[] } {
  let source = frontmatter;
  const nodes: CanvasSourceNode[] = [];
  for (const [index, expression] of expressions.entries()) {
    const start = source.length + '<p>'.length;
    source += `<p>{${expression}}</p>\n`;
    const printed: CanvasSourceNode = { id: `n${index}.0`, kind: 'expr', start, end: start + expression.length + 2 };
    nodes.push({ id: `n${index}`, kind: 'element', name: 'p', children: [printed] });
  }
  return { source, nodes };
}

interface Project {
  readonly files: Map<string, string>;
  readonly history: { readonly file: string; readonly before: string; readonly after: string }[];
  readonly reports: string[];
  /** The project's own memory of its last complaint about the settings file, as a window keeps one. */
  readonly settingsIssue: { current: string | undefined };
  readonly host: BoundTextHost;
  readonly redo: () => void;
  readonly document: CanvasTextDocument;
}

function project(page: ReturnType<typeof pageOf>, extra: Readonly<Record<string, string>> = { [DICTIONARY]: UI }): Project {
  const files = new Map<string, string>([[PAGE, page.source], ...Object.entries(extra)]);
  const history: Project['history'] = [];
  const undone: Project['history'] = [];
  const reports: string[] = [];
  const host: BoundTextHost = {
    readModule: (fromFile, spec) => {
      const base = path.posix.join(path.posix.dirname(fromFile), spec);
      const file = [base, `${base}.ts`].find((candidate) => files.has(candidate));
      const text = file === undefined ? undefined : files.get(file);
      return Promise.resolve(file === undefined || text === undefined ? undefined : { file, text });
    },
    readFile: (file) => Promise.resolve(files.get(file)),
    writeModule: ({ file, before, after }) => {
      assert.equal(files.get(file), before, 'a write starts from the bytes the edit read');
      files.set(file, after);
      history.push({ file, before, after });
      return Promise.resolve();
    },
    undo: () => {
      const last = history.pop();
      assert.ok(last !== undefined, 'there is a step to undo');
      files.set(last.file, last.before);
      undone.push(last);
      return Promise.resolve();
    },
  };
  const redo = (): void => {
    const next = undone.pop();
    assert.ok(next !== undefined, 'there is a step to redo');
    assert.equal(files.get(next.file), next.before, 'a redo starts from the bytes its step started from');
    files.set(next.file, next.after);
    history.push(next);
  };
  const document: CanvasTextDocument = {
    file: PAGE,
    projectPath: '/project',
    source: page.source,
    nodes: page.nodes,
    pathFor: (id) => id.replace(/^n/, ''),
    apply: (next) => {
      history.push({ file: PAGE, before: files.get(PAGE) ?? '', after: next });
      files.set(PAGE, next);
      return Promise.resolve();
    },
    report: (message) => reports.push(message),
    loadContent: () => Promise.resolve([]),
  };
  return { files, history, reports, settingsIssue: { current: undefined }, host, redo, document };
}

function edits(target: Project, shown: TranslationLocales | undefined) {
  const session = translationSession(target.document, target.host, { locales: () => shown, settingsIssue: target.settingsIssue }, WORDS);
  return canvasTranslationEdits(target.document, target.host, WORDS, session);
}

test('each translation the page prints is one canvas text in the language shown, written to that language’s entry', async () => {
  const target = project(pageOf(['txt("nav.home")', 'txt("nav.about")', 'txt(key)', 'card.title']));
  const [home, about, ...rest] = await edits(target, locales('en'));
  assert.ok(home !== undefined && about !== undefined);
  assert.equal(rest.length, 0, 'a dynamic key and a plain path are not translation texts');
  assert.deepEqual([home.target.value, home.target.path, home.target.parent], ['Home', '0.0', '0']);
  assert.deepEqual(home.bound, { kind: 'source', expression: 'nav.home · en', file: DICTIONARY, uses: 1 });
  await home.apply('Homepage');
  assert.equal(target.files.get(DICTIONARY), UI.replace('en: "Home"', 'en: "Homepage"'));
  assert.equal(target.history.length, 1, 'one write, one undo step');
  await target.host.undo?.();
  assert.equal(target.files.get(DICTIONARY), UI, 'undo restores every byte');
});

test('an inherited text shows the primary language’s words; typing creates the entry, the same words write nothing', async () => {
  const target = project(pageOf(['txt("nav.about")']));
  const [about] = await edits(target, locales('en'));
  assert.ok(about !== undefined);
  assert.equal(about.target.value, 'Über uns');
  assert.deepEqual(about.bound, { kind: 'source', expression: 'nav.about · en < de', file: DICTIONARY, uses: 1 });
  await about.apply('Über uns');
  assert.equal(target.history.length, 0, 'looking at an inherited text never creates an entry');
  await about.apply('About us');
  assert.equal(target.files.get(DICTIONARY), UI.replace('{ de: "Über uns" }', '{ de: "Über uns", en: "About us" }'));
  // The primary language edits the source the others inherit.
  const primary = project(pageOf(['txt("nav.about")']));
  const [source] = await edits(primary, locales('de'));
  await source?.apply('Über uns alle');
  assert.equal(primary.files.get(DICTIONARY), UI.replace('"Über uns"', '"Über uns alle"'));
});

test('a text used twice says so, a text in a loop is left alone, and a site in one language has no translation texts', async () => {
  const twice = project(pageOf(['txt("nav.home")', 'txt("nav.home")']));
  const found = await edits(twice, locales('en'));
  assert.deepEqual(
    found.map((edit) => (edit.bound?.kind === 'source' ? edit.bound.uses : undefined)),
    [2, 2],
  );
  const page = pageOf(['txt("nav.home")']);
  const looped = project({ source: page.source, nodes: [{ id: 'n9', kind: 'map', head: 'items.map((item) => (', children: page.nodes }] });
  assert.deepEqual(await edits(looped, locales('en')), []);
  assert.deepEqual(await edits(project(page), undefined), []);
});

test('a language the dictionary has no part for is refused by name and never written', async () => {
  const perLanguage = [
    'export const ui = {',
    '  de: { "nav.home": "Start" },',
    '};',
    'export const uebersetzer = (locale: string) => (key: string) => ui[locale]?.[key] ?? ui.de[key];',
    '',
  ].join('\n');
  const target = project(pageOf(['txt("nav.home")']), { [DICTIONARY]: perLanguage });
  const [home] = await edits(target, locales('en'));
  assert.ok(home !== undefined);
  assert.deepEqual(home.bound, { kind: 'blocked', expression: 'nav.home · en < de', file: DICTIONARY, reason: 'missing' });
  assert.equal(home.target.value, '', 'a text that cannot be written has no words to match');
  await assert.rejects(home.apply('Home'), /en cannot be added in src\/i18n\/ui\.ts/);
  assert.equal(target.files.get(DICTIONARY), perLanguage);
});

test('a write is refused when the dictionary changed after the canvas read it', async () => {
  const target = project(pageOf(['txt("nav.home")']));
  const [home] = await edits(target, locales('en'));
  target.files.set(DICTIONARY, UI.replace('"Home"', '"Homepage"'));
  await assert.rejects(home?.apply('Welcome') ?? Promise.resolve(), /changed/);
  assert.equal(target.history.length, 0);
});

test('a dictionary in the page’s own frontmatter is written through the page’s history', async () => {
  const frontmatter = [
    '---',
    'const ui = { "nav.home": { de: "Start", en: "Home" } };',
    'const txt = (key: keyof typeof ui) => ui[key][Astro.currentLocale];',
    '---',
    '',
  ].join('\n');
  const page = pageOf(['txt("nav.home")'], frontmatter);
  const target = project(page, {});
  const [home] = await edits(target, locales('en'));
  assert.ok(home !== undefined);
  assert.deepEqual(home.bound, { kind: 'source', expression: 'nav.home · en', file: '', uses: 1 });
  await home.apply('Homepage');
  assert.equal(target.files.get(PAGE), page.source.replace('en: "Home"', 'en: "Homepage"'));
});

test('a prop fed by a translation call is read as one; any other binding goes to the reader it had', async () => {
  const target = project(pageOf(['txt("nav.home")']));
  const session = translationSession(target.document, target.host, { locales: () => locales('en'), settingsIssue: target.settingsIssue }, WORDS);
  const asked: string[] = [];
  const read = translationPropReader({ document: target.document, host: target.host, words: WORDS, session }, (expression) => {
    asked.push(expression);
    return Promise.resolve(undefined);
  });
  const card = await read('txt("card.title")');
  assert.deepEqual([card?.value, card?.bound], ['Card', { kind: 'source', expression: 'card.title · en', file: DICTIONARY, uses: 1 }]);
  await card?.apply('Card title');
  assert.equal(target.files.get(DICTIONARY), UI.replace('en: "Card"', 'en: "Card title"'));
  assert.equal(await read('card.title'), undefined);
  assert.deepEqual(asked, ['card.title'], 'only what is no translation call reaches the other reader');
});

test('Reset removes the language’s entry as one undo step', async () => {
  const target = project(pageOf(['txt("nav.home")']));
  const session = translationSession(target.document, target.host, { locales: () => locales('en'), settingsIssue: target.settingsIssue }, WORDS);
  const text = await session.resolve('txt("nav.home")');
  assert.ok(text !== undefined);
  await resetTranslation({ document: target.document, host: target.host, words: WORDS, text });
  assert.equal(target.files.get(DICTIONARY), UI.replace('{ de: "Start", en: "Home" }', '{ de: "Start" }'));
  assert.equal(target.history.length, 1);
});

test('a settings file that does not parse is said once and the texts are read without it', async () => {
  const target = project(pageOf(['txt("nav.home")']), { [DICTIONARY]: UI, '.stacki/i18n.json': '{ "functions": "txt" }' });
  assert.equal((await edits(target, locales('en'))).length, 1);
  assert.equal((await edits(target, locales('en'))).length, 1);
  assert.deepEqual(target.reports, ['settings: i18n.json functions: expected a list of names']);
});

test('the Settings panel’s field says whose words it shows and offers Reset only where there is an entry to remove', async () => {
  const translate: Parameters<typeof translationField>[2] = (key, values) => `${key}${values === undefined ? '' : ` ${JSON.stringify(values)}`}`;
  const target = project(pageOf(['txt("nav.home")']));
  const actions = { commit: () => Promise.resolve('written' as const), reset: () => undefined };
  const fieldFor = async (current: string, expression: string, codes?: readonly string[]) => {
    const session = translationSession(target.document, target.host, { locales: () => locales(current, codes), settingsIssue: target.settingsIssue }, WORDS);
    const text: TranslationText | undefined = await session.resolve(expression);
    assert.ok(text !== undefined);
    return translationField(text, WORDS, translate, actions);
  };
  const own = await fieldFor('en', 'txt("nav.home")');
  assert.deepEqual([own.value, own.state, own.note], ['Home', 'own', 'shell.translation.own {"language":"English"}']);
  assert.equal(own.onReset, actions.reset);
  assert.equal(own.onCommit, actions.commit);
  const inherited = await fieldFor('en', 'txt("nav.about")');
  assert.deepEqual(
    [inherited.value, inherited.state, inherited.note, inherited.onReset],
    ['Über uns', 'inherited', 'shell.translation.inherited {"primary":"Deutsch"}', undefined],
  );
  const primary = await fieldFor('de', 'txt("nav.home")');
  assert.deepEqual([primary.state, primary.note, primary.onReset], ['primary', 'shell.translation.primary {"language":"Deutsch"}', undefined]);
  assert.equal(primary.tip, 'shell.translation.tip {"key":"nav.home","file":"src/i18n/ui.ts"}');
});

test('only props set to an expression can be a translation call', () => {
  assert.deepEqual(
    expressionProps({
      heading: { type: 'expr', value: 't("a")' },
      text: { type: 'string', value: 't("a")' },
      on: { type: 'bare' },
      rest: { type: 'spread', value: 'props' },
      empty: { type: 'expr', value: ' ' },
    }),
    [{ name: 'heading', expression: 't("a")' }],
  );
  assert.deepEqual(expressionProps(undefined), []);
});

test('an edit, its Undo and its Redo each leave exactly the bytes they should, for a replaced and for an added entry', async () => {
  const target = project(pageOf(['txt("nav.home")', 'txt("nav.about")']));
  const [home, about] = await edits(target, locales('en'));
  assert.ok(home !== undefined && about !== undefined);
  const replaced = UI.replace('en: "Home"', 'en: "Homepage"');
  await home.apply('Homepage');
  assert.equal(target.files.get(DICTIONARY), replaced);
  await target.host.undo?.();
  assert.equal(target.files.get(DICTIONARY), UI);
  target.redo();
  assert.equal(target.files.get(DICTIONARY), replaced);
  // The catalog is read again after a write (the host asks for it); the next edit is made against the new bytes.
  const [, aboutNow] = await edits(target, locales('en'));
  assert.ok(aboutNow !== undefined);
  const added = replaced.replace('{ de: "Über uns" }', '{ de: "Über uns", en: "About us" }');
  await aboutNow.apply('About us');
  assert.equal(target.files.get(DICTIONARY), added);
  await target.host.undo?.();
  assert.equal(target.files.get(DICTIONARY), replaced);
  await target.host.undo?.();
  assert.equal(target.files.get(DICTIONARY), UI);
  target.redo();
  target.redo();
  assert.equal(target.files.get(DICTIONARY), added);
  // A text read before the other edit is stale, and is refused instead of written over the newer bytes.
  await assert.rejects(about.apply('Stale'), /changed/);
  assert.equal(target.files.get(DICTIONARY), added);
});

test('two quick edits from the Settings panel are each written against the file as the one before left it', async () => {
  const target = project(pageOf(['txt("nav.home")']));
  const fresh = (expression: string) => ({
    document: target.document,
    host: target.host,
    translations: { locales: () => locales('en'), settingsIssue: target.settingsIssue },
    words: WORDS,
    expression,
  });
  // Both edits are asked for before the panel could have read the first one's result.
  const stale = await translationSession(target.document, target.host, { locales: () => locales('en'), settingsIssue: target.settingsIssue }, WORDS).resolve(
    'txt("nav.home")',
  );
  assert.ok(stale !== undefined);
  await commitFreshTranslation({ ...fresh('txt("nav.home")'), value: 'Homepage' });
  await commitFreshTranslation({ ...fresh('txt("nav.home")'), value: 'Welcome home' });
  assert.equal(target.files.get(DICTIONARY), UI.replace('en: "Home"', 'en: "Welcome home"'));
  assert.equal(target.history.length, 2);
  // The same edit against the text read before either write is what used to be refused.
  await assert.rejects(commitTranslation({ document: target.document, host: target.host, words: WORDS, text: stale, value: 'Third' }), /changed/);
  // An added entry, then its Reset, then a Reset with nothing left to remove: one step each, and none for the last.
  await commitFreshTranslation({ ...fresh('txt("nav.about")'), value: 'About us' });
  await resetFreshTranslation(fresh('txt("nav.about")'));
  await resetFreshTranslation(fresh('txt("nav.about")'));
  assert.equal(target.files.get(DICTIONARY), UI.replace('en: "Home"', 'en: "Welcome home"'));
  assert.equal(target.history.length, 4);
  await assert.rejects(commitFreshTranslation({ ...fresh('other("x")'), value: 'x' }), /changed/, 'an expression that is no translation any more');
});

test('an entry that holds no words is the language’s own: what the canvas and the field show follows the site’s fallback', async () => {
  const empty = UI.replace('"nav.about": { de: "Über uns" }', '"nav.about": { de: "Über uns", en: "" }');
  const fieldOf = async (target: Project) => {
    const session = translationSession(target.document, target.host, { locales: () => locales('en'), settingsIssue: target.settingsIssue }, WORDS);
    const text = await session.resolve('txt("nav.about")');
    assert.ok(text !== undefined);
    return translationField(text, WORDS, (key) => key, { commit: () => Promise.resolve('written' as const), reset: () => undefined });
  };
  // `??` does not fall through an empty string: the page shows nothing there, so the canvas has no words to find.
  const nullish = project(pageOf(['txt("nav.about")']), { [DICTIONARY]: empty });
  assert.deepEqual(await edits(nullish, locales('en')), []);
  const strict = await fieldOf(nullish);
  assert.deepEqual([strict.value, strict.placeholder, strict.state, strict.onReset === undefined], ['', '', 'own', false]);
  // `||` does: the page shows the primary's words in the entry's place, and those are the ones to find.
  const falsyUi = empty.replace('ui[key][locale] ?? ui[key].de', 'ui[key][locale] || ui[key].de');
  assert.notEqual(falsyUi, empty);
  const target = project(pageOf(['txt("nav.about")']), { [DICTIONARY]: falsyUi });
  const [about] = await edits(target, locales('en'));
  assert.ok(about !== undefined);
  assert.equal(about.target.value, 'Über uns');
  await about.apply('Über uns');
  assert.equal(target.history.length, 0, 'typing the shown words back writes nothing');
  const field = await fieldOf(target);
  assert.deepEqual([field.value, field.placeholder, field.state, field.onReset === undefined], ['', 'Über uns', 'own', false]);
  await about.apply('About us');
  assert.equal(target.files.get(DICTIONARY), falsyUi.replace('en: ""', 'en: "About us"'));
});

test('two writes in a row to a dictionary kept in the page itself: the second is made against what the first left', async () => {
  const frontmatter = [
    '---',
    'const ui = { "nav.home": { de: "Start", en: "Home" }, "nav.about": { de: "Über uns" } };',
    'const txt = (key: keyof typeof ui) => ui[key][Astro.currentLocale] || ui[key].de;',
    '---',
    '',
  ].join('\n');
  const page = pageOf(['txt("nav.home")', 'txt("nav.about")'], frontmatter);
  const target = project(page, {});
  // The app's copy of the page stays a render behind: it still shows the text the first write was made against.
  const shownByApp = page.source;
  let written: FieldModule.PageWrite | undefined;
  const fresh = (expression: string) => {
    const source = pageSourceNow(shownByApp, written);
    return {
      document: {
        ...target.document,
        source,
        apply: async (next: string, position: number) => {
          await target.document.apply(next, position);
          written = { from: source, to: next };
        },
      },
      host: target.host,
      translations: { locales: () => locales('en'), settingsIssue: target.settingsIssue },
      words: WORDS,
      expression,
    };
  };
  await commitFreshTranslation({ ...fresh('txt("nav.home")'), value: 'Homepage' });
  await commitFreshTranslation({ ...fresh('txt("nav.about")'), value: 'About us' });
  assert.equal(target.files.get(PAGE), page.source.replace('en: "Home"', 'en: "Homepage"').replace('{ de: "Über uns" }', '{ de: "Über uns", en: "About us" }'));
  // What the remembered write prevents: read from the app's stale copy, the next edit is built on the page as it was
  // before the first one, and writing it would take the first edit back out.
  written = undefined;
  await commitFreshTranslation({ ...fresh('txt("nav.about")'), value: 'Again' });
  assert.equal(target.files.get(PAGE)?.includes('Homepage'), false, 'the stale reading loses the first edit');
  // A text the app shows that is not the one written against is newer (another edit, an Undo) and is taken as it is.
  assert.equal(pageSourceNow('newer', { from: 'old', to: 'written' }), 'newer');
  assert.equal(pageSourceNow('old', { from: 'old', to: 'written' }), 'written');
  assert.equal(pageSourceNow('old', undefined), 'old');
});

test('a language that is another one’s object under a second name is refused by name on the canvas', async () => {
  const aliased = [
    'const de = { "nav.home": "Start" };',
    'export const ui = { de, en: de };',
    'export const uebersetzer = (locale: string) => (key: string) => ui[locale][key] ?? ui.de[key];',
    '',
  ].join('\n');
  const target = project(pageOf(['txt("nav.home")']), { [DICTIONARY]: aliased });
  const [home] = await edits(target, locales('en'));
  assert.ok(home !== undefined);
  assert.deepEqual(home.bound, { kind: 'blocked', expression: 'nav.home · en < de', file: DICTIONARY, reason: 'missing' });
  await assert.rejects(home.apply('Home'), /en cannot be added/);
  assert.equal(target.files.get(DICTIONARY), aliased);
});

// A real site's shapes: `t(key, locale)` with a German fallback, a factory, entries that hold inline markup because the
// page prints them as HTML, a page that hands a list of calls to a component, a component that defaults to calls.
const SITE_UI = [
  'export const ui = {',
  '  "about.linien1": { de: "Klare Linien", en: "Clean lines" },',
  '  "about.linien2": { de: "warme Materialien" },',
  '  "alt.essbereich": { de: "Essbereich mit Holztisch", en: "Dining area" },',
  '  "features.karte1": { de: "Zeitloses<br>Interior", en: "Timeless<br>interior" },',
  '  "features.karte2": { de: "Mitten in der Altstadt" },',
  '  "features.zeile1": { de: "Ein Ort", en: "A place" },',
  `  "start.titel": { de: 'Entdecken Sie Luzern – <span class="text-style-muted">Schritt für Schritt</span> vom Seeufer', en: 'Discover Lucerne – <span class="text-style-muted">step by step</span> from the lake' },`,
  '  "start.block": { de: "<p>Ein Absatz</p>" },',
  '} as const;',
  'export function t(schluessel: keyof typeof ui, locale: string): string {',
  '  const eintrag = ui[schluessel] as Record<string, string>;',
  '  return eintrag[locale] || eintrag.de;',
  '}',
  'export function uebersetzer(locale: string) {',
  '  return (schluessel: keyof typeof ui) => t(schluessel, locale);',
  '}',
  '',
].join('\n');

const SITE_FRONTMATTER = [
  '---',
  'const { locale } = Astro.props;',
  "import { uebersetzer } from '../i18n/ui';",
  'const txt = uebersetzer(locale);',
  '---',
  '',
].join('\n');

const COMPONENT = 'src/components/SectionFeatures.astro';
const COMPONENT_SOURCE = [
  '---',
  'import { t } from "../i18n/ui";',
  'const {',
  '  locale = getLocaleFromUrl(Astro.url),',
  '  headingTop = t("features.zeile1", locale),',
  '  cardHeadings = [t("features.karte1", locale), t("features.karte2", locale)],',
  '} = Astro.props;',
  '---',
  '<div>{headingTop}</div>',
  '',
].join('\n');

const SEGMENTS =
  '[{ type: "text", value: txt("about.linien1") }, { type: "image", value: bild("hero-2", txt("alt.essbereich")) }, { type: "muted", value: txt("about.linien2") }, { type: "text", value: txt("about.linien1") + "!" }]';

function site(expressions: readonly string[] = []): Project {
  return project(pageOf(expressions, SITE_FRONTMATTER), { [DICTIONARY]: SITE_UI, [COMPONENT]: COMPONENT_SOURCE });
}

const translate = (key: string, values?: Readonly<Record<string, unknown>>): string => (values === undefined ? key : `${key} ${JSON.stringify(values)}`);

test('a list of translation calls: each call is its own text, by the call as written; joined strings and other calls stay code', async () => {
  const target = site();
  const session = translationSession(target.document, target.host, { locales: () => locales('en'), settingsIssue: target.settingsIssue }, WORDS);
  const read = await readPropTranslations(SEGMENTS, session.resolve);
  assert.ok(read !== undefined);
  assert.equal(read.whole, undefined, 'a list is no one text');
  assert.deepEqual(
    [...read.inside].map(([call, text]) => [call, text.state, translationPlainWords(text)]),
    [
      ['txt("about.linien1")', 'own', 'Clean lines'],
      ['txt("alt.essbereich")', 'own', 'Dining area'],
      ['txt("about.linien2")', 'inherited', 'warme Materialien'],
    ],
  );
  assert.equal(read.inside.has('txt("about.linien1") + "!"'), false, 'a joined string is not looked up as one call');
  // One call is the whole value; code without a call reads nothing.
  const whole = await readPropTranslations('txt("about.linien1")', session.resolve);
  assert.deepEqual([whole?.whole?.value, whole?.inside.size], ['Clean lines', 0]);
  assert.equal(await readPropTranslations('[1, "two", other.thing, bild("hero-2")]', session.resolve), undefined);
});

test('the props an instance leaves to a default that is code are read in the component; a prop the page sets is the page\u2019s', () => {
  const schema = [
    { name: 'headingTop', default: 't("features.zeile1", locale)', defaultExpr: true },
    { name: 'cardHeadings', default: '[t("features.karte1", locale), t("features.karte2", locale)]', defaultExpr: true },
    { name: 'variant', default: 'h2' },
    { name: 'count', default: 3 },
    { name: 'empty', default: ' ', defaultExpr: true },
    { name: 'plain' },
  ];
  assert.deepEqual(defaultExpressionProps(schema, {}), [
    { name: 'headingTop', expression: 't("features.zeile1", locale)' },
    { name: 'cardHeadings', expression: '[t("features.karte1", locale), t("features.karte2", locale)]' },
  ]);
  assert.deepEqual(defaultExpressionProps(schema, { headingTop: { type: 'string', value: 'Mine' }, cardHeadings: { type: 'expr', value: '[]' } }), []);
  assert.deepEqual(defaultExpressionProps(undefined, undefined), []);
  // A spread may pass any prop: which defaults the instance shows is not known.
  assert.deepEqual(defaultExpressionProps(schema, { '...rest': { type: 'spread', value: 'rest' } }), []);
});

test('a component\u2019s default is read in its own file, written to the dictionary, and its field says the words are shared', async () => {
  const target = site();
  const beside = besideTranslationDocument(COMPONENT, COMPONENT_SOURCE, target.host, WORDS, (message) => target.reports.push(message));
  const translations = { locales: () => locales('en'), settingsIssue: target.settingsIssue };
  const session = translationSession(beside, target.host, translations, WORDS);
  // The page binds no `t`: the same call is code there, and a text in the component that imports it.
  const page = translationSession(target.document, target.host, translations, WORDS);
  assert.equal(await page.resolve('t("features.zeile1", locale)'), undefined);
  const text = await session.resolve('t("features.zeile1", locale)');
  assert.ok(text !== undefined);
  assert.deepEqual([text.state, text.value, text.file], ['own', 'A place', DICTIONARY]);
  const actions = { commit: () => Promise.resolve('written' as const), reset: () => undefined };
  const field = translationField(text, WORDS, translate, actions, { shared: true, html: false });
  assert.equal(field.note, 'shell.translation.own {"language":"English"}\nshell.translation.shared');
  assert.equal(field.onCommit, actions.commit, 'plain words are written as typed');
  await commitFreshTranslation({
    document: beside,
    host: target.host,
    translations,
    words: WORDS,
    expression: 't("features.zeile1", locale)',
    value: 'One place',
  });
  assert.equal(target.files.get(DICTIONARY), SITE_UI.replace('en: "A place"', 'en: "One place"'));
  assert.equal(target.files.get(COMPONENT), COMPONENT_SOURCE, 'the component is not written');
  assert.equal(target.files.get(PAGE), target.document.source, 'nor is the page');
  // An inherited item of the default list gets its own entry, and Reset takes it out again.
  const again = translationSession(beside, target.host, translations, WORDS);
  const defaults = await readPropTranslations('[t("features.karte1", locale), t("features.karte2", locale)]', again.resolve);
  assert.deepEqual(
    [...(defaults?.inside ?? [])].map(([call, item]) => [call, item.state]),
    [
      ['t("features.karte1", locale)', 'own'],
      ['t("features.karte2", locale)', 'inherited'],
    ],
  );
  const before = target.files.get(DICTIONARY) ?? '';
  await commitFreshTranslation({
    document: beside,
    host: target.host,
    translations,
    words: WORDS,
    expression: 't("features.karte2", locale)',
    value: 'In the old town',
  });
  assert.equal(target.files.get(DICTIONARY), before.replace('{ de: "Mitten in der Altstadt" }', '{ de: "Mitten in der Altstadt", en: "In the old town" }'));
  await resetFreshTranslation({ document: beside, host: target.host, translations, words: WORDS, expression: 't("features.karte2", locale)' });
  assert.equal(target.files.get(DICTIONARY), before, 'reset removes exactly what typing added');
});

test('a dictionary kept in the component itself is written through the host, never through the open page', async () => {
  const own = [
    '---',
    'const ui = { "card.title": { de: "Karte", en: "Card" } };',
    'const { locale = Astro.currentLocale } = Astro.props;',
    'const t = (key: keyof typeof ui, language: string) => ui[key][language] || ui[key].de;',
    'const { heading = t("card.title", locale) } = Astro.props;',
    '---',
    '<h2>{heading}</h2>',
    '',
  ].join('\n');
  const file = 'src/components/Card.astro';
  const target = project(pageOf([], SITE_FRONTMATTER), { [DICTIONARY]: SITE_UI, [file]: own });
  const beside = besideTranslationDocument(file, own, target.host, WORDS, (message) => target.reports.push(message));
  const translations = { locales: () => locales('en'), settingsIssue: target.settingsIssue };
  await commitFreshTranslation({ document: beside, host: target.host, translations, words: WORDS, expression: 't("card.title", locale)', value: 'Cards' });
  assert.equal(target.files.get(file), own.replace('en: "Card"', 'en: "Cards"'));
  assert.equal(target.files.get(PAGE), target.document.source, 'the open page keeps its text');
  assert.deepEqual(
    target.history.map((step) => step.file),
    [file],
    'one step, on the component',
  );
});

test('an entry with inline markup is a field of plain words: markup stays, typed markup characters become entities', async () => {
  const target = site();
  const session = translationSession(target.document, target.host, { locales: () => locales('en'), settingsIssue: target.settingsIssue }, WORDS);
  const committed: string[] = [];
  const actions = {
    commit: (value: string) => {
      committed.push(value);
      return Promise.resolve('written' as const);
    },
    reset: () => undefined,
  };
  const title = await session.resolve('txt("start.titel")');
  assert.ok(title !== undefined);
  const field = translationField(title, WORDS, translate, actions);
  assert.equal(field.value, 'Discover Lucerne – step by step from the lake', 'no tag is shown');
  assert.equal(field.note, 'shell.translation.own {"language":"English"}\nshell.translation.markupKept');
  await field.onCommit?.('Discover Lucerne – stride by stride from the lake & beyond');
  assert.deepEqual(committed, ['Discover Lucerne – <span class="text-style-muted">stride by stride</span> from the lake &amp; beyond']);
  assert.equal(translationPlainWords(title), 'Discover Lucerne – step by step from the lake', 'a row or a title reads the words');
  // A line break is shown as one and typed as one.
  const card = await session.resolve('txt("features.karte1")');
  assert.ok(card !== undefined);
  const cardField = translationField(card, WORDS, translate, actions);
  assert.equal(cardField.value, 'Timeless\ninterior');
  await cardField.onCommit?.('Timeless\ninteriors\nand more');
  assert.equal(committed[1], 'Timeless<br>interiors<br>and more');
  // A language that inherits takes the markup of the words it shows.
  const german = site();
  const inheritedSession = translationSession(
    german.document,
    german.host,
    { locales: () => locales('fr', ['de', 'en', 'fr']), settingsIssue: german.settingsIssue },
    WORDS,
  );
  const inherited = await inheritedSession.resolve('txt("start.titel")');
  assert.ok(inherited !== undefined);
  const inheritedField = translationField(inherited, WORDS, translate, actions);
  assert.deepEqual([inheritedField.state, inheritedField.value], ['inherited', 'Entdecken Sie Luzern – Schritt für Schritt vom Seeufer']);
  await inheritedField.onCommit?.('Entdecken Sie Luzern – pas à pas vom Seeufer');
  assert.equal(committed[2], 'Entdecken Sie Luzern – <span class="text-style-muted">pas à pas</span> vom Seeufer');
});

test('markup that is not inline is shown as its words, read-only, with the file to edit; words printed as HTML are escaped', async () => {
  const target = site();
  const session = translationSession(target.document, target.host, { locales: () => locales('de'), settingsIssue: target.settingsIssue }, WORDS);
  const actions = { commit: () => Promise.resolve('written' as const), reset: () => undefined };
  const block = await session.resolve('txt("start.block")');
  assert.ok(block !== undefined);
  const field = translationField(block, WORDS, translate, actions);
  assert.deepEqual([field.value, field.onCommit], ['Ein Absatz', undefined]);
  assert.equal(field.note, 'shell.translation.markupReadOnly {"tag":"<p>","file":"src/i18n/ui.ts"}');
  // Plain words where the place prints HTML (`set:html`, a prop the component prints as HTML).
  const committed: string[] = [];
  const plain = await session.resolve('txt("about.linien1")');
  assert.ok(plain !== undefined);
  const html = translationField(
    plain,
    WORDS,
    translate,
    {
      commit: (value) => {
        committed.push(value);
        return Promise.resolve('written' as const);
      },
      reset: () => undefined,
    },
    { shared: false, html: true },
  );
  assert.equal(html.value, 'Klare Linien');
  await html.onCommit?.('Klare <Linien> & Formen');
  assert.deepEqual(committed, ['Klare &lt;Linien&gt; &amp; Formen']);
  // What an instance hands its component: nothing, the request's own, or anything else; a spread may hand anything.
  const passes = instancePasses(
    { locale: { type: 'expr', value: 'locale' }, fixed: { type: 'string', value: 'en' }, other: { type: 'expr', value: 'pick()' } },
    (code) => code === 'locale',
  );
  assert.deepEqual(['locale', 'fixed', 'other', 'absent'].map(passes.passes), ['request', 'other', 'other', 'nothing']);
  assert.equal(instancePasses({ '...rest': { type: 'spread', value: 'rest' } }, () => true).passes('locale'), 'other');
});

// An element that prints one expression as its HTML, as the parser gives it: the attribute is on the node.
function htmlElement(id: string, name: string, expression: string): CanvasSourceNode {
  const node: CanvasSourceNode & { readonly props: Readonly<Record<string, { readonly type: 'expr'; readonly value: string }>> } = {
    id,
    kind: 'element',
    name,
    props: { 'set:html': { type: 'expr', value: expression } },
  };
  return node;
}

test('`set:html={txt("…")}` on an element: each text of the entry is a canvas text found by its place, markup left as written', async () => {
  const page = pageOf([], SITE_FRONTMATTER);
  const nodes = [
    htmlElement('n0', 'h1', 'txt("start.titel")'),
    htmlElement('n1', 'p', 'txt("about.linien1")'),
    htmlElement('n2', 'div', 'txt("start.block")'),
    htmlElement('n3', 'p', 'html'),
  ];
  const target = project({ source: page.source, nodes }, { [DICTIONARY]: SITE_UI });
  const found = await edits(target, locales('en'));
  assert.deepEqual(
    found.map((edit) => [edit.target.path, edit.target.parent, edit.target.tag, edit.target.segment, edit.target.value]),
    [
      ['0#0', '0', 'h1', 0, 'Discover Lucerne – '],
      ['0#1', '0', 'h1', 1, 'step by step'],
      ['0#2', '0', 'h1', 2, ' from the lake'],
      ['1#0', '1', 'p', 0, 'Clean lines'],
    ],
    'markup that is not inline, and any other expression, offer no text',
  );
  const muted = found[1];
  assert.ok(muted !== undefined);
  await muted.apply('one step <at> a time');
  assert.equal(target.files.get(DICTIONARY), SITE_UI.replace('>step by step</span>', '>one step &lt;at&gt; a time</span>'));
  await muted.apply('step by step');
  // A text without markup is written so that nothing typed becomes a tag.
  const again = await edits(target, locales('en'));
  const lines = again[3];
  assert.ok(lines !== undefined);
  await lines.apply('Clean & clear');
  assert.match(target.files.get(DICTIONARY) ?? '', /en: "Clean &amp; clear"/);
  // Inside a loop one attribute stands for every copy: left alone.
  const looped = project(
    { source: page.source, nodes: [{ id: 'n9', kind: 'map', head: 'items.map((item) => (', children: nodes }] },
    { [DICTIONARY]: SITE_UI },
  );
  assert.deepEqual(await edits(looped, locales('en')), []);
});

test('a prop fed by an entry with inline markup carries its texts, each with its own write', async () => {
  const target = site();
  const session = translationSession(target.document, target.host, { locales: () => locales('en'), settingsIssue: target.settingsIssue }, WORDS);
  const read = translationPropReader({ document: target.document, host: target.host, words: WORDS, session }, () => Promise.resolve(undefined));
  const title = await read('{txt("start.titel")}');
  assert.deepEqual(
    title?.runs?.map((run) => run.value),
    ['Discover Lucerne – ', 'step by step', ' from the lake'],
  );
  await title?.runs?.[2]?.apply(' from the lakeshore');
  assert.equal(target.files.get(DICTIONARY), SITE_UI.replace('</span> from the lake', '</span> from the lakeshore'));
  // Words without markup are one text, as before.
  assert.equal((await read('{txt("about.linien1")}'))?.runs, undefined);
});
