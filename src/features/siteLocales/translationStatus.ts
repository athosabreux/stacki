// The Languages panel's translation status, after Webflow's per-language overview: for each language other than the
// primary one, how many texts it translates, how many still inherit the primary language's words (missing, or an
// entry left empty), and the inheriting ones listed by where they live (a dictionary file, a CMS document), each with
// the place it is edited where that place is known. Pure: the dictionaries are read by src/editor/translationInventory.ts
// and the CMS documents by the panel; this module only sorts and counts what they found.
import { localizedValues } from '../../../shared/properties/cmsLocalized';
import type { RemoteDocument } from '../../../shared/properties/cmsRemote';
import { remoteList, remoteObject, type RemoteValue } from '../../../shared/properties/cmsRemoteSchema';
import type { TranslationEntryState, TranslationInventoryEntry } from '../../editor/translationInventory';
import { sameCode } from './languagesConfig';

/** Where a text lives, which is how the missing ones are grouped. */
export type StatusSource =
  | { readonly kind: 'dictionary'; readonly file: string }
  | {
      readonly kind: 'cms';
      readonly connection: string;
      readonly collection: string;
      readonly document: string;
      /** The document's own title, for the group's heading. */
      readonly title: string;
    };

/** Where an inheriting text is edited: a place in a project file, or a CMS document's field in one language. */
export type StatusTarget =
  | { readonly kind: 'code'; readonly file: string; readonly offset: number }
  | {
      readonly kind: 'cms';
      readonly connection: string;
      readonly collection: string;
      readonly document: string;
      readonly title: string;
      readonly language: string;
    };

/** One text to translate: its source, what names it (a key, a field), the primary words, and each language's state. */
export interface StatusItem {
  readonly source: StatusSource;
  readonly label: string;
  readonly words: string;
  /** Files that read it, for a dictionary text; empty for a CMS field. */
  readonly usedIn: readonly string[];
  readonly languages: ReadonlyMap<string, { readonly state: TranslationEntryState; readonly target: StatusTarget | undefined }>;
}

/** The inheriting texts of one source. */
export interface StatusGroup {
  readonly source: StatusSource;
  readonly items: readonly StatusItem[];
}

/** One language's counts and its inheriting texts. `total` is every text the primary language has words for. */
export interface LanguageStatus {
  readonly code: string;
  readonly translated: number;
  readonly inherits: number;
  readonly total: number;
  readonly missing: readonly StatusGroup[];
}

/** The dictionary texts as status items. */
export function dictionaryItems(entries: readonly TranslationInventoryEntry[]): readonly StatusItem[] {
  return entries.map((entry) => {
    const languages = new Map<string, { readonly state: TranslationEntryState; readonly target: StatusTarget | undefined }>();
    for (const [code, language] of entry.languages) {
      languages.set(code, { state: language.state, target: { kind: 'code', file: language.place.file, offset: language.place.offset } });
    }
    return { source: { kind: 'dictionary', file: entry.dictionary }, label: entry.key, words: entry.words, usedIn: entry.usedIn, languages };
  });
}

/**
 * A CMS document's translated fields as status items, for the site's languages. A field counts where the primary
 * language holds a value; each other language is `translated` with a value, `empty` with a blank one, `missing`
 * without one. A CMS language matches a site language by its code, case and `_`/`-` aside. Only top-level fields are
 * read: a translated field inside a list or a group is not counted.
 */
export function cmsItems(
  document: Pick<RemoteDocument, 'id' | 'fields'>,
  place: { readonly connection: string; readonly collection: string; readonly title: string },
  site: { readonly primary: string; readonly others: readonly string[] },
): readonly StatusItem[] {
  const source: StatusSource = { kind: 'cms', connection: place.connection, collection: place.collection, document: document.id, title: place.title };
  const items: StatusItem[] = [];
  for (const field of document.fields) {
    if (field.type.kind !== 'localized') {
      continue;
    }
    const values = localizedValues(field.type, field.value);
    const valueIn = (code: string): { readonly id: string; readonly value: RemoteValue } | undefined => {
      for (const [id, value] of values) {
        if (sameCode(id, code)) {
          return { id, value };
        }
      }
      return undefined;
    };
    const primary = valueIn(site.primary);
    if (primary === undefined || isBlank(primary.value)) {
      continue;
    }
    const languages = new Map<string, { readonly state: TranslationEntryState; readonly target: StatusTarget | undefined }>();
    for (const code of site.others) {
      const own = valueIn(code);
      const state: TranslationEntryState = own === undefined ? 'missing' : isBlank(own.value) ? 'empty' : 'translated';
      // The form's language switcher only offers languages the field is written in, by their CMS id.
      const known = field.type.languages.find((language) => sameCode(language.id, code));
      const target: StatusTarget = {
        kind: 'cms',
        connection: place.connection,
        collection: place.collection,
        document: document.id,
        title: place.title,
        language: known?.id ?? own?.id ?? code,
      };
      languages.set(code, { state, target });
    }
    items.push({ source, label: field.title || field.name, words: wordsOf(primary.value), usedIn: [], languages });
  }
  return items;
}

/** The counts and inheriting texts of `code`, groups in the order their first text was found. */
export function languageStatus(items: readonly StatusItem[], code: string): LanguageStatus {
  let translated = 0;
  let inherits = 0;
  const groups = new Map<string, { readonly source: StatusSource; readonly items: StatusItem[] }>();
  for (const item of items) {
    const language = item.languages.get(code);
    // A text the resolver cannot read in this language (a dictionary part written as code) is not counted for it.
    if (language === undefined) {
      continue;
    }
    if (language.state === 'translated') {
      translated += 1;
      continue;
    }
    inherits += 1;
    const id = sourceId(item.source);
    const group = groups.get(id) ?? { source: item.source, items: [] };
    group.items.push(item);
    groups.set(id, group);
  }
  return { code, translated, inherits, total: translated + inherits, missing: [...groups.values()] };
}

/** A source's identity, to group by and to key a list with. */
export function sourceId(source: StatusSource): string {
  switch (source.kind) {
    case 'dictionary':
      return `dictionary\u0000${source.file}`;
    case 'cms':
      return `cms\u0000${source.connection}\u0000${source.document}`;
    default: {
      const exhaustive: never = source;
      return exhaustive;
    }
  }
}

/** A character offset as the 1-based line it stands on. */
export function lineAt(text: string, offset: number): number {
  let line = 1;
  const end = Math.min(Math.max(offset, 0), text.length);
  for (let at = text.indexOf('\n'); at !== -1 && at < end; at = text.indexOf('\n', at + 1)) {
    line += 1;
  }
  return line;
}

// Whether a value holds nothing a person entered: absent, blank text, an empty list, or a group of such.
function isBlank(value: RemoteValue | undefined): boolean {
  const pending: (RemoteValue | undefined)[] = [value];
  // Each node of the value is looked at once, so the walk ends within the value's own size.
  while (pending.length > 0) {
    const next = pending.pop();
    if (next === undefined || (typeof next === 'string' && next.trim() === '')) {
      continue;
    }
    if (typeof next !== 'object') {
      return false;
    }
    const list = remoteList(next);
    if (list !== undefined) {
      pending.push(...list);
      continue;
    }
    const object = remoteObject(next) ?? {};
    // A reference holds its target in `_ref`: pointing somewhere is a value.
    if (typeof object['_ref'] === 'string' && object['_ref'] !== '') {
      return false;
    }
    for (const [key, entry] of Object.entries(object)) {
      if (!key.startsWith('_')) {
        pending.push(entry);
      }
    }
  }
  return true;
}

// The first words a value holds, to show beside its field: a text itself, else the first text inside it.
function wordsOf(value: RemoteValue): string {
  const pending: RemoteValue[] = [value];
  while (pending.length > 0) {
    const next = pending.shift();
    if (typeof next === 'string' && next.trim() !== '') {
      return next.trim();
    }
    if (typeof next === 'object') {
      const list = remoteList(next);
      const children = list ?? Object.entries(remoteObject(next) ?? {}).flatMap(([key, entry]) => (key.startsWith('_') ? [] : [entry]));
      pending.push(...children);
    }
  }
  return '';
}
