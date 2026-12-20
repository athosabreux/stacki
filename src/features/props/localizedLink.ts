// A link to a page of a multilingual site, written as the site's own helper call: `localizedPath("/apartments",
// locale)`. The helper turns one path into the address of that page in the language of the request, so to a person it
// is a link to the page "Apartments", and the link field shows it as one (Type: Page) instead of as code.
//
// Nothing about the helper is assumed but its shape, which is the shape of a translation call (translationText.ts
// parseTranslationCall): a plain name called with a string literal and then a name or member read. The literal must
// be a site path (it starts with `/`). Whether that second argument is the language of the request is the host's to
// say, which reads the file the call stands in (TranslationResolver.rendersIn); a call handed anything else (a fixed
// language, a loop's variable) stays code.
//
// Choosing another page rewrites the literal alone: the helper, its other argument, the quotes and every space stay
// as written. Pure: nothing here reads or writes the project.

import { assert } from '../../../shared/core/assert';
import { LIMITS, PLATFORM_LIMITS } from '../../../shared/core/limits';
import { ENGLISH_TRANSLATE } from '../../../shared/properties/i18n/englishTranslator';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { isLocaleParameter } from '../../../shared/properties/localeParameter';
import { parseTranslationCall } from '../../editor/translationText';
import { NO_PAGE_NAMING, pageDisplayLabel, type PageNaming } from '../../lib/pageName';
import { isLocaleFolderName, routeSegments } from '../../lib/routePattern';
import type { LinkPage, LinkPageOption } from './linkType';

/** A helper call that gives a page's address in the language of the request. */
export interface LocalizedLink {
  /** The helper as called: `localizedPath`. */
  readonly helper: string;
  /** The path the call is handed, which names the page in every language: `/apartments`. */
  readonly path: string;
  /** What stands after the path, as written: `locale`, `Astro.currentLocale`. */
  readonly language: string;
}

/** The localized link `expression` is, or undefined for any other code. */
export function readLocalizedLink(expression: string): LocalizedLink | undefined {
  if (expression.length > LIMITS.attrCharsMax) {
    return undefined;
  }
  const call = parseTranslationCall(expression);
  if (call === undefined || call.language === undefined || !call.key.startsWith('/') || routeSegments(call.key) === undefined) {
    return undefined;
  }
  return { helper: call.callee, path: call.key, language: call.language };
}

// The call's first argument as written: a quoted literal without holes, directly after the opening parenthesis.
const FIRST_ARGUMENT = /^(\s*[A-Za-z_$][\w$]*\s*\(\s*)(["'`])((?:\\.|(?!\2)[^\\])*)\2/;

/**
 * `expression` with the path it is handed replaced by `path`, every other character as written. Undefined when the
 * expression is no localized link, or `path` is no site path or cannot be spelled in the literal's quotes as it is.
 */
export function withLocalizedPath(expression: string, path: string): string | undefined {
  const link = readLocalizedLink(expression);
  const match = FIRST_ARGUMENT.exec(expression);
  if (link === undefined || match === null || routeSegments(path) === undefined || /["'`\\$\s]/.test(path)) {
    return undefined;
  }
  const [whole, head, quote] = match;
  assert(head !== undefined, 'withLocalizedPath: the pattern captures the call head');
  assert(quote !== undefined, 'withLocalizedPath: the pattern captures the quote');
  const out = `${head}${quote}${path}${quote}${expression.slice(whole.length)}`;
  const written = readLocalizedLink(out);
  // What was written reads back as the same call of the new path, or nothing is written.
  return written !== undefined && written.path === path && written.helper === link.helper && written.language === link.language ? out : undefined;
}

/**
 * A route without the part that only stands for the language: the `[...lang]` parameter a site builds every language
 * through, or a folder named after one of the site's languages. Undefined for what is still a pattern after that (a
 * CMS template), which is no one page.
 */
export function localeFreeRoute(route: string, naming: Pick<PageNaming, 'locales'> = NO_PAGE_NAMING): string | undefined {
  const segments = routeSegments(route);
  if (segments === undefined) {
    return undefined;
  }
  const first = segments[0];
  const rest = first !== undefined && (isLocaleParameter(first) || isLocaleFolderName(first, naming.locales)) ? segments.slice(1) : segments;
  return rest.some((segment) => segment.includes('[')) ? undefined : `/${rest.join('/')}`;
}

/**
 * The pages a localized link can point to: each page once, by its path without the language, under the name the
 * Pages panel gives it. Of a page that exists in several language folders the first is listed.
 */
export function localizedPageOptions(
  pages: readonly LinkPage[],
  translate: Translator = ENGLISH_TRANSLATE,
  naming: PageNaming = NO_PAGE_NAMING,
): readonly LinkPageOption[] {
  assert(pages.length <= LIMITS.scanEntriesMax, 'localizedPageOptions: page limit exceeded');
  const seen = new Set<string>();
  const options: LinkPageOption[] = [];
  for (const page of pages) {
    const path = localeFreeRoute(page.route, naming);
    if (path === undefined || seen.has(path)) {
      continue;
    }
    seen.add(path);
    options.push({ value: path, label: pageDisplayLabel(page, translate, naming), description: path });
  }
  assert(options.length <= pages.length, 'localizedPageOptions: at most one option per page');
  return options;
}

/**
 * The props among `expressions` that are localized links, as the host read them: a helper call whose language the
 * file renders in (`rendersIn`, the file's own TranslationResolver). `origin` says whose code it is: the instance's
 * value, or the default the component leaves it to. One call of `rendersIn` per prop that reads as such a call.
 */
export async function requestLocalizedLinks(
  expressions: readonly { readonly name: string; readonly expression: string }[],
  origin: 'value' | 'default',
  rendersIn: (language: string) => Promise<boolean>,
): Promise<readonly (readonly [string, { readonly expression: string; readonly origin: 'value' | 'default' }])[]> {
  const out: (readonly [string, { readonly expression: string; readonly origin: 'value' | 'default' }])[] = [];
  for (const { name, expression } of expressions) {
    const link = readLocalizedLink(expression);
    if (link !== undefined && (await rendersIn(link.language))) {
      out.push([name, { expression, origin }]);
    }
  }
  assert(out.length <= expressions.length, 'requestLocalizedLinks: at most one link per prop');
  return out;
}

/**
 * Whether a page's source has `helper` to call: imported by name (`import { localizedPath } from …`, or renamed to
 * it) or declared in it. What the page writes in its own frontmatter is what it can call; a helper it lacks is not added.
 */
export function pageHasHelper(source: string, helper: string): boolean {
  if (!/^[A-Za-z_$][\w$]*$/.test(helper) || source.length > PLATFORM_LIMITS.stringUnitsMax) {
    return false;
  }
  const name = helper.replaceAll('$', '\\$');
  const imported = new RegExp(String.raw`\bimport\s+(?:[A-Za-z_$][\w$]*\s*,\s*)?\{(?:[^}]*?[\s,])?(?:[A-Za-z_$][\w$]*\s+as\s+)?${name}\s*[,}]`);
  const declared = new RegExp(String.raw`\b(?:function\s+${name}\s*\(|(?:const|let|var)\s+${name}\s*=)`);
  return imported.test(source) || declared.test(source);
}
