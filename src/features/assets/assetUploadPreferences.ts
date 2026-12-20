/*
 * The upload dialog's last choice (widths, format, quality, keep the original), remembered per project like the
 * panel's view (assetViewPreferences.ts): a person's way of working, kept in this app's local storage, never in a
 * tracked `.stacki/` file. What storage holds is parsed with the IPC contract's own parser
 * (shared/ipc/assetVariants.ts), so a remembered choice is always one main accepts; anything else is the default.
 */
import { loadProjectPreference, saveProjectPreference, type PreferenceStorage, type ProjectPreferenceSpec } from '../../lib/projectPreference';
import { parseVariantUploadOptions, type VariantUploadOptions } from '../../../shared/ipc/assetVariants';
import { defaultQuality } from '../../../shared/properties/imageVariants';

export const ASSET_UPLOAD_KEY = 'stacki.assetsPanel.upload';

/** Projects whose choice is remembered; the least recently changed is forgotten first. */
export const ASSET_UPLOAD_PROJECTS_MAX = 50;

/** Two widths cover a phone and a large screen; AVIF is the smallest file at the same look. */
export const ASSET_UPLOAD_DEFAULT: VariantUploadOptions = { widthsPx: [800, 1600], format: 'avif', quality: defaultQuality('avif'), keepOriginal: false };

function parseChoice(stored: unknown): VariantUploadOptions | undefined {
  try {
    return parseVariantUploadOptions(stored);
  } catch {
    return undefined;
  }
}

const SPEC: ProjectPreferenceSpec<VariantUploadOptions> = { storageKey: ASSET_UPLOAD_KEY, projectsMax: ASSET_UPLOAD_PROJECTS_MAX, parseValue: parseChoice };

export function loadAssetUploadChoice(project: string, storage?: PreferenceStorage): VariantUploadOptions {
  return loadProjectPreference(SPEC, project, storage) ?? ASSET_UPLOAD_DEFAULT;
}

export function saveAssetUploadChoice(project: string, choice: VariantUploadOptions, storage?: PreferenceStorage): void {
  saveProjectPreference(SPEC, project, choice, storage);
}
