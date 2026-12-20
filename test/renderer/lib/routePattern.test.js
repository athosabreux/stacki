// Goal: one reading of a route pattern for the canvas, the link field and the Pages panel. A `[name]` takes one
// segment; a `[...name]` takes none, one or several wherever it stands, as Astro serves it; a language parameter
// (`[lang]`, `[...lang]`, `[locale]`, `[...locale]`) takes a language of the site and nothing else once the site's
// languages are known. The bug this pins: `/` and `/about` fitted no pattern of a site that builds every language
// from one file under `[...lang]/`, because a rest parameter had to be last and take at least one segment.
// Method: the pure functions on literal addresses and patterns: each rule, its edge (root, trailing slash, empty
// segment, case), and the inputs that are no site path.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const load = require('../../helpers/rendererModule');

const { routeFitsPattern, routeSegments, isLocaleParameter, isLocaleFolderName, staticSegmentCount, NO_ROUTE_LOCALES } = load('src/lib/routePattern.ts');
const LOCALES = { folders: ['de', 'en', 'pt-BR'] };
const fits = (path, pattern) => routeFitsPattern(path, pattern, NO_ROUTE_LOCALES);
const fitsKnown = (path, pattern) => routeFitsPattern(path, pattern, LOCALES);

test('segments: the root has none, a trailing slash adds none, and what is no site path has no reading', () => {
  assert.deepEqual(routeSegments('/'), []);
  assert.deepEqual(routeSegments('/about/'), ['about']);
  assert.deepEqual(routeSegments('/en/about'), ['en', 'about']);
  assert.equal(routeSegments('about'), undefined);
  assert.equal(routeSegments(''), undefined);
  assert.equal(routeSegments('/a//b'), undefined);
});

test('written segments and named parameters take exactly one segment each', () => {
  assert.ok(fits('/about', '/about'));
  assert.ok(!fits('/About', '/about'), 'a written segment is matched as written');
  assert.ok(fits('/posts/a', '/posts/[slug]'));
  assert.ok(!fits('/posts', '/posts/[slug]'));
  assert.ok(!fits('/posts/a/b', '/posts/[slug]'));
  assert.ok(!fits('/', '/[slug]'));
  assert.ok(!fits('posts/a', '/posts/[slug]'));
  assert.ok(!fits('/posts/a', 'posts/[slug]'));
});

test('a rest parameter takes none, one or several segments, wherever it stands', () => {
  assert.ok(fits('/', '/[...slug]'));
  assert.ok(fits('/a/b/c', '/[...slug]'));
  assert.ok(fits('/docs', '/docs/[...path]'));
  assert.ok(fits('/docs/a/b', '/docs/[...path]'));
  assert.ok(!fits('/', '/docs/[...path]'));
  assert.ok(fits('/about', '/[...lang]/about'));
  assert.ok(fits('/en/about', '/[...lang]/about'));
  assert.ok(fits('/en/gb/about/', '/[...lang]/about'));
  assert.ok(!fits('/about/more', '/[...lang]/about'));
  assert.ok(fits('/a/x/b/y', '/[...first]/x/[...second]/y'));
  assert.ok(!fits('/a/x/b', '/[...first]/x/[...second]/y'));
});

test('a language parameter takes a language of the site, and a rest one takes it whenever one is there', () => {
  assert.ok(fitsKnown('/', '/[...lang]'));
  assert.ok(fitsKnown('/en', '/[...lang]'));
  assert.ok(fitsKnown('/PT-br/', '/[...locale]'), 'case is not told apart');
  assert.ok(!fitsKnown('/imprint', '/[...lang]'), 'a word that is no language is no home page');
  assert.ok(!fitsKnown('/en/gb', '/[...lang]'), 'one folder, not several');
  assert.ok(fitsKnown('/imprint', '/[...lang]/[page]'));
  assert.ok(!fitsKnown('/en', '/[...lang]/[page]'), 'the language is taken, so no page is left');
  assert.ok(fits('/en', '/[...lang]/[page]'), 'unknown languages: the parameter may take nothing');
  assert.ok(fitsKnown('/en/about', '/[lang]/about'));
  assert.ok(!fitsKnown('/fr/about', '/[lang]/about'));
  assert.ok(!fitsKnown('/about', '/[lang]/about'), 'a named language parameter needs its segment');
  assert.ok(fitsKnown('/en/a/b', '/[...lang]/[...rest]'), 'another rest parameter stays one');
  assert.ok(fitsKnown('/x/y', '/[...slug]'), 'a parameter by another name is not a language');
});

test('which segments stand for the language, and how specific a pattern is', () => {
  for (const segment of ['[lang]', '[...lang]', '[locale]', '[...locale]', '[...Lang]']) {
    assert.ok(isLocaleParameter(segment), segment);
  }
  for (const segment of ['lang', '[language]', '[slug]', '[...slug]', '[lang].json', 'en']) {
    assert.ok(!isLocaleParameter(segment), segment);
  }
  assert.ok(isLocaleFolderName('EN', LOCALES));
  assert.ok(!isLocaleFolderName('english', LOCALES));
  assert.ok(!isLocaleFolderName('en', NO_ROUTE_LOCALES));
  assert.equal(staticSegmentCount('/[...lang]/apartment/[slug]'), 1);
  assert.equal(staticSegmentCount('/'), 0);
  assert.equal(staticSegmentCount('/a/b'), 2);
});
