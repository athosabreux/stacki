import { useTranslate } from '../../lib/i18n/useTranslate';
import PropTip from '../../ui/PropTip';
import { reportActionToast } from '../../ui/errorNotices';
import { itemFieldTitle } from '../../editor/itemFields';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useGrowingSlice } from '../../ui/growingSlice';
import type { Attr } from '../../../shared/page/pageNode';
import type { Item, ItemField } from './arrayValue';
import { assert } from '../../../shared/core/assert';
import { LIMITS } from '../../../shared/core/limits';
import { CloseIcon, ChevronDownIcon, ChevronRightIcon } from '../../ui/Icons';
import ListFieldRow from '../../ui/ListFieldRow';
import { dropEdgeOf } from '../../ui/DropLine';
import type { PickedAsset } from '../../ui/AssetField';
import { allowDragEffect } from '../../editor/dragState';
import { arrayItems, arrayText, blankLike, moveItem, nestedItems } from './arrayValue';
import type { SourceContext } from './bindingTypes';
import ListScalarItem from './ListScalarItem';
import { defaultItemOf, kindOfItem, listItemKindOf, type DeclaredItemType, type ListItemKind } from './listItemType';
import { blankItemOf, conformedItem, itemFieldDeclaration, itemFieldDefinition, itemFieldOf, itemFieldValue, type ItemShapeField } from './listItemShape';
import PropField from './PropField';
import { PropPresentationContext } from './propPresentationContext';
import type { PropFieldProps } from './propFieldModel';
import type { RichContext } from './RichContent';
import type { PropItemVariant } from '../../../shared/properties/propSchema';
import type { WireAssetEntry } from '../../../shared/ipc/ipcResults';
import { useAssetEntries } from '../../ui/AssetField';
import ListAddButton from './ListAddButton';
import ItemKindSwitch from './ItemKindSwitch';
import { RowImage, RowLabel, RowLeading, RowWords, rowLabelPlain, type RowAssetContext } from './ListRowLook';
import { blankItemOfVariant, editableShape, listVariantsOf, richTextItems, variantOfItem, type ItemVariant } from './listItemVariants';
import { PropFieldExtrasContext } from './propFieldExtras';
import { translatedItemLabel, useItemFieldExtras, useTranslatedWords } from './listItemTranslations';
import { heldReference, outerTarget, type ItemAssetTarget, type PickItemAsset } from './itemAssetTarget';

// A prop that takes a list, edited as a list.
//
// The value is an array literal in the file — `options={["Designer",
// "Developer"]}` — and every row here is one item of it. Drag a row to reorder,
// press the bin to drop it, press the last row to add one, and click a row to
// open it.
//
// Opening is a popup rather than an input in the row, because an item is not
// always one thing: `{ value: "us", label: "United States" }` is a row with two
// fields, and there is no room beside the row's own name for either of them.
// One place to edit an item, whatever the item turns out to be.
//
// A list whose component declares its items (`items?: readonly { title:
// string; featured: boolean }[]`) is given that shape (listItemShape.ts): each
// field in the popup is the control its kind takes (a switch for a boolean, a
// number box, an image card, a link box), every item shows every declared
// field, and Add item starts from the shape even when the list is empty. Those
// are PropField's own controls, so a field binds to data as any prop's does and
// the code lands in the literal: `{ title: entry.data.title, number: 0 }`. An
// instance that sets nothing shows the component's default items, dimmed, and
// the first change writes the list from them.
//
// Every action writes the whole array back, because that is what the file
// holds: one value, not a list of values. The code editor is still one press of
// `{}` away, and it is the only field that can hold an array this cannot show —
// a spread, a call, a name standing for a list elsewhere (see arrayValue.js).

// Where a link field finds the site's pages: given to every item field, so an item's `href` is the link setter an `<a>`'s is.
type LinkContext = NonNullable<PropFieldProps['linkContext']>;

// What a field of an object says when a src/ file is picked in it: the field itself takes the file, or a field of a
// list or group it holds does (its target relative to the field's literal).
type FieldPick = { readonly kind: 'self'; readonly held: ItemAssetTarget['held'] } | { readonly kind: 'inside'; readonly target: ItemAssetTarget };

// The target of a field's pick, seen from the object that holds the field (`{ image: …, alt: … }`).
function objectTarget(fields: readonly ItemField[], key: string, pick: FieldPick): ItemAssetTarget | undefined {
  const base = arrayText([{ fields }]).slice(1, -1);
  switch (pick.kind) {
    case 'self':
      return { base, path: [key], held: pick.held };
    case 'inside':
      return outerTarget({ base, path: [key] }, pick.target);
    default: {
      const exhaustive: never = pick;
      return exhaustive;
    }
  }
}

// The fields of one item, in a box anchored to its row.
interface Position {
  readonly top: number;
  readonly left: number;
  readonly width: number;
}
interface ItemEditorProps {
  readonly item: Item;
  readonly shape: readonly ItemShapeField[] | undefined;
  readonly projectPath: string | undefined;
  /** The file the list is written in, so a field naming an imported picture finds it through the import. */
  readonly filePath: string | undefined;
  readonly bindContext: RichContext | undefined;
  readonly dataContext: SourceContext | undefined;
  readonly linkContext?: LinkContext | undefined;
  /** What the list's items are, and the type the component declares for them. */
  readonly kind: ListItemKind;
  readonly itemType: DeclaredItemType | undefined;
  /** The kinds of item a mixed list holds (two or more), else none. */
  readonly variants: readonly ItemVariant[];
  /** The quote the list's words are written in. */
  readonly quote: string;
  readonly position: Position;
  /** The fields marked required, by key. */
  readonly required?: ReadonlySet<string> | undefined;
  readonly trigger: HTMLElement;
  /** `immediate` for a change that is a step of its own (switching the item's kind), so Undo brings the old item back. */
  readonly onChange: (item: Item, immediate?: boolean) => void;
  /** A src/ file picked for one of the item's images, relative to the item's object; absent, such a pick is refused. */
  readonly onPickAsset?: PickItemAsset | undefined;
  readonly onClose: () => void;
}
function ItemEditor({
  item: given,
  shape,
  projectPath,
  filePath,
  bindContext,
  dataContext,
  linkContext,
  kind,
  itemType,
  variants,
  quote,
  position,
  required,
  trigger,
  onChange,
  onPickAsset,
  onClose,
}: ItemEditorProps) {
  const translate = useTranslate();
  const ref = useListEditorDismiss(trigger, onClose);

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLInputElement>('input:not([type="color"]), .bind-input, .cm-content');
    first?.focus();
    if (first?.tagName === 'INPUT') {
      first.select();
    }
  }, [ref]);

  // A plain value is one field of the kind the list's items are (a number input
  // with the number icon for `number[]`); an object is its own fields, named as
  // the file names them (every declared one, when the component declares them).
  // Either way the popup is a list of labelled fields, so there is one thing
  // to learn rather than two.
  // In a mixed list the item's own kind gives its fields; its tag is the kind switch's to write.
  const variant = variants.length > 0 ? variantOfItem(given, variants) : undefined;
  const ownShape = variant === undefined ? shape : editableShape(variant);
  const item = conformedItem(given, ownShape, '"');
  const tagKey = variant?.kind === 'object' ? variant.tag?.key : undefined;
  const fields = tagKey === undefined ? item.fields : item.fields?.filter((field) => field.key !== tagKey);
  // The kind of a plain value: the list's, or its own where the list has no one kind.
  const scalarKind = kind === 'text' || kind === 'number' || kind === 'switch' || kind === 'choice' ? kind : kindOfItem(item);
  // Writes keep the fields the dialog does not show (the tag) where they were.
  const setFields = (next: readonly ItemField[]): void => {
    const hidden = (item.fields ?? []).filter((field) => !(fields ?? []).some((shown) => shown.key === field.key));
    onChange({ fields: [...hidden, ...next] });
  };
  return (
    <div
      ref={ref}
      className="attr-editor list-item-editor"
      style={{ top: position.top, left: position.left, width: position.width }}
      onKeyDown={(event) => closeOnEnter(event, onClose)}
    >
      <div className="var-src-head">
        <span className="var-src-name">{translate('props.list.item')}</span>
        <span style={{ flex: 1 }} />
        <button className="ghost" data-tooltip={translate('ui.close')} aria-label={translate('ui.close')} onClick={onClose}>
          <CloseIcon size={12} />
        </button>
      </div>
      {variants.length > 0 && <ItemKindSwitch variants={variants} current={variant} onSwitch={(next) => onChange(blankItemOfVariant(next, quote), true)} />}
      {fields === undefined ? (
        <ListScalarItem
          item={item}
          kind={scalarKind}
          declared={itemType}
          rich={variant?.kind === 'text' && richTextItems(variants)}
          quote={quote}
          bindContext={bindContext}
          dataContext={dataContext}
          onChange={onChange}
        />
      ) : (
        fields.map((field, at) => (
          <ItemFieldControl
            key={field.key}
            field={field}
            declaration={itemFieldDeclaration(field, ownShape)}
            required={required?.has(field.key) === true}
            projectPath={projectPath}
            filePath={filePath}
            bindContext={bindContext}
            dataContext={dataContext}
            linkContext={linkContext}
            onPickAsset={pickerOf(onPickAsset, item.fields ?? [], field.key)}
            onSet={(next) => setFields(fields.map((own, index) => (index === at ? next : own)))}
          />
        ))
      )}
    </div>
  );
}

// A field's pick handed on as the object's: undefined where the host takes none, so the field refuses it as before.
function pickerOf(pick: PickItemAsset | undefined, fields: readonly ItemField[], key: string): ((field: FieldPick, picked: PickedAsset) => void) | undefined {
  if (pick === undefined) {
    return undefined;
  }
  return (field, picked) => {
    const target = objectTarget(fields, key, field);
    if (target !== undefined) {
      pick(target, picked);
    }
  };
}

// Enter closes the popup from a one-line field. Not from a code editor, where it
// commits, nor from the data picker a field opened, where it belongs to the search.
function closeOnEnter(event: React.KeyboardEvent<HTMLDivElement>, onClose: () => void): void {
  const ElementType = event.currentTarget.ownerDocument.defaultView?.Element;
  if (event.key !== 'Enter' || ElementType === undefined || !(event.target instanceof ElementType)) {
    return;
  }
  if (event.target.closest('.bind-menu, .cm-editor') === null) {
    event.preventDefault();
    onClose();
  }
}

// One field of an object item, drawn by PropField as any prop's field is: its
// label, its `{}`, its bind dot, its chips, and the control its kind takes. A
// List or a Group is a sub-editor of its own, drawn by NestedFieldEditor.
function ItemFieldControl(props: {
  readonly field: ItemField;
  readonly declaration: ItemShapeField;
  readonly projectPath: string | undefined;
  readonly bindContext: RichContext | undefined;
  readonly dataContext: SourceContext | undefined;
  readonly linkContext?: LinkContext | undefined;
  /** Marked required ("*") when the type declares it without `?`; only an object prop's fields say. */
  readonly required?: boolean;
  /** The file the value is written in, so an imported image shows as its file. */
  readonly filePath?: string | undefined;
  /** A src/ file picked here goes to the host through this, with its import; absent, it is refused. */
  readonly onPickAsset?: ((pick: FieldPick, picked: PickedAsset) => void) | undefined;
  readonly onSet: (field: ItemField) => void;
}) {
  const { field, declaration, projectPath, onSet, onPickAsset } = props;
  // Code the list cannot hold yet stays on screen here, because the number box
  // shows only what it is given and `-` has to survive on the way to `-2`.
  const [draft, setDraft] = useState<Attr | undefined>(undefined);
  const extras = useItemFieldExtras(field.key, field);
  if (declaration.kind === 'list' || declaration.kind === 'group') {
    return (
      <NestedFieldEditor
        field={field}
        declaration={declaration}
        projectPath={projectPath}
        bindContext={props.bindContext}
        dataContext={props.dataContext}
        linkContext={props.linkContext}
        filePath={props.filePath}
        onPickAsset={onPickAsset === undefined ? undefined : (target, picked) => onPickAsset({ kind: 'inside', target }, picked)}
        onSet={onSet}
      />
    );
  }
  const write = (value: Attr | undefined): void => {
    const next = itemFieldOf(field, value, declaration, '"');
    setDraft(next === undefined ? heldDraft(value, declaration.kind) : undefined);
    if (next !== undefined) {
      onSet(next);
    }
  };
  // A file in public/ is served as it is, so the literal names its URL. One from src/ is built and needs an import
  // statement of its own, which only the host can add: it writes the field and the import as one edit, as it does
  // for a single image prop (itemAssetTarget.ts). A host that cannot (a data file) leaves the URL as the only way.
  const pickAsset = (_name: string, picked: PickedAsset): void => {
    if (picked.root === 'public') {
      write({ type: 'string', value: `/${picked.rel.split('/').slice(1).join('/')}` });
    } else if (picked.root === 'src' && onPickAsset !== undefined) {
      setDraft(undefined);
      onPickAsset({ kind: 'self', held: heldReference(field) }, picked);
    } else {
      reportActionToast('A list item’s image is a URL: choose one from public/, or enter its address.', 'warning', []);
    }
  };
  return (
    // A field that is a translation call is the text it reads (listItemTranslations.ts). An item's field is no prop of
    // the component, whatever its name: it keeps its own name and the plain link field (propPresentationContext.ts).
    <PropPresentationContext.Provider value={undefined}>
      <PropFieldExtrasContext.Provider value={extras}>
        <PropField
          nodeKey={`item:${field.key}`}
          field={props.required === true ? { ...itemFieldDefinition(field.key, declaration), optional: false } : itemFieldDefinition(field.key, declaration)}
          value={draft ?? itemFieldValue(field)}
          bindContext={props.bindContext}
          dataContext={props.dataContext}
          linkContext={props.linkContext}
          assetContext={projectPath === undefined ? undefined : { projectPath, filePath: props.filePath, onPickAsset: pickAsset }}
          onChange={write}
        />
      </PropFieldExtrasContext.Provider>
    </PropPresentationContext.Provider>
  );
}

// A List or a Group among an item's fields: a collapsible sub-editor with the
// very rows and fields the item itself is edited with. A list is a ListField
// over the nested array; a group is the fields of its one object. Both write
// the nested literal back into the field as one value, so the file keeps one
// array literal (arrayValue.ts).
function NestedFieldEditor(props: {
  readonly field: ItemField;
  readonly declaration: Extract<ItemShapeField, { kind: 'list' | 'group' }>;
  readonly projectPath: string | undefined;
  readonly bindContext: RichContext | undefined;
  readonly dataContext: SourceContext | undefined;
  readonly linkContext?: LinkContext | undefined;
  readonly filePath?: string | undefined;
  /** A src/ file picked inside, relative to the nested literal. */
  readonly onPickAsset?: PickItemAsset | undefined;
  readonly onSet: (field: ItemField) => void;
}) {
  const translate = useTranslate();
  const { field, declaration, onSet } = props;
  const [open, setOpen] = useState(false);
  const nested = field.quote === undefined ? nestedItems(field.text) : undefined;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  const summary = declaration.kind === 'list' ? countLabel(nested?.length ?? 0, translate) : '';
  return (
    <div className="props-field list-item-nested" data-kind={declaration.kind}>
      <button
        type="button"
        className="list-item-nested-head"
        aria-expanded={open}
        aria-label={translate('props.list.nestedLabel', { key: field.key, kind: itemFieldTitle(declaration.kind, translate) })}
        onClick={() => setOpen(!open)}
      >
        <Chevron size={12} />
        <span className="list-item-nested-name">{field.key}</span>
        {/* Why there is nothing to open: this one is code, behind a "?" rather than a line beneath. */}
        {nested === undefined && <PropTip text={translate(declaration.kind === 'list' ? 'props.list.listInCode' : 'props.list.groupInCode')} />}
        {summary !== '' && <span className="list-item-nested-count">{summary}</span>}
      </button>
      {open && nested !== undefined && declaration.kind === 'list' && (
        <ListField
          value={field.text}
          itemShape={declaration.fields}
          projectPath={props.projectPath}
          bindContext={props.bindContext}
          dataContext={props.dataContext}
          linkContext={props.linkContext}
          filePath={props.filePath}
          onPickItemAsset={props.onPickAsset}
          onChange={(text) => onSet({ ...field, text })}
        />
      )}
      {open && nested !== undefined && declaration.kind === 'group' && (
        <GroupFields
          fields={nested[0]?.fields ?? []}
          shape={declaration.fields}
          projectPath={props.projectPath}
          bindContext={props.bindContext}
          dataContext={props.dataContext}
          linkContext={props.linkContext}
          filePath={props.filePath}
          onPickAsset={props.onPickAsset}
          onChange={(fields) => onSet({ ...field, text: arrayText([{ fields }]).slice(1, -1) })}
        />
      )}
    </div>
  );
}

// The fields of one object, each with the control its kind takes. Also an
// object prop's own fields (ObjectGroupField.tsx), which mark the required ones.
export function GroupFields(props: {
  readonly fields: readonly ItemField[];
  readonly shape: readonly ItemShapeField[];
  readonly projectPath: string | undefined;
  readonly bindContext: RichContext | undefined;
  readonly dataContext: SourceContext | undefined;
  readonly linkContext?: LinkContext | undefined;
  readonly required?: ReadonlySet<string>;
  readonly filePath?: string | undefined;
  /** A src/ file picked for one of the fields' images, relative to the object; absent, such a pick is refused. */
  readonly onPickAsset?: PickItemAsset | undefined;
  readonly onChange: (fields: readonly ItemField[]) => void;
}) {
  const fields = conformedItem({ fields: props.fields }, props.shape, '"').fields ?? [];
  return (
    <div className="list-item-nested-body">
      {fields.map((field, at) => (
        <ItemFieldControl
          key={field.key}
          field={field}
          declaration={itemFieldDeclaration(field, props.shape)}
          projectPath={props.projectPath}
          bindContext={props.bindContext}
          dataContext={props.dataContext}
          linkContext={props.linkContext}
          required={props.required?.has(field.key) === true}
          filePath={props.filePath}
          onPickAsset={pickerOf(props.onPickAsset, fields, field.key)}
          onSet={(next) => props.onChange(fields.map((own, index) => (index === at ? next : own)))}
        />
      ))}
    </div>
  );
}

// "No items", "1 item", "3 items".
function countLabel(count: number, translate: Translator): string {
  return count === 0 ? translate('props.list.noItems') : translate('props.list.itemCount', { count });
}

// What a refused value is held as. As code, a number on its way (`-`) reads as
// bound and PropField would swap the box for the code field under the caret;
// as words it stays in the box until the next key makes it a number.
function heldDraft(value: Attr | undefined, kind: ItemShapeField['kind']): Attr | undefined {
  if (value?.type === 'expr' && kind === 'number' && /^[-+]?\.?$/.test(value.value.trim())) {
    return { type: 'string', value: value.value };
  }
  return value;
}

function useListEditorDismiss(trigger: HTMLElement, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      // The active row handles its own toggle; dismissing here would reopen it on click.
      if (event.composedPath().includes(trigger)) {
        return;
      }
      const NodeType = ref.current?.ownerDocument.defaultView?.Node;
      if (NodeType && event.target instanceof NodeType && !ref.current?.contains(event.target)) {
        onClose();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      // A field's data picker takes its own Escape, and the item stays open under it.
      if (event.key === 'Escape' && !ref.current?.querySelector('.bind-menu')) {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [onClose, trigger]);
  return ref;
}

// What an empty list has to say for itself, if anything. The Add item button
// under it already says that the list is empty and what to do about it, so a
// note is drawn only when it adds something the button doesn't. A declared
// default of `[]` adds nothing: it is the same sentence a second time, written
// in code, over the button that says it in words.
export function emptyNote(placeholder: unknown) {
  const text = String(placeholder ?? '').trim();
  return !text || /^\[\s*\]$/.test(text) ? '' : text;
}

export type ListFieldChange =
  | { readonly kind: 'edit'; readonly index: number }
  | { readonly kind: 'add' }
  | { readonly kind: 'remove'; readonly index: number }
  | { readonly kind: 'move'; readonly index: number; readonly gap: number };

interface ListFieldProps {
  readonly value?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly onChange: (value: string, immediate: boolean, change: ListFieldChange) => void;
  readonly disabled?: boolean;
  readonly itemsMin?: number;
  readonly itemsMax?: number;
  readonly valueCharsMax?: number;
  /** The fields every item has, when the component declares them. */
  readonly itemShape?: readonly ItemShapeField[] | undefined;
  /** What each item is, when the component declares plain items (`number[]`): the item's editor takes that kind's control. */
  readonly itemType?: DeclaredItemType | undefined;
  /** The items shown, dimmed, while no value is set: the component's default list. */
  readonly fallback?: string | undefined;
  /** The project, for an image field's asset card. */
  readonly projectPath?: string | undefined;
  /** The data an item's fields can bind to. Absent, they take typed values and code. */
  readonly bindContext?: RichContext | undefined;
  readonly dataContext?: SourceContext | undefined;
  readonly linkContext?: LinkContext | undefined;
  /** The kinds of item the prop's type declares for a list of a union (`(string | { src: string; alt: string })[]`). */
  readonly itemVariants?: readonly PropItemVariant[] | undefined;
  /** The file the list is written in, so an image item's imported picture can be found for its row. */
  readonly filePath?: string | undefined;
  /**
   * `one-item` for a value that is one object (`button={{ label, href }}`): the same row, opened the same way, but with
   * nothing to add or reorder, so no Add item and no drag handle. A list by default.
   */
  readonly layout?: ListLayout;
  /** The fields the type declares without `?`, marked required in the item's editor (an object prop's). */
  readonly requiredFields?: ReadonlySet<string> | undefined;
  /** A src/ file picked for an item's image, relative to the list's array; absent, such a pick is refused. */
  readonly onPickItemAsset?: PickItemAsset | undefined;
}
export type ListLayout = 'list' | 'one-item';
type Editor =
  | { readonly kind: 'closed' }
  | {
      readonly kind: 'existing';
      readonly index: number;
      readonly position: Position;
      readonly trigger: HTMLElement;
    }
  | {
      readonly kind: 'pending';
      readonly item: Item;
      readonly position: Position;
      readonly trigger: HTMLElement;
    };
type Drag =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'dragging';
      readonly index: number;
      /** The gap the row would land in; undefined until the pointer is over a row. */
      readonly gap: number | undefined;
    };

const LIST_ROWS_BATCH = 200;

export default function ListField(props: ListFieldProps) {
  const translate = useTranslate();
  const state = useListField(props);
  const note = state.fallback ? '' : emptyNote(props.placeholder);
  const { itemsRef, scrolls } = useItemsScroll(state.items.length);
  // A list of any length draws a batch of rows at a time and grows as it is scrolled (AGENTS.md rule 11).
  const slice = useGrowingSlice('list-field', state.items.length, LIST_ROWS_BATCH);
  const { rootRef } = slice;
  // The rows' own box scrolls where a host caps its height (Options); elsewhere the panel around it does.
  useLayoutEffect(() => {
    const element = itemsRef.current;
    rootRef(element && (scrolls ? element : element.ownerDocument.documentElement));
  }, [itemsRef, rootRef, scrolls, state.items.length]);
  const oneItem = state.layout === 'one-item';
  return (
    <div
      className={`list-field ${state.fallback ? 'is-fallback' : ''}${oneItem ? ' is-one-item' : ''}`}
      onDragOver={(event) => event.preventDefault()}
      onDrop={state.drop}
    >
      {state.items.length === 0 && note ? <div className="list-field-empty">{note}</div> : undefined}
      {state.items.length > 0 && (
        <div ref={itemsRef} className={`list-field-items${scrolls ? ' is-scrolling' : ''}`} onScroll={() => closeListRowEditor(state)}>
          {state.items.slice(0, slice.shown).map((item, index) => (
            <ListRow key={index} item={item} index={index} state={state} />
          ))}
          {slice.more && <div ref={slice.sentinelRef} aria-hidden="true" />}
        </div>
      )}
      {!oneItem && (
        <ListAddButton
          variants={state.variants}
          disabled={state.disabled || state.items.length >= state.itemsMax}
          label={translate('props.list.addItem')}
          onAdd={(trigger, variant) => {
            if (state.editor.kind === 'pending') {
              state.closePending();
            } else {
              state.openFrom(trigger, undefined, variant === undefined ? state.blank() : blankItemOfVariant(variant, state.quote));
            }
          }}
        />
      )}
      <ListEditor state={state} />
    </div>
  );
}

// Whether the rows overflow their box (a host caps its height, as Options does),
// so Add item can sit over the last visible row and show that the list scrolls.
// Measured after each layout and on resize; a list that fits is drawn as before.
function useItemsScroll(count: number) {
  const itemsRef = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useLayoutEffect(() => {
    const element = itemsRef.current;
    if (element === null) {
      setScrolls(false);
      return undefined;
    }
    const measure = (): void => setScrolls(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [count]);
  return { itemsRef, scrolls };
}

function useListField(props: ListFieldProps) {
  const translate = useTranslate();
  const { value, onChange, disabled = false, itemsMin = 0, itemsMax = LIMITS.scanEntriesMax, valueCharsMax = LIMITS.attrCharsMax, itemShape } = props;
  assert((value?.length ?? 0) <= valueCharsMax, 'ListField: value limit exceeded');
  const own = arrayItems(value, 0, 'bindable');
  // Nothing set: the component's default items stand in, and the first change writes from them.
  const fallbackItems = own === undefined && (value ?? '').trim() === '' ? arrayItems(props.fallback, 0, 'bindable') : undefined;
  const fallback = fallbackItems !== undefined && fallbackItems.length > 0;
  const items = own || fallbackItems || [];
  assert(items.length <= itemsMax, 'ListField: item count limit exceeded');
  const [editor, setEditor] = useState<Editor>({ kind: 'closed' });
  const write = (next: readonly Item[], options: { readonly immediate: boolean; readonly change: ListFieldChange }) => {
    if (disabled) {
      return;
    }
    // Opening and closing a default item changes nothing, and must not turn the defaults into the instance's own list.
    if (fallback && next.length === items.length && next.every((item, index) => item === items[index])) {
      return;
    }
    const text = arrayText(next);
    assert(text.length <= valueCharsMax, 'ListField: output limit exceeded');
    assert(next.length <= itemsMax, 'ListField: output item count limit exceeded');
    onChange(text, options.immediate, options.change);
  };
  const { drag, setDrag, drop } = useListDrag(items, write);
  // No index opens a new item, not yet in the list.
  const openFrom = (trigger: HTMLElement, index: number | undefined, item: Item): void => {
    setEditor(listEditorAt(trigger, index, item));
  };
  const openAt = (event: React.MouseEvent<HTMLElement>, index: number | undefined, item: Item): void => openFrom(event.currentTarget, index, item);
  const closePending = (): void => {
    setEditor({ kind: 'closed' });
    const item = pendingListItem(editor);
    if (item) {
      write([...items, item], { immediate: true, change: { kind: 'add' } });
    }
  };
  const remove = (index: number): void => {
    if (disabled || items.length <= itemsMin) {
      return;
    }
    setEditor({ kind: 'closed' });
    write(
      items.filter((_, current) => current !== index),
      {
        immediate: true,
        change: { kind: 'remove', index },
      },
    );
  };
  // The next item: shaped as the component declares its items, else like the ones already there.
  const quote = items.find((item) => item.quote)?.quote ?? items.flatMap((item) => item.fields ?? []).find((field) => field.quote)?.quote ?? '"';
  // A list of a union holds kinds of item a designer chooses between; a list of one kind has none.
  const variants = itemShape === undefined || itemShape.length === 0 ? listVariantsOf(props.itemVariants, items) : [];
  const kind = variants.length > 0 ? 'mixed' : listItemKindOf(props.itemType, items, itemShape);
  // A list of one kind of object shows each row's picture when its items have an image field (declared, or implied by its name).
  const imageKey = variants.length > 0 ? undefined : imageFieldKey(items, itemShape);
  const showsImages = imageKey !== undefined || variants.some((variant) => variant.look === 'image');
  const entries = useAssetEntries(showsImages ? props.projectPath : undefined);
  const assets: RowAssetContext = {
    projectPath: props.projectPath,
    filePath: props.filePath,
    imports: props.dataContext?.imports,
    entries: entriesOrPending(entries),
  };
  // A new plain value starts as the list's kind is blank: a number at 0 (inside its bounds), a switch off.
  const plain = kind !== 'object' && kind !== 'mixed' && !items.some((item) => item.fields !== undefined);
  const blank = (): Item => {
    if (plain) {
      return defaultItemOf(kind, props.itemType, quote);
    }
    return itemShape !== undefined && itemShape.length > 0 ? blankItemOf(itemShape, quote) : blankLike(items);
  };
  return {
    items,
    fallback,
    blank,
    kind,
    variants,
    assets,
    imageKey,
    itemType: props.itemType,
    quote,
    itemShape,
    projectPath: props.projectPath,
    bindContext: props.bindContext,
    dataContext: props.dataContext,
    linkContext: props.linkContext,
    layout: props.layout ?? 'list',
    requiredFields: props.requiredFields,
    onPickItemAsset: props.onPickItemAsset,
    // A pick the list cannot place says so, instead of doing nothing.
    pickRefused: (): void => {
      reportActionToast(translate('props.list.imageNotWritten'), 'warning', []);
    },
    editor,
    setEditor,
    drag,
    setDrag,
    write,
    openAt,
    openFrom,
    closePending,
    remove,
    drop,
    disabled,
    itemsMin,
    itemsMax,
  };
}
function listEditorAt(trigger: HTMLElement, index: number | undefined, item: Item): Editor {
  const position = listPopupPosition(trigger);
  return index === undefined ? { kind: 'pending', item, position, trigger } : { kind: 'existing', index, position, trigger };
}

// A new item is added once something is said in it: words in a text field,
// or a number or a switch moved off where it started (0, off).
function pendingListItem(editor: Editor): Item | undefined {
  if (editor.kind !== 'pending') {
    return undefined;
  }
  const said = editor.item.fields ? editor.item.fields.some(fieldSaid) : String(editor.item.text).trim();
  return said ? editor.item : undefined;
}

function fieldSaid(field: ItemField): boolean {
  if (field.quote !== undefined) {
    return String(field.text).trim() !== '';
  }
  return field.text !== '0' && field.text !== 'false' && field.text !== '';
}

function useListDrag(
  items: readonly Item[],
  write: (
    items: readonly Item[],
    options: {
      readonly immediate: boolean;
      readonly change: ListFieldChange;
    },
  ) => void,
) {
  const [drag, setDrag] = useState<Drag>({ kind: 'idle' });
  const drop = (): void => {
    if (drag.kind === 'dragging' && drag.gap !== undefined) {
      const next = moveItem(items, drag.index, drag.gap);
      // A drop into the original gap must not create an undo/save operation.
      if (next.some((item, index) => item !== items[index])) {
        write(next, {
          immediate: true,
          change: { kind: 'move', index: drag.index, gap: drag.gap },
        });
      }
    }
    setDrag({ kind: 'idle' });
  };
  return { drag, setDrag, drop };
}

function listPopupPosition(element: HTMLElement): Position {
  const row = element.closest('.list-field-row') || element;
  const rectangle = row.getBoundingClientRect();
  const width = Math.max(rectangle.width, 220);
  return {
    left: Math.max(8, Math.min(rectangle.left, window.innerWidth - width - 8)),
    top: Math.min(rectangle.bottom + 4, Math.max(60, window.innerHeight - 220)),
    width,
  };
}

type ListState = ReturnType<typeof useListField>;

function ListRow({ item, index, state }: { readonly item: Item; readonly index: number; readonly state: ListState }) {
  const translate = useTranslate();
  const { drag, editor, setDrag, remove, drop } = state;
  const dragging = drag.kind === 'dragging' ? drag.index : undefined;
  const gap = drag.kind === 'dragging' ? drag.gap : undefined;
  const open = editor.kind === 'existing' && editor.index === index;
  const variant = state.variants.length > 0 ? variantOfItem(item, state.variants) : undefined;
  // A row named by a translation call is spoken as its words, as it is drawn (ListRowLook.tsx).
  const words = useTranslatedWords();
  const spoken = translatedItemLabel(item, words) ?? rowLabelPlain(item);
  // One item has nowhere to go: no handle to drag it by.
  const oneItem = state.layout === 'one-item';
  return (
    <ListFieldRow
      className={`${dragging === index ? 'is-dragging' : ''} ${open ? 'is-open' : ''}`}
      drop={dropEdgeOf(index, gap, state.items.length)}
      {...(oneItem ? { grip: <></> } : {})}
      rowProps={{
        draggable: !state.disabled && !oneItem,
        onDragStart: (event) => startListDrag(event, state, index),
        onDragEnd: () => setDrag({ kind: 'idle' }),
        onDragOver: (event) => {
          if (drag.kind === 'idle') {
            return;
          }
          event.preventDefault();
          const box = event.currentTarget.getBoundingClientRect();
          const gap = event.clientY - box.top < box.height / 2 ? index : index + 1;
          setDrag({ ...drag, gap });
        },
        onDrop: (event) => {
          event.preventDefault();
          event.stopPropagation();
          drop();
        },
      }}
      expanded={open}
      disabled={state.disabled}
      removeDisabled={state.disabled || state.items.length <= state.itemsMin}
      removeLabel={translate('props.list.removeItem', { item: spoken || translate('props.list.item') })}
      icon={rowIcon(item, variant, state)}
      onOpen={(event) => toggleListRow(event, state, index, item)}
      onRemove={() => remove(index)}
    >
      {state.variants.length > 0 ? <RowWords item={item} variant={variant} /> : <RowLabel item={item} />}
    </ListFieldRow>
  );
}

// What a row leads with: a mixed list's look, a list of objects' picture, or nothing.
function rowIcon(item: Item, variant: ItemVariant | undefined, state: ListState): React.ReactNode {
  if (variant !== undefined) {
    return <RowLeading item={item} variant={variant} assets={state.assets} />;
  }
  if (state.imageKey === undefined || item.fields === undefined) {
    return undefined;
  }
  const key = state.imageKey;
  return <RowImage source={item.fields.find((field) => field.key === key)} assets={state.assets} />;
}

// The image field a list of objects is pictured by: the first the component declares, else the first the items' own
// fields imply (a name like `image` or `src`). Undefined for a list of plain values or one without an image.
function imageFieldKey(items: readonly Item[], shape: readonly ItemShapeField[] | undefined): string | undefined {
  if (shape !== undefined && shape.length > 0) {
    return shape.find((field) => field.kind === 'image')?.name;
  }
  for (const item of items) {
    const found = item.fields?.find((field) => itemFieldDeclaration(field, undefined).kind === 'image');
    if (found !== undefined) {
      return found.key;
    }
  }
  return undefined;
}

function toggleListRow(event: React.MouseEvent<HTMLElement>, state: ListState, index: number, item: Item): void {
  if (state.editor.kind === 'existing' && state.editor.index === index) {
    state.write(state.items, {
      immediate: true,
      change: { kind: 'edit', index },
    });
    state.setEditor({ kind: 'closed' });
    return;
  }
  state.openAt(event, index, item);
}

function startListDrag(event: React.DragEvent<HTMLElement>, state: ListState, index: number): void {
  if (state.disabled) {
    return;
  }
  state.setDrag({ kind: 'dragging', index, gap: undefined });
  state.setEditor({ kind: 'closed' });
  allowDragEffect(event.dataTransfer, 'move');
  try {
    event.dataTransfer.setData('text/plain', String(index));
  } catch {
    // Drag data is optional because this list keeps its gesture in local state.
  }
}

function ListEditor({ state }: { readonly state: ListState }) {
  const { editor, items, write, setEditor, closePending } = state;
  switch (editor.kind) {
    case 'closed':
      return undefined;
    case 'existing': {
      const item = items[editor.index];
      if (!item) {
        return undefined;
      }
      return (
        <ItemEditor
          item={item}
          shape={state.itemShape}
          kind={state.kind}
          itemType={state.itemType}
          variants={state.variants}
          quote={state.quote}
          projectPath={state.projectPath}
          filePath={state.assets.filePath}
          bindContext={state.bindContext}
          dataContext={state.dataContext}
          linkContext={state.linkContext}
          position={editor.position}
          required={state.requiredFields}
          trigger={editor.trigger}
          onChange={(next, immediate = false) =>
            write(
              items.map((item, index) => (index === editor.index ? next : item)),
              {
                immediate,
                change: { kind: 'edit', index: editor.index },
              },
            )
          }
          onPickAsset={listPicker(state, items, editor.index)}
          onClose={() => closeListRowEditor(state)}
        />
      );
    }
    case 'pending':
      return (
        <ItemEditor
          item={editor.item}
          shape={state.itemShape}
          kind={state.kind}
          itemType={state.itemType}
          variants={state.variants}
          quote={state.quote}
          projectPath={state.projectPath}
          filePath={state.assets.filePath}
          bindContext={state.bindContext}
          dataContext={state.dataContext}
          linkContext={state.linkContext}
          position={editor.position}
          required={state.requiredFields}
          trigger={editor.trigger}
          onChange={(item) => setEditor((current) => (current.kind === 'pending' ? { ...current, item } : current))}
          onPickAsset={pendingPicker(state, editor)}
          onClose={closePending}
        />
      );
    default: {
      const exhaustive: never = editor;
      return exhaustive;
    }
  }
}

// An item's pick as the list's: the array as it stands, with the field inside item `index`.
function listPicker(state: ListState, items: readonly Item[], index: number): PickItemAsset | undefined {
  const pick = state.onPickItemAsset;
  if (pick === undefined || state.disabled) {
    return undefined;
  }
  return (target, picked) => {
    const outer = outerTarget({ base: arrayText(items), path: [index] }, target);
    if (outer === undefined) {
      state.pickRefused();
    } else {
      pick(outer, picked);
    }
  };
}

// A new item's pick adds it: the host writes the list with the item at its end. The popup closes, so it cannot add
// the item a second time, nor wait on a row the host may yet refuse to write; the new row opens like any other.
function pendingPicker(state: ListState, editor: Extract<Editor, { readonly kind: 'pending' }>): PickItemAsset | undefined {
  const appended = [...state.items, editor.item];
  const onList = listPicker(state, appended, state.items.length);
  if (onList === undefined) {
    return undefined;
  }
  return (target, picked) => {
    state.setEditor({ kind: 'closed' });
    onList(target, picked);
  };
}

// The project's files once read. useAssetEntries starts empty, and a project with no files at all is the rare case
// a skeleton stands a moment longer for; a row never shows words where its picture will be.
function entriesOrPending(entries: readonly WireAssetEntry[]): readonly WireAssetEntry[] | undefined {
  return entries.length === 0 ? undefined : entries;
}

function closeListRowEditor(state: ListState): void {
  if (state.editor.kind === 'existing') {
    // Commit before dismissing so scrolling cannot leave a popup detached from its row.
    state.write(state.items, {
      immediate: true,
      change: { kind: 'edit', index: state.editor.index },
    });
    state.setEditor({ kind: 'closed' });
  }
}
