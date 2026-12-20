// Goal: in the Settings panel, a text that comes from a translation call is never shown as the call. On a real page
// the heading's `segments={[{ type: "text", value: txt("about.linien1") }, { type: "image", value: bild("hero-2",
// txt("alt.essbereich")) }, { type: "muted", value: txt("about.linien2") }]}` drew rows named "text / No alt text /
// muted" and a `value` field of code; a component's default `cardHeadings = [t("features.karte1", locale), …]` drew
// rows of code; an element's `alt={txt("alt.hero")}` and `set:html={txt("hero.title")}` sat in the Attributes
// section as code. Each must read as its words in the canvas's language, open as the translation's text field
// (typing writes the dictionary through the host, never the page), and still show its code behind the `{}` button.
//
// Method: components modelled on that site are read by the real scanner (dist parsePropSchema) and passed through
// the IPC boundary parser (parseField); the real PropsPanel, bundled with esbuild, is mounted in jsdom inside the
// real PropFieldExtrasContext, with a host that knows the calls as the desktop host hands them over
// (propFieldExtras.ts). Each case reads the rows and fields a person sees and what the host and the page were asked
// to write, including what must stay as it was: a joined string, a row of words, a list without a host.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');
const { parsePropSchema } = require('#dist/electron/parse/astroParser.js');
const { parseField } = require('#dist/shared/properties/propSchema.js');

const HEADING = [
  '---',
  'export type HeadingSegment =',
  '  | { type: "text" | "muted"; value: string }',
  '  | { type: "image"; value: Bild; imgClass?: string };',
  'interface Props {',
  '  segments: HeadingSegment[];',
  '  variant?: "h1" | "h2";',
  '}',
  'const { segments = [], variant = "h2" } = Astro.props;',
  '---',
  '<h2>{segments.map((s) => <div>{s.value}</div>)}</h2>',
].join('\n');

const FEATURES = [
  '---',
  'import { t } from "../i18n/ui";',
  'interface Props {',
  '  headingTop?: string;',
  '  cardHeadings?: string[];',
  '  locale?: string;',
  '}',
  'const {',
  '  locale = getLocaleFromUrl(Astro.url),',
  '  headingTop = t("features.zeile1", locale),',
  '  cardHeadings = [t("features.karte1", locale), t("features.karte2", locale)],',
  '} = Astro.props;',
  '---',
  '<div>{headingTop}</div>',
].join('\n');

const schemaOf = (name, source) => parsePropSchema(source).map((field, index) => parseField(JSON.parse(JSON.stringify(field)), `${name}[${index}]`));

const directory = repoPath('node_modules/.stacki-test/list-translation-rows');
fs.mkdirSync(directory, { recursive: true });
const entry = path.join(directory, 'entry.js');
fs.writeFileSync(
  entry,
  [
    `export { default as PropsPanel } from ${JSON.stringify(repoPath('src/features/props/PropsPanel.tsx'))};`,
    `export { PropFieldExtrasContext } from ${JSON.stringify(repoPath('src/features/props/propFieldExtras.ts'))};`,
    '',
  ].join('\n'),
);
const output = path.join(directory, 'bundle.cjs');
buildSync({
  entryPoints: [entry],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});
const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
global.window = dom.window;
global.document = dom.window.document;
for (const name of [
  'Node',
  'Element',
  'HTMLElement',
  'MutationObserver',
  'DOMRect',
  'Window',
  'KeyboardEvent',
  'MouseEvent',
  'FocusEvent',
  'PointerEvent',
  'CSS',
]) {
  if (dom.window[name] !== undefined) {
    global[name] = dom.window[name];
  }
}
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
global.ResizeObserver = dom.window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
dom.window.Range.prototype.getClientRects = () => [];
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
dom.window.avb = { listAssets: async () => ({ entries: [] }), onAssetsChanged: () => () => {}, resolveSourcePath: async () => ({ ok: false }) };
global.avb = dom.window.avb;
const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const ux = require(output);
require('../../helpers/popupDom.js').installPopupDOM(dom.window);

const root = createRoot(document.getElementById('root'));
const noop = () => {};
const BASE = {
  slotOptions: [],
  takesSlotText: false,
  tagOptions: [],
  projectClasses: [],
  layouts: [],
  bindContext: {},
  onSetProps: noop,
  onRenameProp: noop,
  onSetText: noop,
  onSetContent: noop,
  onSetInline: noop,
  onOpenCode: noop,
  onSetComment: noop,
};

// The dictionary as the host read it, in the canvas's language: each call's words, and what was typed into each.
function hostOf(words) {
  const written = [];
  const translation = (call) =>
    words[call] === undefined
      ? undefined
      : {
          value: words[call].value,
          placeholder: words[call].placeholder ?? '',
          state: words[call].state ?? 'own',
          note: `note of ${call}`,
          tip: `tip of ${call}`,
          ...(words[call].label === undefined ? {} : { label: words[call].label }),
          onCommit: (typed) => {
            written.push([call, typed]);
            return Promise.resolve('written');
          },
          onReset: undefined,
        };
  const fields = new Map(Object.keys(words).map((call) => [call, translation(call)]));
  const translations = {
    of: (expression) => fields.get(expression.trim()),
    within: (code) => [...fields].find(([call]) => code.includes(call))?.[1],
  };
  return { written, fields, translations };
}

function mount(node, schema, extras, allowAttrs = false) {
  const panel = { values: { ...node.props }, writes: [], render: noop };
  panel.render = () =>
    root.render(
      React.createElement(
        ux.PropFieldExtrasContext.Provider,
        { value: extras },
        React.createElement(ux.PropsPanel, {
          ...BASE,
          allowAttrs,
          schema,
          projectPath: '/site',
          node: { ...node, props: panel.values },
          onSetProp: (name, value, immediate) => {
            panel.writes.push({ name, value, immediate });
            const next = { ...panel.values };
            if (value === undefined) {
              delete next[name];
            } else {
              next[name] = value;
            }
            panel.values = next;
            panel.render();
          },
        }),
      ),
    );
  act(panel.render);
  return panel;
}

const expr = (value) => ({ type: 'expr', value });
const fieldOf = (name) => {
  const label = [...document.querySelectorAll('.prop-label')].find(
    (item) => item.textContent.trim() === name || item.closest('label')?.dataset.propName === name,
  );
  assert.ok(label, `a label for ${name}`);
  return label.closest('.props-field');
};
const rowsOf = (name) => [...fieldOf(name).querySelectorAll('.list-field-row')];
const rowWords = (name) => rowsOf(name).map((row) => row.querySelector('.list-field-text').textContent.trim());
const click = (element) =>
  act(() => {
    element.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true }));
    element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
const close = () => act(() => document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
async function typeAndLeave(textarea, text) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {
    setter.call(textarea, text);
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await act(async () => {
    textarea.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true }));
  });
  await settle();
}

const SEGMENTS =
  '[{ type: "text", value: txt("about.linien1") }, { type: "image", value: bild("hero-2", txt("alt.essbereich")), imgClass: "is-large" }, { type: "muted", value: txt("about.linien2") }, { type: "text", value: txt("about.linien1") + "!" }, { type: "image", value: bild("hero-3") }, { type: "text", value: "Written here" }]';

const WORDS = {
  'txt("about.linien1")': { value: 'Klare Linien' },
  'txt("about.linien2")': { value: 'warme Materialien', state: 'inherited' },
  'txt("alt.essbereich")': { value: 'Essbereich mit Holztisch' },
  't("features.karte1", locale)': { value: 'Zeitloses Interior' },
  't("features.karte2", locale)': { value: '', placeholder: 'Mitten in der Altstadt' },
};

test('the rows of a list of calls read as their words: a text as its text, a picture as its alt text or its file', async () => {
  const host = hostOf(WORDS);
  const extras = (name) => (name === 'segments' ? { translations: host.translations } : undefined);
  mount({ id: 'n0', kind: 'component', name: 'SectionHeadingFeatured', props: { segments: expr(SEGMENTS) } }, schemaOf('Heading', HEADING), extras);
  await settle();
  assert.deepEqual(rowWords('segments'), ['Klare Linien', 'Essbereich mit Holztisch', 'warme Materialien', 'text', 'hero-3', 'Written here']);
  assert.equal(fieldOf('segments').textContent.includes('txt('), false, 'no row shows a call');
  // Without a host that reads translations the rows are named by what the list itself says: the kind, the picture's file.
  mount({ id: 'n0', kind: 'component', name: 'SectionHeadingFeatured', props: { segments: expr(SEGMENTS) } }, schemaOf('Heading', HEADING), undefined);
  await settle();
  assert.deepEqual(rowWords('segments').slice(0, 3), ['text', 'hero-2', 'muted']);
});

test('an item\u2019s field that is a call opens as the translation\u2019s text field; typing writes the dictionary, never the page', async () => {
  const host = hostOf(WORDS);
  const extras = (name) => (name === 'segments' ? { translations: host.translations } : undefined);
  const panel = mount(
    { id: 'n0', kind: 'component', name: 'SectionHeadingFeatured', props: { segments: expr(SEGMENTS) } },
    schemaOf('Heading', HEADING),
    extras,
  );
  await settle();
  click(rowsOf('segments')[2].querySelector('.list-field-text'));
  await settle();
  const editor = document.querySelector('.list-item-editor');
  assert.ok(editor, 'the item opens');
  const field = editor.querySelector('.prop-translation');
  assert.ok(field, 'its value is a translation text field');
  assert.equal(field.getAttribute('data-translation-state'), 'inherited');
  const textarea = field.querySelector('textarea');
  assert.equal(textarea.value, 'warme Materialien');
  assert.equal(editor.textContent.includes('txt('), false, 'the call is not shown');
  assert.equal(field.querySelector('.prop-label').getAttribute('data-tooltip'), 'note of txt("about.linien2")');
  await typeAndLeave(textarea, 'warm materials');
  assert.deepEqual(host.written, [['txt("about.linien2")', 'warm materials']]);
  assert.deepEqual(panel.writes, [], 'the list on the page is not written');
  // The code is one press of `{}` away.
  click(field.querySelector('.code-brace-button, [aria-label="Show the code"]'));
  await settle();
  assert.equal(document.querySelector('.list-item-editor .prop-translation') ?? undefined, undefined);
  assert.ok(document.querySelector('.list-item-editor').textContent.includes('about.linien2'), 'the code the item holds');
  close();
  await settle();
  // A joined string and a row of words are not a translation: code and words, as before.
  click(rowsOf('segments')[3].querySelector('.list-field-text'));
  await settle();
  assert.equal(document.querySelector('.list-item-editor .prop-translation') ?? undefined, undefined, 'a joined string stays code');
  close();
  await settle();
  // A picture made by code that is handed a call: the code stays, and the text it is handed is a field under it.
  click(rowsOf('segments')[1].querySelector('.list-field-text'));
  await settle();
  const inside = document.querySelector('.list-item-editor .prop-translation');
  assert.ok(inside, 'the alt text is a text field of its own');
  assert.equal(inside.querySelector('.prop-label').textContent.trim(), 'Text in value');
  await typeAndLeave(inside.querySelector('textarea'), 'Essbereich');
  assert.deepEqual(host.written.at(-1), ['txt("alt.essbereich")', 'Essbereich']);
  // Leaving the item hands its code field's value back as it was: the list on the page still holds every call.
  assert.deepEqual(
    [...new Set(panel.writes.map((write) => write.value.value))].filter((value) => value !== SEGMENTS),
    [],
  );
  close();
  await settle();
  click(rowsOf('segments')[5].querySelector('.list-field-text'));
  await settle();
  assert.equal(document.querySelector('.list-item-editor .prop-translation') ?? undefined, undefined, 'words written in the list stay the list\u2019s');
  close();
  await settle();
});

test('a component\u2019s defaults that are calls: the prop is a text field, the default list a list of texts', async () => {
  const host = hostOf({ ...WORDS, 't("features.zeile1", locale)': { value: 'Ein Ort', state: 'primary' } });
  const whole = host.fields.get('t("features.zeile1", locale)');
  const extras = (name) => (name === 'headingTop' ? { translation: whole } : name === 'cardHeadings' ? { translations: host.translations } : undefined);
  const panel = mount({ id: 'n1', kind: 'component', name: 'SectionFeatures', props: {} }, schemaOf('Features', FEATURES), extras);
  await settle();
  const heading = fieldOf('headingTop');
  assert.ok(heading.classList.contains('prop-translation'), 'the default call is a text field');
  assert.equal(heading.querySelector('textarea').value, 'Ein Ort');
  assert.deepEqual(rowWords('cardHeadings'), ['Zeitloses Interior', 'Mitten in der Altstadt'], 'an empty entry reads as the words it stands for');
  click(rowsOf('cardHeadings')[0].querySelector('.list-field-text'));
  await settle();
  const textarea = document.querySelector('.list-item-editor .prop-translation textarea');
  assert.ok(textarea, 'a default item opens as its text');
  assert.equal(textarea.value, 'Zeitloses Interior');
  await typeAndLeave(textarea, 'Zeitlose Interiors');
  assert.deepEqual(host.written, [['t("features.karte1", locale)', 'Zeitlose Interiors']]);
  assert.deepEqual(panel.writes, [], 'typing a shared text sets nothing on the instance');
  close();
  await settle();
});

test('an element\u2019s attributes that are calls are text fields of their own, and leave the Attributes section', async () => {
  const host = hostOf({ 'txt("alt.hero")': { value: 'Blick auf den See' }, 'txt("hero.title")': { value: 'Willkommen', label: 'Content' } });
  const extras = (name) =>
    name === 'alt' || name === 'href'
      ? { translation: host.fields.get('txt("alt.hero")') }
      : name === 'set:html'
        ? { translation: host.fields.get('txt("hero.title")') }
        : undefined;
  const props = {
    // An address is no text, whatever its code is: it stays an attribute even where the host could read it.
    href: expr('pfad("start")'),
    alt: expr('txt("alt.hero")'),
    'set:html': expr('txt("hero.title")'),
    'data-kind': { type: 'string', value: 'hero' },
    title: expr('other(1)'),
  };
  mount({ id: 'n2', kind: 'element', name: 'div', props }, [], extras, true);
  await settle();
  const fields = [...document.querySelectorAll('.prop-translation')];
  assert.deepEqual(
    fields.map((field) => [field.querySelector('.prop-label').textContent.trim(), field.querySelector('textarea').value]),
    [
      ['alt', 'Blick auf den See'],
      ['Content', 'Willkommen'],
    ],
    '`set:html` is the element\u2019s content, and is called that',
  );
  const text = document.getElementById('root').textContent;
  assert.equal(text.includes('txt('), false, 'neither call is shown anywhere, the Attributes section included');
  assert.equal(fields.length, 2, 'the address is not offered as a text');
  await typeAndLeave(fields[1].querySelector('textarea'), 'Herzlich willkommen');
  assert.deepEqual(host.written, [['txt("hero.title")', 'Herzlich willkommen']]);
});
