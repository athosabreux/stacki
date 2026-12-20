// The Languages panel's table and its three changes, read from and written to astro.config's `i18n` block. Webflow's
// Localize panel is the model: one row per language with its name, its code, the folder its pages sit in and a
// "Primary" mark; a language is added, removed, or made the primary one. Nothing here reads files: the Config
// screen's reply (`config:read`) is what it is given, and what it returns are Config changes (`config:change`), so the
// edit itself is the Config screen's, which writes astro.config surgically, reads the result back and refuses code.
//
// A site without languages starts here too: its primary language is chosen in the panel, which writes the first
// `i18n` keys. The panel is the one home of `i18n.locales` and `i18n.defaultLocale` (shared/properties/settingHomes.ts);
// Config shows them read-only with a link here.
//
// Removing a language changes only the config. Translated words stay where they are (dictionaries, CMS fields): the
// panel says so before it asks, and nothing here touches them.
import { assert } from '../../../shared/core/assert';
import { err, ok, type Result } from '../../../shared/core/result';
import type { ConfigChange, ConfigOptionsState, OptionView } from '../../../shared/properties/configOptions/configOptionsContract';
import type { ConfigLiteral } from '../../../shared/properties/configOptions/optionTypes';
import { localeValue } from '../../../shared/properties/siteSettings/siteSettingsContract';
import { localeName, prefixesDefaultLocale } from './siteLocales';

/** One row of the table. */
export interface LanguageRow {
  readonly code: string;
  /** The language's own name ("Deutsch"), or its code where the platform knows none. */
  readonly name: string;
  /** The folder its pages sit in: `/` for a primary language at the root, `/en/` otherwise. */
  readonly folder: string;
  readonly primary: boolean;
}

/**
 * What the panel can show and do. `none`: astro.config has no languages. `locked`: it has, but written in a way the
 * panel does not change (code, `{ path, codes }` entries, a config the Config screen cannot write); the rows it could
 * read are still shown. `editable`: plain codes with a primary among them.
 */
export type LanguagesTable =
  | { readonly kind: 'none' }
  | { readonly kind: 'locked'; readonly reason: LockReason; readonly rows: readonly LanguageRow[] }
  | { readonly kind: 'editable'; readonly rows: readonly LanguageRow[]; readonly codes: readonly string[]; readonly primary: string };

export const LOCK_REASONS = ['blocked', 'code', 'paths'] as const;
export type LockReason = (typeof LOCK_REASONS)[number];

/** The table astro.config describes. */
export function languagesTableOf(state: Pick<ConfigOptionsState, 'options' | 'block'>): LanguagesTable {
  const locales = viewOf(state.options, 'i18n.locales');
  const primary = viewOf(state.options, 'i18n.defaultLocale');
  if (locales.state === 'unset' && primary.state === 'unset') {
    return { kind: 'none' };
  }
  const prefixDefault = prefixesDefaultLocale(state.options);
  const written = primary.state === 'value' && typeof primary.value === 'string' ? primary.value : undefined;
  const entries = locales.state === 'value' ? entriesOf(locales.value) : [];
  const rows = rowsOf(entries, { primary: written, prefixDefault });
  if (state.block !== undefined) {
    return { kind: 'locked', reason: 'blocked', rows };
  }
  if (locales.state !== 'value' || primary.state !== 'value' || written === undefined) {
    return { kind: 'locked', reason: 'code', rows };
  }
  const codes = entries.flatMap((entry) => (entry.kind === 'code' ? [entry.code] : []));
  if (codes.length !== entries.length) {
    return { kind: 'locked', reason: 'paths', rows };
  }
  if (!codes.includes(written)) {
    // Astro refuses such a config; the panel shows it and changes nothing until it is fixed.
    return { kind: 'locked', reason: 'code', rows };
  }
  return { kind: 'editable', rows, codes, primary: written };
}

/**
 * The change that makes a site without languages multilingual: `code` as its one language and its primary language.
 * Both keys at once, since Astro refuses a primary language the list does not hold. Other languages are added after.
 */
export function withFirstLanguage(table: Extract<LanguagesTable, { kind: 'none' }>, code: string): readonly ConfigChange[] {
  assert(table.kind === 'none', 'The first language is set only where there is none');
  assert(code.trim() === code, 'A language code is written without spaces around it');
  return [
    { id: 'i18n.locales', value: [code] },
    { id: 'i18n.defaultLocale', value: code },
  ];
}

/** The change that adds `code` after the last language. */
export function withLanguageAdded(table: Extract<LanguagesTable, { kind: 'editable' }>, code: string): readonly ConfigChange[] {
  assert(!table.codes.some((known) => sameCode(known, code)), 'An added language is not one of the site’s');
  return [{ id: 'i18n.locales', value: [...table.codes, code] }];
}

/** The change that takes `code` out of the languages. Only the config changes; the primary language is never removed. */
export function withLanguageRemoved(table: Extract<LanguagesTable, { kind: 'editable' }>, code: string): readonly ConfigChange[] {
  assert(table.codes.includes(code), 'A removed language is one of the site’s');
  assert(code !== table.primary, 'The primary language is not removed');
  return [{ id: 'i18n.locales', value: table.codes.filter((known) => known !== code) }];
}

/** The change that makes `code` the primary language. */
export function withPrimary(table: Extract<LanguagesTable, { kind: 'editable' }>, code: string): readonly ConfigChange[] {
  assert(table.codes.includes(code), 'The new primary language is one of the site’s');
  assert(code !== table.primary, 'A new primary language differs from the current one');
  return [{ id: 'i18n.defaultLocale', value: code }];
}

/**
 * Whether astro.config's `i18n.fallback` or `i18n.domains` names `code` in a way the change would break: Astro refuses
 * a fallback or a domain for a language it no longer lists, and a fallback from the default language. Such a change
 * waits until those options are changed under Config. Options written as code are not read here: Astro says so when
 * the site starts, and the change is one Undo away.
 */
export function languageInUse(options: readonly OptionView[], code: string, change: 'remove' | 'primary'): boolean {
  const fallback = viewOf(options, 'i18n.fallback');
  const domains = viewOf(options, 'i18n.domains');
  const fallbacks = fallback.state === 'value' && isConfigRecord(fallback.value) ? Object.entries(fallback.value) : [];
  switch (change) {
    case 'remove': {
      const named = fallbacks.some(([from, to]) => sameCode(from, code) || (typeof to === 'string' && sameCode(to, code)));
      const domain = domains.state === 'value' && isConfigRecord(domains.value) && Object.keys(domains.value).some((key) => sameCode(key, code));
      return named || domain;
    }
    case 'primary':
      return fallbacks.some(([from]) => sameCode(from, code));
    default: {
      const exhaustive: never = change;
      return exhaustive;
    }
  }
}

export type LanguageCodeIssue = 'empty' | 'invalid' | 'taken';

/** A typed language code, checked as the Config screen checks one (`en`, `pt-BR`, `zh_Hant`), and not already listed. */
export function languageCodeOf(input: string, taken: readonly string[]): Result<string, LanguageCodeIssue> {
  const code = input.trim();
  if (code === '') {
    return err('empty');
  }
  try {
    localeValue(code);
  } catch {
    return err('invalid');
  }
  return taken.some((known) => sameCode(known, code)) ? err('taken') : ok(code);
}

/**
 * Languages offered when one is added: common BCP 47 codes, so the person can pick by name instead of knowing the
 * code. Any other valid code can still be typed. Plain codes first; a region only where sites usually need one.
 */
export const COMMON_LANGUAGE_CODES = [
  'en',
  'de',
  'fr',
  'es',
  'it',
  'pt',
  'pt-BR',
  'nl',
  'sv',
  'da',
  'nb',
  'fi',
  'pl',
  'cs',
  'sk',
  'sl',
  'hr',
  'sr',
  'hu',
  'ro',
  'bg',
  'el',
  'tr',
  'ru',
  'uk',
  'et',
  'lv',
  'lt',
  'ga',
  'is',
  'ca',
  'eu',
  'gl',
  'ar',
  'he',
  'fa',
  'hi',
  'bn',
  'ur',
  'th',
  'vi',
  'id',
  'ms',
  'fil',
  'zh-Hans',
  'zh-Hant',
  'ja',
  'ko',
  'sw',
  'af',
  'en-GB',
  'en-US',
  'es-MX',
  'fr-CA',
  'de-CH',
  'de-AT',
] as const;

/** One choice of the add picker: the code, its own name and its name in the person's language. */
export interface LanguageChoice {
  readonly code: string;
  readonly name: string;
  readonly nameShown: string;
  /** Typed by the person and not one of the common codes. */
  readonly typed: boolean;
}

/**
 * The choices for `query`: the common codes not yet listed whose code or either name contains it, and the query
 * itself as a code of its own where it is a valid code that is neither listed nor among them.
 */
export function languageChoices(query: string, taken: readonly string[], shownIn: string): readonly LanguageChoice[] {
  const wanted = query.trim().toLocaleLowerCase();
  const choices: LanguageChoice[] = [];
  for (const code of COMMON_LANGUAGE_CODES) {
    if (taken.some((known) => sameCode(known, code))) {
      continue;
    }
    const choice: LanguageChoice = { code, name: localeName(code), nameShown: localeNameIn(code, shownIn), typed: false };
    const words = `${choice.code} ${choice.name} ${choice.nameShown}`.toLocaleLowerCase();
    if (words.includes(wanted)) {
      choices.push(choice);
    }
  }
  const typed = languageCodeOf(query, taken);
  if (typed.ok && !COMMON_LANGUAGE_CODES.some((code) => sameCode(code, typed.value))) {
    choices.unshift({ code: typed.value, name: localeName(typed.value), nameShown: localeNameIn(typed.value, shownIn), typed: true });
  }
  return choices;
}

/** A language's name in another language ("German" for `de` in English); its code where the platform knows none. */
export function localeNameIn(code: string, shownIn: string): string {
  const tag = code.replaceAll('_', '-');
  try {
    const name = new Intl.DisplayNames([shownIn], { type: 'language' }).of(tag) ?? code;
    return name.charAt(0).toLocaleUpperCase(shownIn) + name.slice(1);
  } catch {
    return code;
  }
}

/** Whether two codes name the same language as Astro's folders do: case and `_`/`-` aside. */
export function sameCode(first: string, second: string): boolean {
  const normal = (code: string): string => code.toLowerCase().replaceAll('_', '-');
  return normal(first) === normal(second);
}

type Entry = { readonly kind: 'code'; readonly code: string } | { readonly kind: 'path'; readonly code: string; readonly folder: string };

function viewOf(options: readonly OptionView[], id: string): OptionView {
  return options.find((option) => option.id === id) ?? { id, state: 'unset' };
}

type ConfigRecord = { readonly [key: string]: ConfigLiteral };

// `Array.isArray` does not narrow a readonly array out of a union, so the two shapes are told apart here.
function isConfigList(value: ConfigLiteral | undefined): value is readonly ConfigLiteral[] {
  return Array.isArray(value);
}

function isConfigRecord(value: ConfigLiteral | undefined): value is ConfigRecord {
  return typeof value === 'object' && !Array.isArray(value);
}

function entriesOf(value: ConfigLiteral): readonly Entry[] {
  if (!isConfigList(value)) {
    return [];
  }
  const entries: Entry[] = [];
  for (const item of value) {
    if (typeof item === 'string') {
      entries.push({ kind: 'code', code: item });
    } else if (isConfigRecord(item)) {
      const folder = item['path'];
      const codes = item['codes'];
      const code = isConfigList(codes) ? codes.find((entry): entry is string => typeof entry === 'string') : undefined;
      if (typeof folder === 'string') {
        entries.push({ kind: 'path', code: code ?? folder, folder });
      }
    }
  }
  return entries;
}

function rowsOf(entries: readonly Entry[], site: { readonly primary: string | undefined; readonly prefixDefault: boolean }): readonly LanguageRow[] {
  const { primary, prefixDefault } = site;
  return entries.map((entry) => {
    const folder = entry.kind === 'path' ? entry.folder : entry.code;
    // Astro reads `defaultLocale` as a path where a language is written as `{ path, codes }`; a code is taken too.
    const isPrimary = primary !== undefined && (folder === primary || entry.code === primary);
    return { code: entry.code, name: localeName(entry.code), folder: isPrimary && !prefixDefault ? '/' : `/${folder}/`, primary: isPrimary };
  });
}
