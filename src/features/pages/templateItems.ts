// The items of a CMS template as the title bar lists them, after Webflow's item picker: one row per entry, called by
// what the entry is ("ODA Deluxe Suite"), never by its raw params ("en / oda-deluxe-suite").
//
// A template under a language parameter (`[...lang]/apartment/[slug].astro`) has one entry per item and language.
// The language is chosen with the locale switcher, so the list shows the items of the language the canvas shows
// (the current entry's), each once.
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { isLocaleParameter } from '../../../shared/properties/localeParameter';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { entryTitle, templateEntryName } from '../props/linkEntries';

/** One entry of a template, as the host answers `page:dynamicPaths`. */
export interface TemplateEntry {
  readonly route: string;
  readonly label: string;
  readonly params?: Readonly<Record<string, unknown>> | undefined;
  readonly props?: unknown;
}

export interface TemplateItem {
  /** The entry's place in the host's list, which is what the canvas is told to show. */
  readonly index: number;
  readonly name: string;
  readonly route: string;
}

/**
 * What an entry is called: the title its props carry (`title`, `name`, `data.title`), else its params made
 * readable without the language (`oda-deluxe-suite` is "Oda Deluxe Suite"), else the host's label.
 */
export function templateItemName(pattern: string, entry: TemplateEntry, translate: Translator): string {
  const title = entryTitle(entry.props);
  if (title !== undefined) {
    return title;
  }
  const languages = localeParameterNames(pattern);
  const words = Object.entries(entry.params ?? {})
    .filter(([key]) => !languages.has(key))
    .map(([, value]) => (typeof value === 'string' || typeof value === 'number' ? readable(String(value)) : ''))
    .filter((word) => word.length > 0);
  return words.length > 0 ? words.join(' / ') : templateEntryName(pattern, entry, translate);
}

/** The items the picker lists, in the host's order: the entries in the current entry's language, each named. */
export function templateItems(pattern: string, entries: readonly TemplateEntry[], current: number, translate: Translator): readonly TemplateItem[] {
  assert(entries.length <= LIMITS.scanEntriesMax, 'templateItems: entry limit exceeded');
  const languages = [...localeParameterNames(pattern)];
  const shown = entries[current];
  const languageOf = (entry: TemplateEntry): string => languages.map((key) => String(entry.params?.[key] ?? '')).join('/');
  const wanted = shown === undefined || languages.length === 0 ? undefined : languageOf(shown);
  const items: TemplateItem[] = [];
  entries.forEach((entry, index) => {
    if (wanted === undefined || languageOf(entry) === wanted) {
      items.push({ index, name: templateItemName(pattern, entry, translate), route: entry.route });
    }
  });
  return items;
}

/** The params of `pattern` that only carry the language (`[...lang]` is `lang`). */
function localeParameterNames(pattern: string): ReadonlySet<string> {
  const names = new Set<string>();
  for (const segment of pattern.split('/')) {
    if (isLocaleParameter(segment)) {
      names.add(segment.replace(/^\[(?:\.\.\.)?([^\]]+)\]$/, '$1'));
    }
  }
  return names;
}

// A slug made readable: dashes and underscores are spaces, every word starts in capitals. A rest param's value is a
// path (`guides/setup`): its last part names the entry.
function readable(value: string): string {
  const last =
    value
      .split('/')
      .filter((part) => part.length > 0)
      .at(-1) ?? '';
  return last
    .split(/[-_\s]+/)
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
