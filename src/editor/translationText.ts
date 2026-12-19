// Text a multilingual page reads from a translation dictionary: `t("nav.home")`, found at the string of the language
// the canvas shows, so the words are edited as text and written to that language's entry. Webflow Localization is
// the model: the primary language is the source, another language shows the primary's words until it has its own
// ("inherited"), typing there creates its own entry, and Reset takes that entry out again.
//
// Three ways of keeping a dictionary are read, told apart by the site's own language codes and never by a file name:
//   key first      { "nav.home": { de: "Start", en: "Home" } }
//   language first { en: { "nav.home": "Home" }, de: { … } }, each language written out, a const or an import
//   one file per language (`en.json`, `locales/de/common.json`), JSON, YAML or a script's default export
// Keys are one property (`"nav.home"`) or nested ones (`nav: { home }`), as the file writes them.
//
// The translation function itself is not run or understood. A call counts when it has exactly one string literal as
// its argument, its name is bound in the file's frontmatter to an import or to the result of a call (`const t =
// useTranslations(lang)`), and the literal is a key of a dictionary found within a few imports of that binding.
// `.stacki/i18n.json` (translationSettings.ts) names the functions or the dictionary where that is not enough.
// Anything else (a key that is not a literal, an entry that is not one plain string, a spread that may supply it)
// is no translation text: it stays the code it was.

import type { SyntaxNode } from '@lezer/common';
import { assert } from '../../shared/core/assert';
import { rewriteBoundText, encodeStringLiteral, type BoundTextModule, type BoundTextSite } from './boundText';
import { findYamlValue, type YamlStep } from './boundTextYaml';
import type { TranslationSettings } from './translationSettings';
import {
  defaultExport,
  errorCount,
  findKey,
  hasSpread,
  importsOf,
  insertionInto,
  jsonDocument,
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
  type KeySegments,
  type TranslationInsertion,
  type TranslationObject,
  type TranslationProperty,
  type TranslationRemoval,
  type TranslationUnit,
} from './translationSource';
import { decodeStringLiteral } from './boundText';

export const TRANSLATION_TEXT_LIMITS = {
  /** Imports followed from the translation function towards its dictionary. Part of what the recognition is, not a cap on content: a dictionary further away is named in `.stacki/i18n.json`. */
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
}

/** `primary`: the canvas shows the primary language. `own`: this language has its own words. `inherited`: it shows the primary's. */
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
  /** The words shown: this language's own, or the primary's while it has none. */
  readonly value: string;
  readonly state: TranslationState;
  /** The file this language's words are written to; the primary's file when this language has no place to write. */
  readonly file: string;
  /** Undefined: the words cannot be written precisely (a language with no part in the dictionary, a YAML entry to add). */
  readonly write: TranslationWrite | undefined;
  /** Takes this language's own entry out, so it inherits again. Undefined where there is nothing to take out. */
  readonly reset: TranslationRemoval | undefined;
}

export interface TranslationResolver {
  /** The translation `expression` reads (`t("key")`, or a frontmatter const set to such a call), or undefined when it is not one. */
  readonly resolve: (expression: string) => Promise<TranslationText | undefined>;
}

/** `name("key")`: a call of a plain name with exactly one string literal. */
export function parseTranslationCall(expression: string): { readonly callee: string; readonly key: string } | undefined {
  const unit = translationExpressionUnit(expression.trim());
  const statements = partsOf(unit.root);
  const statement = statements[0];
  if (statements.length !== 1 || statement?.name !== 'ExpressionStatement') {
    return undefined;
  }
  const [expressionNode, ...rest] = partsOf(statement);
  return rest.length === 0 && expressionNode !== undefined ? callOf(unit, expressionNode) : undefined;
}

function callOf(unit: TranslationUnit, node: SyntaxNode): { readonly callee: string; readonly key: string } | undefined {
  if (node.name !== 'CallExpression') {
    return undefined;
  }
  const [callee, list] = partsOf(node);
  const listed = list?.name === 'ArgList' ? partsOf(list).filter((part) => part.name !== '(' && part.name !== ')' && part.name !== ',') : [];
  const [only] = listed;
  if (callee?.name !== 'VariableName' || listed.length !== 1 || only === undefined) {
    return undefined;
  }
  const key = only.name === 'String' || only.name === 'TemplateString' ? decodeStringLiteral(sourceOf(unit, only)) : undefined;
  return key === undefined || key === '' ? undefined : { callee: sourceOf(unit, callee), key };
}

const normalized = (name: string): string => name.toLowerCase().replaceAll('_', '-');

/** A resolver over one reading of the project: every file is read and parsed once, however many texts ask. */
export function createTranslationResolver(environment: TranslationEnvironment): TranslationResolver {
  const { locales } = environment;
  const primary = locales.all.find((locale) => locale.code === locales.primary);
  const current = locales.all.find((locale) => locale.code === locales.current);
  assert(primary !== undefined, 'The primary language is one of the site’s languages');
  assert(current !== undefined, 'The language shown is one of the site’s languages');
  const page = translationPageUnit(environment.page);
  const modules = new Map<string, Promise<BoundTextModule | undefined>>();
  const units = new Map<string, TranslationUnit | undefined>();
  const files = new Map<string, Promise<string | undefined>>();
  const candidates = new Map<string, Promise<readonly Candidate[]>>();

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
    const read = await readModule(fromFile, spec);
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
      rootOf: (locale) => {
        const known = roots.get(locale.code) ?? load(locale);
        roots.set(locale.code, known);
        return known;
      },
    };
  };

  // Every object and every per-language data file a unit holds or names: what a dictionary could be.
  const candidatesIn = async (unit: TranslationUnit): Promise<Candidate[]> => {
    const found: Candidate[] = [];
    if (unit.json) {
      const document = jsonDocument(unit);
      const node = document === undefined ? undefined : unwrapped(document);
      return node?.name === 'ObjectExpression' ? [{ kind: 'container', object: { unit, node } }] : [];
    }
    const values = [...topLevelConstants(unit).map((entry) => entry.value), ...[defaultExport(unit)].filter((value) => value !== undefined)];
    for (const value of values) {
      const node = unwrapped(value);
      if (node.name === 'ObjectExpression') {
        found.push({ kind: 'container', object: { unit, node } });
      }
    }
    const patterns = new Set<string>();
    for (const spec of [...importsOf(unit).map((entry) => entry.spec), ...wildcardSpecs(unit.code, primary.names)]) {
      const read = DATA_FILE.test(spec.replace(/\?.*$/, '')) ? await readModule(unit.file, spec.replace(/\?.*$/, '')) : undefined;
      const pattern = read === undefined ? undefined : localePattern(read.file, locales.all);
      if (pattern !== undefined && !patterns.has(pattern)) {
        patterns.add(pattern);
        found.push(filesCandidate(pattern));
      }
    }
    return found;
  };

  // From the module the translation function comes from, through its imports: breadth first, each file once.
  const candidatesFrom = async (start: TranslationUnit): Promise<Candidate[]> => {
    const found: Candidate[] = [];
    const seen = new Set<string>([start.file]);
    let level: TranslationUnit[] = [start];
    for (let depth = 0; depth <= TRANSLATION_TEXT_LIMITS.importDepthMax && level.length > 0; depth++) {
      const next: TranslationUnit[] = [];
      for (const unit of level) {
        found.push(...(await candidatesIn(unit)));
        for (const entry of importsOf(unit)) {
          const read = DATA_FILE.test(entry.spec) ? undefined : await readModule(unit.file, entry.spec);
          const imported = read === undefined || seen.has(read.file) ? undefined : unitOf(read);
          if (read !== undefined && imported !== undefined) {
            seen.add(read.file);
            next.push(imported);
          }
        }
      }
      level = next;
    }
    return found;
  };

  const settingsCandidates = async (dictionary: string): Promise<readonly Candidate[]> => {
    if (dictionary.includes(LOCALE_PLACEHOLDER)) {
      return [filesCandidate(dictionary)];
    }
    const text = await readFile(dictionary);
    const unit = text === undefined ? undefined : unitOf({ file: dictionary, text });
    return unit === undefined ? [] : candidatesIn(unit);
  };

  const candidatesFor = async (callee: string): Promise<readonly Candidate[]> => {
    const named = environment.settings?.functions;
    if (named !== undefined && !named.includes(callee)) {
      return [];
    }
    const binding = page === undefined ? undefined : calleeBinding(page, callee);
    if (named === undefined && binding === undefined) {
      return [];
    }
    const dictionary = environment.settings?.dictionary;
    if (dictionary !== undefined) {
      return settingsCandidates(dictionary);
    } else if (binding === undefined || binding.kind === 'elsewhere') {
      return [];
    } else if (binding.kind === 'here') {
      return page === undefined ? [] : candidatesFrom(page);
    }
    const read = await readModule(environment.page.file, binding.spec);
    const unit = read === undefined ? undefined : unitOf(read);
    return unit === undefined ? [] : candidatesFrom(unit);
  };

  const textIn = async (candidate: Candidate, call: { readonly callee: string; readonly key: string }): Promise<TranslationText | undefined> => {
    const sides = { primary, current };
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

  const callFor = (expression: string): { readonly callee: string; readonly key: string } | undefined => {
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
    resolve: async (expression) => {
      const call = callFor(expression);
      if (call === undefined) {
        return undefined;
      }
      const known = candidates.get(call.callee) ?? candidatesFor(call.callee);
      candidates.set(call.callee, known);
      for (const candidate of await known) {
        const text = await textIn(candidate, call);
        if (text !== undefined) {
          return text;
        }
      }
      return undefined;
    },
  };
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const YAML_FILE = /\.ya?ml$/i;
const DATA_FILE = /\.(?:json|ya?ml)$/i;
const LOCALE_PLACEHOLDER = '{locale}';

// What holds a language's entries: an object literal of a script or JSON file, or a YAML file.
type Root = { readonly kind: 'object'; readonly object: TranslationObject } | { readonly kind: 'yaml'; readonly file: string; readonly text: string };

// What may be a dictionary: an object whose shape decides which kind, or one root per language.
type Candidate =
  | { readonly kind: 'container'; readonly object: TranslationObject }
  | { readonly kind: 'languages'; readonly rootOf: (locale: TranslationLocale) => Promise<Root | undefined> };

interface Sides {
  readonly primary: TranslationLocale;
  readonly current: TranslationLocale;
}

type Binding = { readonly kind: 'module'; readonly spec: string } | { readonly kind: 'here' } | { readonly kind: 'elsewhere' };

// How the frontmatter binds the name a call uses: imported from a module, the result of a call of an imported
// function (`const t = useTranslations(lang)`, `const { t } = useI18n()`), a function the file writes itself (`here`),
// or the result of a call no module of the project can be named for (`elsewhere`). Undefined: not bound to any of these.
function calleeBinding(page: TranslationUnit, callee: string): Binding | undefined {
  const imports = importsOf(page);
  const imported = imports.find((entry) => entry.local === callee);
  if (imported !== undefined) {
    return { kind: 'module', spec: imported.spec };
  }
  for (const statement of partsOf(page.root)) {
    const declaration =
      statement.name === 'ExportDeclaration' ? (statement.getChild('VariableDeclaration') ?? statement.getChild('FunctionDeclaration')) : statement;
    if (declaration?.name === 'FunctionDeclaration') {
      const name = partsOf(declaration).find((part) => part.name === 'VariableDefinition');
      if (name !== undefined && sourceOf(page, name) === callee) {
        return { kind: 'here' };
      }
    }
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
    if (node.name === 'ArrowFunction' || node.name === 'FunctionExpression') {
      return { kind: 'here' };
    } else if (node.name !== 'CallExpression') {
      return undefined;
    }
    const factory = partsOf(node)[0];
    const from = factory?.name === 'VariableName' ? imports.find((entry) => entry.local === sourceOf(page, factory)) : undefined;
    return from === undefined ? { kind: 'elsewhere' } : { kind: 'module', spec: from.spec };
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

// A path a module names with one hole for the language (`import.meta.glob('./locales/*.json')`, a dynamic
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

// A dictionary with one root per language: the key is read in the primary language, then in the one shown.
async function languageFirstText(
  call: { readonly callee: string; readonly key: string },
  sides: Sides,
  rootOf: (locale: TranslationLocale) => Promise<Root | undefined>,
): Promise<TranslationText | undefined> {
  const { primary, current } = sides;
  const primaryRoot = await rootOf(primary);
  const source = primaryRoot === undefined ? undefined : leafOf(primaryRoot, call.key);
  const base = { callee: call.callee, key: call.key, locale: current.code, primary: primary.code };
  if (current.code === primary.code) {
    return source === undefined
      ? undefined
      : { ...base, value: source.site.value, state: 'primary', file: source.site.file, write: { kind: 'replace', site: source.site }, reset: undefined };
  }
  const ownRoot = await rootOf(current);
  if (source === undefined) {
    // A key only this language writes: its own words, with nothing to inherit and so nothing to reset to.
    const own = ownRoot === undefined ? undefined : leafOf(ownRoot, call.key);
    return own === undefined
      ? undefined
      : { ...base, value: own.site.value, state: 'own', file: own.site.file, write: { kind: 'replace', site: own.site }, reset: undefined };
  }
  const inherited = { ...base, value: source.site.value, state: 'inherited' as const, reset: undefined };
  if (ownRoot === undefined) {
    return { ...inherited, file: source.site.file, write: undefined };
  } else if (ownRoot.kind === 'yaml') {
    const site = yamlSite(ownRoot, source.segments) ?? leafOf(ownRoot, call.key)?.site;
    // An entry is not added to a YAML file: its layout is the person's own, and only a scalar that exists is rewritten.
    return site === undefined ? { ...inherited, file: ownRoot.file, write: undefined } : ownText(base, source.site, site, undefined);
  }
  const walk = walkSegments(ownRoot.object, source.segments);
  switch (walk.kind) {
    case 'unknown':
      return undefined;
    case 'absent': {
      const insertion = insertionInto(walk.parent, walk.rest);
      return { ...inherited, file: ownRoot.object.unit.file, write: insertion === undefined ? undefined : { kind: 'insert', insertion } };
    }
    case 'found': {
      const site = stringSite(walk.parent.unit, walk.property.value);
      return site === undefined ? undefined : ownText(base, source.site, site, removalOf(walk.parent, walk.property));
    }
    default: {
      const exhaustive: never = walk;
      return exhaustive;
    }
  }
}

// This language's own entry: its words when it has some, the primary's while its string is empty.
function ownText(
  base: Pick<TranslationText, 'callee' | 'key' | 'locale' | 'primary'>,
  source: BoundTextSite | undefined,
  own: BoundTextSite,
  removal: TranslationRemoval | undefined,
): TranslationText {
  const empty = own.value === '';
  const write: TranslationWrite = { kind: 'replace', site: own };
  if (source === undefined) {
    return { ...base, value: own.value, state: 'own', file: own.file, write, reset: undefined };
  } else if (empty) {
    return { ...base, value: source.value, state: 'inherited', file: own.file, write, reset: undefined };
  } else {
    return { ...base, value: own.value, state: 'own', file: own.file, write, reset: removal };
  }
}

// A dictionary keyed by the key: its entry is an object with one string per language, and nothing else.
function keyFirstText(
  call: { readonly callee: string; readonly key: string },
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
    return source === undefined
      ? undefined
      : { ...base, value: source.value, state: 'primary', file: source.file, write: { kind: 'replace', site: source }, reset: undefined };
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
    state: 'inherited',
    file: entry.unit.file,
    write: insertion === undefined ? undefined : { kind: 'insert', insertion },
    reset: undefined,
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
  if (fileText.slice(removal.start, removal.end) !== removal.raw) {
    return undefined;
  }
  const next = fileText.slice(0, removal.start) + fileText.slice(removal.end);
  return readsAsCleanly(removal.file, fileText, next) ? next : undefined;
}

// An edit must not add a place the parser cannot read, and a JSON file must still be JSON.
function readsAsCleanly(file: string, before: string, after: string): boolean {
  if (/\.json$/i.test(file)) {
    try {
      JSON.parse(after);
    } catch {
      return false;
    }
  }
  const errorsBefore = errorCount({ file, text: before });
  const errorsAfter = errorCount({ file, text: after });
  return errorsBefore === undefined || errorsAfter === undefined ? errorsBefore === errorsAfter : errorsAfter <= errorsBefore;
}
