// Writing size variants: an upload that saves each image at the chosen widths as `<name>-<width>.<ext>`
// (shared/properties/imageVariants.ts names them), and a stack replacement that rewrites every file of a stack from
// one new picture at each file's own width and format, under the same names, so every reference keeps working.
//
// Neither ever writes over a file it was not asked to: an upload leaves a name that already exists alone (and says so),
// and a stack replacement encodes every file before it writes any, then swaps each in through a temporary file.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Result } from '../../shared/core/result';
import type { VariantImportResult, VariantUploadOptions } from '../../shared/ipc/assetVariants';
import {
  ENCODABLE_IMAGE,
  VARIANT_QUALITY_DEFAULT,
  encodingOfExtension,
  planVariantOutputs,
  sameAspectRatio,
  type VariantEncoding,
} from '../../shared/properties/imageVariants';
import { assert } from '../../shared/core/assert';
import { translateMain, translateMainDescribed } from '../lib/mainLocale';
import { toPosix } from '../lib/mainHelpers';
import { assetAbs, assetWriteRefusal, uniqueTarget } from './assetFiles';
import { encodeVariant, IMAGE_BYTES_MAX, readImageSize, readImageWidth } from './imageEncoder';

/**
 * Copies files into `targetRel`: raster images as the chosen sizes (and the original when it is kept), anything else
 * unchanged under a free name, as a plain upload does. A source that cannot be read or encoded is named in `failed`
 * and the rest still land.
 */
export async function importImageVariants(input: {
  readonly projectPath: string;
  readonly targetRel: string;
  readonly filePaths: readonly string[];
  readonly options: VariantUploadOptions;
  readonly noteAppWrite: () => void;
}): Promise<VariantImportResult> {
  const directory = assetAbs(input.projectPath, input.targetRel);
  fs.mkdirSync(directory, { recursive: true });
  let added = 0;
  let existing = 0;
  const failed: string[] = [];
  for (const source of input.filePaths) {
    const name = path.basename(source);
    if (!ENCODABLE_IMAGE.test(name)) {
      if (copyUnchanged(source, directory, input.noteAppWrite)) {
        added += 1;
      } else {
        failed.push(name);
      }
      continue;
    }
    const written = await writeVariantsOf(source, directory, input);
    if (!written.ok) {
      failed.push(name);
      continue;
    }
    added += written.value.added;
    existing += written.value.existing;
  }
  assert(failed.length <= input.filePaths.length, 'Each source fails at most once');
  return { added, existing, failed };
}

function copyUnchanged(source: string, directory: string, noteAppWrite: () => void): boolean {
  try {
    const target = uniqueTarget(directory, path.basename(source));
    noteAppWrite();
    fs.cpSync(source, target, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

// One source's sizes, all or nothing: when an encode or a write fails, the files this call already created for the
// source are removed again (never a file that was there before), so `failed` names a source that left nothing behind.
async function writeVariantsOf(
  source: string,
  directory: string,
  input: { readonly options: VariantUploadOptions; readonly noteAppWrite: () => void },
): Promise<Result<{ readonly added: number; readonly existing: number }, string>> {
  const bytes = readSource(source);
  if (!bytes.ok) {
    return bytes;
  }
  const width = await readImageWidth(bytes.value);
  if (!width.ok) {
    return width;
  }
  const plan = planVariantOutputs({
    sourceName: path.basename(source),
    sourceWidthPx: width.value,
    widthsPx: input.options.widthsPx,
    format: input.options.format,
    keepOriginal: input.options.keepOriginal,
  });
  const created: string[] = [];
  let existing = 0;
  const write = (target: string, data: Buffer): Result<void, string> => {
    const written = writeNew(target, data, input.noteAppWrite);
    if (written.kind === 'failed') {
      return { ok: false, error: written.error };
    }
    if (written.kind === 'written') {
      created.push(target);
    } else {
      existing += 1;
    }
    return { ok: true, value: undefined };
  };
  const undo = (error: string): Result<never, string> => {
    for (const file of created) {
      input.noteAppWrite();
      fs.rmSync(file, { force: true });
    }
    return { ok: false, error };
  };
  for (const output of plan.outputs) {
    const target = path.join(directory, output.name);
    if (fs.existsSync(target)) {
      existing += 1;
      continue;
    }
    const encoded = await encodeVariant(bytes.value, { widthPx: output.widthPx, encoding: output.encoding, quality: input.options.quality, enlarge: false });
    if (!encoded.ok) {
      return undo(encoded.error);
    }
    const written = write(target, encoded.value);
    if (!written.ok) {
      return undo(written.error);
    }
  }
  if (plan.original !== undefined) {
    const written = write(path.join(directory, plan.original), bytes.value);
    if (!written.ok) {
      return undo(written.error);
    }
  }
  return { ok: true, value: { added: created.length, existing } };
}

function readSource(source: string): Result<Buffer, string> {
  try {
    const stat = fs.statSync(source);
    if (!stat.isFile()) {
      return { ok: false, error: translateMain('error.images.dimensionsUnreadable') };
    }
    if (stat.size > IMAGE_BYTES_MAX) {
      return { ok: false, error: translateMain('error.images.tooLarge') };
    }
    return { ok: true, value: fs.readFileSync(source) };
  } catch (error: unknown) {
    return { ok: false, error: String(error) };
  }
}

// Exclusive creation: a name taken between the check and the write is left alone, never written over. Any other
// failure (disk full, no permission) is the source's failure, not the whole upload's.
function writeNew(
  target: string,
  bytes: Buffer,
  noteAppWrite: () => void,
): { readonly kind: 'written' | 'exists' } | { readonly kind: 'failed'; readonly error: string } {
  try {
    noteAppWrite();
    fs.writeFileSync(target, bytes, { flag: 'wx' });
    return { kind: 'written' };
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      return { kind: 'exists' };
    }
    return { kind: 'failed', error: String(error) };
  }
}

interface StackTarget {
  readonly abs: string;
  readonly name: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly encoding: VariantEncoding;
}

/**
 * Rewrites every file of a stack from `sourcePath`: each at the width it has now and in the format its extension
 * names, under its own name. Every file is checked and encoded before the first one is written, so a failure
 * (an SVG in the stack, an unreadable file, files of different aspect ratios, which are not sizes of one picture)
 * changes nothing. Should a swap fail after others succeeded, the error says how many files were already replaced.
 */
export async function replaceImageStack(input: {
  readonly projectPath: string;
  readonly rels: readonly string[];
  readonly sourcePath: string;
  readonly noteAppWrite: () => void;
}): Promise<Result<number, string>> {
  assert(input.rels.length > 0, 'A stack has files');
  const source = readSource(input.sourcePath);
  if (!source.ok) {
    return source;
  }
  const sourceWidth = await readImageWidth(source.value);
  if (!sourceWidth.ok) {
    return sourceWidth;
  }
  const targets: StackTarget[] = [];
  for (const rel of input.rels) {
    const target = await stackTarget(input.projectPath, rel);
    if (!target.ok) {
      return target;
    }
    targets.push(target.value);
  }
  // The panel asks only for such stacks; main checks again with the decoder's own sizes, since names alone can mislead.
  if (!sameAspectRatio(targets)) {
    return { ok: false, error: translateMain('error.images.stackShapes') };
  }
  const encoded: Array<{ readonly abs: string; readonly bytes: Buffer }> = [];
  for (const target of targets) {
    const quality = target.encoding === 'png' ? 100 : VARIANT_QUALITY_DEFAULT[target.encoding];
    const bytes = await encodeVariant(source.value, { widthPx: target.widthPx, encoding: target.encoding, quality, enlarge: true });
    if (!bytes.ok) {
      return bytes;
    }
    encoded.push({ abs: target.abs, bytes: bytes.value });
  }
  let replaced = 0;
  for (const file of encoded) {
    try {
      swapIn(file.abs, file.bytes, input.noteAppWrite);
    } catch (error: unknown) {
      return { ok: false, error: translateMain('error.images.stackPartial', { count: replaced, total: encoded.length, reason: String(error) }) };
    }
    replaced += 1;
  }
  return { ok: true, value: replaced };
}

async function stackTarget(projectPath: string, rel: string): Promise<Result<StackTarget, string>> {
  const abs = assetAbs(projectPath, rel);
  const name = path.basename(abs);
  const refusal = assetWriteRefusal(toPosix(path.relative(path.resolve(projectPath), abs)));
  if (refusal !== undefined) {
    return { ok: false, error: translateMainDescribed(refusal) };
  }
  const encoding = encodingOfExtension(path.extname(name).slice(1));
  if (encoding === undefined) {
    return { ok: false, error: translateMain('error.images.stackUnsupported', { name }) };
  }
  const current = readSource(abs);
  if (!current.ok) {
    return { ok: false, error: translateMain('error.assets.missing', { name }) };
  }
  const size = await readImageSize(current.value);
  if (!size.ok) {
    return size;
  }
  return { ok: true, value: { abs, name, widthPx: size.value.widthPx, heightPx: size.value.heightPx, encoding: encoding.encoding } };
}

// Each temporary file has its own name (process, a counter and random bytes), so two swaps never meet on one.
let swapCount = 0;

// Written beside the file and renamed over it, so a reader never sees half a picture. A failed write or rename leaves
// no temporary file behind, and the file itself as it was.
function swapIn(abs: string, bytes: Buffer, noteAppWrite: () => void): void {
  swapCount += 1;
  const temporary = `${abs}.stacki-${process.pid}-${swapCount}-${randomBytes(4).toString('hex')}.tmp`;
  const mode = fs.statSync(abs).mode & 0o777;
  // Two file events, the temporary file and the rename, are both this app's own.
  noteAppWrite();
  noteAppWrite();
  try {
    fs.writeFileSync(temporary, bytes, { flag: 'wx', mode });
    fs.renameSync(temporary, abs);
  } catch (error: unknown) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}
