// An upload into the Assets panel: files from the picker or dropped from the computer. When raster images are among
// them, the size dialog (AssetUploadDialog) asks first which widths, format and quality to write, then every file is
// sent in one go (main writes the images as `<name>-<width>.<ext>` and copies the rest unchanged). Without images, or
// where the host cannot encode (Studio, `canConvertAssets`), files are copied as they are, as before.
import { useCallback, useState, type ReactNode } from 'react';
import { canConvertAssets } from '../../ipc/editorEnvironment';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { ENCODABLE_IMAGE } from '../../../shared/properties/imageVariants';
import type { VariantUploadOptions } from '../../../shared/ipc/assetVariants';
import { importImageVariants, localFilePaths, pickAssetFiles, pickUploadAssets, uploadAssets } from './assetPanelBridge';
import { AssetUploadDialog } from './AssetCompressionDialog';
import { loadAssetUploadChoice, saveAssetUploadChoice } from './assetUploadPreferences';

type Toast = (message: string, kind: 'error' | 'success') => void;

interface PendingUpload {
  readonly destinationRel: string;
  readonly filePaths: readonly string[];
}

export interface AssetUploadFlow {
  /** Opens the system picker, then the size dialog when images were chosen. */
  readonly pick: (destinationRel: string) => Promise<void>;
  /** Uploads files dropped from the computer, through the size dialog when images are among them. */
  readonly drop: (destinationRel: string, files: readonly File[]) => Promise<void>;
  /** The dialog and the progress line, drawn by the panel. */
  readonly ui: ReactNode;
}

function isImagePath(filePath: string): boolean {
  return ENCODABLE_IMAGE.test(filePath);
}

export function useAssetUploadFlow(projectPath: string, showToast: Toast): AssetUploadFlow {
  const translate = useTranslate();
  const [pending, setPending] = useState<PendingUpload | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const send = useCallback(
    async (upload: PendingUpload, options: VariantUploadOptions, report: { readonly announce: boolean }): Promise<void> => {
      setBusy(true);
      try {
        const result = await importImageVariants(projectPath, upload.destinationRel, upload.filePaths, options);
        if (!result.ok) {
          showToast(result.error, 'error');
          return;
        }
        const { added, existing, failed } = result.value;
        if (failed.length > 0) {
          showToast(translate('assets.upload.failed', { names: failed.join(', ') }), 'error');
        }
        if (report.announce) {
          const existingText = existing > 0 ? ` ${translate('assets.upload.existing', { count: existing })}` : '';
          showToast(`${translate('assets.upload.done', { count: added })}${existingText}`, 'success');
        }
      } finally {
        setBusy(false);
      }
    },
    [projectPath, showToast, translate],
  );
  // Without images there is nothing to ask: the files are copied as they are, as a plain upload always was.
  const ask = useCallback(
    async (upload: PendingUpload): Promise<void> => {
      if (upload.filePaths.length === 0) {
        return;
      }
      if (upload.filePaths.some(isImagePath)) {
        setPending(upload);
        return;
      }
      await send(upload, loadAssetUploadChoice(projectPath), { announce: false });
    },
    [projectPath, send],
  );
  const drop = useCallback(
    async (destinationRel: string, files: readonly File[]): Promise<void> => {
      if (!canConvertAssets) {
        const result = await uploadAssets(projectPath, destinationRel, files);
        if (!result.ok) {
          showToast(result.error, 'error');
        }
        return;
      }
      await ask({ destinationRel, filePaths: localFilePaths(files) });
    },
    [ask, projectPath, showToast],
  );
  const pick = useCallback(
    async (destinationRel: string): Promise<void> => {
      // With no folder to name (no public/ yet) or no encoder, the host's own picker copies the files as before.
      if (!canConvertAssets || destinationRel === '') {
        const result = await pickUploadAssets(projectPath, destinationRel);
        if (!result.ok) {
          showToast(result.error, 'error');
        }
        return;
      }
      const picked = await pickAssetFiles(projectPath);
      if (!picked.ok) {
        showToast(picked.error, 'error');
        return;
      }
      await ask({ destinationRel, filePaths: picked.value });
    },
    [ask, projectPath, showToast],
  );
  const confirm = useCallback(
    (upload: PendingUpload, options: VariantUploadOptions): void => {
      setPending(undefined);
      saveAssetUploadChoice(projectPath, options);
      void send(upload, options, { announce: true });
    },
    [projectPath, send],
  );
  const imageCount = pending?.filePaths.filter(isImagePath).length ?? 0;
  const ui = (
    <>
      {busy && (
        <div className="asset-batch-progress" role="status">
          <span className="mini-spinner" /> {translate('assets.upload.progress')}
        </div>
      )}
      {pending !== undefined && (
        <AssetUploadDialog
          imageCount={imageCount}
          otherCount={pending.filePaths.length - imageCount}
          initial={loadAssetUploadChoice(projectPath)}
          onClose={() => setPending(undefined)}
          onUpload={(options) => confirm(pending, options)}
        />
      )}
    </>
  );
  return { pick, drop, ui };
}
