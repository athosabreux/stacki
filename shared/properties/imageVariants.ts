// Size variants of one image as names: `hero-400.avif`, `hero-800w.webp`, `logo@2x.png` and `hero.jpg` are all
// the image "hero"/"logo" at one size or in one format. The Assets panel stacks them (src/features/assets/assetStacks.ts),
// an upload with sizes names its files this way (`<name>-<width>.<ext>`, planVariantOutputs), and replacing a whole
// stack keeps every name (electron/project/imageVariants.ts).
//
// Pure, so the panel, the main process and the tests share one reading of a name. A name is only ever read, never
// trusted: anything that does not look like a variant is an original (no suffix), so an odd name costs nothing.
//
// A bare number at the end (`-800`, `_800`, no `w` and no `@Nx`) is the weakest sign: camera names (`IMG_1234.jpg`)
// and years (`team-2024.jpg`) end in numbers too. So a bare number is a width only when it is 16 to 16384 and not a
// year (1900 to 2100), and a stack made only of bare numbers without an original must look like widths
// (src/features/assets/assetStacks.ts, `looksLikeWidths`). What remains ambiguous is only ever shown as a stack;
// rewriting a whole stack also needs every file to have the same aspect ratio (`sameAspectRatio`).
import { assert } from '../core/assert';

/** Extensions an image variant can have. SVG and GIF stack with their siblings but are never encoded. */
const VARIANT_IMAGE_EXT = /^(png|jpe?g|webp|avif|gif|tiff?|svg)$/i;

/** The widths a suffix may name; smaller or larger numbers are part of the name (`icon-2.png`, `id-123456.png`). */
export const VARIANT_WIDTH_PX_MIN = 16;
export const VARIANT_WIDTH_PX_MAX = 16_384;

export type VariantSize =
  | { readonly kind: 'original' }
  /** `explicit`: written `-800w`; a bare `-800`/`_800` is not, and is held to stricter rules. */
  | { readonly kind: 'width'; readonly widthPx: number; readonly explicit: boolean }
  | { readonly kind: 'density'; readonly factor: number };

export interface VariantName {
  /** The name without its size suffix or extension: `hero` for `hero-800.avif`. */
  readonly base: string;
  /** The extension as written, without the dot. */
  readonly extension: string;
  readonly size: VariantSize;
}

const WIDTH_DESCRIPTOR_SUFFIX = /^(.+?)[-_](\d{1,5})w$/i;
const DENSITY_SUFFIX = /^(.+?)@(\d{1,2}(?:\.\d{1,2})?)x$/i;
const WIDTH_SUFFIX = /^(.+?)[-_](\d{1,5})$/;

/** How a file name reads as an image variant, or undefined when it is not an image a stack can hold. */
export function parseVariantName(name: string): VariantName | undefined {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) {
    return undefined;
  }
  const stem = name.slice(0, dot);
  const extension = name.slice(dot + 1);
  if (!VARIANT_IMAGE_EXT.test(extension)) {
    return undefined;
  }
  const widthDescriptor = WIDTH_DESCRIPTOR_SUFFIX.exec(stem);
  if (widthDescriptor?.[1] !== undefined && widthDescriptor[2] !== undefined && plausibleWidth(Number(widthDescriptor[2]))) {
    return { base: widthDescriptor[1], extension, size: { kind: 'width', widthPx: Number(widthDescriptor[2]), explicit: true } };
  }
  const density = DENSITY_SUFFIX.exec(stem);
  if (density?.[1] !== undefined && density[2] !== undefined && Number(density[2]) > 0) {
    return { base: density[1], extension, size: { kind: 'density', factor: Number(density[2]) } };
  }
  const width = WIDTH_SUFFIX.exec(stem);
  if (width?.[1] !== undefined && width[2] !== undefined && plausibleWidth(Number(width[2])) && !looksLikeYear(width[2])) {
    return { base: width[1], extension, size: { kind: 'width', widthPx: Number(width[2]), explicit: false } };
  }
  return { base: stem, extension, size: { kind: 'original' } };
}

/** `2024` in `team-2024.jpg` is a year, not a width: four digits from 1900 to 2100. */
const YEAR_MIN = 1900;
const YEAR_MAX = 2100;
function looksLikeYear(digits: string): boolean {
  const value = Number(digits);
  return digits.length === 4 && value >= YEAR_MIN && value <= YEAR_MAX;
}

function plausibleWidth(widthPx: number): boolean {
  return Number.isSafeInteger(widthPx) && widthPx >= VARIANT_WIDTH_PX_MIN && widthPx <= VARIANT_WIDTH_PX_MAX;
}

/** A width typed into the upload dialog, or undefined while the box holds anything the encoder cannot write. */
export function parseWidthText(input: string): number | undefined {
  const trimmed = input.trim();
  if (!/^\d{1,5}$/.test(trimmed)) {
    return undefined;
  }
  const value = Number(trimmed);
  return plausibleWidth(value) ? value : undefined;
}

/** The key that files of one stack share: the folder and the base name, case-blind (`Hero.jpg` beside `hero-800.avif`). */
export function variantStackKey(parent: string, name: VariantName): string {
  return `${parent}/${name.base.toLowerCase()}`;
}

/** A short label for a variant's size: `800w`, `@2x`, or undefined for the original (the caller names that). */
export function variantSizeLabel(size: VariantSize): string | undefined {
  switch (size.kind) {
    case 'original':
      return undefined;
    case 'width':
      return `${size.widthPx}w`;
    case 'density':
      return `@${size.factor}x`;
    default: {
      const exhaustive: never = size;
      return exhaustive;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Output naming for an upload with sizes, and the formats it writes.

/** What an upload can write: a format, or each image in its own. */
export const VARIANT_FORMAT_CHOICES = ['avif', 'webp', 'jpeg', 'original'] as const;
export type VariantFormatChoice = (typeof VARIANT_FORMAT_CHOICES)[number];

/** The encoders an upload or a stack replacement runs. */
export type VariantEncoding = 'avif' | 'webp' | 'jpeg' | 'png';

/** Quality a format starts at: what keeps a photo looking the same at the smallest size, per codec. */
export const VARIANT_QUALITY_DEFAULT: Readonly<Record<Exclude<VariantEncoding, 'png'>, number>> = { avif: 62, webp: 75, jpeg: 80 };

/** The widths the upload dialog offers as presets. */
export const VARIANT_WIDTH_PRESETS: readonly number[] = [400, 800, 1200, 1600, 2400];

/** Raster images the encoder reads; anything else is uploaded unchanged. */
export const ENCODABLE_IMAGE = /\.(png|jpe?g|webp|avif|tiff?)$/i;

export function isFormatChoice(input: unknown): input is VariantFormatChoice {
  return VARIANT_FORMAT_CHOICES.some((choice) => choice === input);
}

/** The quality a format choice starts at (PNG is lossless, so "keep format" starts at JPEG's for the lossy ones). */
export function defaultQuality(choice: VariantFormatChoice): number {
  return choice === 'original' ? VARIANT_QUALITY_DEFAULT.jpeg : VARIANT_QUALITY_DEFAULT[choice];
}

/** The encoder and extension for a file with this extension, or undefined when the encoder cannot write it. */
export function encodingOfExtension(extension: string): { readonly encoding: VariantEncoding; readonly extension: string } | undefined {
  const lower = extension.toLowerCase();
  switch (lower) {
    case 'avif':
    case 'webp':
    case 'png':
      return { encoding: lower, extension };
    case 'jpg':
    case 'jpeg':
      return { encoding: 'jpeg', extension };
    default:
      return undefined;
  }
}

/** The encoder and extension an upload writes for a source with this extension. TIFF has no web use, so it becomes JPEG. */
export function outputEncoding(choice: VariantFormatChoice, sourceExtension: string): { readonly encoding: VariantEncoding; readonly extension: string } {
  switch (choice) {
    case 'avif':
      return { encoding: 'avif', extension: 'avif' };
    case 'webp':
      return { encoding: 'webp', extension: 'webp' };
    case 'jpeg':
      return { encoding: 'jpeg', extension: 'jpg' };
    case 'original': {
      const own = encodingOfExtension(sourceExtension);
      return own === undefined ? { encoding: 'jpeg', extension: 'jpg' } : { encoding: own.encoding, extension: own.extension.toLowerCase() };
    }
    default: {
      const exhaustive: never = choice;
      return exhaustive;
    }
  }
}

export interface VariantOutput {
  readonly name: string;
  readonly widthPx: number;
  readonly encoding: VariantEncoding;
}

export interface VariantPlan {
  readonly outputs: readonly VariantOutput[];
  /** The source's own name when it is kept beside the sizes. */
  readonly original: string | undefined;
}

/**
 * The files an upload writes for one image: one `<base>-<width>.<ext>` per chosen width that is not wider than the
 * image (never enlarged), smallest first, and the original under its own name when it is kept. When every chosen
 * width is wider than the image, the image is written once at its own width, so an upload never lands nothing.
 * `<base>` is the source's name without a size suffix it already had: a `-1600w` or `@2x` always, a bare `-1600` only
 * when the image really is that wide (`hero-1600.jpg` at 1600 px gives `hero-800.avif`; `IMG_1234.jpg` keeps its
 * number, so two camera photos never share `IMG-800.avif`).
 */
export function planVariantOutputs(input: {
  readonly sourceName: string;
  readonly sourceWidthPx: number;
  readonly widthsPx: readonly number[];
  readonly format: VariantFormatChoice;
  readonly keepOriginal: boolean;
}): VariantPlan {
  assert(Number.isSafeInteger(input.sourceWidthPx), 'A source width is whole pixels');
  assert(input.sourceWidthPx > 0, 'A source image has a width');
  const dot = input.sourceName.lastIndexOf('.');
  const stem = dot > 0 ? input.sourceName.slice(0, dot) : input.sourceName;
  const sourceExtension = dot > 0 ? input.sourceName.slice(dot + 1) : '';
  const base = sourceBase(input.sourceName, input.sourceWidthPx) ?? stem;
  const { encoding, extension } = outputEncoding(input.format, sourceExtension);
  const fitting = [...new Set(input.widthsPx)].filter((widthPx) => widthPx > 0 && widthPx <= input.sourceWidthPx).sort((left, right) => left - right);
  const widths = fitting.length > 0 ? fitting : [input.sourceWidthPx];
  const outputs = widths.map((widthPx) => ({ name: `${base}-${widthPx}.${extension}`, widthPx, encoding }));
  assert(outputs.length > 0, 'An upload writes at least one size');
  assert(new Set(outputs.map((output) => output.name)).size === outputs.length, 'Every size has its own name');
  const original = input.keepOriginal && !outputs.some((output) => output.name === input.sourceName) ? input.sourceName : undefined;
  return { outputs, original };
}

function sourceBase(sourceName: string, sourceWidthPx: number): string | undefined {
  const parsed = parseVariantName(sourceName);
  if (parsed === undefined) {
    return undefined;
  }
  const { size } = parsed;
  const strip = size.kind === 'density' || (size.kind === 'width' && (size.explicit || size.widthPx === sourceWidthPx));
  return strip ? parsed.base : undefined;
}

/** Relative difference two aspect ratios may have and still be one picture at two sizes (rounding to whole pixels). */
export const ASPECT_RATIO_TOLERANCE = 0.02;

/**
 * Whether every size has the aspect ratio of the first, within rounding: a height may differ from the one the first
 * file's ratio predicts by 2 % or 1.5 px, whichever is larger (a 16 px wide variant rounds by up to half a pixel).
 * An empty list or any size without pixels is not a stack of one picture.
 */
export function sameAspectRatio(sizes: readonly { readonly widthPx: number; readonly heightPx: number }[]): boolean {
  const first = sizes[0];
  if (first === undefined || sizes.some((size) => !(size.widthPx > 0 && size.heightPx > 0))) {
    return false;
  }
  return sizes.every((size) => {
    const expected = (size.widthPx * first.heightPx) / first.widthPx;
    return Math.abs(size.heightPx - expected) <= Math.max(1.5, ASPECT_RATIO_TOLERANCE * expected);
  });
}
