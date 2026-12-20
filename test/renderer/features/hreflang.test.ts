// Goal: the Languages panel's hreflang check (src/features/siteLocales/hreflang.ts) reads a rendered page's head as a
// search engine does: `<link rel="alternate" hreflang>` in any attribute order and quoting, `rel` among other words,
// a regional tag (`de-CH`) naming its language, `x-default` on its own; links outside the head, other `rel` values
// and empty hreflang values do not count. The snippet it offers builds every language's address and x-default with
// Astro's own helper. Method: bundle the pure module through the renderer's bundler and run it on sample HTML.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import type * as HreflangModule from '../../../src/features/siteLocales/hreflang.ts';

const loadRenderer: unknown = createRequire(import.meta.url)('../../helpers/rendererModule.js');
const isLoader = (value: unknown): value is (file: string) => unknown => typeof value === 'function';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isModule = (value: unknown): value is typeof HreflangModule => isRecord(value) && typeof value['hreflangReport'] === 'function';

assert.ok(isLoader(loadRenderer), 'the renderer loader is a function');
const loaded = loadRenderer('src/features/siteLocales/hreflang.ts');
assert.ok(isModule(loaded), 'the module exports what this test calls');
const { hreflangLinks, hreflangReport, hreflangSnippet, namesLanguage } = loaded;

const COMPLETE = `<!doctype html><html lang="de-CH"><head>
  <meta charset="utf-8">
  <link rel="canonical" href="https://example.com/about">
  <link rel="alternate" hreflang="de-CH" href="https://example.com/about">
  <link href='https://example.com/en/about' hreflang='en' rel='alternate'/>
  <LINK REL="Alternate Stylesheet" HREFLANG="x-default" HREF="https://example.com/about?a=1&amp;b=2">
</head><body><link rel="alternate" hreflang="fr" href="/fr/about"></body></html>`;

test('the links of the head are read in any attribute order, case and quoting; the body is not the head', () => {
  assert.deepEqual(hreflangLinks(COMPLETE), [
    { hreflang: 'de-CH', href: 'https://example.com/about' },
    { hreflang: 'en', href: 'https://example.com/en/about' },
    { hreflang: 'x-default', href: 'https://example.com/about?a=1&b=2' },
  ]);
});

test('a page naming every language and x-default is complete; a regional tag names its language', () => {
  const report = hreflangReport(COMPLETE, ['de', 'en']);
  assert.equal(report.complete, true);
  assert.deepEqual(
    report.languages.map((language) => [language.code, language.link?.hreflang]),
    [
      ['de', 'de-CH'],
      ['en', 'en'],
    ],
  );
  assert.equal(namesLanguage('pt_BR', 'pt-br'), true);
  // Beside a site language of that exact tag, a regional link names only that one.
  const british = hreflangReport('<head><link rel="alternate" hreflang="en-GB" href="/uk"></head>', ['en', 'en-GB']);
  assert.deepEqual(
    british.languages.map((language) => [language.code, language.link?.hreflang]),
    [
      ['en', undefined],
      ['en-GB', 'en-GB'],
    ],
  );
  assert.equal(namesLanguage('de', 'de-CH'), false, 'a plain tag does not name one region of it');
  assert.equal(namesLanguage('den', 'de'), false);
});

test('missing languages and a missing x-default are reported; other links do not count', () => {
  const partial = `<head>
    <link rel="alternate" hreflang="de" href="/">
    <link rel="alternate" type="application/rss+xml" href="/rss.xml">
    <link rel="preload" hreflang="en" href="/en">
    <link rel="alternate" hreflang="" href="/x">
  </head>`;
  const report = hreflangReport(partial, ['de', 'en', 'fr']);
  assert.deepEqual(
    report.languages.map((language) => [language.code, language.link === undefined]),
    [
      ['de', false],
      ['en', true],
      ['fr', true],
    ],
  );
  assert.equal(report.xDefault, undefined);
  assert.equal(report.complete, false);
  assert.equal(hreflangReport('<html><head></head><body></body></html>', ['de']).complete, false);
});

test('the snippet names every language and x-default with Astro’s helper, the language folders stripped from the path', () => {
  const snippet = hreflangSnippet({ codes: ['de', 'en'], folders: ['en'], primary: 'de', base: '' });
  assert.equal(
    snippet,
    [
      '---',
      'import { getAbsoluteLocaleUrl } from "astro:i18n";',
      '',
      '// The page’s path without the base and the language folder: "about" for /en/about.',
      'const hreflangPath = Astro.url.pathname.replace(/^\\/(?:en)(?=\\/|$)/, "").replace(/^\\/+/, "");',
      '---',
      '<link rel="alternate" hreflang="de" href={getAbsoluteLocaleUrl("de", hreflangPath)} />',
      '<link rel="alternate" hreflang="en" href={getAbsoluteLocaleUrl("en", hreflangPath)} />',
      '<link rel="alternate" hreflang="x-default" href={getAbsoluteLocaleUrl("de", hreflangPath)} />',
      '',
    ].join('\n'),
  );
  const based = hreflangSnippet({ codes: ['en', 'pt-br'], folders: ['en', 'pt-br'], primary: 'en', base: '/docs' });
  assert.match(based, /\.replace\(\/\^\\\/docs\(\?=\\\/\|\$\)\/, ""\)\.replace\(\/\^\\\/\(\?:en\|pt-br\)/);
  // The path the snippet computes, run as the page would run it.
  const strip = /const hreflangPath = Astro\.url\.pathname(.*);/.exec(based)?.[1];
  assert.ok(strip !== undefined);
  const pathOf = (pathname: string): unknown => vm.runInNewContext(`pathname${strip}`, { pathname });
  assert.deepEqual(
    ['/docs/pt-br/about/', '/docs/about', '/docs', '/docs/english'].map((pathname) => pathOf(pathname)),
    ['about/', 'about', '', 'english'],
  );
});
