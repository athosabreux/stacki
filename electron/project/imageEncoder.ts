import sharp from 'sharp';
import type { ImageFormat } from '../../shared/ipc/assetConversion';
import type { VariantEncoding } from '../../shared/properties/imageVariants';
import type { Result } from '../../shared/core/result';
import { translateMain } from '../lib/mainLocale';

export const IMAGE_BYTES_MAX = 50 * 1024 * 1024;
const IMAGE_PIXELS_MAX = 40_000_000;

// Chromium canvas does not guarantee AVIF encoding. Sharp provides both codecs,
// orientation handling and decode limits, with a portable WASM packaging fallback.
export async function encodeImage(bytes: Buffer, format: ImageFormat): Promise<Result<Buffer, string>> {
  if (bytes.length > IMAGE_BYTES_MAX) {
    return { ok: false, error: translateMain('error.images.tooLarge') };
  }
  try {
    const input = sharp(bytes, { limitInputPixels: IMAGE_PIXELS_MAX, failOn: 'warning' });
    const metadata = await input.metadata();
    if ((metadata.pages ?? 1) > 1) {
      return { ok: false, error: translateMain('error.images.animated') };
    }
    if (!metadata.width || !metadata.height) {
      return { ok: false, error: translateMain('error.images.dimensionsUnreadable') };
    }
    const rotated = metadata.orientation !== undefined && metadata.orientation >= 5;
    const width = Math.max(1, Math.round((rotated ? metadata.height : metadata.width) * 0.95));
    const height = Math.max(1, Math.round((rotated ? metadata.width : metadata.height) * 0.95));
    const output = input
      .rotate()
      .resize(width, height, { fit: 'fill', withoutEnlargement: true })
      .toFormat(format, { quality: 95, effort: 2 })
      .timeout({ seconds: 30 });
    const result = await output.toBuffer();
    if (result.length > IMAGE_BYTES_MAX) {
      return { ok: false, error: translateMain('error.images.convertedTooLarge') };
    }
    return { ok: true, value: result };
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** The upright size of an image (EXIF orientation applied), or an error a person can read. */
export async function readImageSize(bytes: Buffer): Promise<Result<{ readonly widthPx: number; readonly heightPx: number }, string>> {
  if (bytes.length > IMAGE_BYTES_MAX) {
    return { ok: false, error: translateMain('error.images.tooLarge') };
  }
  try {
    const metadata = await sharp(bytes, { limitInputPixels: IMAGE_PIXELS_MAX, failOn: 'warning' }).metadata();
    if ((metadata.pages ?? 1) > 1) {
      return { ok: false, error: translateMain('error.images.animated') };
    }
    if (!metadata.width || !metadata.height) {
      return { ok: false, error: translateMain('error.images.dimensionsUnreadable') };
    }
    const rotated = metadata.orientation !== undefined && metadata.orientation >= 5;
    return {
      ok: true,
      value: rotated ? { widthPx: metadata.height, heightPx: metadata.width } : { widthPx: metadata.width, heightPx: metadata.height },
    };
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** The upright width of an image, or an error a person can read. */
export async function readImageWidth(bytes: Buffer): Promise<Result<number, string>> {
  const size = await readImageSize(bytes);
  return size.ok ? { ok: true, value: size.value.widthPx } : size;
}

/**
 * One size of an image (shared/properties/imageVariants.ts): turned upright, scaled to `widthPx` keeping its aspect
 * ratio, and written in `encoding`. An upload never enlarges (`enlarge: false`); a stack replacement does, because a
 * file named `hero-1600` must stay 1600 px wide for every `srcset` that says so.
 */
export async function encodeVariant(
  bytes: Buffer,
  options: { readonly widthPx: number; readonly encoding: VariantEncoding; readonly quality: number; readonly enlarge: boolean },
): Promise<Result<Buffer, string>> {
  if (bytes.length > IMAGE_BYTES_MAX) {
    return { ok: false, error: translateMain('error.images.tooLarge') };
  }
  try {
    const pipeline = sharp(bytes, { limitInputPixels: IMAGE_PIXELS_MAX, failOn: 'warning' })
      .rotate()
      .resize({ width: options.widthPx, withoutEnlargement: !options.enlarge });
    const encoded = encodeAs(pipeline, options.encoding, options.quality).timeout({ seconds: 60 });
    const result = await encoded.toBuffer();
    if (result.length > IMAGE_BYTES_MAX) {
      return { ok: false, error: translateMain('error.images.convertedTooLarge') };
    }
    return { ok: true, value: result };
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function encodeAs(pipeline: ReturnType<typeof sharp>, encoding: VariantEncoding, quality: number): ReturnType<typeof sharp> {
  switch (encoding) {
    case 'avif':
      return pipeline.avif({ quality, effort: 4 });
    case 'webp':
      return pipeline.webp({ quality, effort: 4 });
    case 'jpeg':
      return pipeline.jpeg({ quality, mozjpeg: true });
    case 'png':
      // Lossless: quality has no meaning for PNG, so the smallest lossless file is written.
      return pipeline.png({ compressionLevel: 9, effort: 7 });
    default: {
      const exhaustive: never = encoding;
      return exhaustive;
    }
  }
}
