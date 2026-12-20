// The Languages panel's hreflang check, read-only: whether a rendered page names each of the site's languages with
// `<link rel="alternate" hreflang="…">` in its head, and `x-default`, as search engines expect of a multilingual site.
// The page is the one the canvas shows, as the dev server renders it; nothing here changes a site file. Where links
// are missing, the panel offers a snippet for a layout's head that builds them with Astro's own `astro:i18n` helpers.
//
// A language counts as named by its own code or by a regional variant of it (`de-CH` names `de`), case and `_`/`-`
// aside, since hreflang values are language tags and sites often write the region they serve.

/** One `<link rel="alternate" hreflang>` of a page. */
export interface HreflangLink {
  readonly hreflang: string;
  readonly href: string;
}

/** What a page says for each language: the link that names it, if any. */
export interface HreflangReport {
  readonly languages: readonly { readonly code: string; readonly link: HreflangLink | undefined }[];
  readonly xDefault: HreflangLink | undefined;
  /** Every language and x-default are named. */
  readonly complete: boolean;
}

/** The alternate-language links of an HTML document's head (the whole document when it has no `</head>`). */
export function hreflangLinks(html: string): readonly HreflangLink[] {
  const end = html.search(/<\/head\s*>/i);
  const head = end === -1 ? html : html.slice(0, end);
  const links: HreflangLink[] = [];
  for (const match of head.matchAll(/<link\b([^>]*)>/gi)) {
    const attributes = attributesOf(match[1] ?? '');
    const rel = attributes.get('rel');
    const hreflang = attributes.get('hreflang');
    if (rel === undefined || hreflang === undefined || hreflang === '') {
      continue;
    }
    if (rel.toLowerCase().split(/\s+/).includes('alternate')) {
      links.push({ hreflang, href: attributes.get('href') ?? '' });
    }
  }
  return links;
}

/** The report for `codes` (the site's languages) over a page's links. */
export function hreflangReport(html: string, codes: readonly string[]): HreflangReport {
  const links = hreflangLinks(html);
  // A regional tag names its language only where the site has no language of that exact tag (`en-GB` beside `en`).
  const own = (link: HreflangLink): boolean => codes.some((code) => normal(code) === normal(link.hreflang));
  const languages = codes.map((code) => ({
    code,
    link: links.find((link) => normal(link.hreflang) === normal(code)) ?? links.find((link) => !own(link) && namesLanguage(link.hreflang, code)),
  }));
  const xDefault = links.find((link) => link.hreflang.toLowerCase() === 'x-default');
  return { languages, xDefault, complete: xDefault !== undefined && languages.every((language) => language.link !== undefined) };
}

/** Whether an hreflang value names the language `code`: the same tag, or a regional variant of it. */
export function namesLanguage(hreflang: string, code: string): boolean {
  const tag = normal(hreflang);
  const language = normal(code);
  return tag === language || tag.startsWith(`${language}-`);
}

/**
 * Lines for a layout's head that name every language and x-default (the primary language) for the page being built.
 * The page's path is the address without the site's `base` and without a language folder, so each language's address
 * is Astro's own (`getAbsoluteLocaleUrl`, which needs `site` in astro.config). A site whose pages have different
 * slugs per language needs its own paths there instead.
 */
export function hreflangSnippet(site: {
  readonly codes: readonly string[];
  readonly folders: readonly string[];
  readonly primary: string;
  readonly base: string;
}): string {
  const folders = site.folders.map(escaped).join('|');
  const strip = [
    ...(site.base === '' ? [] : [`.replace(/^${escaped(site.base)}(?=\\/|$)/, "")`]),
    ...(folders === '' ? [] : [`.replace(/^\\/(?:${folders})(?=\\/|$)/, "")`]),
    '.replace(/^\\/+/, "")',
  ].join('');
  return [
    '---',
    'import { getAbsoluteLocaleUrl } from "astro:i18n";',
    '',
    '// The page’s path without the base and the language folder: "about" for /en/about.',
    `const hreflangPath = Astro.url.pathname${strip};`,
    '---',
    ...site.codes.map((code) => `<link rel="alternate" hreflang="${code}" href={getAbsoluteLocaleUrl("${code}", hreflangPath)} />`),
    `<link rel="alternate" hreflang="x-default" href={getAbsoluteLocaleUrl("${site.primary}", hreflangPath)} />`,
    '',
  ].join('\n');
}

function normal(tag: string): string {
  return tag.trim().toLowerCase().replaceAll('_', '-');
}

// A folder or base path as a regular expression that matches it literally, `/` escaped for a regex literal.
function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

// The attributes of one tag, names lowercased: quoted, single-quoted or bare values; a bare name has an empty value.
function attributesOf(source: string): ReadonlyMap<string, string> {
  const attributes = new Map<string, string>();
  for (const match of source.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    const name = match[1]?.toLowerCase();
    if (name !== undefined && !attributes.has(name)) {
      attributes.set(name, decoded(match[2] ?? match[3] ?? match[4] ?? ''));
    }
  }
  return attributes;
}

// The few entities an attribute of a link may hold.
function decoded(value: string): string {
  return value.replace(/&(amp|quot|#39|apos|lt|gt);/g, (entity: string, name: string) => ENTITIES[name] ?? entity);
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', quot: '"', '#39': "'", apos: "'", lt: '<', gt: '>' };
