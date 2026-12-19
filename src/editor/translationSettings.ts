// `.stacki/i18n.json`: what a project says about its translations when the editor's own reading of them is not enough.
// Every field is optional and each one replaces a guess: `functions` names the calls that read a translation
// (`t`, `txt`), `dictionary` names the file that holds them, with `{locale}` where one file per language is kept
// (`src/i18n/{locale}.json`), and `fallback` says whether the site shows the primary language's words where another
// language has none (which is what makes removing a language's entry safe). A file that does not parse is refused
// whole, with the field that is wrong.

import { err, ok, type Result } from '../../shared/core/result';

/** Where a project keeps the file, relative to its root. */
export const TRANSLATION_SETTINGS_FILE = '.stacki/i18n.json';

export interface TranslationSettings {
  /** The functions whose one string argument is a translation key; undefined leaves them to be recognised by how they are bound. */
  readonly functions: readonly string[] | undefined;
  /** The dictionary file, project relative; `{locale}` stands for a language where each has its own file. */
  readonly dictionary: string | undefined;
  /** Whether the site's translation function falls back to the primary language; undefined leaves it to be read from the function. */
  readonly fallback: boolean | undefined;
}

const FUNCTION_NAME = /^[A-Za-z_$][\w$]*$/;
const LOCALE_PLACEHOLDER = '{locale}';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The settings a parsed `.stacki/i18n.json` holds, or which field is not what it must be. */
export function parseTranslationSettings(input: unknown): Result<TranslationSettings, string> {
  if (!isRecord(input)) {
    return err('i18n.json: expected an object');
  }
  const functions = parseFunctions(input['functions']);
  if (!functions.ok) {
    return functions;
  }
  const dictionary = parseDictionary(input['dictionary']);
  if (!dictionary.ok) {
    return dictionary;
  }
  const fallback = input['fallback'];
  if (fallback !== undefined && typeof fallback !== 'boolean') {
    return err('i18n.json fallback: expected true or false');
  }
  return ok({ functions: functions.value, dictionary: dictionary.value, fallback });
}

/** The settings in the file's text; a missing file (undefined) is no settings, which is not a failure. */
export function readTranslationSettings(text: string | undefined): Result<TranslationSettings | undefined, string> {
  if (text === undefined) {
    return ok(undefined);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error: unknown) {
    return err(`i18n.json: ${String(error)}`);
  }
  return parseTranslationSettings(parsed);
}

function parseFunctions(input: unknown): Result<readonly string[] | undefined, string> {
  if (input === undefined) {
    return ok(undefined);
  }
  if (!Array.isArray(input)) {
    return err('i18n.json functions: expected a list of names');
  }
  const entries: readonly unknown[] = input;
  const names: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string' || !FUNCTION_NAME.test(entry)) {
      return err('i18n.json functions: each entry is the name of a function, such as "t"');
    }
    names.push(entry);
  }
  return ok(names);
}

function parseDictionary(input: unknown): Result<string | undefined, string> {
  if (input === undefined) {
    return ok(undefined);
  }
  if (typeof input !== 'string' || input.length === 0) {
    return err('i18n.json dictionary: expected the path of a file in the project');
  }
  const segments = input.split('/');
  if (input.startsWith('/') || input.includes('\\') || /^[A-Za-z]:/.test(input) || segments.some((segment) => segment === '..' || segment === '')) {
    return err('i18n.json dictionary: the path is relative to the project and stays inside it');
  }
  if (input.split(LOCALE_PLACEHOLDER).length > 2) {
    return err('i18n.json dictionary: {locale} is written once');
  }
  if (!/\.(?:json|ya?ml|[cm]?[jt]s)$/i.test(input)) {
    return err('i18n.json dictionary: expected a .json, .yaml, .ts or .js file');
  }
  // One YAML file for every language is not read: only YAML files kept one per language are.
  if (/\.ya?ml$/i.test(input) && !input.includes(LOCALE_PLACEHOLDER)) {
    return err('i18n.json dictionary: a YAML dictionary is one file per language, so its path needs {locale}');
  }
  return ok(input);
}
