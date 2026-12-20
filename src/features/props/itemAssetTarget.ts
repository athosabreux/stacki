// Where a project file picked for an image inside a list or object prop goes, and how it is written there.
//
// A single image prop (`image={hero}`) is written by its host (app.setAssetProp): a file from src/ is imported in the
// frontmatter and the prop names the import, in one undo step. An image that is one field of a list's item
// (`slides={[{ image: hero1, alt: "…" }]}`) or of an object prop (`scene={{ src: hero, alt: "…" }}`) is written the
// same way, so the list editor cannot write it alone: the import is the page's, not the literal's. The editor hands
// its host a target instead, and the host writes the literal and the import as one edit (app.setItemAssetProp):
//
//   base  the prop's literal as the editor would write it now: the items on screen, a new item not yet added among
//         them, a component's default items the first change turns into the instance's own;
//   path  the field inside it: an item's index, then field names (`[1, "image"]`), deeper for a nested list or group
//         (`[0, "gallery", 2, "src"]`); an object prop's path starts at its own field names (`["src"]`);
//   held  what the field holds now, for a list whose type does not say what its image is (itemAssetReference).
//
// Pure, so the rules are pinned by tests (test/renderer/props/itemAssetPick.test.ts).

import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import type { AssetReference, PickedAsset } from '../../ui/AssetField';
import type { ShapeMember } from '../../editor/dataScope';
import { arrayItems, arrayText, type Item, type ItemField } from './arrayValue';

/** One step into a literal: an item of an array by its index, or a field of an object by its name. */
export type ItemPathSegment = number | string;
export type ItemPath = readonly ItemPathSegment[];

/** A project file's place in a list or object prop, as the list editor hands it to its host. */
export interface ItemAssetTarget {
  readonly base: string;
  readonly path: ItemPath;
  readonly held: AssetReference | undefined;
}

/**
 * Hands a src/ file picked for an image to the host, which writes it with its import. The target is relative to the
 * literal of whoever passes the callback down: a list's array, an item's or a group's object.
 */
export type PickItemAsset = (target: ItemAssetTarget, picked: PickedAsset) => void;

/** The host's writer for the prop `name`, as a list or object field passes picks to it; undefined where there is none. */
export function itemAssetPicker(
  write: ((name: string, target: ItemAssetTarget, picked: PickedAsset) => void) | undefined,
  name: string,
): PickItemAsset | undefined {
  return write === undefined ? undefined : (target, picked) => write(name, target, picked);
}

/** What the host writes: the target with the form its type asks for decided (itemAssetReference). */
export interface ItemAssetWrite {
  readonly base: string;
  readonly path: ItemPath;
  readonly reference: AssetReference;
}

// An array nests at most this deep inside a list's items (arrayValue.ts NESTING_DEPTH_MAX).
const NESTING_DEPTH_MAX = LIMITS.listFieldDepthMax - 1;

/**
 * The literal `base` with the value at `path` replaced by `code`, written as the list editor writes a literal
 * (arrayValue.ts arrayText), or undefined when the path names nothing the literal holds: an index past its items, a
 * field inside a value that is code. A field the object does not have yet is added after its others, as a new item's
 * image is. `base` is an array literal (`[…]`) or an object literal (`{…}`); anything else is code and answers undefined.
 */
export function literalWithCode(base: string, path: ItemPath, code: string): string | undefined {
  assert(path.length > 0, 'literalWithCode: a path names a value inside the literal');
  assert(code.trim() !== '', 'literalWithCode: the value written is code');
  return rewritten(base, path, code, 0);
}

// Each call goes one level into the literal and one segment along the path, so the recursion ends within the path's
// own length (the input bounds it; AGENTS.md rule 11), and arrayItems refuses a literal deeper than a list nests.
function rewritten(text: string, path: ItemPath, code: string, nesting: number): string | undefined {
  if (path.length === 0) {
    return code;
  }
  if (nesting > NESTING_DEPTH_MAX) {
    return undefined;
  }
  const source = text.trim();
  if (source.startsWith('[')) {
    return arrayRewritten(source, path, code, nesting);
  }
  if (source.startsWith('{')) {
    // An empty object is no item to the list reader, and still an object a field can be added to.
    const own = /^\{\s*\}$/.test(source) ? [] : arrayItems(`[${source}]`, nesting, 'bindable')?.[0]?.fields;
    if (own === undefined) {
      return undefined;
    }
    const fields = fieldsRewritten(own, path, code, nesting);
    return fields === undefined ? undefined : arrayText([{ fields }]).slice(1, -1);
  }
  return undefined;
}

function arrayRewritten(source: string, path: ItemPath, code: string, nesting: number): string | undefined {
  const [index, ...rest] = path;
  const items = arrayItems(source, nesting, 'bindable');
  if (items === undefined || typeof index !== 'number' || !Number.isSafeInteger(index)) {
    return undefined;
  }
  const item = index >= 0 && index < items.length ? items[index] : undefined;
  if (item === undefined) {
    return undefined;
  }
  let next: Item | undefined;
  if (rest.length === 0) {
    next = { text: code, quote: undefined };
  } else if (item.fields === undefined) {
    next = undefined;
  } else {
    const fields = fieldsRewritten(item.fields, rest, code, nesting);
    next = fields === undefined ? undefined : { fields };
  }
  if (next === undefined) {
    return undefined;
  }
  const written = next;
  return arrayText(items.map((own, at) => (at === index ? written : own)));
}

function fieldsRewritten(fields: readonly ItemField[], path: ItemPath, code: string, nesting: number): readonly ItemField[] | undefined {
  const [key, ...rest] = path;
  if (typeof key !== 'string' || key === '') {
    return undefined;
  }
  const at = fields.findIndex((field) => field.key === key);
  const own = at < 0 ? undefined : fields[at];
  if (rest.length === 0) {
    const field: ItemField = { key, keyQuote: own?.keyQuote, text: code, quote: undefined };
    return own === undefined ? [...fields, field] : fields.map((each, index) => (index === at ? field : each));
  }
  // A path further in goes through a literal the field holds; words or a missing field hold none.
  if (own === undefined || own.quote !== undefined) {
    return undefined;
  }
  const inner = rewritten(own.text, rest, code, nesting + 1);
  if (inner === undefined) {
    return undefined;
  }
  return fields.map((each, index) => (index === at ? { ...each, text: inner, quote: undefined } : each));
}

/**
 * The target of a field of a nested list or group, seen from the list around it: the outer literal with the nested
 * literal (as the nested editor would write it) put in its field, and the path through that field. Undefined when the
 * outer literal cannot take it.
 */
export function outerTarget(outer: { readonly base: string; readonly path: ItemPath }, inner: ItemAssetTarget): ItemAssetTarget | undefined {
  assert(outer.path.length > 0, 'outerTarget: the nested literal is a field of the outer one');
  const base = literalWithCode(outer.base, outer.path, inner.base);
  return base === undefined ? undefined : { base, path: [...outer.path, ...inner.path], held: inner.held };
}

/** What an image field holds now, read from its code: an import's URL (`hero.src`), the import itself (`hero`), or neither. */
export function heldReference(field: Pick<ItemField, 'text' | 'quote'>): AssetReference | undefined {
  if (field.quote !== undefined) {
    // Words are an address: the component takes a URL.
    return field.text.trim() === '' ? undefined : 'url';
  }
  const code = field.text.trim();
  if (/^[A-Za-z_$][\w$]*\.src$/.test(code)) {
    return 'url';
  }
  return /^[A-Za-z_$][\w$]*$/.test(code) ? 'module' : undefined;
}

/**
 * How a src/ file is written into the field at `path`: the imported picture itself (`hero`) when the component's type
 * declares the field as anything but a string (`image: ImageMetadata`, so `<Image src>` gets its dimensions), its URL
 * (`hero.src`) when the type says `string` (an `<img src>` would render "[object Object]" otherwise). A list whose type
 * says nothing keeps what the field holds; an empty one takes the URL, which every image tag can show.
 */
export function itemAssetReference(shape: readonly ShapeMember[] | undefined, path: ItemPath, held: AssetReference | undefined): AssetReference {
  const member = memberAt(shape, path);
  if (member === undefined) {
    return held ?? 'url';
  }
  return member.type === 'string' ? 'url' : 'module';
}

// The declared member a path ends at: each name steps into the shape, an index stays on a list's own members.
function memberAt(shape: readonly ShapeMember[] | undefined, path: ItemPath): ShapeMember | undefined {
  let members = shape;
  let found: ShapeMember | undefined;
  for (const segment of path) {
    if (typeof segment === 'number') {
      continue;
    }
    found = members?.find((member) => member.name === segment);
    if (found === undefined) {
      return undefined;
    }
    members = found.shape;
  }
  return found;
}
