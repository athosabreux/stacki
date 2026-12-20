// Goal: in a list prop whose items hold an image (`slides?: { image: ImageMetadata; alt: string }[]`, written as
// `[{ image: hero1, alt: … }, …]` with the pictures imported), each row leads with its picture, and choosing a file
// from src/ for an item's image hands the host the list's literal and the field to write (itemAssetTarget.ts), where
// it used to be refused with "A list item's image is a URL". A file from public/ is still written by the list itself,
// as its URL; a host that takes no src/ files keeps the old refusal. An object prop (`scene={{ src: hero }}`) hands
// its own object literal, with the path starting at its field.
// Method: the real ListField and ObjectGroupField, bundled as the app bundles them and rendered in jsdom with the
// window bridge stubbed: the project's files, and an import resolved to its file. The pick goes through the app's
// request plumbing (assetPick.ts): the request the field makes is answered as the Assets panel answers a click on a
// tile. What the field hands back (the target, the array text) is checked as text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');

const buildDirectory = repoPath('node_modules/.stacki-test/list-image-pick');
// The next task: the bridge's stubbed answers resolve on it.
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));
const { waitFor } = require('../../helpers/waitFor.js');

const SLIDES = '[{ image: hero1, alt: "Lobby" }, { image: hero2, alt: "Garden" }]';
// The page's imports, as the panel's data context holds them: the frontmatter's code.
const IMPORTS = 'import hero1 from "../assets/hero-1.jpg";\nimport hero2 from "../assets/hero-2.jpg";\n';
const SHAPE = [
  { name: 'image', kind: 'image' },
  { name: 'alt', kind: 'text' },
];
const FILES = ['src/assets/hero-1.jpg', 'src/assets/hero-2.jpg', 'src/assets/hero-3.jpg', 'public/images/pool.jpg'];

async function bundle() {
  fs.mkdirSync(buildDirectory, { recursive: true });
  const entry = path.join(buildDirectory, 'entry.jsx');
  fs.writeFileSync(
    entry,
    [
      `export { default as ListField } from ${JSON.stringify(repoPath('src/features/props/ListField.tsx'))};`,
      `export { onAssetRequest } from ${JSON.stringify(repoPath('src/ui/assetPick.ts'))};`,
    ].join('\n'),
  );
  const outfile = path.join(buildDirectory, 'bundle.js');
  await esbuild.build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  return outfile;
}

function installDOM() {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  require('../../helpers/popupDom').installPopupDOM(dom.window);
  for (const key of ['window', 'document', 'Element', 'HTMLElement', 'Node', 'MouseEvent']) {
    global[key] = key === 'window' ? dom.window : dom.window[key];
  }
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
  global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  global.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  global.ResizeObserver = dom.window.ResizeObserver;
  const entries = [
    { rel: 'src', name: 'src', parent: '', root: 'src', isDir: true, isRoot: true },
    { rel: 'public', name: 'public', parent: '', root: 'public', isDir: true, isRoot: true },
    ...FILES.map((rel) => ({
      rel,
      name: rel.split('/').pop(),
      parent: rel.split('/').slice(0, -1).join('/'),
      root: rel.split('/')[0],
      abs: `/p/${rel}`,
      isDir: false,
      size: 10,
    })),
  ];
  dom.window.avb = {
    listAssets: async () => ({ entries, missing: false }),
    onAssetsChanged: () => () => {},
    getFilePath: () => '',
    resolveSourcePath: async (payload) => ({ ok: true, rel: `src/assets/${payload.spec.split('/').pop()}` }),
    assetDimensions: async () => ({ ok: false }),
  };
  return dom;
}

async function setup(props) {
  const outfile = await bundle();
  const dom = installDOM();
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const { act } = React;
  const { ListField, onAssetRequest } = require(outfile);
  const requests = [];
  const stop = onAssetRequest((request) => requests.push(request));
  const host = document.createElement('div');
  document.getElementById('root').appendChild(host);
  const root = createRoot(host);
  const calls = { picks: [], writes: [] };
  let value = props.value;
  const render = async () => {
    await act(async () => {
      root.render(
        React.createElement(ListField, {
          value,
          itemShape: SHAPE,
          projectPath: '/p',
          filePath: '/p/src/pages/index.astro',
          dataContext: { imports: IMPORTS, frontmatter: '' },
          ...props,
          onChange: (text) => {
            calls.writes.push(text);
            value = text;
          },
        }),
      );
    });
    await act(async () => nextTask());
  };
  await render();
  const press = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.MouseEvent('pointerdown', { bubbles: true }));
      element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    });
    await render();
  };
  // Opens row `index` (or, for `'new'`, a new item from Add item), presses its image field's Choose button, and answers
  // the request with `rel`.
  const pickFor = async (index, rel) => {
    const opener =
      index === 'new'
        ? host.querySelector('.list-field-add')
        : (host.querySelectorAll('.list-field-row .list-field-text')[index] ?? host.querySelectorAll('.list-field-row')[index]);
    await press(opener);
    const choose = document.querySelector('.list-item-editor .af-choose');
    assert.ok(choose, 'the image field has a Choose button');
    const asked = requests.length;
    await act(async () => {
      choose.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
    });
    const request = await waitFor({ what: 'the field asks the Assets panel for a file', read: () => requests[asked], until: (value) => value !== undefined });
    const entry = { rel, name: rel.split('/').pop(), parent: '', root: rel.split('/')[0], abs: `/p/${rel}`, isDir: false, size: 10 };
    await act(async () => request.onPick(rel, entry));
    await render();
  };
  const cleanup = async () => {
    stop();
    await act(async () => root.unmount());
  };
  const editorOpen = () => document.querySelector('.list-item-editor') !== null;
  return { host, calls, pickFor, render, cleanup, editorOpen };
}

test('each row of a list of images leads with its picture, found through its import', async () => {
  const view = await setup({ value: SLIDES, onPickItemAsset: () => {} });
  const rows = view.host.querySelectorAll('.list-field-row');
  assert.equal(rows.length, 2);
  // The picture of each, once the files are read and its import resolved: a thumbnail, never the image icon.
  await waitFor({
    what: 'every row shows its picture',
    read: async () => {
      await view.render();
      return [...rows].map((row) => row.querySelector('img.list-field-thumb, .list-field-thumb img') !== null);
    },
    until: (shown) => shown.every(Boolean),
  });
  await view.cleanup();
});

test('a src/ file picked for slide 2 goes to the host with the list and the field; a public/ one is its URL', async () => {
  const picks = [];
  const view = await setup({ value: SLIDES, onPickItemAsset: (target, picked) => picks.push({ target, picked }) });
  await view.pickFor(1, 'src/assets/hero-3.jpg');
  assert.equal(picks.length, 1, 'the pick is the host’s');
  assert.deepEqual(picks[0].target, { base: SLIDES, path: [1, 'image'], held: 'module' });
  assert.equal(picks[0].picked.rel, 'src/assets/hero-3.jpg');
  assert.deepEqual(
    view.calls.writes.filter((text) => text.includes('hero3')),
    [],
    'the list writes nothing of its own for it',
  );
  await view.pickFor(0, 'public/images/pool.jpg');
  assert.equal(picks.length, 1, 'a public/ file is not the host’s');
  assert.ok(
    view.calls.writes.some((text) => text.startsWith('[{ image: "/images/pool.jpg", alt: "Lobby" }')),
    view.calls.writes.join('\n'),
  );
  await view.cleanup();
});

test('a host that takes no src/ files keeps the list from writing one', async () => {
  const view = await setup({ value: SLIDES });
  await view.pickFor(1, 'src/assets/hero-3.jpg');
  assert.ok(!view.calls.writes.some((text) => text.includes('hero-3') || text.includes('hero3')), view.calls.writes.join('\n'));
  await view.cleanup();
});

test('the one item of an object prop hands its list of one, which the object field turns into its own literal', async () => {
  const picks = [];
  const view = await setup({
    value: '[{ image: hero1, alt: "Lobby" }]',
    layout: 'one-item',
    itemsMax: 1,
    onPickItemAsset: (target) => picks.push(target),
  });
  await view.pickFor(0, 'src/assets/hero-2.jpg');
  // The list of one item is what ObjectGroupField turns into its object (objectPicker): `[0, …]` is its one item.
  assert.deepEqual(picks, [{ base: '[{ image: hero1, alt: "Lobby" }]', path: [0, 'image'], held: 'module' }]);
  await view.cleanup();
});

test('a picture picked in a new item hands the list with the item at its end, and closes the item', async () => {
  const picks = [];
  const view = await setup({ value: SLIDES, onPickItemAsset: (target) => picks.push(target) });
  await view.pickFor('new', 'src/assets/hero-3.jpg');
  assert.equal(picks.length, 1);
  assert.equal(picks[0].path.join(), '2,image', 'the new item is the third');
  assert.match(picks[0].base, /^\[\{ image: hero1, alt: "Lobby" \}, \{ image: hero2, alt: "Garden" \}, \{ image: "", alt: "" \}\]$/);
  assert.equal(view.editorOpen(), false, 'the popup closes, so the item is not added a second time when it would close');
  assert.deepEqual(view.calls.writes, [], 'the list writes nothing itself: the host adds the item with its picture');
  await view.cleanup();
});
