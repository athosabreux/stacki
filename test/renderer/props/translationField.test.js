// Goal: a prop whose value is a translation call the host can read is drawn as text in the canvas's language, after
// Webflow's localized fields: the label takes the accent only where the language has its own words, its tooltip says
// whose words the field shows (nothing is appended under the field), the words are written when the field is left or
// Enter is pressed (never per key), Escape puts them back, a click on the accented label offers Reset only where the host
// gives one, a text the host cannot write is read only, and the `{}` button still shows the code the prop holds, with a
// toggle beside it as the way back. The prop's own value is never changed by any
// of it. A prop without a translation is drawn exactly as before.
//
// Method: the real PropField in jsdom inside the real PropFieldExtrasContext, driven as a person would (type, leave
// the field, press keys and buttons), each step checked by what the host was asked to write and by what is drawn.

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/translation-field');
fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, 'translation-field.cjs');
buildSync({
  stdin: {
    contents: [
      "export { default as PropField } from './src/features/props/PropField';",
      "export { PropFieldExtrasContext } from './src/features/props/propFieldExtras';",
    ].join('\n'),
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});

// The DOM, made before the bundle loads: the editor's modules read `window` as they load.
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
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
global.ResizeObserver = dom.window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
// The code view is a CodeMirror editor, which measures text ranges jsdom does not lay out.
dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
dom.window.Range.prototype.getClientRects = () => [];
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
require('../../helpers/popupDom.js').installPopupDOM(dom.window);
const modules = require(output);
const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;

const FIELD = { name: 'heading', type: 'string' };
const CODE = { type: 'expr', value: 't("card.title")' };

// The field as the Settings panel draws it: the host's extras around it, the prop's own writes recorded.
async function draw(translation, value = CODE, outcomes = []) {
  const written = [];
  const propChanges = [];
  const resets = [];
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const extra =
    translation === undefined
      ? undefined
      : {
          translation: {
            note: 'Inherited from Deutsch',
            tip: 'card.title in src/i18n/ui.ts',
            placeholder: '',
            // The host says how each write went; `outcomes` lists what it will say, in order, and then 'written'.
            onCommit: (text) => {
              written.push(text);
              return Promise.resolve(outcomes.shift() ?? 'written');
            },
            onReset: undefined,
            ...translation,
            ...(translation.onReset === 'offered' ? { onReset: () => resets.push('reset') } : {}),
          },
        };
  const element = React.createElement(
    modules.PropFieldExtrasContext.Provider,
    { value: (name) => (name === 'heading' ? extra : undefined) },
    React.createElement(modules.PropField, { field: FIELD, value, onChange: (next) => propChanges.push(next) }),
  );
  await act(async () => root.render(element));
  return { container, root, written, propChanges, resets };
}

const textareaOf = (container) => container.querySelector('.prop-translation textarea');
const setValue = Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value').set;
const type = (textarea, words) =>
  act(async () => {
    textarea.focus();
    setValue.call(textarea, words);
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
const key = (textarea, name) => act(async () => textarea.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true })));
const press = (element) => act(async () => element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));

test('own words: the label takes the accent, the field shows them, and leaving the field writes what was typed once', async () => {
  const { container, written, propChanges } = await draw({ value: 'Card', state: 'own', note: 'Own text in English' });
  const label = container.querySelector('.prop-translation .prop-label');
  assert.equal(label.classList.contains('set'), true, 'an override is marked');
  assert.equal(label.getAttribute('data-tooltip'), 'Own text in English');
  assert.equal(container.querySelectorAll('.prop-translation > *').length, 2, 'the label row and the field, nothing appended');
  const textarea = textareaOf(container);
  assert.equal(textarea.value, 'Card');
  await type(textarea, 'Card t');
  await type(textarea, 'Card title');
  assert.deepEqual(written, [], 'typing alone writes nothing');
  await act(async () => textarea.blur());
  assert.deepEqual(written, ['Card title']);
  await act(async () => {
    textarea.focus();
    textarea.blur();
  });
  assert.deepEqual(written, ['Card title'], 'the same words are handed over once');
  assert.deepEqual(propChanges, [], 'the prop keeps its code');
});

test('inherited and primary words are unmarked; the same words write nothing; Enter writes, Escape puts the words back', async () => {
  const inherited = await draw({ value: 'Karte', state: 'inherited' });
  assert.equal(inherited.container.querySelector('.prop-translation .prop-label').classList.contains('set'), false);
  assert.equal(inherited.container.querySelector('.prop-translation').getAttribute('data-translation-state'), 'inherited');
  const textarea = textareaOf(inherited.container);
  await act(async () => {
    textarea.focus();
    textarea.blur();
  });
  assert.deepEqual(inherited.written, [], 'looking at an inherited text creates no entry');
  await type(textarea, 'Kar');
  await key(textarea, 'Escape');
  assert.equal(textarea.value, 'Karte');
  await type(textarea, 'Card');
  await key(textarea, 'Enter');
  assert.deepEqual(inherited.written, ['Card']);
  const primary = await draw({ value: 'Karte', state: 'primary', note: 'Deutsch is the primary language' });
  assert.equal(primary.container.querySelector('.prop-translation .prop-label').classList.contains('set'), false);
});

const menuItem = (words) => [...document.querySelectorAll('.prop-menu-item')].find((item) => item.textContent.trim() === words);

test('a click on the accented label offers Reset where the host gives one; a text the host cannot write is read only', async () => {
  const own = await draw({ value: 'Card', state: 'own', onReset: 'offered' });
  await press(own.container.querySelector('.prop-translation .prop-label'));
  await press(menuItem('Reset to inherited'));
  assert.deepEqual(own.resets, ['reset']);
  assert.equal(menuItem('Reset to inherited'), undefined, 'the menu closes with the reset');
  const inherited = await draw({ value: 'Karte', state: 'inherited' });
  await press(inherited.container.querySelector('.prop-translation .prop-label'));
  assert.equal(menuItem('Reset to inherited'), undefined, 'nothing to reset where the words are inherited');
  const locked = await draw({ value: 'Karte', state: 'inherited', onCommit: undefined, note: 'English cannot be added here' });
  assert.equal(textareaOf(locked.container).readOnly, true);
  assert.equal(locked.container.querySelector('.prop-translation .prop-label').getAttribute('data-tooltip'), 'English cannot be added here');
});

test('words still in the field when it goes away are written', async () => {
  const { container, root, written } = await draw({ value: 'Card', state: 'own' });
  await type(textareaOf(container), 'Card title');
  await act(async () => root.unmount());
  assert.deepEqual(written, ['Card title']);
});

test('the {} button shows the code the prop holds, and the toggle beside it comes back to the words', async () => {
  const { container, propChanges } = await draw({ value: 'Card', state: 'own' });
  await press(container.querySelector('.prop-translation button[aria-label="Show the code"]'));
  assert.equal(container.querySelectorAll('.prop-translation').length, 0, 'the text field is gone');
  assert.match(container.textContent, /card\.title/, 'the expression is shown as code');
  await press(container.querySelector('button.prop-field-extra[aria-label="Edit as text"]'));
  assert.equal(textareaOf(container).value, 'Card');
  assert.deepEqual(propChanges, [], 'switching views never changes the prop');
});

test('a prop without a translation is drawn as it always was', async () => {
  const { container } = await draw(undefined);
  assert.equal(container.querySelectorAll('.prop-translation').length, 0);
  assert.equal(container.querySelectorAll('button.prop-field-extra').length, 0);
  assert.match(container.textContent, /card\.title/);
});

test('words the host refused can be handed over again; an empty entry shows the primary’s words as its placeholder', async () => {
  const { container, written } = await draw({ value: 'Card', state: 'own' }, CODE, ['refused']);
  const textarea = textareaOf(container);
  await type(textarea, 'Card title');
  await act(async () => textarea.blur());
  await act(async () => {
    textarea.focus();
    textarea.blur();
  });
  assert.deepEqual(written, ['Card title', 'Card title'], 'the refused words are tried again, and then once');
  await act(async () => {
    textarea.focus();
    textarea.blur();
  });
  assert.deepEqual(written, ['Card title', 'Card title']);
  const empty = await draw({ value: '', state: 'own', placeholder: 'Karte' });
  assert.equal(textareaOf(empty.container).value, '');
  assert.equal(textareaOf(empty.container).getAttribute('placeholder'), 'Karte');
  assert.equal(empty.container.querySelector('.prop-translation .prop-label').classList.contains('set'), true);
});
