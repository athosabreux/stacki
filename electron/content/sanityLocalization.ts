// What a Sanity project's own code says about translated fields, read without
// running it (sanitySchema.ts reads the schema the same way).
//
// sanity-plugin-internationalized-array is configured in `sanity.config.*`:
//
//   internationalizedArray({
//     languages: [{ id: "de", title: "Deutsch" }, { id: "en", title: "English" }],
//     fieldTypes: ["string", "text", { name: "body", type: "array", of: [{ type: "block" }] }],
//   })
//
// For each field type it makes an array type at run time, named
// `internationalizedArray<Pascal>` (`internationalizedArrayString`), whose
// entries are `internationalizedArray<Pascal>Value`. Neither is in the project's
// source, so a field of such a type is recognised by its name, and what one
// language's value is comes from `fieldTypes` (or, failing that, from the name:
// `internationalizedArrayBlockContent` holds the project's `blockContent`).
//
// The languages are the site's, in its order, the first being the primary one.
// A list written in place is read; so is one a constant names (`languages:
// LANGUAGES`). Languages that only running the code would give (a function that
// fetches them) are not known here: a field then shows the languages its value
// holds. `supportedLanguages` of @sanity/document-internationalization is read
// the same way, for sites that translate fields as `{ de, en }` groups.
//
// Up to version 4 the plugin named an entry's language in its `_key`; since
// version 5 in `language`. The version the project asks for in its
// `package.json` says which a new entry takes when the list has none to copy.

import fs from 'node:fs';
import path from 'node:path';
import { assert } from '../../shared/core/assert';
import { isLanguageId, type RemoteLanguage } from '../../shared/properties/cmsRemoteSchema';
import { projectSourceFiles } from './sanityStructure';
import { closing, entries, entryObject, ownBracketed, ownKey, ownSource, ownString } from './sanitySource';

/** One of the plugin's `fieldTypes`: a type by its name, or a field definition written in place (its own object's body). */
export type SanityLocalizedMember = { readonly kind: 'name'; readonly name: string } | { readonly kind: 'definition'; readonly own: string };

export interface SanityLocalization {
  /** The site's languages in its own order; empty when its code does not list them. */
  readonly languages: readonly RemoteLanguage[];
  /** The plugin's field types by the Pascal-case name its array type carries (`String`, `BlockContent`). */
  readonly fieldTypes: ReadonlyMap<string, SanityLocalizedMember>;
  /** Where a new list entry names its language when the list holds none to copy. */
  readonly languageIn: 'field' | 'key';
}

/** A project that says nothing about translation. */
export const NO_LOCALIZATION: SanityLocalization = { languages: [], fieldTypes: new Map(), languageIn: 'field' };

const ARRAY_PLUGIN_CALL = 'internationalizedArray(';
const DOCUMENT_PLUGIN_CALL = 'documentInternationalization(';
const ARRAY_PLUGIN_PACKAGE = 'sanity-plugin-internationalized-array';
// The first major version of the plugin that names an entry's language in `language`.
const LANGUAGE_FIELD_MAJOR = 5;

/**
 * What the project's code says about translated fields.
 *
 * One file says all of it: the file that configures the array plugin gives the languages, the field types and
 * (through the `package.json` nearest to it) where an entry names its language, so the three never come from
 * different Studios of one repository. Where several files call the plugin, the one named `sanity.config.*`
 * wins, then the one nearest the project's root. The document plugin's `supportedLanguages` stand in only where
 * the array plugin gives no languages at all.
 *
 * The read walks the project's source, and lists and reference pickers ask for it on every load, so an answer
 * is kept for as long as the files it was read from are unchanged (their time and size, as contentConfig.ts
 * stamps its inputs) and no `sanity.config.*` has appeared, moved or gone where a Studio's config lives. A
 * project where nothing was found has no file to watch, and is read afresh each time, as the schema itself is.
 */
export function sanityLocalization(projectRoot: string): SanityLocalization {
  const root = path.resolve(projectRoot);
  const kept = KEPT.get(root);
  if (kept !== undefined && stampOf(root, kept.inputs) === kept.stamp) {
    return kept.localization;
  }
  const inputs: string[] = [];
  const localization = readLocalization(root, inputs);
  KEPT.delete(root);
  if (inputs.length > 0) {
    KEPT.set(root, { localization, inputs, stamp: stampOf(root, inputs) });
    // The oldest answer goes first: a map keeps its keys in the order they were set.
    for (const oldest of KEPT.keys()) {
      if (KEPT.size <= KEPT_PROJECTS_MAX) {
        break;
      }
      KEPT.delete(oldest);
    }
  }
  assert(KEPT.size <= KEPT_PROJECTS_MAX, 'Kept answers are bounded');
  return localization;
}

interface Kept {
  readonly localization: SanityLocalization;
  /** The files the answer was read from, absolute. */
  readonly inputs: readonly string[];
  readonly stamp: string;
}

// Answers kept, one a project; far more than are ever open at once.
const KEPT_PROJECTS_MAX = 32;
const KEPT = new Map<string, Kept>();

// Each file's time and size, so any edit or removal changes the stamp; and with them every `sanity.config.*`
// where a Studio's config lives (the project's root, or one folder down), so a config that appears, moves or
// goes changes it too, even though the kept answer was never read from it.
function stampOf(root: string, files: readonly string[]): string {
  return [...new Set([...files, ...configCandidates(root)])]
    .map((file) => {
      try {
        const stat = fs.statSync(file);
        return `${file}:${stat.mtimeMs}:${stat.size}`;
      } catch {
        return `${file}:gone`;
      }
    })
    .join('|');
}

const CONFIG_FILE = /^sanity\.config\.[cm]?[jt]sx?$/;
const UNREAD_FOLDERS: ReadonlySet<string> = new Set(['node_modules', 'dist']);

// Every `sanity.config.*` at the root and one folder down, in a fixed order: two listings deep, never a walk.
function configCandidates(root: string): string[] {
  const found: string[] = [];
  for (const entry of listed(root)) {
    if (entry.isFile() && CONFIG_FILE.test(entry.name)) {
      found.push(path.join(root, entry.name));
    } else if (entry.isDirectory() && !entry.name.startsWith('.') && !UNREAD_FOLDERS.has(entry.name)) {
      for (const inner of listed(path.join(root, entry.name))) {
        if (inner.isFile() && CONFIG_FILE.test(inner.name)) {
          found.push(path.join(root, entry.name, inner.name));
        }
      }
    }
  }
  return found.sort();
}

function listed(directory: string): fs.Dirent[] {
  try {
    return fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
}

// Reads the one file that configures translation; every file the answer depends on is added to `inputs`.
function readLocalization(root: string, inputs: string[]): SanityLocalization {
  const array = configuring(root, ARRAY_PLUGIN_CALL);
  const document = configuring(root, DOCUMENT_PLUGIN_CALL);
  if (array === undefined && document === undefined) {
    return NO_LOCALIZATION;
  }
  const own = array === undefined ? [] : languagesOf(array.options, 'languages', { text: array.text, projectRoot: root, inputs });
  // The document plugin's list stands in only where the array plugin gives none (none configured, or a function).
  const other =
    own.length > 0 || document === undefined ? [] : languagesOf(document.options, 'supportedLanguages', { text: document.text, projectRoot: root, inputs });
  for (const read of [array, document]) {
    if (read !== undefined) {
      inputs.push(read.file);
    }
  }
  return {
    languages: checked(own.length > 0 ? own : other),
    fieldTypes: array === undefined ? NO_LOCALIZATION.fieldTypes : fieldTypesOf(array.options),
    languageIn: array === undefined ? NO_LOCALIZATION.languageIn : pluginLanguageIn(path.dirname(array.file), root, inputs),
  };
}

function checked(languages: readonly RemoteLanguage[]): readonly RemoteLanguage[] {
  assert(
    languages.every((language) => isLanguageId(language.id)),
    'Every language read is named by a language code',
  );
  return languages;
}

interface Configuring {
  readonly file: string;
  readonly text: string;
  /** The body of the options object the plugin is called with. */
  readonly options: string;
}

// The one file that calls this plugin with options: `sanity.config.*` before any other, then the nearest to the root.
function configuring(root: string, call: string): Configuring | undefined {
  const found: Configuring[] = [];
  for (const file of projectSourceFiles(root, (text) => text.includes(call))) {
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const options = callOptions(text, call);
    if (options !== undefined) {
      found.push({ file, text, options });
    }
  }
  const rank = (entry: Configuring): readonly [number, number, string] => [
    CONFIG_FILE.test(path.basename(entry.file)) ? 0 : 1,
    entry.file.split(path.sep).length,
    entry.file,
  ];
  return [...found].sort((left, right) => {
    const [leftConfig, leftDepth, leftFile] = rank(left);
    const [rightConfig, rightDepth, rightFile] = rank(right);
    if (leftConfig !== rightConfig) {
      return leftConfig - rightConfig;
    }
    return leftDepth !== rightDepth ? leftDepth - rightDepth : leftFile.localeCompare(rightFile);
  })[0];
}

/** `internationalizedArrayBlockContent` names the plugin's array type for `BlockContent`; any other name is not one of them. */
export function localizedArrayMember(typeName: string, localization: SanityLocalization): { readonly pascal: string; readonly valueType: string } | undefined {
  const pascal = /^internationalizedArray([A-Z][A-Za-z0-9]*)$/.exec(typeName)?.[1];
  if (pascal === undefined) {
    return undefined;
  }
  // `…Value` is an entry's type, not the list's, unless the site really has a field type named that way.
  if (pascal.endsWith('Value') && !localization.fieldTypes.has(pascal)) {
    return undefined;
  }
  return { pascal, valueType: `${typeName}Value` };
}

// A name's words as lodash's `camelCase` finds them in plain letters and digits: a run of capitals (an acronym),
// a capital with its lower-case letters, lower-case letters alone, or digits.
const WORD = /[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[0-9]+/g;

/**
 * The plugin's name for a field type inside its array type's name. The plugin makes it with lodash,
 * `upperFirst(camelCase(name))`, so this says the same: `block-content` and `blockContent` are `BlockContent`,
 * and an acronym keeps only its first capital (`URL` is `Url`, `seoURL` is `SeoUrl`, `HTMLBlock` is `HtmlBlock`).
 */
export function pascalCase(name: string): string {
  return (name.match(WORD) ?? []).map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join('');
}

/** The type name a Pascal-case member most likely stands for when `fieldTypes` could not be read: `BlockContent` is `blockContent`. */
export function memberTypeName(pascal: string): string {
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

// The body of the options object a plugin is called with: `plugin({ … })`.
function callOptions(text: string, call: string): string | undefined {
  const at = text.indexOf(call);
  if (at === -1) {
    return undefined;
  }
  const open = at + call.length - 1;
  const close = closing(text, open);
  if (close === undefined) {
    return undefined;
  }
  const options = entryObject(text.slice(open + 1, close));
  return options === '' ? undefined : options;
}

// The languages an options object lists under `key`: written in place, or in the constant it names.
function languagesOf(
  options: string,
  key: string,
  source: { readonly text: string; readonly projectRoot: string; readonly inputs: string[] },
): RemoteLanguage[] {
  const written = ownBracketed(options, key, '[');
  if (written !== undefined) {
    return languageEntries(written);
  }
  const named = constantName(options, key);
  if (named === undefined) {
    return [];
  }
  // The file that configures the plugin first, then wherever else the project declares the constant.
  const own = constantList(source.text, named);
  if (own !== undefined) {
    return languageEntries(own);
  }
  for (const file of projectSourceFiles(source.projectRoot, (text) => text.includes(named))) {
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const list = constantList(text, named);
    if (list !== undefined) {
      source.inputs.push(file);
      return languageEntries(list);
    }
  }
  return [];
}

// `{ id: "de", title: "Deutsch" }` entries, each once, in order; anything else in the list is not a language.
function languageEntries(list: string): RemoteLanguage[] {
  const out: RemoteLanguage[] = [];
  for (const entry of entries(list)) {
    const own = entryObject(entry);
    const id = ownString(own, 'id');
    if (id !== undefined && isLanguageId(id) && !out.some((language) => language.id === id)) {
      out.push({ id, title: ownString(own, 'title') ?? '' });
    }
  }
  return out;
}

const IDENTIFIER = /^\s*([A-Za-z_$][\w$]*)\s*$/;

// The constant an option is given as: `languages: LANGUAGES`, or the shorthand `languages` alone.
function constantName(options: string, key: string): string | undefined {
  if (ownKey(options, key) !== undefined) {
    return IDENTIFIER.exec(ownSource(options, key) ?? '')?.[1];
  }
  return entries(options).some((entry) => entry.trim() === key) ? key : undefined;
}

// The body of `const NAME = [ … ]` in this text.
function constantList(text: string, name: string): string | undefined {
  const declared = new RegExp(`\\bconst\\s+${name.replace(/\$/g, '\\$')}\\s*(?::[^=]*)?=\\s*\\[`).exec(text);
  if (declared === null) {
    return undefined;
  }
  const open = declared.index + declared[0].length - 1;
  const close = closing(text, open);
  return close === undefined ? undefined : text.slice(open + 1, close);
}

// `fieldTypes: ["string", { name: "body", type: "array", … }]`, each under the name its array type carries.
function fieldTypesOf(options: string): Map<string, SanityLocalizedMember> {
  const members = new Map<string, SanityLocalizedMember>();
  const list = ownBracketed(options, 'fieldTypes', '[');
  for (const entry of list === undefined ? [] : entries(list)) {
    const literal = /^\s*["'`]([^"'`]+)["'`]\s*$/.exec(entry)?.[1];
    const own = literal === undefined ? entryObject(entry) : '';
    const name = literal ?? ownString(own, 'name');
    if (name === undefined) {
      continue;
    }
    const pascal = pascalCase(name);
    if (pascal !== '' && !members.has(pascal)) {
      members.set(pascal, literal === undefined ? { kind: 'definition', own } : { kind: 'name', name: literal });
    }
  }
  return members;
}

// The plugin version the nearest `package.json` asks for, from the config's folder up to the project's.
function pluginLanguageIn(from: string, projectRoot: string, inputs: string[]): 'field' | 'key' {
  const root = path.resolve(projectRoot);
  let directory = path.resolve(from);
  // Each step is one folder nearer the root, so the path's own depth bounds the walk.
  for (let depth = directory.split(path.sep).length; depth > 0; depth--) {
    const manifest = path.join(directory, 'package.json');
    // Watched whether or not it says anything: a version added to it later changes the answer.
    inputs.push(manifest);
    const major = pluginMajor(manifest);
    if (major !== undefined) {
      return major < LANGUAGE_FIELD_MAJOR ? 'key' : 'field';
    }
    const parent = path.dirname(directory);
    if (directory === root || parent === directory) {
      break;
    }
    directory = parent;
  }
  return 'field';
}

function pluginMajor(file: string): number | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
  for (const group of ['dependencies', 'devDependencies']) {
    const listed: unknown = isObject(parsed) ? Reflect.get(parsed, group) : undefined;
    const range: unknown = isObject(listed) ? Reflect.get(listed, ARRAY_PLUGIN_PACKAGE) : undefined;
    const major = typeof range === 'string' ? /(\d+)/.exec(range)?.[1] : undefined;
    if (major !== undefined) {
      return Number(major);
    }
  }
  return undefined;
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
