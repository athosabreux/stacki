// Goal: renames require an explicit Apply; a route conflict gives the field the error look live and says its reason once as a toast
// (never as a paragraph under the field), and a late server failure arrives as a toast too.
// Method: mount the real Desktop Pages panel and shared dialog, type through DOM events, and exercise invalid inputs,
// Enter on a refused name, cancellation, pending saves and late server failures; read aria-invalid and the captured toasts.
// The dialog also holds the Name of the page or folder, a second field that renames nothing on disk: Apply saves it
// alone when the URL name stands, and before the move when both changed, so the move takes the name along.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const React = require('react');
const { act } = React;
const { repoPath, ROOT } = require('../../helpers/sources');
const { toastMessages } = require('../../helpers/toastCapture');
const output = repoPath('node_modules/.stacki-test/page-rename-dialog.cjs');
fs.mkdirSync(path.dirname(output), { recursive: true });
buildSync({
  stdin: {
    contents: `export { RenamePageDialog } from './src/features/pages/RenamePageDialog';
    export { default as PagesPanel } from './src/features/pages/PagesPanel';`,
    resolveDir: ROOT,
    loader: 'tsx',
  },
  outfile: output,
  bundle: true,
  format: 'cjs',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  loader: { '.css': 'empty' },
  inject: [repoPath('test/helpers/toastCaptureEntry.js')],
  logLevel: 'silent',
});
const inventory = {
  pages: ['index.astro', 'old.astro', 'about/index.astro'],
  folders: ['about', 'empty'],
};
function fixture(context) {
  globalThis.stackiCapturedToasts = [];
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  require('../../helpers/popupDom').installPopupDOM(dom.window);
  global.window = dom.window;
  global.document = dom.window.document;
  global.navigator = dom.window.navigator;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = require('react-dom/client');
  const root = createRoot(document.getElementById('root'));
  const components = require(output);
  context.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  const writes = [];
  let closes = 0;
  const props = {
    item: { kind: 'page', from: 'old.astro' },
    inventory,
    save: async (change) => {
      writes.push(change);
    },
    close: () => {
      closes++;
    },
  };
  const show = (overrides = {}) => act(async () => root.render(React.createElement(components.RenamePageDialog, { ...props, ...overrides })));
  const type = (value) =>
    act(async () => {
      const input = urlInput();
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
  const submit = () =>
    act(async () => document.querySelector('.modal form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
  return { dom, root, components, writes, show, type, submit, closes: () => closes };
}
// The URL name is the field that wears the error look; the Name above it, where the host keeps names, never does.
const urlInput = () => document.querySelector('.modal input[aria-invalid]');
const nameInput = () => document.querySelector('.modal .page-name-row input');
const apply = () => document.querySelector('.modal button[type="submit"]');
// The field's error look, and the reason (empty when nothing was said): the reason is never a node in the dialog.
const invalid = () => urlInput().getAttribute('aria-invalid') === 'true';
const error = toastMessages;
const noParagraph = () => assert.equal(document.querySelector('.modal-body').textContent.includes('already used'), false);

test('live conflicts disable Apply for index routes and empty folders', async (context) => {
  const setup = fixture(context);
  await setup.show();
  assert.equal(apply().disabled, true);
  assert.equal(invalid(), false);
  assert.equal(error(), '', 'an untouched field says nothing');
  for (const name of ['about', 'ABOUT', 'empty', 'index']) {
    globalThis.stackiCapturedToasts = [];
    await setup.type(name);
    assert.equal(invalid(), true);
    assert.equal(error(), '', 'typing alone does not toast');
    noParagraph();
    assert.equal(apply().disabled, true);
    await setup.submit();
    assert.match(error(), /already used/, 'Enter on a refused name says why once');
    assert.equal(setup.writes.length, 0);
  }
  await setup.type('company');
  assert.equal(invalid(), false);
  assert.equal(apply().disabled, false);
  await act(async () => urlInput().blur());
  assert.equal(setup.writes.length, 0, 'Blur never applies the rename');
  await setup.submit();
  assert.deepEqual(setup.writes, [{ kind: 'page', from: 'old.astro', to: 'company.astro' }]);
  assert.equal(setup.closes(), 1);
});

test('folder renaming catches page and folder names and Cancel never writes', async (context) => {
  const setup = fixture(context);
  await setup.show({ item: { kind: 'folder', from: 'about' } });
  for (const name of ['old', 'empty', '../outside', '']) {
    await setup.type(name);
    assert.equal(invalid(), true);
    assert.equal(apply().disabled, true);
  }
  await setup.type('company');
  assert.equal(invalid(), false);
  await act(async () => {
    document.querySelector('.modal button[type="button"]').click();
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
  assert.equal(setup.writes.length, 0);
  assert.equal(setup.closes(), 1);
});

test('late conflicts stay visible and pending saves cannot submit twice', async (context) => {
  const setup = fixture(context);
  let reject;
  let saves = 0;
  await setup.show({
    save: () => {
      saves++;
      return new Promise((_resolve, fail) => {
        reject = fail;
      });
    },
  });
  await setup.type('company');
  await setup.submit();
  await setup.submit();
  assert.equal(saves, 1);
  assert.equal(apply().disabled, true);
  assert.equal(urlInput().disabled, true);
  await act(async () => reject(new Error('The destination was just created by another editor.')));
  assert.match(error(), /another editor/);
  assert.equal(invalid(), true);
  assert.equal(setup.closes(), 0);
  await setup.type('another');
  assert.equal(invalid(), false);
  assert.equal(apply().disabled, false);
});

test('a page row’s settings gear opens the rename popup where the host draws no settings dialog', async (context) => {
  const setup = fixture(context);
  const pages = inventory.pages.map((name) => ({
    path: '/site/src/pages/' + name,
    name,
    route: '/' + name.replace(/\.astro$/, ''),
  }));
  await act(async () =>
    setup.root.render(
      React.createElement(setup.components.PagesPanel, {
        scan: { pages, pageFolders: inventory.folders, layouts: [] },
        currentPage: undefined,
        onSelect() {},
        onCreate() {},
        onDelete() {},
        onMovePage() {},
        onRenameFolder() {},
        onDeleteFolder() {},
        onCreateFolder: async () => undefined,
        onRename: async (change) => setup.writes.push(change),
      }),
    ),
  );
  await act(async () => document.querySelector('[data-order-key="old.astro"] [aria-label="Page settings"]').click());
  assert.equal(urlInput().value, 'old');
  assert.equal(nameInput().value, 'Old', 'the panel offers the page’s Name above its URL name');
  assert.equal(document.querySelector('.rename-input') === null, true);
  assert.equal(apply().textContent, 'Apply');
  await setup.type('about');
  assert.equal(invalid(), true);
  await setup.submit();
  assert.match(error(), /already used/);
  assert.equal(setup.writes.length, 0);
});

test('the Name is saved alone when the URL name stands, and before the move when both changed', async (context) => {
  const setup = fixture(context);
  const steps = [];
  const naming = (custom) => ({
    custom,
    fallback: 'About',
    disabled: false,
    save: async (name) => {
      steps.push(['name', name]);
      return true;
    },
  });
  const typeName = (value) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(setup.dom.window.HTMLInputElement.prototype, 'value').set.call(nameInput(), value);
      nameInput().dispatchEvent(new setup.dom.window.Event('input', { bubbles: true }));
    });
  const folder = { item: { kind: 'folder', from: 'about' }, save: async (change) => void steps.push(['move', change.to]) };
  await setup.show({ ...folder, naming: naming(undefined) });
  assert.equal(nameInput().value, 'About', 'a folder nobody named shows the name made from its own');
  assert.equal(urlInput().value, 'about');
  assert.equal(apply().disabled, true, 'nothing changed yet');
  await typeName('Über uns');
  assert.equal(apply().disabled, false, 'a new Name alone can be applied');
  await setup.submit();
  assert.deepEqual(steps, [['name', 'Über uns']], 'the folder is named and not moved');
  assert.equal(setup.closes(), 1);

  steps.length = 0;
  await setup.show({ ...folder, naming: naming('Über uns'), key: 'both' });
  assert.equal(nameInput().value, 'Über uns');
  await typeName('');
  await setup.type('company');
  await setup.submit();
  assert.deepEqual(
    steps,
    [
      ['name', undefined],
      ['move', 'company'],
    ],
    'the name is saved under the path the folder still has, then the folder moves',
  );

  // A refused URL name holds the Name back too: one Apply, both or neither.
  steps.length = 0;
  await setup.show({ ...folder, naming: naming(undefined), key: 'refused' });
  await typeName('Team');
  await setup.type('empty');
  assert.equal(apply().disabled, true);
  await setup.submit();
  assert.deepEqual(steps, []);

  // The names file could not be written: the dialog stays open and nothing moves.
  steps.length = 0;
  const closed = setup.closes();
  await setup.show({ ...folder, naming: { ...naming(undefined), save: async () => false }, key: 'failed' });
  await typeName('Team');
  await setup.type('company');
  await setup.submit();
  assert.deepEqual(steps, []);
  assert.equal(setup.closes(), closed);
  assert.equal(apply().disabled, false, 'ready for another try');

  // Names still being read: the field waits, and the URL name works as ever.
  await setup.show({ ...folder, naming: { ...naming(undefined), disabled: true }, key: 'waiting' });
  assert.equal(nameInput().disabled, true);
});
