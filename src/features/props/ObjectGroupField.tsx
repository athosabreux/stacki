// A prop whose type is an object of plain fields, edited as a list of one item: `scene: { src: ImageMetadata; alt?:
// string }` is drawn the way a list prop's item is (ListField.tsx), one row that reads as the item, and a click on it
// opens the item's fields: an image picker (Asset | URL, with its thumbnail), a text box, a link setter for an `href`.
// It holds one item, so there is nothing to add and nothing to reorder: no Add item, no drag handle (owner decision,
// December 2026). Each field is the control its kind takes, drawn by the list item editor's own field, so a field binds
// to data and goes to code with `{}` as any prop does.
//
// The value is written back as one object literal (objectGroupValue.ts): the file's keys keep their order, keys the
// type does not name are kept, and a field nobody gave is left out rather than written empty. The row's bin unsets the
// prop.

import type { Attr } from '../../../shared/page/pageNode';
import { assert } from '../../../shared/core/assert';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { reportActionToast } from '../../ui/errorNotices';
import ListField from './ListField';
import { itemAssetPicker, type PickItemAsset } from './itemAssetTarget';
import { arrayItems, arrayText, type ItemField } from './arrayValue';
import { conformedItem, type ItemShapeField } from './listItemShape';
import { objectGroupFieldsOf, objectGroupText, requiredMembers } from './objectGroupValue';
import type { PropControlState } from './propFieldModel';
import './objectGroupField.css';

export interface ObjectGroupFieldProps {
  readonly state: PropControlState;
  readonly shape: readonly ItemShapeField[];
  /** The value's fields, as the file wrote them (objectGroupFieldsOf). */
  readonly original: readonly ItemField[];
}

export default function ObjectGroupField({ state, shape, original }: ObjectGroupFieldProps) {
  assert(shape.length > 0, 'ObjectGroupField: the type names a field');
  const translate = useTranslate();
  const { field, onChange, label } = state;
  const quote = original.find((own) => own.quote !== undefined)?.quote ?? '"';
  const required = requiredMembers(field.shape);
  // The item shows every declared field; a blank is only on screen until it is given.
  const fields = conformedItem({ fields: original }, shape, quote).fields ?? [];
  // The object literal the list's one item writes; undefined when the bin took the item away (the prop is unset).
  const literalOf = (text: string): string | undefined => {
    const item = arrayItems(text, 0, 'bindable')?.[0];
    return item?.fields === undefined ? undefined : objectGroupText(item.fields, original, shape, required, quote);
  };
  return (
    <div className="props-field">
      {label}
      <div className="object-group" role="group" aria-label={field.name}>
        <ListField
          layout="one-item"
          value={arrayText([{ fields }])}
          itemShape={shape}
          requiredFields={required}
          itemsMax={1}
          projectPath={state.assetContext?.projectPath}
          filePath={state.assetContext?.filePath}
          bindContext={state.bindContext}
          dataContext={state.dataContext}
          linkContext={state.linkContext}
          onPickItemAsset={objectPicker(state, original, shape, required, quote, () => {
            reportActionToast(translate('props.list.imageNotWritten'), 'warning', []);
          })}
          onChange={(text, immediate) => {
            const next = literalOf(text);
            // Closing the item writes it back as it is; the same value is no edit, and no step to undo.
            if ((next ?? '').trim() !== state.valueText.trim()) {
              const value: Attr | undefined = next === undefined ? undefined : { type: 'expr', value: next };
              onChange(value, immediate);
            }
          }}
        />
      </div>
    </div>
  );
}

// A pick in the one item, as the object prop's: the item's array (`[{ … }]`, path `[0, …]`) becomes the object literal
// this field writes (objectGroupText), and the path starts at its own fields.
function objectPicker(
  state: PropControlState,
  original: readonly ItemField[],
  shape: readonly ItemShapeField[],
  required: ReadonlySet<string>,
  quote: string,
  refused: () => void,
): PickItemAsset | undefined {
  const pick = itemAssetPicker(state.assetContext?.onPickItemAsset, state.field.name);
  if (pick === undefined) {
    return undefined;
  }
  return (target, picked) => {
    const [index, ...path] = target.path;
    assert(index === 0, 'objectPicker: an object prop is a list of one item');
    const fields = arrayItems(target.base, 0, 'bindable')?.[0]?.fields;
    if (fields === undefined || path.length === 0) {
      refused();
      return;
    }
    // Nothing given yet: the picture is the object's first field.
    const base = objectGroupText(fields, original, shape, required, quote) ?? '{}';
    pick({ base, path, held: target.held }, picked);
  };
}

/** Whether an object prop is drawn as its fields: its type names them and its value, if any, is one object literal. */
export function objectGroupOriginal(valueText: string | undefined, shape: readonly ItemShapeField[] | undefined): readonly ItemField[] | undefined {
  if (shape === undefined || shape.length === 0) {
    return undefined;
  }
  return objectGroupFieldsOf(valueText);
}
