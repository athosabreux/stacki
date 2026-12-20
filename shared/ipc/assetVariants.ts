// The IPC contract of an upload with sizes (`assets:importVariants`) and of replacing a whole stack of size variants
// (`assets:replaceStack`): the choices the upload dialog sends, checked once here so main can trust them.
import { boolean, count, list, object, pathText } from '../core/boundary';
import { isFormatChoice, VARIANT_WIDTH_PX_MAX, VARIANT_WIDTH_PX_MIN, type VariantFormatChoice } from '../properties/imageVariants';

/**
 * Widths one upload may ask for. A dialog choice, not project content: each width is one encode per image, and the
 * payload comes over IPC, so it is bounded here (AGENTS.md §10). The dialog offers five presets plus custom ones.
 */
export const VARIANT_WIDTHS_MAX = 64;

export interface VariantUploadOptions {
  readonly widthsPx: readonly number[];
  readonly format: VariantFormatChoice;
  /** 1 to 100; PNG ignores it (lossless). */
  readonly quality: number;
  readonly keepOriginal: boolean;
}

export function parseVariantWidth(input: unknown): number {
  const value = count(input);
  if (value < VARIANT_WIDTH_PX_MIN || value > VARIANT_WIDTH_PX_MAX) {
    throw new Error(`Width must be between ${VARIANT_WIDTH_PX_MIN} and ${VARIANT_WIDTH_PX_MAX} px.`);
  }
  return value;
}

export function parseVariantQuality(input: unknown): number {
  const value = count(input);
  if (value < 1 || value > 100) {
    throw new Error('Quality must be between 1 and 100.');
  }
  return value;
}

export function parseVariantFormat(input: unknown): VariantFormatChoice {
  if (!isFormatChoice(input)) {
    throw new Error('Format must be avif, webp, jpeg or original.');
  }
  return input;
}

export function parseVariantUploadOptions(input: unknown): VariantUploadOptions {
  const value = object({ widthsPx: list(parseVariantWidth), format: parseVariantFormat, quality: parseVariantQuality, keepOriginal: boolean })(input);
  if (value.widthsPx.length === 0 || value.widthsPx.length > VARIANT_WIDTHS_MAX) {
    throw new Error(`Choose between 1 and ${VARIANT_WIDTHS_MAX} widths.`);
  }
  const widthsPx = [...new Set(value.widthsPx)].sort((left, right) => left - right);
  return { widthsPx, format: value.format, quality: value.quality, keepOriginal: value.keepOriginal };
}

/** What an upload with sizes wrote: files written, names that already existed and were left alone, and sources that failed. */
export const parseVariantImportResult = object({ added: count, existing: count, failed: list(pathText) });
export type VariantImportResult = ReturnType<typeof parseVariantImportResult>;

/** Files a stack replacement rewrote; zero when the picker was cancelled. */
export const parseStackReplaceResult = object({ replaced: count });
export type StackReplaceResult = ReturnType<typeof parseStackReplaceResult>;
