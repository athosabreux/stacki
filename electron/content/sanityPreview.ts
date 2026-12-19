// How a Sanity document shows in a list, as the Studio shows it: a title, a
// subtitle and an image, chosen by its schema's `preview.select` (sanitySchema.ts).
//
// A selected path may cross a reference, as `campus.name` does, so each step is
// read both through the reference and as a plain field. A `prepare` function
// that builds a subtitle is the Studio's code; its other selected values are
// shown as they are instead — a date as a date, a list as a count, text as text.
// A type with no preview is titled by its usual name fields.
//
// A title or subtitle value may be translated (cmsLocalized.ts). Each is read as
// the site's primary language where it is a translated field, and as itself
// where it is not, so no schema is needed to tell which: of the translation
// plugin's list the primary language's entry, else its first; of a group keyed
// by language the first of the site's languages it holds. A path the Studio
// writes into such a list, `title.0.value`, means the same field and reads the
// same way. Nothing but checked field names, whole numbers and language codes
// is ever placed in a query.

import { assert } from '../../shared/core/assert';
import { isLanguageId } from '../../shared/properties/cmsRemoteSchema';
import { NAME_KEYS } from '../../shared/properties/entryTitle';
import type { SanityPreview } from './sanitySchema';

const KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
// Field names joined by dots; a step after the first may be a place in a list (`photos.0`, `title.0.value`).
const PATH = /^[A-Za-z_][A-Za-z0-9_]*(?:\.(?:[A-Za-z_][A-Za-z0-9_]*|\d+))*$/;
const INDEX = /^\d+$/;
// What the translation plugin's entries are typed as begins with this (`internationalizedArrayStringValue`).
const TRANSLATED_ENTRY = 'string::startsWith(_type, "internationalizedArray")';
const SUBTITLE_CHARS_MAX = 200;

/** The query projection that reads a list row's preview values, a translated one in the first of `languages`. */
export function previewProjection(preview: SanityPreview | undefined, languages: readonly string[] = []): string {
  const title = preview?.title ? `${read(preview.title, { languages, text: 'only' })}, ` : '';
  assert(
    (preview?.parts ?? []).every((part) => KEY.test(part.key)),
    'Preview keys are names',
  );
  const parts = [
    `"title": coalesce(${title}${fallbackTitle(languages)}, _id)`,
    preview?.media ? `"media": ${read(preview.media, { suffix: '.asset->url' })}` : '',
    // Each subtitle value in its place and under its selected name, so a list
    // is counted as what it holds ("4 links").
    ...(preview?.parts ?? []).map((part, index) => `"part${index}_${part.key}": ${read(part.path, { languages })}`),
  ].filter((part) => part !== '');
  return `"preview": {${parts.join(', ')}}`;
}

/**
 * The query projection that reads each document's picture by its own type's
 * preview `media`, for a list that mixes types (a reference's choices). A type
 * whose preview shows no picture reads none.
 */
export function mediaProjection(types: readonly string[], mediaOf: (type: string) => string | undefined): string {
  const cases = types.flatMap((type) => {
    const media = mediaOf(type);
    // The type is quoted as JSON, so no type name is read as GROQ.
    return media === undefined ? [] : [`_type == ${JSON.stringify(type)} => ${read(media, { suffix: '.asset->url' })}`];
  });
  assert(cases.length <= types.length, 'One picture path per type at most');
  return cases.length === 0 ? '' : `, "media": select(${cases.join(', ')})`;
}

/** A row's title, subtitle and image from what the projection read. */
export function previewOf(row: unknown): {
  readonly title: string | undefined;
  readonly subtitle: string | undefined;
  readonly imageURL: string | undefined;
} {
  const preview: unknown = isObject(row) ? Reflect.get(row, 'preview') : undefined;
  const value = (key: string): unknown => (isObject(preview) ? Reflect.get(preview, key) : undefined);
  const title = value('title');
  const media = value('media');
  const parts = Object.keys(isObject(preview) ? preview : {})
    .map((key) => ({ key, match: /^part(\d+)_(\w+)$/.exec(key) }))
    .filter((entry) => entry.match !== null)
    .sort((left, right) => Number(left.match?.[1]) - Number(right.match?.[1]))
    .map((entry) => shown(value(entry.key), entry.match?.[2] ?? 'items'));
  const subtitle = parts
    .filter((part): part is string => part !== undefined && part !== '')
    .join(' · ')
    .slice(0, SUBTITLE_CHARS_MAX);
  return {
    title: typeof title === 'string' ? title : undefined,
    subtitle: subtitle || undefined,
    imageURL: typeof media === 'string' && media.startsWith('https://') ? media : undefined,
  };
}

/**
 * The query value that titles each document by its own type's preview `title`,
 * for a list that mixes types (a reference's choices), as the Studio titles it.
 * A type whose preview names no plain title path adds no case; the caller falls
 * back to the usual name fields. A translated title reads in the first of `languages`.
 */
export function titleSelection(types: readonly string[], languages: readonly string[], titleOf: (type: string) => string | undefined): string {
  const cases = types.flatMap((type) => {
    const title = titleOf(type);
    // The type is quoted as JSON, so no type name is read as GROQ.
    return title === undefined || !PATH.test(title) ? [] : [`_type == ${JSON.stringify(type)} => ${read(title, { languages, text: 'only' })}`];
  });
  assert(cases.length <= types.length, 'One title path per type at most');
  return cases.length === 0 ? '' : `select(${cases.join(', ')}), `;
}

/**
 * The name fields a document is titled by when its preview names none (entryTitle.ts), then its slug: each as
 * its translation in the first of `languages` where it is translated, and as itself where it is not.
 */
export function fallbackTitle(languages: readonly string[]): string {
  return [...NAME_KEYS.flatMap((key) => [...translatedReads(key, languages), key].map(asText)), 'slug.current'].join(', ');
}

// A value as a title only where it is text (or a number): an empty translated list, a translation that is rich
// text, or a group in languages the site does not list is no title, and must not stop the next name field (and
// at last the id) from being read.
function asText(value: string): string {
  return `string(${value})`;
}

/**
 * The ways a query reads `value` as a translated field, best first; each is null for a value that is not one.
 * `value` is a query expression the caller built from checked names; every language is a checked code, quoted.
 * An entry is told by what it holds, a `value` under a language, so one written without the plugin's `_type`
 * (by a script) reads as well as one the Studio wrote.
 */
export function translatedReads(value: string, languages: readonly string[]): string[] {
  assert(languages.every(isLanguageId), 'A language placed in a query is a language code');
  const primary = languages[0];
  const quoted = primary === undefined ? undefined : JSON.stringify(primary);
  return [
    // The plugin's list: the primary language's entry, named in `language` or, up to its version 4, in `_key`.
    ...(quoted === undefined ? [] : [`${value}[defined(value) && (language == ${quoted} || _key == ${quoted})][0].value`]),
    // Else its first entry: one that names a language, or is of the plugin's type (a version 4 entry names none).
    `${value}[defined(value) && (defined(language) || ${TRANSLATED_ENTRY})][0].value`,
    // A group keyed by language: the first of the site's languages it holds.
    ...languages.map((language) => `${value}[${JSON.stringify(language)}]`),
  ];
}

interface Reading {
  /** What is read off the value the path leads to (a picture's address). */
  readonly suffix?: string;
  /** Set for a title: a value that is not text is passed over, so the usual name fields are still read. */
  readonly text?: 'only';
  /** Set where the value is text that may be translated: the site's languages, the primary one first. */
  readonly languages?: readonly string[];
}

// A path read through references where a step is one, and as a field where not.
function read(path: string, reading: Reading = {}): string {
  assert(PATH.test(path), 'A preview path is plain field names');
  const suffix = reading.suffix ?? '';
  const written = path.split('.');
  // `title.0.value` is the Studio's way into a translated list: the field is `title`, read as a translation
  // first and then as the path says.
  const entry = reading.languages !== undefined && written.length >= 3 && written.at(-1) === 'value' && INDEX.test(written.at(-2) ?? '');
  const steps = entry ? written.slice(0, -2) : written;
  let ways = [steps[0] ?? ''];
  for (const step of steps.slice(1)) {
    // A place in a list is never a reference to follow.
    ways = INDEX.test(step) ? ways.map((way) => `${way}[${step}]`) : ways.flatMap((way) => [`${way}->${step}`, `${way}.${step}`]);
  }
  const reads = ways.flatMap((way) => [
    // A title's translation is passed over too when it is not text (translated rich text), so a name is still found.
    ...(reading.languages === undefined ? [] : translatedReads(way, reading.languages).map((translated) => plainRead(translated, reading))),
    plainRead(entry ? `${way}[${written.at(-2) ?? '0'}].value` : `${way}${suffix}`, reading),
  ]);
  assert(reads.length >= ways.length, 'Every way into the path is read');
  return `coalesce(${reads.join(', ')})`;
}

function plainRead(value: string, reading: Reading): string {
  return reading.text === 'only' ? asText(value) : value;
}

// A selected value as text: a date read as a date, a list as how many it holds,
// named for what it was selected as ("4 links", "1 link").
function shown(value: unknown, name: string): string | undefined {
  if (typeof value === 'number') {
    return String(value);
  }
  if (Array.isArray(value)) {
    const plural = name.endsWith('s') ? name : `${name}s`;
    const word = value.length === 1 ? plural.replace(/s$/, '') : plural;
    return `${value.length} ${word}`;
  }
  if (typeof value !== 'string') {
    return undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  return value;
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
