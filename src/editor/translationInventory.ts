// Every translation the site's Astro files read (`t("nav.home")`, `t("card.title", locale)`), with what each language
// holds for it: its own words, an empty entry, or nothing, so the primary language's words show (inherited). The
// Languages panel counts these per language (src/features/siteLocales/translationStatus.ts), after Webflow's
// "translated / not translated" overview.
//
// Nothing new decides what a translation is: each call is handed to the same resolver the canvas and the Settings panel
// use (translationText.ts), once per language, so a key counts here exactly when Stacki can show and edit it there, in
// the dictionary it finds there. A call is only looked for here: a name, an opening parenthesis and a string literal,
// with at most one more argument; the resolver then says whether it is a translation at all (a bound function, a key
// written as a literal, a language that is the request's). Keys a file builds at run time are not counted, because the
// resolver cannot read them either.
import { assert } from '../../shared/core/assert';
import type { BoundTextModule } from './boundText';
import type { TranslationSettings } from './translationSettings';
import { createTranslationResolver, type TranslationLocale, type TranslationResolver, type TranslationText } from './translationText';

/** What one language holds for a translation: words of its own, an entry left empty, or nothing (it inherits). */
export type TranslationEntryState = 'translated' | 'empty' | 'missing';

/** A place in a project file, as a character offset into its text. */
export interface TranslationPlace {
  readonly file: string;
  readonly offset: number;
}

/** One translation the site reads: its key, where the primary language's words are, and each other language's state. */
export interface TranslationInventoryEntry {
  readonly key: string;
  /** The file the primary language's words are written in: the dictionary, for grouping. */
  readonly dictionary: string;
  /** The primary language's words. */
  readonly words: string;
  /** The Astro files that read it, in the order they were read. */
  readonly usedIn: readonly string[];
  /** Per language other than the primary one, by code. */
  readonly languages: ReadonlyMap<string, { readonly state: TranslationEntryState; readonly place: TranslationPlace }>;
}

export interface TranslationInventoryInput {
  /** The project-relative Astro files to read calls in: pages, layouts and components. */
  readonly files: readonly string[];
  readonly readFile: (file: string) => Promise<string | undefined>;
  readonly readModule: (fromFile: string, spec: string) => Promise<BoundTextModule | undefined>;
  readonly locales: { readonly all: readonly TranslationLocale[]; readonly primary: string };
  readonly settings: TranslationSettings | undefined;
}

/**
 * The calls in an Astro file that may be translations, as written, each once: `name("literal")` or
 * `name("literal", argument)` where the argument holds at most one level of parentheses (`getLocale(Astro.url)`).
 */
export function translationCallCandidates(text: string): readonly string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(CALL)) {
    found.add(match[0]);
  }
  return [...found];
}

// A plain name (not a member: `.t(`), a string literal in any quote with no `${` hole, and an optional second argument.
const CALL = /(?<![\w$.])[A-Za-z_$][\w$]*\(\s*(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\$]|\\.|\$(?!\{))*`)\s*(?:,\s*(?:[^()\n,]|\([^()\n]*\))+)?\)/g;

/** Every translation the files read, with each language's state, in the order first read. */
export async function translationInventory(input: TranslationInventoryInput): Promise<readonly TranslationInventoryEntry[]> {
  const { locales } = input;
  assert(
    locales.all.some((locale) => locale.code === locales.primary),
    'The primary language is one of the site’s languages',
  );
  const others = locales.all.filter((locale) => locale.code !== locales.primary);
  // Each file the resolvers ask for is read once for the whole inventory.
  const modules = new Map<string, Promise<BoundTextModule | undefined>>();
  const texts = new Map<string, Promise<string | undefined>>();
  const readModule = (fromFile: string, spec: string): Promise<BoundTextModule | undefined> => {
    const key = `${fromFile}\u0000${spec}`;
    const known = modules.get(key) ?? input.readModule(fromFile, spec).catch(() => undefined);
    modules.set(key, known);
    return known;
  };
  const readFile = (file: string): Promise<string | undefined> => {
    const known = texts.get(file) ?? input.readFile(file).catch(() => undefined);
    texts.set(file, known);
    return known;
  };
  const entries = new Map<string, MutableEntry>();
  for (const file of input.files) {
    const text = await readFile(file);
    const calls = text === undefined ? [] : translationCallCandidates(text);
    if (text === undefined || calls.length === 0) {
      continue;
    }
    const resolverFor = (current: string): TranslationResolver =>
      createTranslationResolver({
        page: { file, text },
        readModule,
        readFile,
        locales: { all: locales.all, primary: locales.primary, current },
        settings: input.settings,
      });
    const primary = resolverFor(locales.primary);
    const resolvers = others.map((locale) => ({ code: locale.code, resolver: resolverFor(locale.code) }));
    for (const call of calls) {
      const source = await primary.resolve(call);
      // Only a key the primary language has words for is something to translate.
      if (source === undefined || source.state !== 'primary' || source.value === '') {
        continue;
      }
      const id = `${source.file}\u0000${source.key}`;
      const known = entries.get(id);
      if (known !== undefined) {
        if (!known.usedIn.includes(file)) {
          known.usedIn.push(file);
        }
        continue;
      }
      const languages = new Map<string, { readonly state: TranslationEntryState; readonly place: TranslationPlace }>();
      for (const { code, resolver } of resolvers) {
        const text = await resolver.resolve(call);
        if (text !== undefined) {
          languages.set(code, { state: stateOf(text), place: placeOf(text, source) });
        }
      }
      entries.set(id, { key: source.key, dictionary: source.file, words: source.value, usedIn: [file], languages });
    }
  }
  return [...entries.values()];
}

interface MutableEntry {
  readonly key: string;
  readonly dictionary: string;
  readonly words: string;
  readonly usedIn: string[];
  readonly languages: ReadonlyMap<string, { readonly state: TranslationEntryState; readonly place: TranslationPlace }>;
}

function stateOf(text: TranslationText): TranslationEntryState {
  switch (text.state) {
    case 'own':
      return text.value === '' ? 'empty' : 'translated';
    case 'inherited':
      return 'missing';
    case 'primary':
      // A language is only read as the primary one when it is the primary one, and those are not asked here.
      return 'translated';
    default: {
      const exhaustive: never = text.state;
      return exhaustive;
    }
  }
}

// Where this language's words are written, or would be added; the primary's entry where the language has no place.
function placeOf(text: TranslationText, source: TranslationText): TranslationPlace {
  const write = text.write;
  if (write?.kind === 'replace') {
    return { file: write.site.file, offset: write.site.start };
  } else if (write?.kind === 'insert') {
    return { file: write.insertion.file, offset: write.insertion.start };
  }
  const primary = source.write;
  return primary?.kind === 'replace' ? { file: primary.site.file, offset: primary.site.start } : { file: source.file, offset: 0 };
}
