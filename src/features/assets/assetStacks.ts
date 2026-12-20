// Stacks of size variants in the Assets panel, as values: which files of a list are one image at several sizes or in
// several formats (`hero.jpg`, `hero-400.avif`, `hero-800.avif`), which of them stands for the stack, and the list the
// panel draws with some stacks open. Lightroom's stacks are the model: a stack is one tile with a count, and opening it
// shows each file in place, right after the tile.
//
// Pure, and one pass over the list it is given: the panel groups the files it already sorted and filtered (a search
// finds a single variant and shows it alone), so grouping never changes what a search or a filter finds. How a name
// reads as a variant is shared/properties/imageVariants.ts.
import { assert } from '../../../shared/core/assert';
import { parseVariantName, variantStackKey, type VariantSize } from '../../../shared/properties/imageVariants';
import type { AssetFile } from './assetPaths';
import type { AssetPanelEntry } from './assetPanelBridge';

export interface AssetStack {
  readonly key: string;
  /** The file that stands for the stack: the original if there is one, else the widest variant. */
  readonly head: AssetFile;
  /** Every file of the stack, the head first, then from largest to smallest. Always two or more. */
  readonly members: readonly AssetFile[];
}

export interface AssetStacks {
  /** Stacks by their head's path. */
  readonly byHead: ReadonlyMap<string, AssetStack>;
  /** The stack each stacked file belongs to, by the file's path. */
  readonly byMember: ReadonlyMap<string, AssetStack>;
}

export const NO_STACKS: AssetStacks = { byHead: new Map(), byMember: new Map() };

interface Member {
  readonly file: AssetFile;
  readonly size: VariantSize;
}

/** The stacks among `files`: files of one folder that share a base name. A name alone in its folder stays a file. */
export function buildAssetStacks(files: readonly AssetFile[]): AssetStacks {
  const groups = new Map<string, Member[]>();
  for (const file of files) {
    const name = parseVariantName(file.name);
    if (name === undefined) {
      continue;
    }
    const key = variantStackKey(file.parent, name);
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [{ file, size: name.size }]);
    } else {
      group.push({ file, size: name.size });
    }
  }
  const byHead = new Map<string, AssetStack>();
  const byMember = new Map<string, AssetStack>();
  for (const [key, group] of groups) {
    if (group.length < 2 || !looksLikeWidths(group)) {
      continue;
    }
    const members = [...group].sort(compareMembers).map((member) => member.file);
    const head = members[0];
    assert(head !== undefined, 'A stack has a head');
    const stack: AssetStack = { key, head, members };
    byHead.set(head.rel, stack);
    for (const member of members) {
      byMember.set(member.rel, stack);
    }
  }
  assert(byMember.size <= files.length, 'A file is in at most one stack');
  return { byHead, byMember };
}

/**
 * Whether a group's files read as sizes of one picture. A `-800w`, an `@2x` or an original (no suffix) says so. A group
 * made only of bare numbers (`-800`, `_800`) without an original must have round numbers, each a multiple of 8 or of
 * 10, as widths are (400, 768, 1080, 1920): camera names (`IMG_1234`, `IMG_1235`, also any run of consecutive numbers)
 * stay files. Years never get here: `team-2024` is no size at all (shared/properties/imageVariants.ts).
 */
export function looksLikeWidths(group: readonly { readonly size: VariantSize }[]): boolean {
  if (group.some((member) => member.size.kind !== 'width' || member.size.explicit)) {
    return true;
  }
  return group.every((member) => member.size.kind === 'width' && (member.size.widthPx % 8 === 0 || member.size.widthPx % 10 === 0));
}

// The original first (the larger file when there are several formats of it), then widths and densities from large to
// small, then the larger file, then the path, so the order is total and the same on every run.
function compareMembers(left: Member, right: Member): number {
  return (
    rank(right.size) - rank(left.size) || right.file.size - left.file.size || (left.file.rel < right.file.rel ? -1 : left.file.rel > right.file.rel ? 1 : 0)
  );
}

function rank(size: VariantSize): number {
  switch (size.kind) {
    case 'original':
      return Number.MAX_SAFE_INTEGER;
    case 'width':
      return size.widthPx;
    case 'density':
      // Below every width a suffix can name: `@2x` says nothing about pixels, only that it is twice `@1x`.
      return size.factor;
    default: {
      const exhaustive: never = size;
      return exhaustive;
    }
  }
}

/**
 * The list the panel draws: every file that is in no stack, each stack as its head at the place where its head sits
 * in `files` (so the sort still holds), and an open stack's other files right after its head.
 */
export function stackedFiles(files: readonly AssetFile[], stacks: AssetStacks, open: ReadonlySet<string>): readonly AssetFile[] {
  if (stacks.byMember.size === 0) {
    return files;
  }
  const drawn: AssetFile[] = [];
  for (const file of files) {
    const stack = stacks.byMember.get(file.rel);
    if (stack === undefined) {
      drawn.push(file);
      continue;
    }
    if (stack.head.rel !== file.rel) {
      continue;
    }
    if (open.has(stack.key)) {
      drawn.push(...stack.members);
    } else {
      drawn.push(stack.head);
    }
  }
  assert(drawn.length <= files.length, 'Stacking never adds files');
  return drawn;
}

/** What one drawn file is to its stack: the closed or open head, a variant inside an open stack, or nothing. */
export type StackRole =
  | { readonly kind: 'none' }
  | { readonly kind: 'head'; readonly stack: AssetStack; readonly open: boolean }
  | { readonly kind: 'member'; readonly stack: AssetStack };

export function stackRole(file: AssetFile, stacks: AssetStacks, open: ReadonlySet<string>): StackRole {
  const stack = stacks.byMember.get(file.rel);
  if (stack === undefined) {
    return { kind: 'none' };
  }
  if (stack.head.rel === file.rel) {
    return { kind: 'head', stack, open: open.has(stack.key) };
  }
  return { kind: 'member', stack };
}

/** The size a variant's name says, for its label: `800w`, `@2x`, or the original. */
export function memberSize(file: AssetFile): VariantSize {
  return parseVariantName(file.name)?.size ?? { kind: 'original' };
}

/**
 * The whole stack a file belongs to in its folder, read from the unfiltered listing: a search, a type filter or the
 * All assets scope may show only part of a stack, and replacing "the whole stack" must mean all of it.
 */
export function folderStackOf(file: AssetFile, listing: readonly AssetPanelEntry[]): AssetStack | undefined {
  const siblings = listing.filter((entry): entry is AssetFile => !entry.isDir && entry.parent === file.parent);
  return buildAssetStacks(siblings).byMember.get(file.rel);
}
