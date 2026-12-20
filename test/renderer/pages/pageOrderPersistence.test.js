// Goal: pages and folders share a durable sibling order without overwriting another editor. The same file holds the
// names a person gave pages and folders: they are parsed as strictly as the order, follow a page when its file moves,
// survive a reorder, and reach the naming store that every list of pages reads.
// Method: exercise the parser and controller with real IPC validation and a witnessed memory disk.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const loadRenderer = require('../../helpers/rendererModule');
const { repoPath, ROOT } = require('../../helpers/sources');
const { parsePageOrder, reorderPageEntries, withPageName, withoutPageNames, pageNameOf, pageNameText, movePageOrderKeys, PAGE_ORDER_LIMITS } =
  loadRenderer('shared/properties/pageOrder.ts');
// One bundle for the controller and the store it publishes to, so the test reads the store the controller writes.
const bundle = repoPath('node_modules/.stacki-test/page-order-persistence.cjs');
fs.mkdirSync(path.dirname(bundle), { recursive: true });
buildSync({
  stdin: {
    contents: `export { PageOrderController, refreshPageNames } from './src/features/pages/pageOrderPersistence';
    export { currentPageNaming } from './src/lib/pageNamingStore';`,
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: bundle,
  bundle: true,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
});
const { PageOrderController, refreshPageNames, currentPageNaming } = require(bundle);
const LOADING = { kind: 'loading', order: { version: 1, entries: [] } };

async function until(predicate) {
  for (let count = 0; count < 100; count += 1) {
    if (predicate()) {
      return;
    }
    await delay(10);
  }
  assert.fail('Page order did not settle');
}

test('page-order parser rejects unsafe paths, duplicates, versions and oversized input', () => {
  const good = { version: 1, entries: ['index.astro', 'about/', 'about/story.mdx'] };
  assert.deepEqual(parsePageOrder(good), good);
  for (const input of [
    undefined,
    {},
    { ...good, version: 2 },
    { ...good, entries: {} },
    ...['../x.astro', '/x.astro', 'a//b/', 'a/./', 'a\\b.astro', '', 'a.js', 'a\0/'].map((entry) => ({ version: 1, entries: [entry] })),
    { version: 1, entries: ['index.astro', 'index.astro'] },
    { version: 1, entries: ['x'.repeat(PAGE_ORDER_LIMITS.pathCharsMax) + '/'] },
  ]) {
    assert.throws(() => parsePageOrder(input));
  }
});

test('folders and pages reorder together while retaining child order', () => {
  const initial = parsePageOrder({
    version: 1,
    entries: ['index.astro', 'about/', 'campus/', 'about/story.astro', 'about/index.astro'],
  });
  const siblings = ['index.astro', 'about/', 'campus/'];
  const next = reorderPageEntries(initial, siblings, {
    source: 'campus/',
    target: 'index.astro',
    position: 'before',
  });
  assert.deepEqual(next.entries, ['about/story.astro', 'about/index.astro', 'campus/', 'index.astro', 'about/']);
  assert.equal(
    reorderPageEntries(next, siblings, {
      source: 'about/story.astro',
      target: 'index.astro',
      position: 'after',
    }),
    next,
  );
  assert.equal(
    reorderPageEntries(next, siblings, {
      source: 'index.astro',
      target: 'index.astro',
      position: 'after',
    }),
    next,
  );
});

test('names are parsed as strictly as the order, and a file without names reads as it always did', () => {
  const entries = ['index.astro', 'about/'];
  const good = { version: 1, entries, names: { 'about.astro': 'Über uns', 'about/': 'Company', '[...lang]/index.astro': 'Start' } };
  const parsed = parsePageOrder(good);
  assert.deepEqual(parsed.names, good.names);
  assert.deepEqual(Object.keys(parsed.names), ['[...lang]/index.astro', 'about.astro', 'about/'], 'names are written sorted by path');
  assert.equal('names' in parsePageOrder({ version: 1, entries }), false, 'no names, no key');
  assert.equal('names' in parsePageOrder({ version: 1, entries, names: {} }), false, 'an empty map is not written back');
  assert.equal(pageNameOf(parsed, 'about.astro'), 'Über uns');
  assert.equal(pageNameOf(parsed, 'contact.astro'), undefined);
  assert.equal(pageNameOf(parsed, 'toString'), undefined, 'only names the file holds');
  for (const names of [
    [],
    'About',
    { 'about.astro': 4 },
    { 'about.astro': '' },
    { 'about.astro': '   ' },
    { 'about.astro': 'Two\nlines' },
    { about: 'No extension and no slash' },
    { '../about.astro': 'Outside' },
    { '/about.astro': 'Absolute' },
    { 'a\\b.astro': 'Backslash' },
    { '': 'Nothing' },
  ]) {
    assert.throws(() => parsePageOrder({ version: 1, entries, names }), JSON.stringify(names));
  }
  // A name is as long as a person makes it: no length is refused (AGENTS.md rule 11).
  assert.equal(parsePageOrder({ version: 1, entries, names: { 'about.astro': 'x'.repeat(100_000) } }).names['about.astro'].length, 100_000);
  // A name typed into the file by hand with spaces around it is read as the name it means, and written back trimmed.
  assert.deepEqual(parsePageOrder({ version: 1, entries, names: { 'about.astro': '  About ' } }).names, { 'about.astro': 'About' });
  assert.equal(pageNameText('  Über uns '), 'Über uns');
  for (const input of ['', '  ', 4, undefined, 'tab\there']) {
    assert.equal(pageNameText(input), undefined);
  }
});

test('naming, renaming and taking a name away each give a new order; the order of rows is untouched', () => {
  const order = parsePageOrder({ version: 1, entries: ['index.astro', 'about.astro'] });
  const named = withPageName(order, 'about.astro', '  Über uns ');
  assert.deepEqual(named, { version: 1, entries: ['index.astro', 'about.astro'], names: { 'about.astro': 'Über uns' } });
  assert.deepEqual(order, { version: 1, entries: ['index.astro', 'about.astro'] }, 'the order given is not changed');
  const both = withPageName(named, 'blog/', 'Journal');
  assert.deepEqual(both.names, { 'about.astro': 'Über uns', 'blog/': 'Journal' });
  assert.deepEqual(withPageName(both, 'about.astro', 'Company').names, { 'about.astro': 'Company', 'blog/': 'Journal' });
  assert.deepEqual(withPageName(both, 'about.astro', undefined).names, { 'blog/': 'Journal' });
  assert.equal('names' in withPageName(named, 'about.astro', undefined), false, 'the last name gone leaves no key');
  assert.deepEqual(withPageName(order, 'about.astro', undefined), order, 'taking away a name that is not there changes nothing');
  assert.throws(() => withPageName(order, 'about.astro', '   '), /Invalid page name/);
  assert.throws(() => withPageName(order, 'about', 'About'), /Invalid page name path/);
  assert.deepEqual(parsePageOrder(JSON.parse(JSON.stringify(both))), both, 'what is written is read back the same');
});

test('deleting a page or folder forgets its name and no other', () => {
  const order = parsePageOrder({
    version: 1,
    entries: ['blog/', 'about.astro'],
    names: { 'about.astro': 'Über uns', 'blog/': 'Journal', 'blog/first.md': 'First', 'contact.astro': 'Contact us' },
  });
  const gone = new Set(['about.astro', 'blog/', 'blog/first.md']);
  const after = withoutPageNames(order, (key) => gone.has(key));
  assert.deepEqual(after, { version: 1, entries: ['blog/', 'about.astro'], names: { 'contact.astro': 'Contact us' } }, 'places are left as they are');
  assert.equal('names' in withoutPageNames(order, () => true), false);
  assert.deepEqual(
    withoutPageNames(order, () => false),
    order,
  );
});

test('names and places follow a page or folder to its new path', () => {
  const order = parsePageOrder({
    version: 1,
    entries: ['about/', 'about/team.astro', 'index.astro'],
    names: { 'about/': 'Company', 'about/team.astro': 'People', 'index.astro': 'Start', 'company/team.astro': 'A page deleted long ago' },
  });
  const moved = movePageOrderKeys(order, (key) => key.replace(/^about\//, 'company/'));
  assert.deepEqual(moved.entries, ['company/', 'company/team.astro', 'index.astro']);
  assert.deepEqual(
    moved.names,
    { 'company/': 'Company', 'company/team.astro': 'People', 'index.astro': 'Start' },
    'the name that moved in wins over one left behind',
  );
  assert.deepEqual(
    movePageOrderKeys(order, (key) => key),
    order,
  );
  assert.throws(() => movePageOrderKeys(order, () => 'index.astro'), /Duplicate page order path/);
  assert.throws(() => movePageOrderKeys(order, () => '../x.astro'), /Invalid page order path/);
});

test('a reorder keeps the names, and orders one shown level even when its rows live in two folders', () => {
  const initial = parsePageOrder({
    version: 1,
    entries: ['kit.astro', '[...lang]/apartment/b.astro', '[...lang]/apartment/a.astro', '[...lang]/', 'gone.astro'],
    names: { 'kit.astro': 'Component kit' },
  });
  // The top level as the panel shows it when `[...lang]/` is not drawn: its pages beside the pages around it.
  const level = ['[...lang]/index.astro', '[...lang]/apartment/', '[...lang]/about.astro', 'kit.astro', '404.astro'];
  const next = reorderPageEntries(initial, level, { source: 'kit.astro', target: '[...lang]/apartment/', position: 'before' });
  assert.deepEqual(next.entries, [
    '[...lang]/apartment/b.astro',
    '[...lang]/apartment/a.astro',
    '[...lang]/index.astro',
    'kit.astro',
    '[...lang]/apartment/',
    '[...lang]/about.astro',
    '404.astro',
  ]);
  assert.deepEqual(next.names, { 'kit.astro': 'Component kit' });
  assert.equal(
    reorderPageEntries(next, level, { source: '[...lang]/apartment/a.astro', target: 'kit.astro', position: 'after' }),
    next,
    'a row of another level is not moved',
  );
});

test('saved order reloads; stale and malformed disk data cannot be overwritten', async () => {
  let source;
  const writes = [];
  globalThis.window = {
    avb: {
      projectMetadata: async () => ({ ok: true, value: source === undefined ? {} : { source } }),
      writeProjectMetadata: async ({ write }) => {
        if (write.base !== source) {
          return { ok: false, error: { code: 'stale', message: 'Changed in another editor.' } };
        }
        source = write.source;
        writes.push(write);
        return { ok: true, value: { source } };
      },
    },
  };
  const firstStates = [];
  const secondStates = [];
  const first = new PageOrderController('/project', LOADING, (state) => firstStates.push(state));
  const second = new PageOrderController('/project', LOADING, (state) => secondStates.push(state));
  try {
    first.reload();
    second.reload();
    await until(() => firstStates.at(-1)?.kind === 'ready' && secondStates.at(-1)?.kind === 'ready');
    const order = { version: 1, entries: ['campus/', 'index.astro', 'about/'] };
    first.save(order);
    await until(() => firstStates.at(-1)?.kind === 'ready');
    assert.equal(writes[0].kind, 'pages');
    second.save({ version: 1, entries: ['about/', 'index.astro', 'campus/'] });
    await until(() => secondStates.at(-1)?.kind === 'failed');
    assert.deepEqual(secondStates.at(-1).order.entries, []);
    assert.deepEqual(JSON.parse(source), order);
    second.reload();
    await until(() => secondStates.at(-1)?.kind === 'ready');
    assert.deepEqual(secondStates.at(-1).order, order);
    source = '{broken';
    second.reload();
    await until(() => secondStates.at(-1)?.kind === 'failed');
    second.save(order);
    assert.equal(source, '{broken');
    assert.equal(writes.length, 1);
  } finally {
    first.close();
    second.close();
    delete globalThis.window;
  }
});

test('a kept order stays ready while it is read again, and a save outranks the read it overtook', async () => {
  // The Pages panel opens on the order it last saw (so its rows hold still) and
  // reads the file again in place. A drag saved before that read lands must not
  // be undone by the older answer.
  let source = JSON.stringify({ version: 1, entries: ['about.astro', 'index.astro'] });
  let answerRead;
  globalThis.window = {
    avb: {
      projectMetadata: () => new Promise((resolve) => (answerRead = () => resolve({ ok: true, value: { source } }))),
      writeProjectMetadata: async ({ write }) => {
        source = write.source;
        return { ok: true, value: { source } };
      },
    },
  };
  const kept = { kind: 'ready', order: { version: 1, entries: ['about.astro', 'index.astro'] }, source };
  const states = [];
  const controller = new PageOrderController('/kept', kept, (state) => states.push(state));
  try {
    const stale = source;
    controller.reload();
    assert.equal(states.length, 0, 'A kept order is not replaced by a loading state');
    const moved = { version: 1, entries: ['index.astro', 'about.astro'] };
    controller.save(moved);
    await until(() => states.at(-1)?.kind === 'ready');
    // The read began before the save; its answer (the bytes before the save) arrives last.
    source = stale;
    answerRead();
    await delay(20);
    assert.deepEqual(states.at(-1).order, moved, 'The older read does not undo the save');
    assert.throws(() => new PageOrderController('/kept', { kind: 'saving', order: moved }, () => undefined), /it starts loading or on a kept order/);
  } finally {
    controller.close();
    delete globalThis.window;
  }
});

test('the order of tens of thousands of pages, deep ones included, is read back whole', () => {
  const entries = Array.from({ length: 30_000 }, (_, index) => `blog/post-${index}.astro`);
  entries.push(`${'deep/'.repeat(300)}page.astro`);
  assert.deepEqual(parsePageOrder({ version: 1, entries }).entries, entries);
});

test('what the controller reads and saves is what every list calls the pages; a failed save takes the name back', async () => {
  let source = JSON.stringify({ version: 1, entries: ['index.astro'], names: { 'about.astro': 'Über uns' } });
  let refuse = false;
  globalThis.window = {
    avb: {
      projectMetadata: async () => ({ ok: true, value: { source } }),
      writeProjectMetadata: async ({ write }) => {
        if (refuse) {
          return { ok: false, error: { code: 'stale', message: 'Changed in another editor.' } };
        }
        source = write.source;
        return { ok: true, value: { source } };
      },
    },
  };
  const states = [];
  const controller = new PageOrderController('/named', LOADING, (state) => states.push(state));
  try {
    assert.equal(await controller.save({ version: 1, entries: [] }), false, 'nothing is saved before the file is read');
    controller.reload();
    await until(() => states.at(-1)?.kind === 'ready');
    assert.deepEqual(states.at(-1).order.names, { 'about.astro': 'Über uns' });
    assert.deepEqual(currentPageNaming().names, { 'about.astro': 'Über uns' }, 'the names read reach the store');
    const named = withPageName(states.at(-1).order, 'blog/', 'Journal');
    const saving = controller.save(named);
    assert.deepEqual(currentPageNaming().names, named.names, 'a name shows at once, before the write lands');
    assert.equal(await saving, true);
    assert.deepEqual(JSON.parse(source), { version: 1, entries: ['index.astro'], names: { 'about.astro': 'Über uns', 'blog/': 'Journal' } });
    assert.equal(source.endsWith('}\n'), true, 'two-space JSON with a final newline, as the order always was');
    assert.equal(await controller.save(named), true, 'the same order again is already on disk');
    refuse = true;
    assert.equal(await controller.save(withPageName(named, 'blog/', undefined)), false);
    assert.equal(states.at(-1).kind, 'failed');
    assert.deepEqual(states.at(-1).order.names, named.names, 'the names before the failed save are the ones shown');
    assert.deepEqual(currentPageNaming().names, named.names, 'and the ones every list goes back to');
  } finally {
    controller.close();
    delete globalThis.window;
  }
});

test('a read of the names that was overtaken by a save does not put the old names back', async () => {
  // The project window reads the file again whenever the window returns. A name saved while that read is under way
  // is newer than what the read saw: its late answer must not undo the name on screen.
  let source = JSON.stringify({ version: 1, entries: [], names: { 'about.astro': 'Old name' } });
  let answerRead;
  let held = false;
  globalThis.window = {
    avb: {
      projectMetadata: () =>
        held ? new Promise((resolve) => (answerRead = () => resolve({ ok: true, value: { source } }))) : Promise.resolve({ ok: true, value: { source } }),
      writeProjectMetadata: async ({ write }) => {
        source = write.source;
        return { ok: true, value: { source } };
      },
    },
  };
  const states = [];
  const controller = new PageOrderController('/raced', LOADING, (state) => states.push(state));
  try {
    await refreshPageNames('/raced');
    assert.deepEqual(currentPageNaming().names, { 'about.astro': 'Old name' }, 'a read nothing overtook is published');
    controller.reload();
    await until(() => states.at(-1)?.kind === 'ready');
    held = true;
    const stale = source;
    const reading = refreshPageNames('/raced');
    // The next task: the read has asked for the file and is held.
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(typeof answerRead, 'function');
    assert.equal(await controller.save(withPageName(states.at(-1).order, 'about.astro', 'New name')), true);
    // The held read answers with the bytes from before the save.
    const saved = source;
    source = stale;
    answerRead();
    await reading;
    source = saved;
    assert.deepEqual(currentPageNaming().names, { 'about.astro': 'New name' });
    // A file that cannot be parsed leaves the names shown as they are, and the read does not reject.
    held = false;
    source = '{broken';
    await refreshPageNames('/raced');
    assert.deepEqual(currentPageNaming().names, { 'about.astro': 'New name' });
    await assert.rejects(refreshPageNames(''), /a project is open/);
  } finally {
    controller.close();
    delete globalThis.window;
  }
});
