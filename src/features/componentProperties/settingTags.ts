// A property's description, split into what the Properties panel shows as
// separate fields: the tooltip (the words a designer reads on hover) and the
// settings Stacki keeps as JSDoc tags on the same comment (propDocumentation.ts
// reads them: `@min`, `@max`, `@decimals`, and the kind tag `@format`).
// `@onLabel` and `@offLabel`, a switch's side names Stacki once wrote, are
// legacy: Astro has no such thing for a boolean, so nothing reads them. They
// stay out of the tooltip and are kept as written, and the tooltip field offers
// to remove them (legacyTagsOf, withoutLegacyTags). The new-prop form writes the same tags, so a prop made
// from the bind dot and one edited here read and write alike.
//
// Every function here takes the description as main read it and returns a
// new one; a field left alone leaves its text alone, so a save with nothing
// changed still compares equal to what was read (propertyMemberEdits.ts).
// Tags this module does not own (`@default`, `@deprecated`, …) are the
// author's words and stay in the tooltip, where the designer can see them.
//
// How the prop is presented on an instance is kept in tags too (propTags.ts):
// `@label` and `@group`, each with a name per language (`@label:de Titel`), and
// `@hidden`. They are settings, so they stay out of the tooltip and are kept as
// written whatever else is edited; the Label and Section fields edit the name of
// the language the interface is in (presentationName, withPresentationName).

import { assert } from '../../../shared/core/assert';
import { ENGLISH_TRANSLATE } from '../../../shared/properties/i18n/englishTranslator';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { PROPERTY_LIMITS } from '../../../shared/properties/propertyEditing';
import { NUMBER_DECIMALS_MAX, readPropDocumentation, type NumberSettings } from '../../editor/propDocumentation';

/** The tags the panel edits as fields of their own. */
export const SETTING_TAG_NAMES = ['min', 'max', 'decimals', 'format'] as const;
export type SettingTagName = (typeof SETTING_TAG_NAMES)[number];
/** Tags Stacki once wrote and no longer reads: kept out of the tooltip, never written. */
export const LEGACY_TAG_NAMES = ['onLabel', 'offLabel'] as const;

/** The tags that say how a prop is presented on an instance, each with a name per language. */
export const PRESENTATION_TAG_NAMES = ['label', 'group'] as const;
export type PresentationTagName = (typeof PRESENTATION_TAG_NAMES)[number];

// `@label`, `@label:de`, `@group:pt-BR`, `@hidden`: a tag ends at its name or its language (`@labels` is none of them).
const PRESENTATION_TAG = String.raw`(?:${PRESENTATION_TAG_NAMES.join('|')})(?::[A-Za-z][A-Za-z0-9-]*)?|hidden`;
const TAG_LINE = new RegExp(`^\\s*@(${[...SETTING_TAG_NAMES, ...LEGACY_TAG_NAMES].join('|')}|${PRESENTATION_TAG})(?![\\w:-])`);
const LEGACY_TAG_LINE = new RegExp(`^\\s*@(${LEGACY_TAG_NAMES.join('|')})\\b`);

/** The tooltip: the description without the setting tags' lines. */
export function tooltipOf(description: string): string {
  const lines = descriptionLines(description);
  return lines.filter((line) => !TAG_LINE.test(line)).join('\n');
}

/** The description with its tooltip replaced; the setting tags keep their text and follow it. */
export function withTooltip(description: string, tooltip: string): string {
  assert(tooltip.length <= PROPERTY_LIMITS.textCharsMax, 'withTooltip: the tooltip is bounded');
  const tags = descriptionLines(description).filter((line) => TAG_LINE.test(line));
  const out = tags.length === 0 ? tooltip : tooltip === '' ? tags.join('\n') : `${tooltip}\n${tags.join('\n')}`;
  assert(
    tooltipOf(out) ===
      tooltip
        .split('\n')
        .filter((line) => !TAG_LINE.test(line))
        .join('\n'),
    'withTooltip: the tooltip reads back',
  );
  return out;
}

/** The value a setting tag states, or undefined when the description has none. */
export function tagValue(description: string, name: SettingTagName): string | undefined {
  const line = descriptionLines(description).find((item) => tagName(item) === name);
  return line === undefined
    ? undefined
    : line
        .trim()
        .slice(name.length + 1)
        .trim();
}

/** The description with one setting tag set to `value`, or taken out for undefined. */
export function withTag(description: string, name: SettingTagName, value: string | undefined): string {
  const text = value?.replace(/\s+/g, ' ').trim();
  assert(text === undefined || text.length <= PROPERTY_LIMITS.textCharsMax, 'withTag: the value is bounded');
  const lines = descriptionLines(description);
  const at = lines.findIndex((line) => tagName(line) === name);
  const written = text === undefined || text === '' ? undefined : `@${name} ${text}`;
  let next: readonly string[];
  if (at >= 0) {
    next = written === undefined ? lines.filter((_, index) => index !== at) : lines.map((line, index) => (index === at ? written : line));
  } else {
    next = written === undefined ? lines : [...lines, written];
  }
  const out = next.join('\n').replace(/^\n+/, '');
  assert(tagValue(out, name) === (written === undefined ? undefined : text), 'withTag: the tag reads back');
  return out;
}

const normalizedLanguage = (language: string): string => language.toLowerCase().replaceAll('_', '-');

// The line that names the prop in `language`: the language's own, else its base language's (`@label:pt` for pt-BR).
function presentationLineAt(lines: readonly string[], name: PresentationTagName, language: string): number {
  const wanted = normalizedLanguage(language);
  const tagOf = (line: string): string | undefined => new RegExp(`^\\s*@${name}:([A-Za-z][A-Za-z0-9-]*)(?![\\w:-])`).exec(line)?.[1]?.toLowerCase();
  const exact = lines.findIndex((line) => tagOf(line) === wanted);
  return exact >= 0 ? exact : lines.findIndex((line) => tagOf(line) === wanted.split('-')[0]);
}

const presentationText = (line: string): string =>
  line
    .trim()
    .replace(/^@[^\s]+/, '')
    .trim();

/** The label or section the description gives the prop in `language`, or undefined when it names none for it. */
export function presentationName(description: string, name: PresentationTagName, language: string): string | undefined {
  const lines = descriptionLines(description);
  const at = presentationLineAt(lines, name, language);
  const text = at < 0 ? '' : presentationText(lines[at] ?? '');
  return text === '' ? undefined : text;
}

/** The untagged `@label` or `@group`: what every language without a name of its own shows. */
export function presentationFallback(description: string, name: PresentationTagName): string | undefined {
  const line = descriptionLines(description).find((item) => new RegExp(`^\\s*@${name}(?![\\w:-])`).test(item));
  const text = line === undefined ? '' : presentationText(line);
  return text === '' ? undefined : text;
}

/**
 * The description with the prop's label or section in `language` set to `value`, or taken out for an empty one. Every
 * other line, the other languages' names included, is kept as written.
 */
export function withPresentationName(description: string, name: PresentationTagName, language: string, value: string): string {
  const text = value.replace(/[\s@*]+/g, ' ').trim();
  assert(text.length <= PROPERTY_LIMITS.textCharsMax, 'withPresentationName: the name is bounded');
  assert(/^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*$/.test(language), 'withPresentationName: the language is a tag');
  const lines = descriptionLines(description);
  const at = presentationLineAt(lines, name, language);
  // A name already written for the language keeps its tag as written (`@label:pt` stays `pt`).
  const tag = at < 0 ? `@${name}:${language}` : (/^\s*(@[^\s]+)/.exec(lines[at] ?? '')?.[1] ?? `@${name}:${language}`);
  const written = text === '' ? undefined : `${tag} ${text}`;
  let next: readonly string[];
  if (at >= 0) {
    next = written === undefined ? lines.filter((_, index) => index !== at) : lines.map((line, index) => (index === at ? written : line));
  } else {
    next = written === undefined ? lines : [...lines, written];
  }
  const out = next.join('\n').replace(/^\n+/, '');
  assert(presentationName(out, name, language) === (written === undefined ? undefined : text), 'withPresentationName: the name reads back');
  assert(tooltipOf(out) === tooltipOf(description), 'withPresentationName: the tooltip is unchanged');
  return out;
}

/** A number prop's settings as the description states them. */
export function numberSettingsOf(description: string): NumberSettings {
  return readPropDocumentation(description).number;
}

/** The legacy tag lines a description still has, as written. */
export function legacyTagsOf(description: string): readonly string[] {
  return descriptionLines(description).filter((line) => LEGACY_TAG_LINE.test(line));
}

/** The description without its legacy tag lines; every other line kept as written. */
export function withoutLegacyTags(description: string): string {
  const out = descriptionLines(description)
    .filter((line) => !LEGACY_TAG_LINE.test(line))
    .join('\n');
  assert(legacyTagsOf(out).length === 0, 'withoutLegacyTags: no legacy tag remains');
  assert(tooltipOf(out) === tooltipOf(description), 'withoutLegacyTags: the tooltip is unchanged');
  return out;
}

/** Why a number setting as typed cannot be written, or undefined when it can. */
export function numberSettingProblem(settings: NumberSettings, translate: Translator = ENGLISH_TRANSLATE): string | undefined {
  if (settings.min !== undefined && settings.max !== undefined && settings.min > settings.max) {
    return translate('componentProps.problem.minAboveMax');
  }
  if (settings.decimals !== undefined) {
    if (!Number.isSafeInteger(settings.decimals)) {
      return translate('componentProps.problem.decimalsWhole');
    }
    if (settings.decimals < 0 || settings.decimals > NUMBER_DECIMALS_MAX) {
      return translate('componentProps.problem.decimalsRange', { max: NUMBER_DECIMALS_MAX });
    }
  }
  return undefined;
}

function tagName(line: string): SettingTagName | undefined {
  const match = TAG_LINE.exec(line);
  const name = match?.[1];
  return SETTING_TAG_NAMES.find((item) => item === name);
}

function descriptionLines(description: string): readonly string[] {
  assert(description.length <= PROPERTY_LIMITS.textCharsMax, 'descriptionLines: the description is bounded');
  return description.split('\n');
}
