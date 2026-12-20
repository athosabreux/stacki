// What a list's rows and an item's fields read when the list holds translation calls: `segments={[{ type: "text",
// value: txt("about.title") }]}` is a list of texts in the language the canvas shows, not a list of code. The host
// reads the calls (src/app/shell/translationFields.ts) and hands them down by the call as written
// (propFieldExtras.ts PropFieldTranslations); this module says what a row is called by them and which field of an
// item is one. Nothing here reads a dictionary or writes one.

import { useContext, useMemo } from 'react';
import { ITEM_LABEL_KEYS, type Item, type ItemField } from './arrayValue';
import {
  handsTextOn,
  PropFieldExtrasContext,
  PropFieldTranslationsContext,
  type PropFieldExtras,
  type PropFieldTranslation,
  type PropFieldTranslations,
} from './propFieldExtras';

/** The words translation calls show in the canvas's language. */
export interface TranslatedWords {
  /** The words of code that is one call, or undefined for code that is not one. */
  readonly of: (expression: string) => string | undefined;
  /** The words of the first call some code holds, or undefined when it holds none. */
  readonly within: (code: string) => string | undefined;
}

/** The words a translation shows: its own, or the ones an empty entry stands for. */
export function translationWordsOf(translation: PropFieldTranslation | undefined): string | undefined {
  if (translation === undefined) {
    return undefined;
  }
  const words = translation.value.trim() === '' ? translation.placeholder : translation.value;
  return words.trim() === '' ? undefined : words;
}

// A field's words when it is a translation call, read as the row's name: on one line.
function wordsOfField(field: ItemField, words: TranslatedWords): string | undefined {
  return field.quote === undefined ? words.of(field.text.trim())?.replace(/\s+/g, ' ') : undefined;
}

/**
 * What a row is called when the field it would be named by is a translation call: the call's words. Undefined when
 * the row is named by words written in the list itself, or by code that is no translation, as before (arrayValue.ts
 * itemLabel). A field with a naming key comes first, as there; among those, a translation counts as words do.
 */
export function translatedItemLabel(item: Item, words: TranslatedWords): string | undefined {
  if (item.fields === undefined) {
    return item.quote === undefined ? words.of(String(item.text).trim())?.replace(/\s+/g, ' ') : undefined;
  }
  const fields = item.fields;
  const worded = (field: ItemField): boolean => (field.quote === undefined ? wordsOfField(field, words) !== undefined : String(field.text).trim() !== '');
  const named = ITEM_LABEL_KEYS.map((key) => fields.find((field) => field.key === key)).find((field) => field !== undefined && worded(field));
  const chosen = named ?? fields.find(worded);
  return chosen === undefined ? undefined : wordsOfField(chosen, words);
}

/**
 * The fields of an image row that may make its picture by code: the one the item's type names as the picture, or,
 * where the type names none the editor knows (`value: Bild`, a type of the project's own), every field written as code.
 */
export function imageCodeFields(item: Item, source: ItemField | undefined): readonly ItemField[] {
  const candidates = source === undefined ? (item.fields ?? []) : [source];
  return candidates.filter((field) => field.quote === undefined && field.text !== 'true' && field.text !== 'false');
}

/**
 * An image row's alt text where a translation gives it: `alt: txt("alt.hero")`, or a call inside the code that makes
 * the picture (`value: bild("hero-2", txt("alt.hero"))`).
 */
export function translatedImageAlt(item: Item, sources: readonly ItemField[], words: TranslatedWords): string | undefined {
  const alt = item.fields?.find((field) => field.key === 'alt' && field.quote === undefined);
  const direct = alt === undefined ? undefined : wordsOfField(alt, words);
  if (direct !== undefined) {
    return direct;
  }
  for (const source of sources) {
    const found = words.within(source.text)?.replace(/\s+/g, ' ');
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

const FIRST_STRING = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/;

/**
 * The file an image row's code names, where the picture is made by code and no alt text can be read from it:
 * `bild("hero-2")` is "hero-2", `image("/img/team.jpg", 800)` is "team.jpg". Undefined for code that names none.
 */
export function imageNameOf(sources: readonly ItemField[]): string | undefined {
  for (const source of sources) {
    const written = source.quote === undefined ? FIRST_STRING.exec(source.text)?.[2] : undefined;
    const name = written?.split(/[?#]/)[0]?.split('/').pop()?.trim();
    if (name !== undefined && name !== '') {
      return name;
    }
  }
  return undefined;
}

/** The words the calls of the list being drawn show, for its rows. */
export function useTranslatedWords(): TranslatedWords {
  const translations = useContext(PropFieldTranslationsContext);
  return useMemo(() => wordsReader(translations), [translations]);
}

export function wordsReader(translations: PropFieldTranslations | undefined): TranslatedWords {
  return {
    of: (expression) => translationWordsOf(translations?.of(expression)),
    within: (code) => translationWordsOf(translations?.within(code)),
  };
}

/**
 * The field extras for one field of an item: the translation its code reads, if it is a call the list's host knows,
 * and never the translation of a prop that happens to share the field's name.
 */
export function useItemFieldExtras(name: string, value: { readonly text: string; readonly quote: string | undefined }): PropFieldExtras {
  const outer = useContext(PropFieldExtrasContext);
  const translations = useContext(PropFieldTranslationsContext);
  const code = value.quote === undefined ? value.text.trim() : undefined;
  const translation = code === undefined ? undefined : translations?.of(code);
  // Code that is no translation itself may hand one on (`bild("hero", txt("alt.hero"))`).
  const inside = code === undefined || translation !== undefined || !handsTextOn(code) ? undefined : translations?.within(code);
  return useMemo(() => itemFieldExtras(outer, name, { translation, inside }), [outer, name, translation, inside]);
}

export function itemFieldExtras(
  outer: PropFieldExtras | undefined,
  name: string,
  own: { readonly translation: PropFieldTranslation | undefined; readonly inside: PropFieldTranslation | undefined },
): PropFieldExtras {
  return (asked) => {
    const extra = outer?.(asked);
    if (asked !== name) {
      return extra;
    }
    // The prop's own text and its list of calls belong to the prop, not to a field inside it.
    return { ...extra, translation: own.translation, translationInside: own.inside, translations: undefined };
  };
}
