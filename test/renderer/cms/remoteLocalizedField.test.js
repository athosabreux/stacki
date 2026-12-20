// Goal: a translated CMS field shows under its own name with one editor a language, named for the language and of the
// kind one language holds, never as the stored list of rows with a raw language code. Typing in a language writes the
// whole field back in its stored shape; an empty language after the primary one says it inherits; with one language
// chosen for the form only that language shows, and the field's label is marked only when that language has its own
// value. A table reads such a field as its primary language.
// Method: the real RemoteField is bundled with esbuild and mounted in jsdom with values shaped like stored ones (the
// translation plugin's list, a group keyed by language); inputs are typed into and the value handed to onChange is
// compared. The table's pure readers are called with the same values.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');

const output = repoPath('node_modules/.stacki-test/remote-localized-field.cjs');
fs.mkdirSync(path.dirname(output), { recursive: true });
buildSync({
  stdin: {
    contents: [
      "export { RemoteField } from './src/features/cms/RemoteField';",
      "export { RemoteLanguageScope, ShownLanguageContext } from './src/features/cms/RemoteLanguageScope';",
      "export { remoteCell, remoteShownText, remoteWidth, parseRemote } from './src/features/cms/table/remote/remoteCells';",
      "export { remoteCellValue, remoteKind } from './src/features/cms/table/remote/remoteCellValues';",
      "export { columnFields } from './src/features/cms/remoteColumns';",
      "export { fieldTypeOf } from './src/features/cms/remoteFieldTypes';",
    ].join('\n'),
    resolveDir: repoPath('.'),
    loader: 'ts',
  },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  logLevel: 'silent',
});
const dom = new JSDOM('<!doctype html>', { pretendToBeVisual: true, url: 'http://localhost/' });
global.window = dom.window;
for (const name of [
  'document',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLTextAreaElement',
  'Element',
  'Node',
  'localStorage',
  'FocusEvent',
  'MutationObserver',
]) {
  global[name] = dom.window[name];
}
global.IS_REACT_ACT_ENVIRONMENT = true;
global.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};
window.avb = { onAssetsChanged: () => () => undefined, listAssets: async () => ({ entries: [] }) };
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const view = require(output);

const CONTEXT = {
  projectPath: '/project',
  connectionId: '00000000-0000-4000-8000-00000000cafe',
  assets: new Map(),
  addAsset: () => undefined,
  folder: undefined,
  file: undefined,
  depth: 0,
};
const LANGUAGES = [
  { id: 'de', title: 'Deutsch' },
  { id: 'en', title: '' },
];
const VALUE_TYPE = 'internationalizedArrayStringValue';
const text = { kind: 'string', options: [] };
const listType = { kind: 'localized', storage: { shape: 'array', valueType: VALUE_TYPE, languageIn: 'field' }, languages: LANGUAGES, of: text };
const groupType = { kind: 'localized', storage: { shape: 'object' }, languages: LANGUAGES, of: { kind: 'text', options: [] } };
const field = (type, more = {}) => ({ name: 'title', title: 'Titel', description: '', required: false, rules: [], type, ...more });
const entry = (key, language, value) => ({ _key: key, _type: VALUE_TYPE, language, value });

async function mount(element) {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  await act(async () => root.render(element));
  return {
    container,
    close: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

function mountField(type, value, shownLanguage) {
  const changes = [];
  const element = React.createElement(view.RemoteField, { field: field(type), value, context: CONTEXT, onChange: (next) => changes.push(next) });
  const scoped = shownLanguage === undefined ? element : React.createElement(view.ShownLanguageContext.Provider, { value: shownLanguage }, element);
  return mount(scoped).then((mounted) => ({ ...mounted, changes }));
}

// A control's value set the way typing sets it, so React hears the change.
async function type(control, value) {
  const prototype = control instanceof window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(control, value);
    control.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

const labels = (container) => [...container.querySelectorAll('.prop-label')].map((label) => [label.textContent.trim(), label.classList.contains('set')]);
const controls = (container) => [
  ...container.querySelectorAll('.remote-cms-localized input, .remote-cms-localized textarea, .remote-cms-localized [contenteditable="true"]'),
];
const editorOf = (container, language) => container.querySelector(`.remote-cms-localized-language[lang="${language}"]`);
const controlOf = (container, language) => editorOf(container, language).querySelector('input, textarea, [contenteditable="true"]');

test('one editor a language, named for the language; the stored rows and codes are not shown', async () => {
  const mounted = await mountField(listType, [entry('k1', 'de', 'Seeblick')]);
  try {
    assert.deepEqual(labels(mounted.container), [
      ['Titel', true],
      ['Deutsch', true],
      ['English', false],
    ]);
    assert.equal(controls(mounted.container).length, 2, 'one control a language and no `language` input');
    const words = mounted.container.textContent;
    assert.equal(words.includes('internationalized'), false, 'no technical type name');
    assert.ok(mounted.container.querySelector('.remote-cms-list-add, .cms-add') === null, 'no rows to add');
    assert.equal(controlOf(mounted.container, 'de').value ?? controlOf(mounted.container, 'de').textContent, 'Seeblick');
  } finally {
    await mounted.close();
  }
});

test('an empty language after the primary one says it inherits, and shows what', async () => {
  const mounted = await mountField(listType, [entry('k1', 'de', 'Seeblick')]);
  try {
    assert.ok(editorOf(mounted.container, 'de').querySelector('.remote-cms-localized-inherits') === null, 'the primary language inherits from nothing');
    const hint = editorOf(mounted.container, 'en').querySelector('.remote-cms-localized-inherits');
    assert.ok(hint, 'the empty secondary language says so');
    assert.equal(hint.textContent, 'Inherits from DeutschSeeblick');
  } finally {
    await mounted.close();
  }
  const both = await mountField(listType, [entry('k1', 'de', 'Seeblick'), entry('k2', 'en', 'Lake view')]);
  try {
    assert.ok(both.container.querySelector('.remote-cms-localized-inherits') === null, 'a language with its own value inherits nothing');
    assert.deepEqual(labels(both.container)[2], ['English', true], 'and its label is marked as a filled field is');
  } finally {
    await both.close();
  }
});

test('typing in a missing language adds its entry; emptying one removes it', async () => {
  const stored = [entry('k1', 'de', 'Seeblick')];
  const mounted = await mountField(listType, stored);
  try {
    await type(controlOf(mounted.container, 'en'), 'Lake view');
    const written = mounted.changes.at(-1);
    assert.equal(written.length, 2);
    assert.deepEqual(written[0], stored[0], 'the other language is untouched');
    const { _key: key, ...added } = written[1];
    assert.deepEqual(added, { _type: VALUE_TYPE, language: 'en', value: 'Lake view' });
    assert.match(key, /^[0-9a-f]{12}$/, 'a fresh key, as the Studio makes them');
    await type(controlOf(mounted.container, 'de'), '');
    assert.equal(mounted.changes.at(-1), undefined, 'the only entry emptied removes the field');
  } finally {
    await mounted.close();
  }
});

test('a group keyed by language is edited the same way and written back as a group', async () => {
  const mounted = await mountField(groupType, { de: 'Ruhig gelegen.', en: 'Quietly located.' });
  try {
    assert.deepEqual(
      labels(mounted.container).map(([name]) => name),
      ['Titel', 'Deutsch', 'English'],
    );
    assert.equal(mounted.container.querySelectorAll('.remote-cms-localized textarea').length, 2, 'long text is edited as long text');
    await type(controlOf(mounted.container, 'en'), 'By the lake.');
    assert.deepEqual(mounted.changes.at(-1), { de: 'Ruhig gelegen.', en: 'By the lake.' });
  } finally {
    await mounted.close();
  }
});

test('with one language chosen only it shows, and the field is marked only when it has its own value', async () => {
  const inherits = await mountField(listType, [entry('k1', 'de', 'Seeblick')], 'en');
  try {
    assert.deepEqual(labels(inherits.container), [
      ['Titel', false],
      ['English', false],
    ]);
    assert.ok(inherits.container.querySelector('.remote-cms-localized-inherits'));
  } finally {
    await inherits.close();
  }
  const overridden = await mountField(listType, [entry('k1', 'de', 'Seeblick'), entry('k2', 'en', 'Lake view')], 'en');
  try {
    assert.deepEqual(labels(overridden.container), [
      ['Titel', true],
      ['English', true],
    ]);
  } finally {
    await overridden.close();
  }
  const unknown = await mountField(listType, [entry('k1', 'de', 'Seeblick')], 'fr');
  try {
    assert.equal(labels(unknown.container).length, 3, 'a field not written in the chosen language shows all of its own');
  } finally {
    await unknown.close();
  }
});

test('the form offers its languages once there is a translated field, and none without', async () => {
  const fields = [{ ...field(listType), value: [entry('k1', 'de', 'Seeblick')] }];
  const withSwitcher = await mount(React.createElement(view.RemoteLanguageScope, { fields }, React.createElement('i', { id: 'form' })));
  try {
    assert.ok(withSwitcher.container.querySelector('.remote-cms-language'), 'a switcher above the fields');
    assert.match(withSwitcher.container.querySelector('.remote-cms-language').textContent, /All languages/, 'it opens on every language');
    assert.ok(withSwitcher.container.querySelector('#form'));
  } finally {
    await withSwitcher.close();
  }
  const plain = await mount(
    React.createElement(view.RemoteLanguageScope, { fields: [{ ...field(text), value: 'x' }] }, React.createElement('i', { id: 'form' })),
  );
  try {
    assert.ok(plain.container.querySelector('.remote-cms-language') === null);
    assert.ok(plain.container.querySelector('#form'));
  } finally {
    await plain.close();
  }
});

test('a field with no language anywhere says so instead of showing nothing', async () => {
  const mounted = await mountField({ ...listType, languages: [] }, undefined);
  try {
    assert.match(mounted.container.textContent, /languages could not be read/);
    assert.equal(controls(mounted.container).length, 0);
  } finally {
    await mounted.close();
  }
});

test('a translated group added to a list is an item like any other: keyed, and typed where its type has a name', async () => {
  const named = { ...groupType, storage: { shape: 'object', typeName: 'localeString' } };
  const mounted = await mountField({ kind: 'array', of: [named] }, undefined);
  try {
    const add = mounted.container.querySelector('button.cms-add');
    assert.ok(add, 'the list offers to add one');
    await act(async () => add.click());
    const written = mounted.changes.at(-1);
    assert.equal(written.length, 1);
    const { _key: key, ...rest } = written[0];
    assert.deepEqual(rest, { _type: 'localeString' });
    assert.match(key, /^[0-9a-f]{12}$/, 'without a key the list could not tell the row apart, nor keep it');
  } finally {
    await mounted.close();
  }
});

test('text that is only spaces is text: it never deletes a translation', async () => {
  const stored = [entry('k1', 'de', 'Seeblick'), entry('k2', 'en', 'Lake view')];
  const mounted = await mountField(listType, stored);
  try {
    await type(controlOf(mounted.container, 'en'), ' ');
    assert.deepEqual(mounted.changes.at(-1), [stored[0], entry('k2', 'en', ' ')], 'the entry stays, holding what was typed');
    await type(controlOf(mounted.container, 'en'), '');
    assert.deepEqual(mounted.changes.at(-1), [stored[0]], 'only an emptied editor removes it');
  } finally {
    await mounted.close();
  }
});

test('a language that holds a group is cleared once every field of the group is empty', async () => {
  const seo = { kind: 'object', name: 'seo', fields: [field(text, { name: 'heading', title: 'Heading' }), field(text, { name: 'teaser', title: 'Teaser' })] };
  const translated = { ...listType, storage: { shape: 'array', valueType: 'internationalizedArraySeoValue', languageIn: 'field' }, of: seo };
  const item = (key, language, value) => ({ _key: key, _type: 'internationalizedArraySeoValue', language, value });
  const stored = [item('k1', 'de', { _type: 'seo', heading: 'Seeblick', teaser: 'Ruhig' }), item('k2', 'en', { _type: 'seo', heading: 'Lake view' })];
  const mounted = await mountField(translated, stored);
  try {
    const english = [...editorOf(mounted.container, 'en').querySelectorAll('input, textarea')];
    assert.equal(english.length, 2, 'the group’s own fields, for that language');
    await type(english[0], '');
    assert.deepEqual(mounted.changes.at(-1), [stored[0]], 'a group with nothing in it is no translation: its entry goes');
    const german = [...editorOf(mounted.container, 'de').querySelectorAll('input, textarea')];
    await type(german[1], '');
    assert.deepEqual(mounted.changes.at(-1), [item('k1', 'de', { _type: 'seo', heading: 'Seeblick' }), stored[1]], 'one that still holds a field stays');
  } finally {
    await mounted.close();
  }
});

test('the line under an inheriting language shows the primary text whole', async () => {
  const long = 'Ein sehr langer Satz. '.repeat(40).trim();
  const mounted = await mountField(listType, [entry('k1', 'de', long)]);
  try {
    assert.equal(mounted.container.querySelector('.remote-cms-localized-inherited').textContent, long, 'cut by the line’s width, never by a count');
  } finally {
    await mounted.close();
  }
});

test('a field of a site whose config lists no languages takes them from the document around it', async () => {
  const unlisted = { ...listType, languages: [] };
  const neighbour = { ...field(unlisted), name: 'summary', value: [entry('n1', 'de', 'Kurz'), entry('n2', 'en', 'Short')] };
  const empty = { ...field(unlisted), value: undefined };
  const changes = [];
  const element = React.createElement(
    view.RemoteLanguageScope,
    { fields: [neighbour, empty] },
    React.createElement(view.RemoteField, { field: empty, value: undefined, context: CONTEXT, onChange: (next) => changes.push(next) }),
  );
  const mounted = await mount(element);
  try {
    assert.equal(controls(mounted.container).length, 2, 'an empty field can be typed into, in the languages its neighbours are written in');
    await type(controlOf(mounted.container, 'en'), 'Lake view');
    const { _key: key, ...added } = changes.at(-1)[0];
    assert.deepEqual(added, { _type: VALUE_TYPE, language: 'en', value: 'Lake view' });
    assert.ok(key);
  } finally {
    await mounted.close();
  }
  const alone = await mountField(unlisted, [entry('k1', 'de', 'Seeblick')]);
  try {
    assert.equal(controls(alone.container).length, 1, 'outside a document’s form a field knows only its own languages');
  } finally {
    await alone.close();
  }
});

test('what the schema asks of one language is asked in that language’s editor', async () => {
  const checked = { ...groupType, of: text, languageChecks: [{ language: 'de', required: true, rules: [{ level: 'error', kind: 'max', limit: 5 }] }] };
  const mounted = await mountField(checked, { de: 'Zu lang hier', en: 'Fine at any length' });
  try {
    assert.ok(editorOf(mounted.container, 'de').querySelector('.remote-cms-field.is-required'), 'the required language says so');
    assert.ok(editorOf(mounted.container, 'de').querySelector('.remote-cms-field.is-invalid'), 'and what breaks its rule is marked');
    assert.ok(editorOf(mounted.container, 'en').querySelector('.remote-cms-field.is-required') === null);
    assert.ok(editorOf(mounted.container, 'en').querySelector('.remote-cms-field.is-invalid') === null);
  } finally {
    await mounted.close();
  }
});

test('a field whose kind is not known offers no editor, so nothing of the wrong kind can be written', async () => {
  const mounted = await mountField({ ...listType, unsettled: true }, undefined);
  try {
    assert.equal(controls(mounted.container).length, 0, 'no text box to write a string into what may be rich text');
    assert.match(mounted.container.textContent, /could not read what kind of content/);
    assert.match(mounted.container.textContent, /Titel/, 'the field still shows under its name');
  } finally {
    await mounted.close();
  }
});

test('a table reads a translated field as its primary language', () => {
  const stored = [entry('k2', 'en', 'Lake view'), entry('k1', 'de', 'Seeblick')];
  const translate = (key) => key;
  assert.equal(view.remoteShownText(listType, stored), 'Seeblick');
  assert.equal(view.remoteShownText(listType, undefined), '');
  assert.deepEqual(
    view.remoteCellValue(listType, stored, () => []),
    { kind: 'text', text: 'Seeblick' },
  );
  assert.equal(view.remoteKind(listType), 'text');
  const cell = view.remoteCell(field(listType), stored);
  assert.deepEqual([cell.edit, cell.text, cell.pasteable], ['sheet', 'Seeblick', false], 'every language is edited in the field’s own editor');
  assert.equal(view.parseRemote(field(listType), 'pasted', { enforced: false, translate }).ok, false, 'text pasted into the cell names no language');
  assert.ok(view.remoteWidth(listType) > 0);
  assert.deepEqual(view.columnFields([field(listType), field({ ...listType, of: { kind: 'richText' } }, { name: 'body' })]), [
    { name: 'title', title: 'Titel' },
  ]);
  assert.equal(view.fieldTypeOf(listType).labelKey, 'cmsRemote.fieldType.plainText', 'translated text reads as text');
});
