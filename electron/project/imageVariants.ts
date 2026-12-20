// Writing size variants: a stack replacement rewrites every file of a stack of size variants
// (shared/properties/imageVariants.ts reads their names) from one new picture at each file's own width and format,
// under the same names, so every reference keeps working. It encodes every file before it writes any, then swaps each
// in through a temporary file.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Result } from '../../shared/core/result';
import { VARIANT_QUALITY_DEFAULT, encodingOfExtension, type VariantEncoding } from '../../shared/properties/imageVariants';
import { assert } from '../../shared/core/assert';
import { translateMain, translateMainDescribed } from '../lib/mainLocale';
import { toPosix } from '../lib/mainHelpers';
import { assetAbs, assetWriteRefusal } from './assetFiles';
import { encodeVariant, IMAGE_BYTES_MAX, readImageWidth } from './imageEncoder';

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

interface StackTarget {
  readonly abs: string;
  readonly widthPx: number;
  readonly encoding: VariantEncoding;
}

/**
 * Rewrites every file of a stack from `sourcePath`: each at the width it has now and in the format its extension
 * names, under its own name. Every file is checked and encoded before the first one is written, so a failure
 * (an SVG in the stack, an unreadable file) changes nothing.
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
  const encoded: Array<{ readonly abs: string; readonly bytes: Buffer }> = [];
  for (const target of targets) {
    const quality = target.encoding === 'png' ? 100 : VARIANT_QUALITY_DEFAULT[target.encoding];
    const bytes = await encodeVariant(source.value, { widthPx: target.widthPx, encoding: target.encoding, quality, enlarge: true });
    if (!bytes.ok) {
      return bytes;
    }
    encoded.push({ abs: target.abs, bytes: bytes.value });
  }
  for (const file of encoded) {
    swapIn(file.abs, file.bytes, input.noteAppWrite);
  }
  return { ok: true, value: encoded.length };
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
  const width = await readImageWidth(current.value);
  if (!width.ok) {
    return width;
  }
  return { ok: true, value: { abs, widthPx: width.value, encoding: encoding.encoding } };
}

// Written beside the file and renamed over it, so a reader never sees half a picture.
function swapIn(abs: string, bytes: Buffer, noteAppWrite: () => void): void {
  const temporary = `${abs}.stacki-${process.pid}.tmp`;
  const mode = fs.statSync(abs).mode & 0o777;
  // Two file events, the temporary file and the rename, are both this app's own.
  noteAppWrite();
  noteAppWrite();
  fs.writeFileSync(temporary, bytes, { flag: 'wx', mode });
  try {
    fs.renameSync(temporary, abs);
  } catch (error: unknown) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}
