// Text a multilingual page reads from a translation dictionary: `t("nav.home")`, found at the string of the language
// the canvas shows, so the words are edited as text and written to that language's entry. Webflow Localization is
// the model: the primary language is the source, another language shows the primary's words until it has its own
// ("inherited"), typing there creates its own entry, and Reset takes that entry out again.
//
// Three ways of keeping a dictionary are read, told apart by the site's own language codes and never by a file name:
//   key first      { "nav.home": { de: "Start", en: "Home" } }
//   language first { en: { "nav.home": "Home" }, de: { … } }, each language written out, a const or an import
//   one file per language (`en.json`, `locales/de/common.json`), JSON, YAML or a script's default export
// Keys are one property (`"nav.home"`) or nested ones (`nav: { home }`), as each file writes them.
//
// Which object is the dictionary is read from the translation function, which is never run. A call counts when its
// first argument is a string literal, any argument after it is the language the file renders in (`t("nav.home",
// locale)`, see `requestNames`), and its name is bound in the file's frontmatter to an import or to the result of a
// call (`const t = useTranslations(lang)`). The function that binding names is then read, with the
// functions it calls, for the objects and data files it reads: only those can be the dictionary, the ones it reads
// into (`ui[lang][key]`) before the ones it merely names. An object the function never mentions (a table of routes
// beside the dictionary, labels of some other helper) is not one, however much it looks like it. When two objects
// the function reads both hold the key, none is chosen. `.stacki/i18n.json` (translationSettings.ts) names the
// functions, the dictionary or the fallback where this reading is not enough.
//
// Reset removes a language's entry, which is only safe where the site then shows the primary language's words. It is
// offered when the function is seen to read the dictionary twice with a fallback between (`ui[lang][key] ||
// ui[defaultLang][key]`) or the settings say it falls back, and never for the primary language. A fallback between
// anything else (`lang ?? defaultLang`) says nothing about a missing entry and does not count. Anything else (a key that is not a literal, an entry that is not one plain string, a spread that may
// supply it, a language that is another language's object under a second name) is not written.

import type { SyntaxNode } from '@lezer/common';
import { assert } from '../../shared/core/assert';
import { LIMITS } from '../../shared/core/limits';
import { decodeStringLiteral, encodeStringLiteral, rewriteBoundText, type BoundTextModule, type BoundTextSite } from './boundText';
import { findYamlValue, type YamlStep } from './boundTextYaml';
import type { TranslationSettings } from './translationSettings';
import {
  defaultExport,
  errorCount,
  fallbackReadsIn,
  findKey,
  functionNamed,
  hasSpread,
  importsOf,
  insertionInto,
  jsonDocument,
  memberChain,
  namesUsedIn,
  partsOf,
  propertiesOf,
  reexportOf,
  removalOf,
  sourceOf,
  stringSite,
  topLevelConstants,
  translationExpressionUnit,
  translationPageUnit,
  translationUnit,
  unwrapped,
  walkSegments,
  withoutByteOrderMark,
  type FallbackKind,
  type KeySegments,
  type SegmentWalk,
  type TranslationInsertion,
  type TranslationObject,
  type TranslationProperty,
  type TranslationRemoval,
  type TranslationUnit,
} from './translationSource';

export const TRANSLATION_TEXT_LIMITS = {
  /** Calls and imports followed from the translation function towards its dictionary. Part of what the recognition is, not a cap on content: a dictionary further away is named in `.stacki/i18n.json`. */
  importDepthMax: 3,
  /** Names followed from a language's entry to the object written for it (`{ en }` → `import en from …` → `export default`). */
  hopsMax: 8,
} as const;

/** One language of the site and the names a dictionary may key it by (its code, its folder). */
export interface TranslationLocale {
  readonly code: string;
  readonly names: readonly string[];
}

/** The site's languages, the primary one, and the one the canvas shows. */
export interface TranslationLocales {
  readonly all: readonly TranslationLocale[];
  readonly primary: string;
  readonly current: string;
}

export interface TranslationEnvironment {
  /** The Astro file whose expressions are read, by its project-relative file. */
  readonly page: BoundTextModule;
  /** The module `spec` names from `fromFile`, or undefined (a package, a missing file). */
  readonly readModule: (fromFile: string, spec: string) => Promise<BoundTextModule | undefined>;
  /** A project file's text by its project-relative path, or undefined when there is none. */
  readonly readFile: (file: string) => Promise<string | undefined>;
  readonly locales: TranslationLocales;
  readonly settings: TranslationSettings | undefined;
  /** The instance that renders `page`, when it is a component read for an instance on the canvas; undefined for the open page itself. */
  readonly instance?: TranslationInstance | undefined;
}

/** `primary`: the canvas shows the primary language. `own`: this language has its own entry. `inherited`: it has none and shows the primary's words. */
export type TranslationState = 'primary' | 'own' | 'inherited';

/** How typed words reach the dictionary: over the entry's string, or as a new entry. */
export type TranslationWrite =
  { readonly kind: 'replace'; readonly site: BoundTextSite } | { readonly kind: 'insert'; readonly insertion: TranslationInsertion };

/** One translation as the canvas's language reads it. */
export interface TranslationText {
  readonly callee: string;
  readonly key: string;
  readonly locale: string;
  readonly primary: string;
  /** This language's words: its own, which may be empty, or the primary's while it has no entry. */
  readonly value: string;
  /** The primary language's words, for a language that is not the primary one; undefined where the primary has none. */
  readonly inherited: string | undefined;
  readonly state: TranslationState;
  /** The file this language's words are written to; the primary's file when this language has no place to write. */
  readonly file: string;
  /** Undefined: the words cannot be written precisely (a language with no part in the dictionary, a YAML entry to add). */
  readonly write: TranslationWrite | undefined;
  /** Takes this language's own entry out, so it inherits again. Undefined where that is not safe or there is nothing to take out. */
  readonly reset: TranslationRemoval | undefined;
  /**
   * What the site shows where this language has no words: `falsy`, the primary's for a missing and for an empty entry
   * (`||`); `nullish`, the primary's for a missing entry only (`??`); `none`, nothing that is known.
   */
  readonly fallback: TranslationFallback;
}

export type TranslationFallback = FallbackKind | 'none';

/**
 * The words a page shows for a translation: the language's own, and the primary's in place of an entry that is empty
 * only where the site falls back from an empty string too (`||`). With `??`, or no fallback that is known, an empty
 * entry shows nothing.
 */
export function shownWords(text: Pick<TranslationText, 'value' | 'inherited' | 'fallback'>): string {
  if (text.value !== '') {
    return text.value;
  } else {
    return text.fallback === 'falsy' ? (text.inherited ?? '') : '';
  }
}

export interface TranslationResolver {
  /** The translation `expression` reads (`t("key")`, or a frontmatter const set to such a call), or undefined when it is not one. */
  readonly resolve: (expression: string) => Promise<TranslationText | undefined>;
  /** Whether `expression` (`locale`, `Astro.currentLocale`) is the language of the request in this file. */
  readonly rendersIn: (expression: string) => boolean;
}

/** A call that may be a translation: `callee("key")`, or `callee("key", locale)` with what stands after the key as written. */
export interface TranslationCall {
  readonly callee: string;
  readonly key: string;
  /** The argument after the key (`locale`, `Astro.currentLocale`), or undefined when the key stands alone. */
  readonly language: string | undefined;
}

type Call = TranslationCall;

/**
 * `name("key")` or `name("key", language)`: a call of a plain name whose first argument is a string literal and whose
 * second, if any, is a name or a member read (`locale`, `Astro.currentLocale`). Whether that name is the language the
 * file renders in is the resolver's to say, which reads the file's frontmatter.
 */
export function parseTranslationCall(expression: string): Call | undefined {
  const unit = translationExpressionUnit(expression.trim());
  const statements = partsOf(unit.root);
  const statement = statements[0];
  if (statements.length !== 1 || statement?.name !== 'ExpressionStatement') {
    return undefined;
  }
  const [expressionNode, ...rest] = partsOf(statement);
  return rest.length === 0 && expressionNode !== undefined ? callOf(unit, expressionNode) : undefined;
}

function callOf(unit: TranslationUnit, node: SyntaxNode): Call | undefined {
  if (node.name !== 'CallExpression') {
    return undefined;
  }
  const [callee, list] = partsOf(node);
  const listed = list?.name === 'ArgList' ? partsOf(list).filter((part) => part.name !== '(' && part.name !== ')' && part.name !== ',') : [];
  const [only, second] = listed;
  if (callee?.name !== 'VariableName' || listed.length > 2 || only === undefined) {
    return undefined;
  }
  // A template without holes is a string like any other; one with a hole decodes to nothing.
  const key = only.name === 'String' || only.name === 'TemplateString' ? decodeStringLiteral(sourceOf(unit, only)) : undefined;
  if (key === undefined || key === '') {
    return undefined;
  }
  if (second === undefined) {
    return { callee: sourceOf(unit, callee), key, language: undefined };
  }
  // The language is passed as a name or a member read; a literal (`t("a", "en")`) fixes one language and stays code.
  return memberChain(unit, second) === undefined ? undefined : { callee: sourceOf(unit, callee), key, language: sourceOf(unit, unwrapped(second)) };
}

/**
 * Every call inside `code` that may be a translation, as written and in the order they stand, each once: the calls a
 * list or an object holds (`[{ value: txt("a") }, t("b", locale)]`), and the ones handed to another call
 * (`bild("hero", txt("alt.hero"))`). Whether each is one is the resolver's to say.
 */
export function translationCallsIn(code: string): string[] {
  // In parentheses an object literal reads as the expression it is, not as a block.
  const unit = translationExpressionUnit(`(${code})`);
  const found = new Set<string>();
  unit.root.cursor().iterate((entry) => {
    if (entry.name === 'CallExpression' && callOf(unit, entry.node) !== undefined) {
      found.add(sourceOf(unit, entry.node));
    }
  });
  return [...found];
}

/** What an instance on the canvas hands a component for one prop: nothing, a value read from the request, or anything else. */
export type TranslationPassed = 'nothing' | 'request' | 'other';

/**
 * The instance whose component file is being read: a component's language prop (`const { locale =
 * getLocaleFromUrl(Astro.url) } = Astro.props`) is the canvas's language only for an instance that leaves it out or
 * hands on the request's own. One that fixes it (`locale="en"`) shows another language than the canvas edits.
 */
export interface TranslationInstance {
  readonly passes: (prop: string) => TranslationPassed;
}

/** A name a frontmatter reads from `Astro.props`: the prop it reads, and whether its default is read from the request. */
export interface RequestProp {
  readonly key: string;
  readonly defaulted: boolean;
}

/**
 * The names of a frontmatter that can stand for the language of the request. `sure`: read from the request itself
 * (`Astro.currentLocale`, `Astro.params`, a helper handed the request such as `getLocaleFromUrl(Astro.url)`), or an
 * alias of such a name. `props`: read from `Astro.props`, which is the request's only as far as whoever renders the
 * file says (`TranslationInstance`); a page's props are its route's.
 */
export interface RequestNames {
  readonly sure: ReadonlySet<string>;
  readonly props: ReadonlyMap<string, RequestProp>;
}

const REQUEST_VALUE = /^Astro\s*\??\.\s*(?:currentLocale|params)\b/;
const REQUEST_ARGUMENT = /^Astro(?:\s*\??\.\s*(?:url|request|currentLocale|params)\b[\s\S]*)?$/;
const PROPS_VALUE = /^Astro\s*\.\s*props$/;
const PROPS_MEMBER = /^Astro\s*\.\s*props\s*\??\.\s*([A-Za-z_$][\w$]*)$/;

/**
 * The request's names in a frontmatter (see `RequestNames`). A name the file calls anywhere in `source`, its whole
 * text (`const txt = uebersetzer(locale)` printed as `{txt("nav.home")}`), is a function and never a language. An
 * import, a literal, a loop's variable and the result of any other call are none of these.
 */
export function requestNames(page: TranslationUnit, source: string): RequestNames {
  const declared: { readonly target: SyntaxNode; readonly value: SyntaxNode }[] = [];
  for (const statement of partsOf(page.root)) {
    const declaration = statement.name === 'ExportDeclaration' ? statement.getChild('VariableDeclaration') : statement;
    if (declaration?.name !== 'VariableDeclaration') {
      continue;
    }
    // `const a = 1, { b } = c`: each target is followed by its `=` and its value.
    let target: SyntaxNode | undefined;
    const parts = partsOf(declaration);
    for (const [at, part] of parts.entries()) {
      const value = parts[at + 1];
      if (PATTERN_NODES.includes(part.name)) {
        target = part;
      } else if (part.name === 'Equals' && target !== undefined && value !== undefined) {
        declared.push({ target, value });
        target = undefined;
      }
    }
  }
  const sure = new Set<string>();
  const props = new Map<string, RequestProp>();
  // Each pass adds the names read from the ones already known, so it settles within as many passes as there are declarations.
  for (let pass = 0; pass <= declared.length; pass++) {
    const before = sure.size + props.size;
    for (const { target, value } of declared) {
      const node = unwrapped(value);
      const written = sourceOf(page, node);
      if (target.name === 'ObjectPattern' && PROPS_VALUE.test(written)) {
        for (const entry of propEntries(page, target)) {
          props.set(entry.local, { key: entry.key, defaulted: entry.fallback !== undefined && readsRequest(page, entry.fallback, sure) });
        }
      } else if (readsRequest(page, value, sure)) {
        namesBoundBy(page, target).forEach((name) => sure.add(name));
      } else if (target.name === 'VariableDefinition') {
        // `const LOCALE = locale`, `const lang = Astro.props.lang ?? getLocaleFromUrl(Astro.url)`: the prop under another name.
        const prop = propRead(page, value, { sure, props });
        if (prop !== undefined) {
          props.set(sourceOf(page, target), prop);
        }
      }
    }
    if (sure.size + props.size === before) {
      break;
    }
  }
  // A name the file calls, in its frontmatter or in its template (`{txt("nav.home")}`), is a function.
  for (const name of [...sure, ...props.keys()]) {
    if (new RegExp(`(?<![\\w$.])${name.replaceAll('$', '\\$')}\\s*\\(`).test(source)) {
      sure.delete(name);
      props.delete(name);
    }
  }
  return { sure, props };
}

const PATTERN_NODES: readonly string[] = ['VariableDefinition', 'ObjectPattern', 'ArrayPattern'];

// `{ locale = fallback, lang: language, ...rest }` read from the props: each name with the prop it reads and its default.
function propEntries(
  unit: TranslationUnit,
  pattern: SyntaxNode,
): { readonly local: string; readonly key: string; readonly fallback: SyntaxNode | undefined }[] {
  const entries: { readonly local: string; readonly key: string; readonly fallback: SyntaxNode | undefined }[] = [];
  for (const entry of partsOf(pattern)) {
    const bits = entry.name === 'PatternProperty' ? partsOf(entry) : [];
    const [first, second] = bits;
    if (first?.name !== 'PropertyName') {
      continue;
    }
    const renamed = second?.name === ':' ? bits.find((bit) => bit.name === 'VariableDefinition') : undefined;
    const equals = bits.findIndex((bit) => bit.name === 'Equals');
    if (second?.name === ':' && renamed === undefined) {
      continue;
    }
    entries.push({ local: sourceOf(unit, renamed ?? first), key: sourceOf(unit, first), fallback: equals === -1 ? undefined : bits[equals + 1] });
  }
  return entries;
}

// A value that is a prop under another name: a name already known as one, or `Astro.props.x`; with a fallback read
// from the request behind it, the prop has a default.
function propRead(unit: TranslationUnit, value: SyntaxNode, known: RequestNames): RequestProp | undefined {
  let node = unwrapped(value);
  let defaulted = false;
  // `a ?? b ?? c` is read from its first value; each pass steps into a left side, so the walk ends with the expression.
  for (let fallback = fallbackOf(unit, node); fallback !== undefined; fallback = fallbackOf(unit, node)) {
    defaulted = defaulted || readsRequest(unit, fallback.right, known.sure);
    node = unwrapped(fallback.left);
  }
  const written = sourceOf(unit, node);
  const member = PROPS_MEMBER.exec(written)?.[1];
  const prop = member === undefined ? (node.name === 'VariableName' ? known.props.get(written) : undefined) : { key: member, defaulted: false };
  return prop === undefined ? undefined : { key: prop.key, defaulted: prop.defaulted || defaulted };
}

// `left || right`, `left ?? right`: a value with a fallback behind it.
function fallbackOf(unit: TranslationUnit, node: SyntaxNode): { readonly left: SyntaxNode; readonly right: SyntaxNode } | undefined {
  const [left, operator, right] = node.name === 'BinaryExpression' ? partsOf(node) : [];
  const word = operator?.name === 'LogicOp' ? sourceOf(unit, operator) : undefined;
  return left !== undefined && right !== undefined && (word === '||' || word === '??') ? { left, right } : undefined;
}

// The names a declaration's target binds: itself, or the ones its pattern gives (`{ locale, lang: language, ...rest }`,
// `[first, second]`). A pattern inside a pattern is not read.
function namesBoundBy(unit: TranslationUnit, target: SyntaxNode): string[] {
  if (target.name === 'VariableDefinition') {
    return [sourceOf(unit, target)];
  }
  const names: string[] = [];
  for (const entry of partsOf(target)) {
    if (entry.name === 'VariableDefinition') {
      names.push(sourceOf(unit, entry));
    } else if (entry.name === 'PatternProperty') {
      const bits = partsOf(entry);
      const [first, second] = bits;
      const renamed = bits.find((bit) => bit.name === 'VariableDefinition');
      const local = renamed ?? (first?.name === 'PropertyName' && second?.name !== ':' ? first : undefined);
      if (local !== undefined) {
        names.push(sourceOf(unit, local));
      }
    }
  }
  return names;
}

// Whether a value is the request's own: `Astro.currentLocale`, `Astro.params.lang`, a name already known as such, any
// of these with a fallback behind it, or a helper handed the request (`getLocaleFromUrl(Astro.url)`). A call handed
// anything else, a known name included, may return anything, and is not followed.
function readsRequest(unit: TranslationUnit, value: SyntaxNode, sure: ReadonlySet<string>): boolean {
  let node = unwrapped(value);
  // A fallback behind a value does not change where the value is read from.
  for (let fallback = fallbackOf(unit, node); fallback !== undefined; fallback = fallbackOf(unit, node)) {
    node = unwrapped(fallback.left);
  }
  if (node.name === 'VariableName') {
    return sure.has(sourceOf(unit, node));
  } else if (node.name === 'MemberExpression') {
    const root = memberChain(unit, node)?.root;
    return REQUEST_VALUE.test(sourceOf(unit, node)) || (root !== undefined && sure.has(root));
  } else if (node.name === 'CallExpression') {
    const list = partsOf(node)[1];
    const listed = list?.name === 'ArgList' ? partsOf(list).filter((part) => part.name !== '(' && part.name !== ')' && part.name !== ',') : [];
    return listed.some((argument) => REQUEST_ARGUMENT.test(sourceOf(unit, unwrapped(argument))));
  } else {
    return false;
  }
}

/**
 * Whether `expression`, standing on its own, reads the language of the request: `Astro.currentLocale`,
 * `Astro.params.lang`, either with a fallback behind it, or a helper handed the request (`getLocaleFromUrl(Astro.url)`).
 * A name says nothing without the file that binds it (`requestNames` reads that), so a bare name is not one.
 */
export function readsRequestLanguage(expression: string): boolean {
  const unit = translationExpressionUnit(expression.trim());
  const [statement, ...more] = partsOf(unit.root);
  const [node, ...rest] = statement?.name === 'ExpressionStatement' ? partsOf(statement) : [];
  return more.length === 0 && rest.length === 0 && node !== undefined && readsRequest(unit, node, new Set());
}

const normalized = (name: string): string => name.toLowerCase().replaceAll('_', '-');

/** A resolver over one reading of the project: every file is read and parsed once, however many texts ask. */
export function createTranslationResolver(environment: TranslationEnvironment): TranslationResolver {
  const { locales, settings } = environment;
  const primary = locales.all.find((locale) => locale.code === locales.primary);
  const current = locales.all.find((locale) => locale.code === locales.current);
  assert(primary !== undefined, 'The primary language is one of the site’s languages');
  assert(current !== undefined, 'The language shown is one of the site’s languages');
  const sides: Sides = { primary, current };
  const page = translationPageUnit(environment.page);
  const modules = new Map<string, Promise<BoundTextModule | undefined>>();
  const units = new Map<string, TranslationUnit | undefined>();
  const files = new Map<string, Promise<string | undefined>>();
  const sources = new Map<string, Promise<Source>>();

  const readModule = (fromFile: string, spec: string): Promise<BoundTextModule | undefined> => {
    const key = `${fromFile}\u0000${spec}`;
    const known = modules.get(key) ?? environment.readModule(fromFile, spec).catch(() => undefined);
    modules.set(key, known);
    return known;
  };
  const readFile = (file: string): Promise<string | undefined> => {
    const known = files.get(file) ?? environment.readFile(file).catch(() => undefined);
    files.set(file, known);
    return known;
  };
  const unitOf = (read: BoundTextModule): TranslationUnit | undefined => {
    if (!units.has(read.file)) {
      units.set(read.file, translationUnit(read));
    }
    return units.get(read.file);
  };
  const unitAt = async (fromFile: string, spec: string): Promise<TranslationUnit | undefined> => {
    const read = await readModule(fromFile, spec);
    return read === undefined ? undefined : unitOf(read);
  };
  const localeNamed = (name: string): TranslationLocale | undefined =>
    locales.all.find((locale) => locale.names.includes(name)) ?? locales.all.find((locale) => locale.names.some((own) => normalized(own) === normalized(name)));

  // The object a value stands for: written out, a const of the file, or what an import of another file exports.
  const rootOfValue = async (unit: TranslationUnit, value: SyntaxNode, hops: number): Promise<Root | undefined> => {
    const node = unwrapped(value);
    if (node.name === 'ObjectExpression') {
      return { kind: 'object', object: { unit, node } };
    } else if (node.name === 'VariableName') {
      return rootOfName(unit, sourceOf(unit, node), hops);
    } else {
      return undefined;
    }
  };
  const rootOfName = async (unit: TranslationUnit, name: string, hops: number): Promise<Root | undefined> => {
    if (hops >= TRANSLATION_TEXT_LIMITS.hopsMax) {
      return undefined;
    }
    const constant = topLevelConstants(unit).find((entry) => entry.name === name);
    if (constant !== undefined) {
      return rootOfValue(unit, constant.value, hops + 1);
    }
    const imported = importsOf(unit).find((entry) => entry.local === name);
    return imported === undefined ? undefined : rootOfExport(unit.file, imported.spec, imported.imported, hops + 1);
  };
  const rootOfExport = async (fromFile: string, spec: string, exported: string, hops: number): Promise<Root | undefined> => {
    if (hops >= TRANSLATION_TEXT_LIMITS.hopsMax) {
      return undefined;
    }
    const read = await readModule(fromFile, spec.replace(/\?.*$/, ''));
    return read === undefined ? undefined : rootOfFile(read, exported, hops);
  };
  // What a file gives under one export name: a data file is its document, a script its default or named export.
  const rootOfFile = async (read: BoundTextModule, exported: string, hops: number): Promise<Root | undefined> => {
    if (YAML_FILE.test(read.file)) {
      return exported === 'default' ? { kind: 'yaml', file: read.file, text: read.text } : undefined;
    }
    const unit = unitOf(read);
    if (unit === undefined) {
      return undefined;
    } else if (unit.json) {
      const document = jsonDocument(unit);
      return exported === 'default' && document !== undefined ? rootOfValue(unit, document, hops) : undefined;
    } else if (exported === 'default') {
      const value = defaultExport(unit);
      return value === undefined ? undefined : rootOfValue(unit, value, hops);
    }
    const constant = topLevelConstants(unit).find((entry) => entry.name === exported);
    if (constant !== undefined) {
      return rootOfValue(unit, constant.value, hops);
    }
    const handed = reexportOf(unit, exported);
    return handed === undefined ? undefined : rootOfExport(unit.file, handed.spec, handed.imported, hops + 1);
  };

  // One file per language, by a path with `{locale}` in it: each language's file under the first of its names that reads.
  const filesCandidate = (pattern: string): Candidate => {
    const roots = new Map<string, Promise<Root | undefined>>();
    const load = async (locale: TranslationLocale): Promise<Root | undefined> => {
      for (const name of locale.names) {
        const file = pattern.replace(LOCALE_PLACEHOLDER, name);
        const text = await readFile(file);
        if (text !== undefined) {
          return rootOfFile({ file, text }, 'default', 0);
        }
      }
      return undefined;
    };
    return {
      kind: 'languages',
      id: `files\u0000${pattern}`,
      rootOf: (locale) => {
        const known = roots.get(locale.code) ?? load(locale);
        roots.set(locale.code, known);
        return known;
      },
    };
  };
  const containerCandidate = (object: TranslationObject): Candidate => ({
    kind: 'container',
    id: `object\u0000${object.unit.file}\u0000${object.node.from}`,
    object,
  });
  const rootCandidate = (root: Root | undefined): Candidate | undefined => (root?.kind === 'object' ? containerCandidate(root.object) : undefined);

  // A data file a module names: one file per language when its path names a language, else one dictionary for all of them.
  const dataCandidate = async (fromFile: string, spec: string): Promise<Candidate | undefined> => {
    const read = await readModule(fromFile, spec.replace(/\?.*$/, ''));
    if (read === undefined) {
      return undefined;
    }
    const pattern = localePattern(read.file, locales.all);
    return pattern === undefined ? rootCandidate(await rootOfFile(read, 'default', 0)) : filesCandidate(pattern);
  };
  // Paths with one hole for the language in some code (`import.meta.glob('./locales/*.json')`), as candidates.
  const patternCandidates = async (unit: TranslationUnit, code: string): Promise<Candidate[]> => {
    const found: Candidate[] = [];
    for (const spec of wildcardSpecs(code, primary.names)) {
      const candidate = await dataCandidate(unit.file, spec);
      if (candidate?.kind === 'languages') {
        found.push(candidate);
      }
    }
    return found;
  };

  // The function a module gives under one export name, wherever it is written (a re-export is followed).
  const exportedFunction = async (unit: TranslationUnit, exported: string, depth: number): Promise<FunctionAt | undefined> => {
    // A chain of re-exports ends where the modules do; the bound only stops names that hand one another on in a circle.
    if (depth > LIMITS.treeDepthMax) {
      return undefined;
    }
    if (exported === 'default') {
      const value = defaultExport(unit);
      const node = value === undefined ? undefined : unwrapped(value);
      if (node === undefined) {
        return undefined;
      } else if (FUNCTION_NODES.includes(node.name)) {
        return { unit, node };
      } else {
        return node.name === 'VariableName' ? localFunction(unit, sourceOf(unit, node)) : undefined;
      }
    }
    const own = localFunction(unit, exported);
    if (own !== undefined) {
      return own;
    }
    const handed = reexportOf(unit, exported) ?? importsOf(unit).find((entry) => entry.local === exported);
    const other = handed === undefined ? undefined : await unitAt(unit.file, handed.spec);
    return handed === undefined || other === undefined ? undefined : exportedFunction(other, handed.imported, depth + 1);
  };

  // What a function reads, with the functions it calls: every object and data file that could be its dictionary.
  const readFunction = async (reading: Reading, at: FunctionAt, depth: number): Promise<void> => {
    const { unit, node } = at;
    const code = sourceOf(unit, node);
    for (const candidate of await patternCandidates(unit, code)) {
      note(reading, candidate, 'indexed');
    }
    for (const use of namesUsedIn(unit, node)) {
      await readName(reading, unit, use.name, use.indexed ? 'indexed' : 'named', depth);
    }
    // A fallback counts where it is between two reads of a name that turned out to be a dictionary.
    for (const read of fallbackReadsIn(unit, node)) {
      if (reading.dictionaries.has(`${unit.file}\u0000${read.root}`)) {
        reading.seen.add(read.kind);
      }
    }
  };
  const readName = async (reading: Reading, unit: TranslationUnit, name: string, rank: Rank, depth: number): Promise<void> => {
    const visit = `${unit.file}\u0000${name}\u0000${rank}`;
    if (reading.visited.has(visit)) {
      return;
    }
    reading.visited.add(visit);
    const called = localFunction(unit, name);
    if (called !== undefined) {
      if (depth < TRANSLATION_TEXT_LIMITS.importDepthMax) {
        await readFunction(reading, called, depth + 1);
      }
      return;
    }
    const constant = topLevelConstants(unit).find((entry) => entry.name === name);
    if (constant !== undefined) {
      const candidate = rootCandidate(await rootOfValue(unit, constant.value, 0));
      const found = candidate === undefined ? await patternCandidates(unit, sourceOf(unit, constant.value)) : [candidate];
      found.forEach((entry) => note(reading, entry, rank));
      if (found.length > 0) {
        reading.dictionaries.add(`${unit.file}\u0000${name}`);
      }
      return;
    }
    const imported = importsOf(unit).find((entry) => entry.local === name);
    if (imported === undefined) {
      return;
    }
    if (DATA_FILE.test(imported.spec.replace(/\?.*$/, ''))) {
      const candidate = await dataCandidate(unit.file, imported.spec);
      if (candidate !== undefined) {
        note(reading, candidate, rank);
        reading.dictionaries.add(`${unit.file}\u0000${name}`);
      }
      return;
    }
    const other = await unitAt(unit.file, imported.spec);
    const exportedBy = other === undefined ? undefined : await exportedFunction(other, imported.imported, 0);
    if (exportedBy !== undefined) {
      if (depth < TRANSLATION_TEXT_LIMITS.importDepthMax) {
        await readFunction(reading, exportedBy, depth + 1);
      }
      return;
    }
    const candidate = rootCandidate(await rootOfExport(unit.file, imported.spec, imported.imported, 0));
    if (candidate !== undefined) {
      note(reading, candidate, rank);
      reading.dictionaries.add(`${unit.file}\u0000${name}`);
    }
  };

  // The function the frontmatter binds the callee to, read for its dictionary.
  const readBinding = async (binding: Binding | undefined): Promise<Reading> => {
    const reading: Reading = { indexed: new Map(), named: new Map(), visited: new Set(), dictionaries: new Set(), seen: new Set() };
    if (binding === undefined || binding.kind === 'elsewhere' || page === undefined) {
      return reading;
    }
    const unit = binding.kind === 'here' ? page : await unitAt(environment.page.file, binding.spec);
    const at = unit === undefined ? undefined : binding.kind === 'here' ? localFunction(unit, binding.name) : await exportedFunction(unit, binding.name, 0);
    if (at !== undefined) {
      await readFunction(reading, at, 0);
    }
    return reading;
  };

  // Every object and every per-language data file a unit holds or names, whatever reads them: what the settings
  // point at, and the last resort for a function the settings name but whose dictionary could not be read from it.
  const candidatesIn = async (unit: TranslationUnit): Promise<Candidate[]> => {
    if (unit.json) {
      const document = jsonDocument(unit);
      const candidate = document === undefined ? undefined : rootCandidate(await rootOfValue(unit, document, 0));
      return candidate === undefined ? [] : [candidate];
    }
    const found: Candidate[] = [];
    const exportedValue = defaultExport(unit);
    for (const value of [...topLevelConstants(unit).map((entry) => entry.value), ...(exportedValue === undefined ? [] : [exportedValue])]) {
      const node = unwrapped(value);
      if (node.name === 'ObjectExpression') {
        found.push(containerCandidate({ unit, node }));
      }
    }
    for (const spec of [...importsOf(unit).map((entry) => entry.spec), ...wildcardSpecs(unit.code, primary.names)]) {
      const candidate = DATA_FILE.test(spec.replace(/\?.*$/, '')) ? await dataCandidate(unit.file, spec) : undefined;
      if (candidate !== undefined) {
        found.push(candidate);
      }
    }
    return uniqueCandidates(found);
  };
  const candidatesAround = async (start: TranslationUnit): Promise<Candidate[]> => {
    const found: Candidate[] = [];
    const seen = new Set<string>([start.file]);
    let level: TranslationUnit[] = [start];
    for (let depth = 0; depth <= TRANSLATION_TEXT_LIMITS.importDepthMax && level.length > 0; depth++) {
      const next: TranslationUnit[] = [];
      for (const unit of level) {
        found.push(...(await candidatesIn(unit)));
        for (const entry of importsOf(unit)) {
          const imported = DATA_FILE.test(entry.spec) ? undefined : await unitAt(unit.file, entry.spec);
          if (imported !== undefined && !seen.has(imported.file)) {
            seen.add(imported.file);
            next.push(imported);
          }
        }
      }
      level = next;
    }
    return uniqueCandidates(found);
  };
  const settingsCandidates = async (dictionary: string): Promise<Candidate[]> => {
    if (dictionary.includes(LOCALE_PLACEHOLDER)) {
      return [filesCandidate(dictionary)];
    }
    const text = await readFile(dictionary);
    const unit = text === undefined ? undefined : unitOf({ file: dictionary, text });
    return unit === undefined ? [] : candidatesIn(unit);
  };

  // Where a callee's dictionary may be, most certain first, and whether the site falls back to the primary language.
  const sourceFor = async (callee: string): Promise<Source> => {
    const listed = settings?.functions;
    const binding = page === undefined ? undefined : calleeBinding(page, callee);
    if (listed === undefined ? binding === undefined : !listed.includes(callee)) {
      return { ranks: [], fallback: 'none' };
    }
    const reading = await readBinding(binding);
    // The settings' word is taken for what the function does; `true` is the common case, a fallback from an empty string too.
    const read: TranslationFallback = reading.seen.has('falsy') ? 'falsy' : reading.seen.has('nullish') ? 'nullish' : 'none';
    const fallback: TranslationFallback = settings?.fallback === undefined ? read : settings.fallback ? 'falsy' : 'none';
    if (settings?.dictionary !== undefined) {
      return { ranks: [await settingsCandidates(settings.dictionary)], fallback };
    }
    const named = [...reading.named].filter(([id]) => !reading.indexed.has(id)).map(([, candidate]) => candidate);
    const ranks = [[...reading.indexed.values()], named];
    if (listed !== undefined && binding !== undefined && binding.kind !== 'elsewhere') {
      // The settings vouch for the function: where reading it found nothing, the files around it are searched.
      const start = binding.kind === 'here' ? page : await unitAt(environment.page.file, binding.spec);
      ranks.push(start === undefined ? [] : await candidatesAround(start));
    }
    return { ranks, fallback };
  };

  const textIn = async (candidate: Candidate, call: Call): Promise<TranslationText | undefined> => {
    if (candidate.kind === 'languages') {
      return languageFirstText(call, sides, candidate.rootOf);
    }
    const properties = propertiesOf(candidate.object);
    const partOf = (locale: TranslationLocale): TranslationProperty | undefined => {
      const named = properties.filter((property) => localeNamed(property.name)?.code === locale.code);
      return named.length === 1 ? named[0] : undefined;
    };
    if (partOf(primary) !== undefined) {
      const rootOf = async (locale: TranslationLocale): Promise<Root | undefined> => {
        const part = partOf(locale);
        if (part === undefined) {
          return undefined;
        }
        const { unit } = candidate.object;
        return part.value === undefined ? rootOfName(unit, part.name, 0) : rootOfValue(unit, part.value, 0);
      };
      const text = await languageFirstText(call, sides, rootOf);
      if (text !== undefined) {
        return text;
      }
    }
    return keyFirstText(call, sides, candidate.object, localeNamed);
  };

  // The one text the most certain candidates give. Two candidates of one rank that both hold the key are not chosen between.
  const textFrom = async (source: Source, call: Call): Promise<TranslationText | undefined> => {
    for (const rank of source.ranks) {
      const found = new Map<string, TranslationText>();
      for (const candidate of rank) {
        const text = await textIn(candidate, call);
        if (text !== undefined) {
          found.set(originOf(text), text);
        }
      }
      const [only] = [...found.values()];
      if (found.size > 1) {
        return undefined;
      } else if (only !== undefined) {
        return { ...only, fallback: source.fallback, reset: source.fallback === 'none' ? undefined : only.reset };
      }
    }
    return undefined;
  };

  // The language a call is handed must be the one the file renders in: read from the request, never fixed in the file.
  const requested: RequestNames = page === undefined ? { sure: new Set(), props: new Map() } : requestNames(page, environment.page.text);
  const instance = environment.instance;
  const rendersIn = (language: string | undefined): boolean => {
    if (language === undefined) {
      return true;
    }
    const unit = translationExpressionUnit(language);
    const node = unit.root.firstChild?.firstChild ?? unit.root;
    const root = memberChain(unit, node)?.root;
    if (root === undefined) {
      return false;
    }
    if (REQUEST_VALUE.test(language.trim()) || requested.sure.has(root)) {
      return true;
    }
    const prop = unwrapped(node).name === 'VariableName' ? requested.props.get(root) : undefined;
    if (prop === undefined) {
      return false;
    }
    // A page's props are its route's. A component's are what the instance hands it: its own default when it hands
    // nothing, the request's when it hands that on, and some other language otherwise.
    const passed = instance === undefined ? 'request' : instance.passes(prop.key);
    return passed === 'request' || (passed === 'nothing' && prop.defaulted);
  };

  const callFor = (expression: string): Call | undefined => {
    const direct = parseTranslationCall(expression);
    if (direct !== undefined || page === undefined || !IDENTIFIER.test(expression.trim())) {
      return direct;
    }
    // `const title = t("page.title")` printed as `{title}`: the const stands for the call.
    const constants = topLevelConstants(page).filter((entry) => entry.name === expression.trim());
    const [constant] = constants;
    return constants.length === 1 && constant !== undefined ? callOf(page, unwrapped(constant.value)) : undefined;
  };

  return {
    rendersIn: (expression) => rendersIn(expression.trim()),
    resolve: async (expression) => {
      const call = callFor(expression);
      if (call === undefined || !rendersIn(call.language)) {
        return undefined;
      }
      const known = sources.get(call.callee) ?? sourceFor(call.callee);
      sources.set(call.callee, known);
      return textFrom(await known, call);
    },
  };
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const YAML_FILE = /\.ya?ml$/i;
const DATA_FILE = /\.(?:json|ya?ml)$/i;
const LOCALE_PLACEHOLDER = '{locale}';
const FUNCTION_NODES: readonly string[] = ['ArrowFunction', 'FunctionExpression', 'FunctionDeclaration'];

// What holds a language's entries: an object literal of a script or JSON file, or a YAML file.
type Root = { readonly kind: 'object'; readonly object: TranslationObject } | { readonly kind: 'yaml'; readonly file: string; readonly text: string };

// What may be a dictionary: an object whose shape decides which kind, or one root per language. `id` names it, so the
// same one reached twice is one candidate.
type Candidate =
  | { readonly kind: 'container'; readonly id: string; readonly object: TranslationObject }
  | { readonly kind: 'languages'; readonly id: string; readonly rootOf: (locale: TranslationLocale) => Promise<Root | undefined> };

// How sure a candidate is: the function reads into it (`ui[lang]`), or only names it.
type Rank = 'indexed' | 'named';

// What reading a translation function has found so far.
interface Reading {
  readonly indexed: Map<string, Candidate>;
  readonly named: Map<string, Candidate>;
  readonly visited: Set<string>;
  /** The names, by file, that turned out to stand for a candidate. */
  readonly dictionaries: Set<string>;
  /** The fallbacks seen between two reads of such a name. */
  readonly seen: Set<FallbackKind>;
}

interface Source {
  readonly ranks: readonly (readonly Candidate[])[];
  readonly fallback: TranslationFallback;
}

interface FunctionAt {
  readonly unit: TranslationUnit;
  readonly node: SyntaxNode;
}

interface Sides {
  readonly primary: TranslationLocale;
  readonly current: TranslationLocale;
}

function note(reading: Reading, candidate: Candidate, rank: Rank): void {
  (rank === 'indexed' ? reading.indexed : reading.named).set(candidate.id, candidate);
}

function uniqueCandidates(candidates: readonly Candidate[]): Candidate[] {
  return [...new Map(candidates.map((candidate) => [candidate.id, candidate])).values()];
}

function localFunction(unit: TranslationUnit, name: string): FunctionAt | undefined {
  const node = functionNamed(unit, name);
  return node === undefined ? undefined : { unit, node };
}

// Where a text's words live, to tell two readings of one entry from two entries.
function originOf(text: TranslationText): string {
  const write = text.write;
  const place = write === undefined ? text.value : write.kind === 'replace' ? write.site.start : write.insertion.start;
  return `${text.file}\u0000${write?.kind ?? 'none'}\u0000${place}`;
}

type Binding =
  { readonly kind: 'module'; readonly spec: string; readonly name: string } | { readonly kind: 'here'; readonly name: string } | { readonly kind: 'elsewhere' };

// How the frontmatter binds the name a call uses, as the function to read for the dictionary: one a module exports
// (imported itself, or called to make the callee: `const t = useTranslations(lang)`, `const { t } = useI18n()`), one the
// file writes itself (`here`), or the result of a call no function of the project can be named for (`elsewhere`).
// Undefined: not bound to any of these.
function calleeBinding(page: TranslationUnit, callee: string): Binding | undefined {
  const imports = importsOf(page);
  const imported = imports.find((entry) => entry.local === callee);
  if (imported !== undefined) {
    return { kind: 'module', spec: imported.spec, name: imported.imported };
  }
  if (functionNamed(page, callee) !== undefined) {
    return { kind: 'here', name: callee };
  }
  for (const statement of partsOf(page.root)) {
    const declaration = statement.name === 'ExportDeclaration' ? statement.getChild('VariableDeclaration') : statement;
    if (declaration?.name !== 'VariableDeclaration') {
      continue;
    }
    const parts = partsOf(declaration);
    const equals = parts.findIndex((part) => part.name === 'Equals');
    const value = equals === -1 ? undefined : parts[equals + 1];
    if (value === undefined || !bindsName(page, parts, callee)) {
      continue;
    }
    const node = unwrapped(value);
    if (node.name !== 'CallExpression') {
      return undefined;
    }
    const factory = partsOf(node)[0];
    const name = factory?.name === 'VariableName' ? sourceOf(page, factory) : undefined;
    const from = name === undefined ? undefined : imports.find((entry) => entry.local === name);
    if (from !== undefined) {
      return { kind: 'module', spec: from.spec, name: from.imported };
    } else if (name !== undefined && functionNamed(page, name) !== undefined) {
      return { kind: 'here', name };
    } else {
      return { kind: 'elsewhere' };
    }
  }
  return undefined;
}

// `const t = …` or `const { t } = …` / `const { translate: t } = …`.
function bindsName(page: TranslationUnit, parts: readonly SyntaxNode[], name: string): boolean {
  const definition = parts.find((part) => part.name === 'VariableDefinition');
  if (definition !== undefined && sourceOf(page, definition) === name) {
    return true;
  }
  const pattern = parts.find((part) => part.name === 'ObjectPattern');
  if (pattern === undefined) {
    return false;
  }
  return partsOf(pattern)
    .filter((part) => part.name === 'PatternProperty')
    .some((entry) => {
      const bits = partsOf(entry);
      const local = bits[1]?.name === ':' && bits[2]?.name === 'VariableDefinition' ? bits[2] : bits[0];
      return local !== undefined && sourceOf(page, local) === name;
    });
}

// A path some code names with one hole for the language (`import.meta.glob('./locales/*.json')`, a dynamic
// `import(\`./locales/${lang}.json\`)`), with the hole filled by each name of the primary language.
function wildcardSpecs(code: string, names: readonly string[]): string[] {
  const found: string[] = [];
  for (const match of code.matchAll(/(['"`])((?:\.{1,2}|[@~\w-]+)\/[^'"`\n]*?\.(?:json|ya?ml))\1/g)) {
    const spec = match[2];
    const holes = spec === undefined ? [] : [...spec.matchAll(/\*+|\$\{[^}]*\}/g)];
    const [hole] = holes;
    if (spec === undefined || holes.length !== 1 || hole === undefined) {
      continue;
    }
    for (const name of names) {
      found.push(spec.slice(0, hole.index) + name + spec.slice(hole.index + hole[0].length));
    }
  }
  return found;
}

// A data file's path with the language it is named after replaced by `{locale}`: its own name first (`en.json`), else
// the nearest folder (`locales/en/common.json`). Undefined when no part of the path is one of the site's languages.
function localePattern(file: string, all: readonly TranslationLocale[]): string | undefined {
  const names = new Set(all.flatMap((locale) => locale.names));
  const segments = file.split('/');
  const last = segments[segments.length - 1] ?? '';
  const dot = last.indexOf('.');
  const stem = dot === -1 ? last : last.slice(0, dot);
  if (names.has(stem)) {
    return [...segments.slice(0, -1), `${LOCALE_PLACEHOLDER}${last.slice(stem.length)}`].join('/');
  }
  for (let at = segments.length - 2; at >= 0; at--) {
    if (names.has(segments[at] ?? '')) {
      return [...segments.slice(0, at), LOCALE_PLACEHOLDER, ...segments.slice(at + 1)].join('/');
    }
  }
  return undefined;
}

interface Leaf {
  readonly segments: KeySegments;
  readonly site: BoundTextSite;
}

// The string a key names under one language's root, with the segments the file writes the key as.
function leafOf(root: Root, key: string): Leaf | undefined {
  if (root.kind === 'yaml') {
    for (const segments of [[key], key.split('.')]) {
      const site = yamlSite(root, segments);
      if (site !== undefined) {
        return { segments, site };
      }
    }
    return undefined;
  }
  const found = findKey(root.object, key);
  const site = found === undefined ? undefined : stringSite(root.object.unit, found.property.value);
  return found === undefined || site === undefined ? undefined : { segments: found.segments, site };
}

function yamlSite(root: Extract<Root, { readonly kind: 'yaml' }>, segments: KeySegments): BoundTextSite | undefined {
  const steps: YamlStep[] = segments.map((name) => ({ kind: 'key', name }));
  const found = findYamlValue(root.text, steps, 'string');
  return found.kind === 'site' ? { file: root.file, start: found.start, end: found.end, quote: found.quote, value: found.value, raw: found.raw } : undefined;
}

// Two languages that are one object under two names (`{ en, de: en }`): a write to one would change the other.
function sameRoot(left: Root, right: Root): boolean {
  if (left.kind === 'object' && right.kind === 'object') {
    return left.object.unit.file === right.object.unit.file && left.object.node.from === right.object.node.from;
  } else if (left.kind === 'yaml' && right.kind === 'yaml') {
    return left.file === right.file;
  } else {
    return false;
  }
}

type Spelling = 'flat' | 'nested' | 'mixed' | 'none';

// How an object writes its keys: each as one property (`"nav.home"`), as nested ones (`nav: { home }`), or both.
function spellingOf(root: TranslationObject): Spelling {
  const properties = propertiesOf(root);
  const nests = properties.some((property) => property.value !== undefined && unwrapped(property.value).name === 'ObjectExpression');
  const flat = properties.some((property) => property.name.includes('.'));
  if (nests) {
    return flat ? 'mixed' : 'nested';
  } else {
    return flat ? 'flat' : 'none';
  }
}

// Where a key is, or would be added, under a language's own root. The primary's spelling is tried first, then any
// spelling (one language may nest what another writes flat). A missing entry is placed as the primary writes it, except
// where the two languages each keep to one spelling and they differ: then it is written as this language writes its own.
function entryUnder(root: TranslationObject, key: string, primary: { readonly segments: KeySegments; readonly spelling: Spelling }): SegmentWalk {
  const walk = walkSegments(root, primary.segments);
  if (walk.kind !== 'absent') {
    return walk;
  }
  const other = findKey(root, key);
  if (other !== undefined) {
    return { kind: 'found', parent: other.parent, property: other.property };
  }
  const own = spellingOf(root);
  const dotted = key.split('.');
  if (own === 'flat' && primary.spelling === 'nested' && primary.segments.length > 1) {
    return hasSpread(root) ? { kind: 'unknown' } : { kind: 'absent', parent: root, rest: [key] };
  } else if (own === 'nested' && primary.spelling === 'flat' && dotted.length > 1 && dotted.every((segment) => segment !== '')) {
    return walkSegments(root, dotted);
  } else {
    return walk;
  }
}

// A dictionary with one root per language: the key is read in the primary language, then in the one shown.
async function languageFirstText(
  call: Call,
  sides: Sides,
  rootOf: (locale: TranslationLocale) => Promise<Root | undefined>,
): Promise<TranslationText | undefined> {
  const { primary, current } = sides;
  const primaryRoot = await rootOf(primary);
  const source = primaryRoot === undefined ? undefined : leafOf(primaryRoot, call.key);
  const base = { callee: call.callee, key: call.key, locale: current.code, primary: primary.code };
  if (current.code === primary.code) {
    return source === undefined ? undefined : primaryText(base, source.site);
  }
  const ownRoot = await rootOf(current);
  if (source === undefined || primaryRoot === undefined) {
    // A key only this language writes: its own words, with nothing to inherit and so nothing to reset to.
    const own = ownRoot === undefined ? undefined : leafOf(ownRoot, call.key);
    return own === undefined ? undefined : ownText(base, undefined, own.site, undefined);
  }
  const inherited = {
    ...base,
    value: source.site.value,
    inherited: source.site.value,
    state: 'inherited' as const,
    reset: undefined,
    fallback: 'none' as const,
  };
  if (ownRoot === undefined || sameRoot(primaryRoot, ownRoot)) {
    return { ...inherited, file: source.site.file, write: undefined };
  } else if (ownRoot.kind === 'yaml') {
    const site = yamlSite(ownRoot, source.segments) ?? leafOf(ownRoot, call.key)?.site;
    // An entry is not added to a YAML file: its layout is the person's own, and only a scalar that exists is rewritten.
    return site === undefined ? { ...inherited, file: ownRoot.file, write: undefined } : ownText(base, source.site, site, undefined);
  }
  const spelling = primaryRoot.kind === 'object' ? spellingOf(primaryRoot.object) : 'none';
  const walk = entryUnder(ownRoot.object, call.key, { segments: source.segments, spelling });
  switch (walk.kind) {
    case 'unknown':
      return undefined;
    case 'absent': {
      const insertion = insertionInto(walk.parent, walk.rest);
      return { ...inherited, file: ownRoot.object.unit.file, write: insertion === undefined ? undefined : { kind: 'insert', insertion } };
    }
    case 'found': {
      const site = stringSite(walk.parent.unit, walk.property.value);
      if (site === undefined) {
        return undefined;
      } else if (site.file === source.site.file && site.start === source.site.start) {
        // The entry is the primary's own string reached a second way: shown, never written through.
        return { ...inherited, file: source.site.file, write: undefined };
      } else {
        return ownText(base, source.site, site, removalOf(walk.parent, walk.property));
      }
    }
    default: {
      const exhaustive: never = walk;
      return exhaustive;
    }
  }
}

type TextBase = Pick<TranslationText, 'callee' | 'key' | 'locale' | 'primary'>;

function primaryText(base: TextBase, site: BoundTextSite): TranslationText {
  return {
    ...base,
    value: site.value,
    inherited: undefined,
    state: 'primary',
    file: site.file,
    write: { kind: 'replace', site },
    reset: undefined,
    fallback: 'none',
  };
}

// This language's own entry: its words, which may be empty, over the primary's. Without a primary entry there is nothing to reset to.
function ownText(base: TextBase, source: BoundTextSite | undefined, own: BoundTextSite, removal: TranslationRemoval | undefined): TranslationText {
  return {
    ...base,
    value: own.value,
    inherited: source?.value,
    state: 'own',
    file: own.file,
    write: { kind: 'replace', site: own },
    reset: source === undefined ? undefined : removal,
    fallback: 'none',
  };
}

// A dictionary keyed by the key: its entry is an object with one string per language, and nothing else.
function keyFirstText(
  call: Call,
  sides: Sides,
  dictionary: TranslationObject,
  localeNamed: (name: string) => TranslationLocale | undefined,
): TranslationText | undefined {
  const { primary, current } = sides;
  const found = findKey(dictionary, call.key);
  const node = found?.property.value === undefined ? undefined : unwrapped(found.property.value);
  if (node?.name !== 'ObjectExpression') {
    return undefined;
  }
  const entry: TranslationObject = { unit: dictionary.unit, node };
  const properties = propertiesOf(entry);
  if (properties.length === 0 || properties.some((property) => localeNamed(property.name) === undefined)) {
    return undefined;
  }
  const partsFor = (locale: TranslationLocale) => properties.filter((property) => localeNamed(property.name)?.code === locale.code);
  const primaryParts = partsFor(primary);
  const currentParts = partsFor(current);
  if (primaryParts.length > 1 || currentParts.length > 1) {
    return undefined;
  }
  const [primaryPart] = primaryParts;
  const [currentPart] = currentParts;
  const source = primaryPart === undefined ? undefined : stringSite(entry.unit, primaryPart.value);
  const base = { callee: call.callee, key: call.key, locale: current.code, primary: primary.code };
  if (current.code === primary.code) {
    return source === undefined ? undefined : primaryText(base, source);
  }
  if (currentPart !== undefined) {
    const own = stringSite(entry.unit, currentPart.value);
    return own === undefined ? undefined : ownText(base, source, own, removalOf(entry, currentPart));
  }
  if (source === undefined || primaryPart === undefined || hasSpread(entry)) {
    return undefined;
  }
  // The new entry is named as the primary's is: by the code where that one is, by the folder where that one is.
  const nameAt = primary.names.indexOf(primaryPart.name);
  const name = current.names[nameAt === -1 ? 0 : nameAt] ?? current.code;
  const insertion = insertionInto(entry, [name]);
  return {
    ...base,
    value: source.value,
    inherited: source.value,
    state: 'inherited',
    file: entry.unit.file,
    write: insertion === undefined ? undefined : { kind: 'insert', insertion },
    reset: undefined,
    fallback: 'none',
  };
}

/**
 * The file's text with the words written: over the entry's string, or as the new entry. Undefined when the file no longer
 * holds what was read, or when the result would not read as cleanly as the file did, so a file is never left broken.
 */
export function writeTranslationText(fileText: string, write: TranslationWrite, value: string): string | undefined {
  if (write.kind === 'replace') {
    return rewriteBoundText(fileText, write.site, value);
  }
  const { insertion } = write;
  if (fileText.slice(insertion.start, insertion.end) !== insertion.raw) {
    return undefined;
  }
  const next =
    fileText.slice(0, insertion.start) + insertion.before + encodeStringLiteral(value, insertion.quote) + insertion.after + fileText.slice(insertion.end);
  return readsAsCleanly(insertion.file, fileText, next) ? next : undefined;
}

/** The file's text without the entry, under the same two guards as a write. */
export function removeTranslationText(fileText: string, removal: TranslationRemoval): string | undefined {
  let next = fileText;
  // Later cuts first, so each one's place still holds when it is made.
  for (const cut of [...removal.cuts].sort((left, right) => right.start - left.start)) {
    if (fileText.slice(cut.start, cut.end) !== cut.raw) {
      return undefined;
    }
    next = next.slice(0, cut.start) + next.slice(cut.end);
  }
  return readsAsCleanly(removal.file, fileText, next) ? next : undefined;
}

// An edit must not add a place the parser cannot read, and a JSON file must still be JSON.
function readsAsCleanly(file: string, before: string, after: string): boolean {
  if (/\.json$/i.test(file)) {
    try {
      JSON.parse(withoutByteOrderMark(after));
    } catch {
      return false;
    }
  }
  const errorsBefore = errorCount({ file, text: before });
  const errorsAfter = errorCount({ file, text: after });
  return errorsBefore === undefined || errorsAfter === undefined ? errorsBefore === errorsAfter : errorsAfter <= errorsBefore;
}
