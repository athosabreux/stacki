// A new page made under the folder a site routes its languages through (`[...lang]/about.astro`) is a dynamic route:
// Astro builds it only for the paths its `getStaticPaths` lists. This writes that function for a new page, so the
// page exists in every language of the site from the moment it is made: one entry per language of astro.config
// `i18n`, the default language without a value for a rest parameter (its pages sit at the root). Pure: the caller
// reads the config and writes the page.
import { assert } from '../../shared/core/assert';
import { isRestLocaleParameter, localeParameterFolderOf, localeParameterName } from '../../shared/properties/localeParameter';

export interface LocalePathLanguages {
  /** Every language's folder, in the order the config lists them. */
  readonly folders: readonly string[];
  readonly defaultFolder: string | undefined;
  readonly prefixDefault: boolean;
}

export type LocalePaths =
  /** The page is not under a language parameter folder, or has a parameter of its own: nothing to write. */
  | { readonly kind: 'none' }
  | { readonly kind: 'paths'; readonly frontmatter: string }
  /** The folder takes exactly one language (`[lang]`) and the site lists none: the page would be built nowhere. */
  | { readonly kind: 'no-languages'; readonly folder: string };

/** The `getStaticPaths` of a new page at `page` (relative to the pages folder, without extension). */
export function localePagePaths(page: string, languages: LocalePathLanguages): LocalePaths {
  const folder = localeParameterFolderOf(page);
  if (folder === undefined) {
    return { kind: 'none' };
  }
  // A parameter the person typed themselves (`[...lang]/[slug]`) needs paths only they can write.
  if (page.slice(folder.length + 1).includes('[')) {
    return { kind: 'none' };
  }
  const name = localeParameterName(folder);
  assert(name !== undefined, 'A language parameter folder has a parameter name');
  const rest = isRestLocaleParameter(folder);
  // A folder is one path segment of word characters and dashes (the config reader takes nothing else), so it is written as it is.
  const prefixed = languages.folders.filter((language) => languages.prefixDefault || language !== languages.defaultFolder);
  // A rest parameter with no value is the root: the default language of a site that does not prefix it, or the
  // only language of a site that lists none.
  const rootServed = rest && !(languages.prefixDefault && languages.folders.length > 0);
  const values = [...(rootServed ? ['undefined'] : []), ...prefixed.map((language) => `'${language}'`)];
  if (values.length === 0) {
    return { kind: 'no-languages', folder };
  }
  const entries = values.map((value) => `{ params: { ${name}: ${value} } }`).join(', ');
  return { kind: 'paths', frontmatter: `export function getStaticPaths() {\n  return [${entries}];\n}` };
}
