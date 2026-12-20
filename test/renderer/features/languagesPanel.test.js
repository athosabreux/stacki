// Goal: Settings > Languages shows astro.config's languages as Webflow's Localize panel does (name, code, subfolder,
// the Primary mark) and makes its three changes only through the Config screen's requests: adding a language picked by
// name or typed as a code, after a confirmation that says only astro.config changes and that pages under the new
// folder depend on the site's own routes (a fixed list in getStaticPaths must be updated by hand), removing one only after a confirmation that says only the config changes and no translation
// is deleted, and making another the primary one only after a confirmation that says what happens to the addresses.
// Cancel sends nothing; the primary language offers neither change; a look-only role offers none; a config written as
// code is shown locked with its reason. A site with no languages chooses its primary language here (Languages is the
// one home of `i18n.locales` and `i18n.defaultLocale`; Config only shows them), after a confirmation. Method: bundle the real panel with esbuild, mount it in jsdom over a stand-in
// Config host that records every request and answers with the next state, and drive it with real clicks.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');

const output = repoPath('node_modules/.stacki-test/languages-panel.cjs');
fs.mkdirSync(path.dirname(output), { recursive: true });
esbuild.buildSync({
  stdin: {
    contents: [
      "export { default as LanguagesPanel } from './src/features/siteLocales/LanguagesPanel';",
      "export { ConfirmHost } from './src/ui/ConfirmDialog';",
    ].join('\n'),
    resolveDir: repoPath('package.json').replace(/package\.json$/, ''),
    loader: 'tsx',
  },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  loader: { '.css': 'empty', '.svg': 'empty' },
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  logLevel: 'silent',
});

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
global.window = dom.window;
for (const name of ['document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent']) {
  Object.defineProperty(global, name, { value: dom.window[name], configurable: true, writable: true });
}
global.IS_REACT_ACT_ENVIRONMENT = true;
// Reduced motion: a menu and a dialog close at once (src/ui/popupLifecycle.ts), so no test waits on a timer.
// jsdom has no modal dialogs: the app's dialogs only need `open` set and cleared.
window.HTMLDialogElement.prototype.showModal = function showModal() {
  this.setAttribute('open', '');
};
window.HTMLDialogElement.prototype.close = function close() {
  this.removeAttribute('open');
};
window.matchMedia = (query) => ({ matches: query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} });

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const panel = require(output);

const value = (id, written) => ({ id, state: 'value', value: written, code: JSON.stringify(written) });
function stateOf(locales, primary) {
  return {
    revision: `r-${locales.join(',')}-${primary}`,
    configFile: 'astro.config.mjs',
    block: undefined,
    astroVersion: '7.0.0',
    options: [value('i18n.locales', locales), value('i18n.defaultLocale', primary), value('i18n.routing', { prefixDefaultLocale: false })],
  };
}

let root;
let requests;
let current;
let notes;
function host(access, initial) {
  current = initial;
  return {
    project: '/project',
    access,
    read: async () => ({ ok: true, value: current }),
    preview: async () => ({ ok: false, error: { code: 'invalid' } }),
    change: async (request) => {
      requests.push(request);
      let locales = current.options[0].value;
      let primary = current.options[1].value;
      for (const change of request.changes) {
        if (change.id === 'i18n.locales') {
          locales = change.value;
        } else {
          primary = change.value;
        }
      }
      current = stateOf(locales, primary);
      return { ok: true, value: { state: current, undo: `token-${requests.length}` } };
    },
    revert: async () => ({ ok: true, value: { state: current, undo: undefined } }),
    readSource: async () => ({ ok: false, error: { code: 'not-found' } }),
    saveSource: async () => ({ ok: false, error: { code: 'not-found' } }),
    record: () => {},
    watch: () => () => {},
    openFile: undefined,
    openView: () => {},
  };
}

async function mount(config) {
  requests = [];
  notes = [];
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      React.createElement(
        React.Fragment,
        undefined,
        React.createElement(panel.LanguagesPanel, { config, notify: (message) => notes.push(message), openConfig: () => {} }),
        React.createElement(panel.ConfirmHost),
      ),
    ),
  );
}
async function unmount() {
  await act(async () => root.unmount());
  document.body.innerHTML = '';
}
const click = (element) => act(async () => element.click());
const rows = () =>
  [...document.querySelectorAll('.languages-table tbody tr')].map((row) => [...row.querySelectorAll('td')].slice(0, 3).map((cell) => cell.textContent));
const menuOf = (code) => document.querySelector(`tr[data-language="${code}"] .more-menu-button`) ?? undefined;
const menuItem = (label) => [...document.querySelectorAll('.more-menu-item')].find((item) => item.textContent.trim() === label);
const dialog = () => document.querySelector('.confirm-dialog');
const dialogButton = (label) => [...(dialog()?.querySelectorAll('button') ?? [])].find((button) => button.textContent.trim() === label);

test('the table lists each language with its name, code, subfolder and the Primary mark', async () => {
  await mount(host({ kind: 'change' }, stateOf(['de', 'en'], 'de')));
  assert.deepEqual(rows(), [
    ['DeutschPrimary', 'de', '/'],
    ['English', 'en', '/en/'],
  ]);
  assert.equal(menuOf('de'), undefined, 'the primary language is neither removed nor promoted');
  await unmount();
});

test('removing asks first, says only the config changes, and Cancel sends nothing', async () => {
  await mount(host({ kind: 'change' }, stateOf(['de', 'en', 'fr'], 'de')));
  await click(menuOf('en'));
  await click(menuItem('Remove'));
  assert.ok(dialog(), 'a confirmation opens');
  assert.match(dialog().textContent, /Remove English\?/);
  assert.match(dialog().textContent, /Only astro\.config changes: en is taken out of the site’s languages\. Nothing is deleted/);
  assert.match(dialog().textContent, /translations in dictionaries and the CMS stay, and so do any page files under \/en\//);
  await click(dialogButton('Cancel'));
  assert.deepEqual(requests, []);
  await click(menuOf('en'));
  await click(menuItem('Remove'));
  await click(dialogButton('Remove language'));
  assert.deepEqual(
    requests.map((request) => request.changes),
    [[{ id: 'i18n.locales', value: ['de', 'fr'] }]],
  );
  assert.deepEqual(
    rows().map((row) => row[1]),
    ['de', 'fr'],
  );
  await unmount();
});

test('making another language primary explains the addresses and writes only defaultLocale', async () => {
  await mount(host({ kind: 'change' }, stateOf(['de', 'en'], 'de')));
  await click(menuOf('en'));
  await click(menuItem('Make primary'));
  assert.match(dialog().textContent, /Make English the primary language\?/);
  assert.match(dialog().textContent, /Astro then serves English at the root \(\/\) and Deutsch under \/de\/\. No page file is moved/);
  await click(dialogButton('Make primary'));
  assert.deepEqual(
    requests.map((request) => request.changes),
    [[{ id: 'i18n.defaultLocale', value: 'en' }]],
  );
  assert.deepEqual(rows(), [
    ['Deutsch', 'de', '/de/'],
    ['EnglishPrimary', 'en', '/'],
  ]);
  await unmount();
});

test('a language is added by name or by a typed code, after the last one', async () => {
  await mount(host({ kind: 'change' }, stateOf(['de', 'en'], 'de')));
  const add = () => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Add language');
  await click(add());
  const search = document.querySelector('.languages-picker input');
  const type = (text) =>
    act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(search, text);
      search.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  await type('Fren');
  const french = document.querySelector('.languages-choice[data-code="fr"]');
  assert.ok(french, 'French is found by its English name');
  await click(french);
  assert.match(dialog().textContent, /Add Français\?/);
  assert.match(dialog().textContent, /Only astro\.config changes: fr is added to the site’s languages\./);
  assert.match(
    dialog().textContent,
    /Whether the site has pages under \/fr\/ depends on its own routes: if its getStaticPaths builds the languages from a fixed list, add fr there too\./,
  );
  await click(dialogButton('Cancel'));
  assert.deepEqual(requests, [], 'Cancel sends nothing');
  await click(add());
  await type('Fren');
  await click(document.querySelector('.languages-choice[data-code="fr"]'));
  await click(dialogButton('Add language'));
  assert.deepEqual(requests.at(-1).changes, [{ id: 'i18n.locales', value: ['de', 'en', 'fr'] }]);
  assert.match(notes.at(-1), /Français added\. Until it is translated, it shows the Deutsch text\./);
  await click(add());
  const again = document.querySelector('.languages-picker input');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(again, 'rm');
    again.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const typed = document.querySelector('.languages-choice[data-code="rm"]');
  assert.match(typed.textContent, /Add “rm”/);
  await click(typed);
  await click(dialogButton('Add language'));
  assert.deepEqual(requests.at(-1).changes, [{ id: 'i18n.locales', value: ['de', 'en', 'fr', 'rm'] }]);
  await unmount();
});

test('a look-only role sees the table without changes; a config written as code is locked with its reason', async () => {
  await mount(host({ kind: 'look', missing: 'code' }, stateOf(['de', 'en'], 'de')));
  assert.equal(menuOf('en'), undefined);
  assert.match(document.querySelector('.languages').textContent, /Changing languages needs permission to edit code\./);
  await unmount();
  const coded = stateOf(['de', 'en'], 'de');
  await mount(host({ kind: 'change' }, { ...coded, options: [{ id: 'i18n.locales', state: 'code', code: 'locales: LOCALES' }, coded.options[1]] }));
  assert.equal(document.querySelector('[data-languages-state="locked"]')?.dataset.reason, 'code');
  assert.match(document.querySelector('.languages').textContent, /sets its languages with code, so Stacki shows them here but won’t change them/);
  assert.equal(
    [...document.querySelectorAll('button')].some((button) => button.textContent === 'Add language'),
    false,
  );
  await unmount();
});

test('a site without languages chooses its primary language here, which writes both keys at once', async () => {
  const none = {
    ...stateOf(['de'], 'de'),
    options: [
      { id: 'i18n.locales', state: 'unset' },
      { id: 'i18n.defaultLocale', state: 'unset' },
    ],
  };
  await mount(host({ kind: 'change' }, none));
  assert.equal(document.querySelector('[data-languages-state="none"]') !== null, true);
  assert.match(document.querySelector('.languages').textContent, /Choose its primary language to make it multilingual, then add the others\./);
  const choose = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Choose the primary language');
  assert.ok(choose, 'the panel offers the first language itself');
  await click(choose);
  await click(document.querySelector('.languages-choice[data-code="de"]'));
  assert.match(dialog().textContent, /Make Deutsch the primary language\?/);
  assert.match(dialog().textContent, /an i18n block is added with de as the site’s one language and its primary language/);
  await click(dialogButton('Make primary'));
  assert.deepEqual(requests.at(-1).changes, [
    { id: 'i18n.locales', value: ['de'] },
    { id: 'i18n.defaultLocale', value: 'de' },
  ]);
  assert.deepEqual(rows(), [['DeutschPrimary', 'de', '/']]);
  await unmount();
  // A look-only role is told why it cannot.
  await mount(host({ kind: 'look', missing: 'code' }, none));
  assert.equal(
    [...document.querySelectorAll('button')].some((button) => button.textContent === 'Choose the primary language'),
    false,
  );
  assert.match(document.querySelector('.languages').textContent, /Changing languages needs permission to edit code\./);
  await unmount();
});
