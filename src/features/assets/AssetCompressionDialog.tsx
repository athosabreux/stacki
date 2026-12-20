import Popup from '../../ui/Popup';
import { useId, useState } from 'react';
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { ImageFormat } from '../../../shared/ipc/assetConversion';
import { CloseIcon } from '../../ui/Icons';
import type { AssetFile } from './assetPaths';
import './assetStacks.css';
import type { Translator } from '../../lib/i18n/localeContext';
import { VARIANT_WIDTHS_MAX, type VariantUploadOptions } from '../../../shared/ipc/assetVariants';
import {
  VARIANT_FORMAT_CHOICES,
  VARIANT_WIDTH_PRESETS,
  VARIANT_WIDTH_PX_MAX,
  VARIANT_WIDTH_PX_MIN,
  defaultQuality,
  parseWidthText,
  type VariantFormatChoice,
} from '../../../shared/properties/imageVariants';

export default function AssetCompressionDialog({
  files,
  onClose,
  onCompress,
}: {
  readonly files: readonly AssetFile[];
  readonly onClose: () => void;
  readonly onCompress: (files: readonly AssetFile[], format: ImageFormat) => void;
}) {
  const translate = useTranslate();
  const [format, setFormat] = useState<ImageFormat>('avif');
  const titleId = useId();
  const targets = files.filter((file) => !file.name.toLowerCase().endsWith('.' + format));
  const skipped = files.length - targets.length;
  return (
    <Popup className="modal asset-compression-dialog" labelledBy={titleId} onClose={onClose} dismissible={true}>
      {({ close }) => (
        <>
          <div className="modal-header">
            <h2 id={titleId}>{translate('assets.compress.title', { count: files.length })}</h2>
            <button className="ghost" aria-label={translate('assets.compress.close')} onClick={close}>
              <CloseIcon size={16} />
            </button>
          </div>
          <div className="modal-body">
            <p>{translate('assets.compress.description')}</p>
            <CompressionFormats format={format} setFormat={setFormat} />
            {skipped > 0 && <p className="hint-text">{translate('assets.compress.skipped', { count: skipped })}</p>}
          </div>
          <div className="modal-footer">
            <button autoFocus onClick={close}>
              {translate('ui.cancel')}
            </button>
            <button className="primary" disabled={targets.length === 0} onClick={() => onCompress(targets, format)}>
              {translate('assets.compress.action')}
            </button>
          </div>
        </>
      )}
    </Popup>
  );
}

function CompressionFormats({ format, setFormat }: { readonly format: ImageFormat; readonly setFormat: (format: ImageFormat) => void }) {
  const translate = useTranslate();
  const radioName = useId();
  return (
    <fieldset>
      <legend>{translate('assets.compress.format')}</legend>
      {(['avif', 'webp'] as const).map((value) => (
        <label key={value}>
          <input type="radio" name={radioName} value={value} checked={format === value} onChange={() => setFormat(value)} />
          {/* i18n-ignore: image format names. */}
          {value === 'avif' ? 'AVIF' : 'WebP'}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The upload with sizes: which widths to write (presets and custom ones; a width wider than the picture is skipped,
 * shared/properties/imageVariants.ts), in which format and quality, and whether the original is kept too. Each width
 * becomes its own file, `<name>-<width>.<ext>`, so the files show as one stack. The last choice comes in as `initial`.
 */
export function AssetUploadDialog({
  imageCount,
  otherCount,
  initial,
  onClose,
  onUpload,
}: {
  readonly imageCount: number;
  readonly otherCount: number;
  readonly initial: VariantUploadOptions;
  readonly onClose: () => void;
  readonly onUpload: (options: VariantUploadOptions) => void;
}) {
  const translate = useTranslate();
  const titleId = useId();
  const [widthsPx, setWidthsPx] = useState<readonly number[]>(initial.widthsPx);
  const [format, setFormat] = useState<VariantFormatChoice>(initial.format);
  const [quality, setQuality] = useState(initial.quality);
  const [keepOriginal, setKeepOriginal] = useState(initial.keepOriginal);
  const chooseFormat = (next: VariantFormatChoice): void => {
    setFormat(next);
    setQuality(defaultQuality(next));
  };
  return (
    <Popup className="modal asset-compression-dialog asset-upload-dialog" labelledBy={titleId} onClose={onClose} dismissible={true}>
      {({ close }) => (
        <>
          <div className="modal-header">
            <h2 id={titleId}>{translate('assets.upload.title', { count: imageCount })}</h2>
            <button className="ghost" aria-label={translate('assets.upload.close')} onClick={close}>
              <CloseIcon size={16} />
            </button>
          </div>
          <div className="modal-body">
            <p>{translate('assets.upload.description')}</p>
            <UploadWidths widthsPx={widthsPx} onChange={setWidthsPx} />
            <UploadFormats format={format} onChange={chooseFormat} />
            <label className="asset-upload-quality">
              <span>{translate('assets.upload.quality', { quality })}</span>
              <input type="range" min={1} max={100} step={1} value={quality} onChange={(event) => setQuality(Number(event.currentTarget.value))} />
            </label>
            {format === 'original' && <p className="hint-text">{translate('assets.upload.pngLossless')}</p>}
            <label className="asset-upload-keep">
              <input type="checkbox" checked={keepOriginal} onChange={(event) => setKeepOriginal(event.currentTarget.checked)} />
              {translate('assets.upload.keepOriginal')}
            </label>
            {otherCount > 0 && <p className="hint-text">{translate('assets.upload.others', { count: otherCount })}</p>}
          </div>
          <div className="modal-footer">
            <button autoFocus onClick={close}>
              {translate('ui.cancel')}
            </button>
            <button className="primary" disabled={widthsPx.length === 0} onClick={() => onUpload({ widthsPx, format, quality, keepOriginal })}>
              {translate('assets.upload.action')}
            </button>
          </div>
        </>
      )}
    </Popup>
  );
}

function UploadWidths({ widthsPx, onChange }: { readonly widthsPx: readonly number[]; readonly onChange: (next: readonly number[]) => void }) {
  const translate = useTranslate();
  const [custom, setCustom] = useState('');
  const choices = [...new Set([...VARIANT_WIDTH_PRESETS, ...widthsPx])].sort((left, right) => left - right);
  const toggle = (widthPx: number): void => {
    onChange(widthsPx.includes(widthPx) ? widthsPx.filter((chosen) => chosen !== widthPx) : [...widthsPx, widthPx].sort((left, right) => left - right));
  };
  const customWidth = parseWidthText(custom);
  const add = (): void => {
    if (customWidth !== undefined && !widthsPx.includes(customWidth) && widthsPx.length < VARIANT_WIDTHS_MAX) {
      onChange([...widthsPx, customWidth].sort((left, right) => left - right));
    }
    setCustom('');
  };
  return (
    <fieldset>
      <legend>{translate('assets.upload.widths')}</legend>
      <div className="asset-upload-widths">
        {choices.map((widthPx) => (
          <label key={widthPx}>
            <input type="checkbox" checked={widthsPx.includes(widthPx)} onChange={() => toggle(widthPx)} />
            {/* i18n-ignore: a width in pixels. */}
            {`${widthPx}`}
          </label>
        ))}
      </div>
      <div className="asset-upload-custom">
        <input
          type="number"
          inputMode="numeric"
          min={VARIANT_WIDTH_PX_MIN}
          max={VARIANT_WIDTH_PX_MAX}
          placeholder={translate('assets.upload.customWidth')}
          aria-label={translate('assets.upload.customWidth')}
          value={custom}
          onChange={(event) => setCustom(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
        />
        <button type="button" disabled={customWidth === undefined} onClick={add}>
          {translate('assets.upload.addWidth')}
        </button>
      </div>
      {widthsPx.length === 0 && <p className="hint-text">{translate('assets.upload.noWidths')}</p>}
    </fieldset>
  );
}

function UploadFormats({ format, onChange }: { readonly format: VariantFormatChoice; readonly onChange: (next: VariantFormatChoice) => void }) {
  const translate = useTranslate();
  const radioName = useId();
  return (
    <fieldset>
      <legend>{translate('assets.upload.format')}</legend>
      {VARIANT_FORMAT_CHOICES.map((value) => (
        <label key={value}>
          <input type="radio" name={radioName} value={value} checked={format === value} onChange={() => onChange(value)} />
          {formatLabel(value, translate)}
        </label>
      ))}
    </fieldset>
  );
}

function formatLabel(choice: VariantFormatChoice, translate: Translator): string {
  switch (choice) {
    case 'avif':
      return 'AVIF'; // i18n-ignore: an image format's name.
    case 'webp':
      return 'WebP'; // i18n-ignore: an image format's name.
    case 'jpeg':
      return 'JPEG'; // i18n-ignore: an image format's name.
    case 'original':
      return translate('assets.upload.formatOriginal');
    default: {
      const exhaustive: never = choice;
      return exhaustive;
    }
  }
}
