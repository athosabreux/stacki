// Goal: the pages panel tree and drag boundary stay bounded and structurally typed. A top-level folder that only
// stands for the site's language is not drawn: its pages and folders are rows of the top level under their real
// paths, and a page dropped on the top level never leaves that folder.
// Methodology: build nested pages/folders, count them iteratively, then reject
// malformed JSON, invalid paths and cyclic trees; any depth is accepted. For the folder that is not drawn: which
// folders those are, the rows of a level in order, the level a key is shown on, and where a drop sends a page.
const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../../helpers/rendererModule')('src/features/pages/pageTree.ts');
const { orderedPageTree } = require('../../helpers/rendererModule')('src/features/pages/pageTreeOrder.ts');

const page = (name) => ({ path: `/project/src/pages/${name}`, name, route: `/${name}` });

test('page tree builds implicit folders and preserves page basenames', () => {
  const tree = model.buildPageTree([page('index.astro'), page('blog/post.mdx')], ['empty', 'blog']);
  assert.equal(tree.pages[0].base, 'index.astro');
  assert.equal(tree.directories.get('blog').pages[0].base, 'post.mdx');
  assert.equal(tree.directories.has('empty'), true);
  assert.equal(model.countTreePages(tree), 2);
  assert.deepEqual([...model.collectPageTreeDirectories(tree)].sort(), ['blog', 'empty']);
});

test('page drag parser accepts its wire shape and rejects malformed boundaries', () => {
  assert.deepEqual(model.parsePageDragText(JSON.stringify({ path: '/project/src/pages/index.astro', name: 'index.astro' })), {
    path: '/project/src/pages/index.astro',
    name: 'index.astro',
  });
  for (const value of ['', '{', 'null', '{}', JSON.stringify({ path: '/project/index.astro', name: '../index.astro' })]) {
    assert.equal(model.parsePageDragText(value), undefined);
  }
});

test('page tree rejects invalid source paths and takes folders of any depth', () => {
  assert.throws(() => model.buildPageTree([page('../index.astro')], []));
  const deep = model.buildPageTree([page('a/'.repeat(400) + 'index.astro')], []);
  assert.equal(model.countTreePages(deep), 1);
  assert.equal(model.collectPageTreeDirectories(deep).size, 400);
  const cyclic = { directories: new Map(), pages: [] };
  cyclic.directories.set('again', cyclic);
  assert.throws(() => model.countTreePages(cyclic), /a directory appears twice \(cycle\)/);
});

test('a cyclic tree fails at once, not after visiting up to the item limit', () => {
  // Regression: with the item limit raised to the platform maximum, the cycle above ran for
  // minutes (570 s on a Windows runner) before its limit assertion fired.
  const cyclic = { directories: new Map(), pages: [] };
  const inner = { directories: new Map([['back', cyclic]]), pages: [] };
  cyclic.directories.set('inner', inner);
  const started = Date.now();
  assert.throws(() => model.countTreePages(cyclic), /a directory appears twice \(cycle\)/);
  assert.ok(Date.now() - started < 1_000, 'the cycle is found within a second');
  const shared = { directories: new Map(), pages: [page('a.astro')] };
  const diamond = {
    directories: new Map([
      ['left', shared],
      ['right', shared],
    ]),
    pages: [],
  };
  assert.throws(() => model.countTreePages(diamond), /a directory appears twice/);
});

test('a folder that only stands for the language gives its rows to the top level, under their real paths', () => {
  const names = [
    '[...lang]/index.astro',
    '[...lang]/about.astro',
    '[...lang]/apartment/[slug].astro',
    'kit.astro',
    '404.astro',
    'en/index.astro',
    'en/team.astro',
    'docs/en/x.astro',
  ];
  const tree = model.buildPageTree(names.map(page), ['[...lang]/guest']);
  const naming = { locales: { folders: ['en'] } };
  const hidden = model.hiddenPageFolders(tree, naming);
  assert.deepEqual([...hidden].sort(), ['[...lang]', 'en']);
  assert.deepEqual(
    [...model.hiddenPageFolders(tree, { locales: { folders: [] } })],
    ['[...lang]'],
    'a language’s name is a folder like any other without the config',
  );
  assert.equal(model.NO_HIDDEN_FOLDERS.size, 0);
  const keys = (relative, node, order = { version: 1, entries: [] }) => orderedPageTree(node, relative, order, hidden).map((entry) => entry.key);
  // Index pages lead, then folders by name, then pages by name; a status page last.
  assert.deepEqual(keys('', tree), [
    '[...lang]/index.astro',
    'en/index.astro',
    '[...lang]/apartment/',
    'docs/',
    '[...lang]/guest/',
    '[...lang]/about.astro',
    'kit.astro',
    'en/team.astro',
    '404.astro',
  ]);
  assert.deepEqual(keys('docs', tree.directories.get('docs')), ['docs/en/'], 'only a top-level folder dissolves');
  assert.deepEqual(keys('[...lang]/apartment', tree.directories.get('[...lang]').directories.get('apartment')), ['[...lang]/apartment/[slug].astro']);
  // The saved order ranks the level across both folders.
  const saved = { version: 1, entries: ['kit.astro', '[...lang]/about.astro', '[...lang]/index.astro'] };
  assert.deepEqual(keys('', tree, saved).slice(0, 4), ['kit.astro', '[...lang]/about.astro', '[...lang]/index.astro', 'en/index.astro']);
  // With nothing hidden the folders are rows, as before.
  assert.deepEqual(
    orderedPageTree(tree, '', { version: 1, entries: [] }).map((entry) => entry.key),
    ['[...lang]/', 'docs/', 'en/', 'kit.astro', '404.astro'],
  );
  assert.equal(model.pageLevelOf('[...lang]/about.astro', hidden), '');
  assert.equal(model.pageLevelOf('[...lang]/apartment/', hidden), '');
  assert.equal(model.pageLevelOf('[...lang]/apartment/[slug].astro', hidden), '[...lang]/apartment');
  assert.equal(model.pageLevelOf('kit.astro', hidden), '');
  assert.equal(model.pageLevelOf('docs/en/x.astro', hidden), 'docs/en');
  assert.equal(model.pageLevelOf('docs/', hidden), '');
});

test('a page dropped on the top level stays inside the folder that is not drawn', () => {
  const hidden = new Set(['[...lang]']);
  // Out of a folder inside it: up to the top of what the panel shows, which is the language folder.
  assert.equal(model.pageDropDirectory('[...lang]/apartment/one.astro', '', hidden), '[...lang]');
  // Already there: the same folder, so the panel moves nothing.
  assert.equal(model.pageDropDirectory('[...lang]/about.astro', '', hidden), '[...lang]');
  // A page beside the folder, or under a folder that is drawn, goes to the pages folder itself.
  assert.equal(model.pageDropDirectory('kit.astro', '', hidden), '');
  assert.equal(model.pageDropDirectory('blog/post.astro', '', hidden), '');
  // A folder row takes what is dropped on it, from anywhere.
  assert.equal(model.pageDropDirectory('[...lang]/about.astro', 'blog', hidden), 'blog');
  assert.equal(model.pageDropDirectory('kit.astro', '[...lang]/apartment', hidden), '[...lang]/apartment');
  assert.equal(model.pageDropDirectory('[...lang]/apartment/one.astro', '', model.NO_HIDDEN_FOLDERS), '');
  assert.throws(() => model.pageDropDirectory('../x.astro', '', hidden), /relative path segments/);
});

test('new pages and folders go beside the pages of every language, where a site has such a folder', () => {
  assert.equal(model.newPageFolder(new Set(['[...lang]'])), '[...lang]');
  assert.equal(model.newPageFolder(new Set(['[lang]', 'en'])), '[lang]', 'a folder named after one language is never the default');
  assert.equal(model.newPageFolder(new Set(['en', 'fr'])), '', 'a page made in one language’s folder would be in that language alone');
  assert.equal(model.newPageFolder(new Set(['[lang]', '[...locale]'])), '', 'two such folders: nothing says which is meant');
  assert.equal(model.newPageFolder(model.NO_HIDDEN_FOLDERS), '');
  assert.equal(model.newPagePath('about', '[...lang]'), '[...lang]/about');
  assert.equal(model.newPagePath(' blog/post-1 ', '[...lang]'), '[...lang]/blog/post-1', 'a folder typed with the name goes inside');
  assert.equal(model.newPagePath('[...lang]/about', '[...lang]'), '[...lang]/about', 'typed in full, it is not doubled');
  assert.equal(model.newPagePath('/about', '[...lang]'), '[...lang]/about');
  assert.equal(model.newPagePath('about', ''), 'about', 'the root, where the person picked it or the site has no such folder');
});
