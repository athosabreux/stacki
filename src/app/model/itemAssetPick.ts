// A project file from src/ picked for an image inside a list or object prop (`slides={[{ image: hero2, … }]}`), as one
// edit: the prop's literal with the field naming the import, and the frontmatter import it needs. This is what
// app.setAssetProp does for a single image prop, applied to a field inside the literal (itemAssetTarget.ts says where).
//
//   - The import is reused when the page already imports that file (with the same path, as a default import), so
//     picking hero-1 again never adds a second `import hero1_2`.
//   - A new import is named after the file (assetBindingName), clear of every name the frontmatter already declares
//     or imports, so `hero2` becomes `hero2_2` beside a `const hero2`.
//   - An import the replaced image leaves with nothing pointing at it is removed, as a single prop's is
//     (withPrunedImports): only imports of images and components, and only when no tag, prop or line of code names it.
//
// Pure: the caller resolves the import path on disk (findImportPath) and commits the gesture.

import type { EditorModel } from '../../editor/pageView';
import type { EditGesture } from '../../editor/pageEdits';
import type { PropPlacements } from '../../editor/editGestures';
import { frontmatterGesture, propsGesture, sequence } from '../../editor/editGestures';
import { findEditorNodeById } from '../../editor/pageState';
import { namesInScope } from '../../editor/dataScope';
import { assert } from '../../../shared/core/assert';
import { assetBindingName } from '../../../shared/properties/componentDefaultValues';
import type { AssetReference } from '../../ui/AssetField';
import { literalWithCode, type ItemPath } from '../../features/props/itemAssetTarget';
import { frontmatterOf, withPrunedImports } from './pageModelGestures';

export interface ItemAssetPick {
  readonly nodeId: string;
  readonly propName: string;
  /** The prop's literal as the editor would write it now, and the field inside it (itemAssetTarget.ts). */
  readonly base: string;
  readonly path: ItemPath;
  readonly reference: AssetReference;
  /** The import specifier the page reaches the file by (chooseImportPath), and the file, for the import's name. */
  readonly spec: string;
  readonly rel: string;
  readonly placements?: PropPlacements | undefined;
}

/**
 * What the prop holds now, as the page model says: its value as written, or undefined where it is not set (or the node
 * is gone). The host compares it before and after it looks the import path up on disk, so a pick never writes a literal
 * over an edit made to the prop in that time.
 */
export function propSnapshot(model: EditorModel, nodeId: string, propName: string): string | undefined {
  const value = findEditorNodeById(model.nodes, nodeId)?.props?.[propName];
  return value === undefined ? undefined : JSON.stringify(value);
}

/** The edit that writes the pick, or undefined when the node is gone or the literal cannot take the field. */
export function itemAssetGesture(model: EditorModel, pick: ItemAssetPick): EditGesture | undefined {
  const node = findEditorNodeById(model.nodes, pick.nodeId);
  if (node === undefined) {
    return undefined;
  }
  assert(node.id === pick.nodeId, 'itemAssetGesture: the node found is the one named');
  const reused = model.imports.find((entry) => entry.named !== true && entry.typeOnly !== true && entry.path === pick.spec)?.name;
  const binding = reused ?? assetBindingName(pick.rel, namesInScope(model.extraFrontmatter, model.imports));
  const literal = literalWithCode(pick.base, pick.path, pick.reference === 'url' ? `${binding}.src` : binding);
  if (literal === undefined) {
    return undefined;
  }
  const options = { coalesceKey: undefined, urgency: true };
  const prop = propsGesture(pick.nodeId, { [pick.propName]: { type: 'expr', value: literal } }, { ...options, placements: pick.placements });
  const imported = (current: EditorModel): EditorModel => {
    const imports = reused === undefined ? [...current.imports, { name: binding, path: pick.spec, quote: "'" }] : current.imports;
    // The image this one replaced may leave its import with nothing pointing at it.
    return withPrunedImports({ ...current, imports });
  };
  const afterProp = prop.apply(model);
  const changed = frontmatterOf(imported(afterProp)) !== frontmatterOf(afterProp);
  return changed ? sequence(prop, frontmatterGesture(afterProp, options, imported)) : prop;
}
