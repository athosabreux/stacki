// Goal: the words a component shows from a translation call it was not handed as one plain prop are editable on the
// canvas in the language shown: an item of a list the page sets (`segments={[{ type: "text", value:
// txt("about.linien1") }, …]}`, printed by a loop over the list), an item of a list the component defaults
// (`cardHeadings = [t("features.karte1", locale), …]`, printed by its place: `set:html={cardHeadings[0]}`), and a
// prop left to a default that is a call (`headingTop = t("features.zeile1", locale)`). Typing writes the dictionary
// entry of the canvas's language; the page and the component are never written.
// Method: components modelled on a real site (a heading of mixed text and image segments behind a condition in a
// loop, a feature section that defaults every text) are parsed by the real parser; the prop edits are built the way
// the desktop shell builds them, with the real translation reader over a project held in memory, and each target is
// checked for what it names and what a save writes. A JSDOM frame then proves that the frame finds an item's words
// in its own copy of the loop, and a text of an entry with a line break by its place.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const loadRenderer = require('../../helpers/rendererModule');

const dom = new JSDOM('<body></body>');
for (const name of ['document', 'window', 'HTMLElement', 'Node', 'Element', 'Text', 'Comment', 'NodeFilter']) {
  global[name] = name === 'document' ? dom.window.document : name === 'window' ? dom.window : dom.window[name];
}
const { parsePage } = require('#dist/electron/parse/astroParser.js');
const { canvasPropEdits } = loadRenderer('src/app/model/canvasPropText.ts');
const { besideTranslationDocument, translationPropReader, translationSession } = loadRenderer('src/app/model/canvasTranslationText.ts');
const { createTreeIndex } = loadRenderer('src/editor/editorTree.ts');
const { matchCanvasText } = loadRenderer('electron/preload/frameTextMatch.ts');

const ROOT = '/site';
const PAGE = 'src/pages/about.astro';
const DICTIONARY = 'src/i18n/ui.ts';
const HEADING = 'src/components/SectionHeadingFeatured.astro';
const FEATURES = 'src/components/SectionFeatures.astro';

const UI = [
  'export const ui = {',
  '  "about.linien1": { de: "Klare Linien", en: "Clean lines" },',
  '  "about.linien2": { de: "warme Materialien" },',
  '  "about.linien3": { de: "Klare Linien", en: "Clean lines" },',
  '  "alt.essbereich": { de: "Essbereich", en: "Dining area" },',
  '  "features.zeile1": { de: "Ein Ort", en: "A place" },',
  '  "features.tagline": { de: "gut&nbsp;gemacht", en: "well&nbsp;made" },',
  '  "features.karte1": { de: "Zeitloses<br>Interior", en: "Timeless<br>interior" },',
  '  "features.karte2": { de: "Mitten in der Altstadt" },',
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

// The heading of a real site: text segments and pictures mixed, the pictures behind a condition inside the loop.
const HEADING_SOURCE = [
  '---',
  'const { segments = [], variant = "h2" } = Astro.props;',
  '---',
  '<section>',
  '  <h2 class="heading">',
  '    {segments.map((s) =>',
  '      s.type === "image" ? (',
  '        <div class="img-mask"><img src={s.value.src} alt={s.value.alt ?? ""} /></div>',
  '      ) : (',
  '        <div class="display-inline">{s.value}</div>',
  '      )',
  '    )}',
  '  </h2>',
  '</section>',
].join('\n');

const FEATURES_SOURCE = [
  '---',
  'import { t } from "../i18n/ui";',
  'const {',
  '  locale = getLocaleFromUrl(Astro.url),',
  '  headingTop = t("features.zeile1", locale),',
  '  tagline = t("features.tagline", locale),',
  '  cardHeadings = [t("features.karte1", locale), t("features.karte2", locale), "Written here"],',
  '} = Astro.props;',
  '---',
  '<section>',
  '  <div class="top">{headingTop}</div>',
  '  <div class="tagline" set:html={tagline}></div>',
  '  <div class="card-1" set:html={cardHeadings[0]}></div>',
  '  <div class="card-2" set:html={cardHeadings[1]}></div>',
  '  <div class="card-3" set:html={cardHeadings[2]}></div>',
  '  <div class="card-9">{cardHeadings[9]}</div>',
  '</section>',
].join('\n');

const COMPONENTS = [
  {
    name: 'SectionHeadingFeatured',
    path: `${ROOT}/${HEADING}`,
    file: HEADING,
    schema: [
      { name: 'segments', type: 'code', codeKind: 'array', default: '[]', defaultExpr: true },
      { name: 'variant', type: 'enum', default: 'h2' },
    ],
  },
  {
    name: 'SectionFeatures',
    path: `${ROOT}/${FEATURES}`,
    file: FEATURES,
    schema: [
      { name: 'locale', type: 'string', default: 'getLocaleFromUrl(Astro.url)', defaultExpr: true },
      { name: 'headingTop', type: 'string', default: 't("features.zeile1", locale)', defaultExpr: true },
      { name: 'tagline', type: 'string', default: 't("features.tagline", locale)', defaultExpr: true },
      {
        name: 'cardHeadings',
        type: 'code',
        codeKind: 'array',
        default: '[t("features.karte1", locale), t("features.karte2", locale), "Written here"]',
        defaultExpr: true,
      },
    ],
  },
];

const FRONTMATTER = [
  '---',
  'const { locale } = Astro.props;',
  "import SectionHeadingFeatured from '../components/SectionHeadingFeatured.astro';",
  "import SectionFeatures from '../components/SectionFeatures.astro';",
  'import { bild } from "../lib/bilder";',
  'import { uebersetzer } from "../i18n/ui";',
  'const txt = uebersetzer(locale);',
  '---',
].join('\n');

const SEGMENTS =
  '[{ type: "text", value: txt("about.linien1") }, { type: "image", value: bild("hero-2", txt("alt.essbereich")) }, { type: "muted", value: txt("about.linien2") }, { type: "text", value: "Written here" }]';

const WORDS = {
  place: (text) => `${text.key} · ${text.locale}`,
  saved: (place, file) => `Updated ${place} in ${file}`,
  undo: 'Undo',
  sourceChanged: 'changed',
  readOnly: (text) => `${text.locale} cannot be added in ${text.file}`,
  settingsInvalid: (reason) => `settings: ${reason}`,
};

function parsed(text) {
  const result = parsePage(text, { locs: true });
  assert.equal(result.editable, true, 'the source parses');
  return result.model;
}

// The project in memory, and the prop edits of one page of it as the desktop shell builds them.
async function edits(body, current, ui = UI) {
  const source = `${FRONTMATTER}\n${body}\n`;
  const files = new Map([
    [PAGE, source],
    [DICTIONARY, ui],
    [HEADING, HEADING_SOURCE],
    [FEATURES, FEATURES_SOURCE],
  ]);
  const writes = [];
  const propWrites = [];
  const host = {
    readModule: async (fromFile, spec) => {
      const base = path.posix.join(path.posix.dirname(fromFile), spec);
      const file = [base, `${base}.ts`].find((candidate) => files.has(candidate));
      return file === undefined ? undefined : { file, text: files.get(file) };
    },
    readFile: async (file) => files.get(file),
    writeModule: async ({ file, before, after }) => {
      assert.equal(files.get(file), before, 'a write starts from the bytes the edit read');
      files.set(file, after);
      writes.push(file);
    },
  };
  const page = parsed(source);
  const tree = createTreeIndex(page.nodes);
  const document = {
    file: PAGE,
    source,
    nodes: page.nodes,
    pathFor: (id) => tree.path(id),
    apply: async () => assert.fail('the page is never written'),
    report: () => undefined,
  };
  const translations = {
    locales: () => ({ all: ['de', 'en'].map((code) => ({ code, names: [code] })), primary: 'de', current }),
    settingsIssue: { current: undefined },
  };
  const session = translationSession(document, host, translations, WORDS);
  const nothing = () => Promise.resolve(undefined);
  const readers = new Map();
  const defaultReader = async (component) => {
    if (!readers.has(component.file)) {
      const beside = besideTranslationDocument(component.file, files.get(component.file), host, WORDS, () => undefined);
      readers.set(
        component.file,
        translationPropReader({ document: beside, host, words: WORDS, session: translationSession(beside, host, translations, WORDS) }, nothing),
      );
    }
    return readers.get(component.file);
  };
  const found = await canvasPropEdits(document, {
    projectPath: ROOT,
    file: `${ROOT}/${PAGE}`,
    nodes: page.nodes,
    imports: page.imports,
    components: COMPONENTS,
    label: 'Component text',
    relative: (file) => file.slice(ROOT.length + 1),
    read: async (file) => parsed(files.get(file.slice(ROOT.length + 1))),
    setProp: (nodeId, prop, value) => propWrites.push({ nodeId, prop, value }),
    bound: translationPropReader({ document, host, words: WORDS, session }, nothing),
    boundDefault: async (component, expression) => (await defaultReader(component))(expression),
  });
  return { found, files, writes, propWrites, source };
}

// Each text as what it names, in the order of its key: the order the sites are read in is not what is promised.
const summary = (found) =>
  found
    .map((edit) => [edit.target.key.split(':').slice(2).join(':'), edit.target.value, edit.target.segment, edit.bound?.kind])
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
const byKey = (found, part) => found.find((edit) => edit.target.key.includes(part));

test('each item of a list of calls the page sets is its own text in the copy of the loop that prints it', async () => {
  const { found, files, writes, propWrites, source } = await edits(`<SectionHeadingFeatured variant="h1" segments={${SEGMENTS}} />`, 'en');
  const printed = `${HEADING}|0.0.0.0.1.0.0`;
  assert.deepEqual(summary(found), [
    [`segments:${printed}~0`, 'Clean lines', undefined, 'source'],
    [`segments:${printed}~2`, 'warme Materialien', undefined, 'source'],
  ]);
  const [first, inherited] = found;
  assert.deepEqual(
    [first.target.kind, first.target.tag, first.target.path, first.target.parent, first.target.from],
    ['element', 'div', printed, `${HEADING}|0.0.0.0.1.0`, 'prop'],
    'the words are the text of the loop\u2019s own element, inside the instance',
  );
  assert.equal(first.target.scope, inherited.target.scope);
  await first.apply('Clean lines');
  assert.deepEqual(writes, [], 'the same words write nothing');
  await first.apply('Clear lines');
  assert.equal(
    files.get(DICTIONARY),
    UI.replace('"about.linien1": { de: "Klare Linien", en: "Clean lines" }', '"about.linien1": { de: "Klare Linien", en: "Clear lines" }'),
  );
  // A language that inherits gets its own entry; the page keeps the call it holds.
  const { found: again, files: afresh } = await edits(`<SectionHeadingFeatured segments={${SEGMENTS}} />`, 'en');
  await again[1].apply('warm materials');
  assert.equal(afresh.get(DICTIONARY), UI.replace('{ de: "warme Materialien" }', '{ de: "warme Materialien", en: "warm materials" }'));
  assert.equal(files.get(PAGE), source);
  assert.deepEqual(propWrites, [], 'no attribute is written on the instance');
});

test('items that print the same words are left out of a loop, where a copy is found by its words', async () => {
  const twice = SEGMENTS.replace('txt("about.linien2")', 'txt("about.linien3")');
  const { found } = await edits(`<SectionHeadingFeatured segments={${twice}} />`, 'en');
  assert.deepEqual(summary(found), [], 'both print "Clean lines": neither could be told from the other');
  // Words written in the list, a picture, a list that is a name and an instance in a loop offer no text here.
  assert.deepEqual(summary((await edits('<SectionHeadingFeatured segments={[{ type: "text", value: "Written here" }]} />', 'en')).found), []);
  assert.deepEqual(summary((await edits('<SectionHeadingFeatured segments={liste} />', 'en')).found), []);
  assert.deepEqual(summary((await edits(`{[1, 2].map(() => <SectionHeadingFeatured segments={${SEGMENTS}} />)}`, 'en')).found), []);
  assert.deepEqual(summary((await edits('<SectionHeadingFeatured />', 'en')).found), [], 'an empty default list prints nothing');
});

test('a component\u2019s default calls are texts in the language shown, written to the dictionary and never to the instance', async () => {
  const { found, files, writes, propWrites } = await edits('<SectionFeatures />', 'en');
  assert.deepEqual(summary(found), [
    [`cardHeadings:${FEATURES}|0.2#0~0`, 'Timeless', 0, 'source'],
    [`cardHeadings:${FEATURES}|0.2#1~0`, 'interior', 1, 'source'],
    [`cardHeadings:${FEATURES}|0.3#0~1`, 'Mitten in der Altstadt', 0, 'source'],
    [`headingTop:${FEATURES}|0.0.0`, 'A place', undefined, 'source'],
    [`tagline:${FEATURES}|0.1#0`, 'well\u00A0made', 0, 'source'],
  ]);
  // Each text changes its own entry and nothing else; a line break and the component stay as they are. The canvas reads
  // the texts again after every write, so each is typed in a fresh reading here.
  for (const [part, typed, before, after] of [
    [':headingTop:', 'One place', 'en: "A place"', 'en: "One place"'],
    [':tagline:', 'well done & made', 'en: "well&nbsp;made"', 'en: "well done &amp; made"'],
    ['0.2#1~0', 'interiors', 'en: "Timeless<br>interior"', 'en: "Timeless<br>interiors"'],
    ['0.3#0~1', 'In the old town', '{ de: "Mitten in der Altstadt" }', '{ de: "Mitten in der Altstadt", en: "In the old town" }'],
  ]) {
    const fresh = await edits('<SectionFeatures />', 'en');
    await byKey(fresh.found, part).apply(typed);
    assert.equal(fresh.files.get(DICTIONARY), UI.replace(before, after), part);
    assert.deepEqual(fresh.writes, [DICTIONARY]);
    assert.equal(fresh.files.get(FEATURES), FEATURES_SOURCE, 'the component is not written');
    assert.deepEqual(fresh.propWrites, [], 'nor is the instance');
  }
  // A text of an entry printed as HTML reads the entry again before it writes, so a second edit made from the same
  // reading lands on the file as the first left it; a plain text typed from a stale reading is refused.
  await byKey(found, ':headingTop:').apply('One place');
  await byKey(found, ':tagline:').apply('well done');
  assert.equal(files.get(DICTIONARY), UI.replace('en: "A place"', 'en: "One place"').replace('en: "well&nbsp;made"', 'en: "well done"'));
  await assert.rejects(byKey(found, ':headingTop:').apply('Another place'), /changed/);
  assert.deepEqual(writes, [DICTIONARY, DICTIONARY]);
  assert.deepEqual(propWrites, []);
  // The primary language edits the source the others inherit.
  const german = await edits('<SectionFeatures />', 'de');
  assert.deepEqual(
    summary(german.found).map(([, value]) => value),
    ['Zeitloses', 'Interior', 'Mitten in der Altstadt', 'Ein Ort', 'gut\u00A0gemacht'],
  );
});

test('a prop the page sets is the page\u2019s: its default is not read, and a list the page sets replaces the default list', async () => {
  const { found, propWrites } = await edits('<SectionFeatures headingTop="Mine" tagline={txt("about.linien1")} cardHeadings={[txt("about.linien2")]} />', 'en');
  assert.deepEqual(summary(found), [
    [`cardHeadings:${FEATURES}|0.2#0~0`, 'warme Materialien', 0, 'source'],
    [`headingTop:${FEATURES}|0.0.0`, 'Mine', undefined, undefined],
    [`tagline:${FEATURES}|0.1#0`, 'Clean lines', 0, 'source'],
  ]);
  const mine = found.find((edit) => edit.target.value === 'Mine');
  await mine.apply('Mine now');
  assert.deepEqual(
    propWrites.map((write) => [write.prop, write.value]),
    [['headingTop', { type: 'string', value: 'Mine now' }]],
    'words written on the instance are the instance\u2019s',
  );
});

test('the frame finds an item\u2019s words in its own copy of the loop, and a text of an entry with a line break by its place', async () => {
  const { found } = await edits(`<SectionHeadingFeatured segments={${SEGMENTS}} />\n<SectionFeatures />`, 'en');
  const [first, inherited] = found.filter((edit) => edit.target.key.includes(':segments:'));
  const host = document.createElement('section');
  host.setAttribute('data-avb-p', `${first.target.scope} ${HEADING}|0`);
  host.innerHTML =
    '<h2><div class="display-inline">Clean lines</div><div class="img-mask"><img></div><div class="display-inline">warme Materialien</div><div class="display-inline">Written here</div></h2>';
  const copies = [...host.querySelectorAll('.display-inline')];
  copies.forEach((copy) => copy.setAttribute('data-avb-p', first.target.parent));
  const card = document.createElement('div');
  card.innerHTML = 'Timeless<br>interior';
  const cards = found.filter((edit) => edit.target.key.includes(':cardHeadings:') && edit.target.key.endsWith('~0'));
  card.setAttribute('data-avb-p', cards[0].target.parent);
  document.body.append(host, card);
  try {
    assert.deepEqual(
      matchCanvasText(first.target, copies[0])?.nodes.map((node) => node.data),
      ['Clean lines'],
    );
    assert.equal(matchCanvasText(first.target, copies[1]), undefined, 'another copy prints other words');
    assert.deepEqual(
      matchCanvasText(inherited.target, copies[1])?.nodes.map((node) => node.data),
      ['warme Materialien'],
    );
    assert.equal(matchCanvasText(first.target, copies[2]), undefined, 'words written in the list are not a translation\u2019s');
    assert.equal(matchCanvasText(inherited.target, copies[2]), undefined);
    assert.deepEqual(
      cards.map((edit) => matchCanvasText(edit.target, card)?.nodes.map((node) => node.data)),
      [['Timeless'], ['interior']],
    );
  } finally {
    host.remove();
    card.remove();
  }
});
