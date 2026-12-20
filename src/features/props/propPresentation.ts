// How a component's props are presented on an instance (the Settings panel), after Webflow's component properties
// panel: each prop under a name a person reads, the props gathered in collapsible sections, technical props left out,
// a link's "Open in" read from the prop beside it, and a switch named for what it switches.
//
// All of it is read from what the component's author wrote, so it holds for any website:
//   @label Heading / @label:de Überschrift   the name, by interface language (propTags.ts); else the code name in words
//   @group Content / @group:de Inhalt        the section, in the order the interface first names each
//   @hidden                                  not listed on an instance
// and a prop named `locale` or `lang` whose default is read from the request (`getLocaleFromUrl(Astro.url)`,
// `Astro.currentLocale`) is not listed either until an instance sets it: the page's language is the canvas's.
//
// Pure: the same schema, values and language give the same sections.

import type { Attr } from '../../../shared/page/pageNode';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { localizedTagName, PROP_TAG_LIMITS, readPropTags, type PropTags } from '../../../shared/properties/propTags';
import { readsRequestLanguage } from '../../editor/translationText';
import { isLinkProp } from './propKinds';
import type { FieldDefinition, PropValues } from './propRules';

type Documented = Pick<FieldDefinition, 'name' | 'doc'>;

const NO_TAGS: PropTags = readPropTags(undefined);

// A doc past the reader's bound is not read for tags: the prop keeps its code name and no section.
function tagsOf(field: Pick<FieldDefinition, 'doc'>): PropTags {
  return field.doc === undefined || field.doc.length > PROP_TAG_LIMITS.docCharsMax ? NO_TAGS : readPropTags(field.doc);
}

/**
 * A code name as words: `buttonHref` is "Button Href", `aria-label` "Aria Label", `imageURL2x` "Image URL 2x". A name
 * with nothing to split (`$$`) stays as written.
 */
export function humanizedPropName(name: string): string {
  assert(name.length <= LIMITS.attrCharsMax, 'humanizedPropName: a name is bounded');
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== '');
  if (words.length === 0) {
    return name;
  }
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

/** What a prop is called on an instance, in the interface's `language`. */
export function propLabel(field: Documented, language: string): string {
  const tags = tagsOf(field);
  return localizedTagName(tags.labels, language, tags.label) ?? humanizedPropName(field.name);
}

/**
 * A section of an instance's props. `key` is what its open state is remembered by, the same in every language: the
 * untagged `@group`, else its English name, else the first name a prop gives it.
 */
export interface PropSection {
  readonly key: string;
  /** The heading, in the interface's language; undefined for the section of the props no group names. */
  readonly title: string | undefined;
  readonly fields: readonly FieldDefinition[];
}

/** The key of the section that holds the props no `@group` names. No group can be called this: a name is never empty. */
export const UNGROUPED_SECTION = '';

interface Grouped {
  readonly field: FieldDefinition;
  readonly group: string | undefined;
  readonly groups: Readonly<Record<string, string>>;
}

// The language-free key a prop names its section by, or undefined when it names it in other languages only.
const ownKey = ({ group, groups }: Grouped): string | undefined => group ?? groups['en'];

/**
 * The key of a prop's section. A prop that names it in other languages only (`@group:de Aufbau`) joins the section a
 * prop with a key gives the same name in one of those languages; failing that, its first name is the key.
 */
function sectionKey(prop: Grouped, keyed: readonly Grouped[]): string | undefined {
  const own = ownKey(prop);
  if (own !== undefined) {
    return own;
  }
  const names = Object.entries(prop.groups);
  const match = keyed.find((other) => names.some(([language, name]) => other.groups[language] === name));
  return match === undefined ? names[0]?.[1] : ownKey(match);
}

/**
 * The props in sections, each section where the interface first names it and its props in the interface's order; the
 * props without a group come last. A component that names no group at all is one untitled section, as it always was.
 * A section is named by the first of its props that names it in `language`, else by its key.
 */
export function propSections(fields: readonly FieldDefinition[], language: string): readonly PropSection[] {
  assert(fields.length <= LIMITS.propSchemaFieldsMax, 'propSections: the schema is bounded');
  const props: Grouped[] = fields.map((field) => {
    const tags = tagsOf(field);
    return { field, group: tags.group, groups: tags.groups };
  });
  const keyed = props.filter((prop) => ownKey(prop) !== undefined);
  const sections = new Map<string, { heading: string | undefined; fields: FieldDefinition[] }>();
  const loose: FieldDefinition[] = [];
  for (const prop of props) {
    const key = sectionKey(prop, keyed);
    if (key === undefined) {
      loose.push(prop.field);
      continue;
    }
    const section = sections.get(key) ?? { heading: undefined, fields: [] };
    section.heading ??= localizedTagName(prop.groups, language, undefined);
    section.fields.push(prop.field);
    sections.set(key, section);
  }
  const out: PropSection[] = [...sections].map(([key, section]) => ({ key, title: section.heading ?? key, fields: section.fields }));
  if (loose.length > 0) {
    out.push({ key: UNGROUPED_SECTION, title: undefined, fields: loose });
  }
  assert(out.reduce((count, section) => count + section.fields.length, 0) === fields.length, 'propSections: every prop is in exactly one section');
  return out;
}

/** The names a language prop goes by. */
const LANGUAGE_PROP = /^(?:locale|lang)$/;

/**
 * Whether a prop is left off an instance's panel: `@hidden`, or the component's language prop while the instance
 * leaves it to a default read from the request. One the instance sets is always shown, so it can be seen and reset.
 */
export function isHiddenProp(field: Pick<FieldDefinition, 'name' | 'doc' | 'default' | 'defaultExpr'>, value: Attr | undefined): boolean {
  if (tagsOf(field).hidden) {
    return true;
  }
  if (value !== undefined || !LANGUAGE_PROP.test(field.name)) {
    return false;
  }
  return field.defaultExpr === true && typeof field.default === 'string' && readsRequestLanguage(field.default);
}

/** How a link's "Open in" is kept by the prop beside it: a `target` word, or a yes/no. */
export interface OpenInProp {
  readonly name: string;
  readonly kind: 'target' | 'switch';
  /** What the component does when the instance says nothing. */
  readonly defaultNewTab: boolean;
}

const LINK_SUFFIX = /(?:Href|Url|URL|Link)$/;

/**
 * The prop that says where a link prop opens, or undefined when the component has none: `<link>Target` or
 * `<link>NewTab` (for `buttonHref`: `buttonHrefTarget`, `buttonTarget`, `buttonNewTab`), and for a component's only
 * link also a bare `target`, `newTab` or `openInNewTab`. A text or choice prop keeps a target (`_blank`), a switch a yes/no.
 */
export function openInPropOf(link: FieldDefinition, schema: readonly FieldDefinition[]): OpenInProp | undefined {
  assert(schema.length <= LIMITS.propSchemaFieldsMax, 'openInPropOf: the schema is bounded');
  const stem = link.name.replace(LINK_SUFFIX, '');
  const stems = stem === '' || stem === link.name ? [link.name] : [link.name, stem];
  const named = stems.flatMap((base) => [`${base}Target`, `${base}NewTab`, `${base}OpenInNewTab`]);
  const onlyLink = schema.filter((field) => isLinkProp(field)).length === 1;
  const wanted = onlyLink ? [...named, 'target', 'newTab', 'openInNewTab'] : named;
  for (const name of wanted) {
    const field = schema.find((candidate) => candidate.name === name);
    if (field === undefined || field === link) {
      continue;
    }
    if (field.type === 'boolean') {
      return { name, kind: 'switch', defaultNewTab: field.default === true || field.default === 'true' };
    }
    if (/target$/i.test(name) && (field.type === 'string' || field.type === 'enum' || field.type === 'other')) {
      return { name, kind: 'target', defaultNewTab: field.default === '_blank' };
    }
  }
  return undefined;
}

/** Whether the link opens in a new tab, or undefined when the prop holds code only running the site could answer. */
export function opensInNewTab(prop: OpenInProp, value: Attr | undefined): boolean | undefined {
  if (value === undefined) {
    return prop.defaultNewTab;
  }
  switch (value.type) {
    case 'bare':
      return prop.kind === 'switch' ? true : undefined;
    case 'string':
      return prop.kind === 'target' ? value.value === '_blank' : value.value === 'true';
    case 'expr': {
      const code = value.value.trim();
      if (prop.kind === 'switch') {
        return code === 'true' ? true : code === 'false' ? false : undefined;
      }
      const word = /^(["'`])([^"'`\\]*)\1$/.exec(code)?.[2];
      return word === undefined ? undefined : word === '_blank';
    }
    case 'spread':
      return undefined;
    default: {
      const exhaustive: never = value;
      return exhaustive;
    }
  }
}

/** What the prop is set to for a choice of tab: nothing where the component's default already says it. */
export function openInValue(prop: OpenInProp, { newTab }: { readonly newTab: boolean }): Attr | undefined {
  if (newTab === prop.defaultNewTab) {
    return undefined;
  }
  if (prop.kind === 'switch') {
    return { type: 'expr', value: newTab ? 'true' : 'false' };
  }
  return { type: 'string', value: newTab ? '_blank' : '_self' };
}

/**
 * Whether a link prop is drawn as the link field (with its "Open in" row) rather than as code: it is listed, and unset or
 * a plain string; the host may know more (a helper call it reads as a page, a spread that fills it) and says so.
 */
export type LinkDrawn = (field: FieldDefinition, value: Attr | undefined) => boolean;

export const plainLinkDrawn: LinkDrawn = (field, value) => value === undefined || value.type === 'string';

/** The prop drawn inside a link field as its "Open in", or undefined when the link has none or is not drawn as one. */
export function drawnOpenIn(link: FieldDefinition, schema: readonly FieldDefinition[], values: PropValues, drawn: LinkDrawn): OpenInProp | undefined {
  if (!isLinkProp(link) || isHiddenProp(link, values[link.name]) || !drawn(link, values[link.name])) {
    return undefined;
  }
  const target = openInPropOf(link, schema);
  // One whose value is code the link field cannot read stays a row of its own, where the code can be seen.
  return target === undefined || opensInNewTab(target, values[target.name]) === undefined ? undefined : target;
}

/**
 * The props an instance's panel lists: not the hidden ones, and not one a link field draws as its "Open in". A target
 * whose link is drawn as code, is hidden, or that holds code itself stays a row of its own.
 */
export function listedProps(schema: readonly FieldDefinition[], values: PropValues, drawn: LinkDrawn = plainLinkDrawn): readonly FieldDefinition[] {
  const openIn = new Set<string>();
  for (const field of schema) {
    const target = drawnOpenIn(field, schema, values, drawn);
    if (target !== undefined) {
      openIn.add(target.name);
    }
  }
  return schema.filter((field) => !openIn.has(field.name) && !isHiddenProp(field, values[field.name]));
}

/** What a switch's two sides say: `show*` is shown or hidden, every other yes or no. */
export function switchWording(name: string): 'visibility' | 'yesNo' {
  return /^show(?:[A-Z0-9_]|$)/.test(name) ? 'visibility' : 'yesNo';
}
