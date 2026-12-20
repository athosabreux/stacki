// Goal: a page made under the folder a site routes its languages through exists in every language from the moment it
// is made. `[...lang]/about.astro` is a dynamic route, which Astro builds only for the paths its `getStaticPaths`
// lists; a new page without one is built nowhere. The function is written from astro.config `i18n`.
// Method: the pure writer on literal page paths and language lists (rest and named parameter, default language with
// and without a folder, no languages, a page with a parameter of its own), the config reader it is fed from on
// literal config sources, and the page text that comes out, parsed again to see the function sits in the frontmatter.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newPageText } from '#dist/electron/documents/componentFile.js';
import { siteLanguagesOf, siteSettingsOf } from '#dist/electron/handlers/pageSettingsPlan.js';
import { localePagePaths } from '#dist/electron/project/localePagePaths.js';
import { isLocaleParameter, isRestLocaleParameter, localeParameterFolderOf, localeParameterName } from '#dist/shared/properties/localeParameter.js';

import type { LocalePathLanguages } from '#dist/electron/project/localePagePaths.js';

const DE_EN: LocalePathLanguages = { folders: ['de', 'en'], defaultFolder: 'de', prefixDefault: false };
const NONE: LocalePathLanguages = { folders: [], defaultFolder: undefined, prefixDefault: false };
const paths = (page: string, languages: LocalePathLanguages = DE_EN): string => {
  const written = localePagePaths(page, languages);
  assert.equal(written.kind, 'paths', page);
  return written.kind === 'paths' ? written.frontmatter : '';
};

test('a rest parameter lists the default language at the root and every other language by its folder', () => {
  assert.equal(paths('[...lang]/about'), "export function getStaticPaths() {\n  return [{ params: { lang: undefined } }, { params: { lang: 'en' } }];\n}");
  assert.match(paths('[...locale]/blog/first-post'), /\{ params: \{ locale: undefined \} \}, \{ params: \{ locale: 'en' \} \}/);
  // A site that gives its default language a folder too serves nothing at the root.
  const prefixed = paths('[...lang]/about', { ...DE_EN, prefixDefault: true });
  assert.match(prefixed, /return \[\{ params: \{ lang: 'de' \} \}, \{ params: \{ lang: 'en' \} \}\];/);
  // No languages listed: the page is the root's, in the one language there is.
  assert.match(paths('[...lang]/about', NONE), /return \[\{ params: \{ lang: undefined \} \}\];/);
});

test('a named parameter takes exactly one language, so the default one is listed only where it has a folder', () => {
  assert.match(paths('[lang]/about'), /return \[\{ params: \{ lang: 'en' \} \}\];/);
  assert.match(paths('[locale]/about', { ...DE_EN, prefixDefault: true }), /return \[\{ params: \{ locale: 'de' \} \}, \{ params: \{ locale: 'en' \} \}\];/);
  assert.deepEqual(localePagePaths('[lang]/about', NONE), { kind: 'no-languages', folder: '[lang]' });
  assert.deepEqual(localePagePaths('[lang]/about', { folders: ['de'], defaultFolder: 'de', prefixDefault: false }), { kind: 'no-languages', folder: '[lang]' });
});

test('a page outside the language folder, or with a parameter of its own, gets no paths written for it', () => {
  for (const page of ['about', 'blog/post', 'en/about', 'docs/[...lang]/about', '[...lang]/[slug]', '[...lang]/blog/[...rest]', '[slug]/about', '[...lang]']) {
    assert.deepEqual(localePagePaths(page, DE_EN), { kind: 'none' }, page);
  }
});

test('the language parameter is told by its name alone', () => {
  for (const [segment, rest, name] of [
    ['[lang]', false, 'lang'],
    ['[...lang]', true, 'lang'],
    ['[locale]', false, 'locale'],
    ['[...locale]', true, 'locale'],
  ] as const) {
    assert.equal(isLocaleParameter(segment), true, segment);
    assert.equal(isRestLocaleParameter(segment), rest, segment);
    assert.equal(localeParameterName(segment), name, segment);
  }
  for (const segment of ['lang', '[language]', '[slug]', '[...slug]', 'en', '[lang].json']) {
    assert.equal(isLocaleParameter(segment), false, segment);
    assert.equal(localeParameterName(segment), undefined, segment);
  }
  assert.equal(localeParameterFolderOf('[...lang]/about.astro'), '[...lang]');
  assert.equal(localeParameterFolderOf('[...lang]'), undefined, 'the folder itself sits under nothing');
  assert.equal(localeParameterFolderOf('blog/[...lang]/about.astro'), undefined);
  assert.equal(localeParameterFolderOf('about.astro'), undefined);
});

test('the languages are read from the config as written, and the older reading of it is unchanged', () => {
  const config = (routing: string): string =>
    `export default defineConfig({\n  i18n: {\n    locales: ["de", "en", { path: "spanish", codes: ["es", "es-CR"] }],\n    defaultLocale: "de",\n    routing: {\n      prefixDefaultLocale: ${routing},\n    },\n  },\n});\n`;
  assert.deepEqual(siteLanguagesOf(config('false')), { folders: ['de', 'en', 'spanish'], defaultFolder: 'de', prefixDefault: false });
  assert.deepEqual(siteLanguagesOf(config('true')), { folders: ['de', 'en', 'spanish'], defaultFolder: 'de', prefixDefault: true });
  assert.deepEqual(siteLanguagesOf('export default {};'), { folders: [], defaultFolder: undefined, prefixDefault: false });
  // The homepage swap's reading keeps a default language's folder wherever the option is written at all.
  assert.deepEqual(siteSettingsOf(config('false')).locales, ['de', 'en', 'spanish']);
  assert.deepEqual(siteSettingsOf('export default { i18n: {\n locales: ["de", "en"],\n defaultLocale: "de",\n },\n};').locales, ['en']);
});

test('the new page carries the paths in its frontmatter, with the file’s own line endings', () => {
  const frontmatter = paths('[...lang]/about');
  for (const eol of ['\n', '\r\n'] as const) {
    const layout = { name: 'Base', path: '/site/src/layouts/Base.astro' };
    const text = newPageText({ pagePath: '/site/src/pages/[...lang]/about.astro', layout, eol, frontmatter });
    const lines = text.split(eol);
    assert.equal(lines[0], '---');
    assert.equal(lines[1], "import Base from '../../layouts/Base.astro';");
    assert.ok(lines.includes('export function getStaticPaths() {'));
    assert.ok(lines.indexOf('export function getStaticPaths() {') < lines.lastIndexOf('---'), 'inside the frontmatter');
    assert.ok(lines.includes('<Base></Base>'));
    assert.equal(text.replaceAll(eol, '').includes('\n') || text.replaceAll(eol, '').includes('\r'), false, 'one kind of line ending');
    const bare = newPageText({ pagePath: '/site/src/pages/[...lang]/about.astro', layout: undefined, eol, frontmatter });
    assert.equal(bare, ['---', ...frontmatter.split('\n'), '---', ''].join(eol));
  }
  // A page outside the folder is written as it always was.
  assert.equal(newPageText({ pagePath: '/site/src/pages/about.astro', layout: undefined, eol: '\n' }).includes('getStaticPaths'), false);
});
