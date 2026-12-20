// The picture a list row of a connected CMS shows in place of its type icon, as Sanity Studio's rows do: the image its
// schema's `preview.select.media` names (a gallery's `mediaBlock` is pictured by its `asset`), or the item itself when
// the list holds images. Only an image asset is pictured; a file, or a path that runs through a reference to another
// document, gives no picture, so a row never asks the network for anything but an image thumbnail.
import { remoteList, remoteObject, type RemoteType, type RemoteValue } from '../../../shared/properties/cmsRemoteSchema';
import type { RemoteAsset } from '../../../shared/properties/cmsRemote';

// Sanity writes an image's id, size and format into its asset id: `image-<id>-<width>x<height>-<ext>`.
const IMAGE_REF = /^image-([A-Za-z0-9]+)-(\d{1,5})x(\d{1,5})-([a-z0-9]+)$/;
// Where Sanity serves a project's images: `https://cdn.sanity.io/images/<projectId>/<dataset>/`.
const SANITY_IMAGES = /^https:\/\/cdn\.sanity\.io\/images\/([a-z0-9]+)\/([a-z0-9_-]+)\//;

/** The image asset a row is pictured by, as its id (`image-…`), when it has one. */
export function rowImageRef(item: RemoteValue, member: RemoteType): string | undefined {
  if (member.kind === 'image') {
    return imageRefIn(item);
  }
  const media = member.kind === 'object' ? member.preview?.media : undefined;
  return media === undefined ? undefined : imageRefIn(valueAt(item, media));
}

/**
 * The address of an image asset: the one the document's load found for it, else the one Sanity's image CDN serves
 * it at, built from its id and the project and dataset another image of the same document is served from.
 */
export function imageAssetURL(ref: string, assets: ReadonlyMap<string, RemoteAsset>): string | undefined {
  const known = assets.get(ref)?.url;
  if (known !== undefined) {
    return known;
  }
  const parts = IMAGE_REF.exec(ref);
  if (parts === null) {
    return undefined;
  }
  const [, id, width, height, ext] = parts;
  for (const asset of assets.values()) {
    const place = SANITY_IMAGES.exec(asset.url);
    if (place !== null) {
      return `https://cdn.sanity.io/images/${place[1] ?? ''}/${place[2] ?? ''}/${id ?? ''}-${width ?? ''}x${height ?? ''}.${ext ?? ''}`;
    }
  }
  return undefined;
}

/** The file name an image asset was uploaded as, when the load found one (Sanity's `originalFilename`). */
export function imageFileName(ref: string, assets: ReadonlyMap<string, RemoteAsset>): string | undefined {
  const name = assets.get(ref)?.filename;
  // A load that found no file name names the asset by its id, which is no name a person gave it.
  return name === undefined || name === ref || name.trim() === '' ? undefined : name;
}

// An image value (`{ asset: { _ref } }`) or an asset reference itself (`{ _ref }`, from a path ending in `.asset`).
function imageRefIn(value: RemoteValue | undefined): string | undefined {
  const object = remoteObject(value);
  const own = object?.['_ref'];
  const ref = typeof own === 'string' ? own : remoteObject(object?.['asset'])?.['_ref'];
  return typeof ref === 'string' && IMAGE_REF.test(ref) ? ref : undefined;
}

// The value a preview path names in an item: field steps and list places (`photos.0`). A step into a reference to
// another document stops there, since what it points at is not in the item.
function valueAt(item: RemoteValue, path: string): RemoteValue | undefined {
  let value: RemoteValue | undefined = item;
  for (const step of path.split('.')) {
    const list = remoteList(value);
    if (list !== undefined) {
      value = /^\d+$/.test(step) ? list[Number(step)] : undefined;
      continue;
    }
    const object = remoteObject(value);
    if (object === undefined || (typeof object['_ref'] === 'string' && !IMAGE_REF.test(object['_ref']))) {
      return undefined;
    }
    value = object[step];
  }
  return value;
}
