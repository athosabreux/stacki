import { allowDragEffect } from '../../editor/dragState';
import { useRef, useState, type DragEvent } from 'react';
import { useTreeDragCleanup } from '../../ui/TreeDragDrop';
import { pageOrderKey, reorderPageEntries, type PageOrder } from '../../../shared/properties/pageOrder';

const PAGE_ORDER_DRAG_TYPE = 'application/x-stacki-page-order';
interface DropTarget {
  readonly parent: string;
  readonly index: number;
}
interface Options {
  readonly order: PageOrder;
  readonly enabled: boolean;
  readonly save: (order: PageOrder) => void;
  /** The level of the panel that shows a key (pageLevelOf): its folder, or the top level for what a folder that is not drawn holds. */
  readonly levelOf: (key: string) => string;
}

export type PageOrderDrag = ReturnType<typeof usePageOrderDrag>;
export function usePageOrderDrag({ order, enabled, save, levelOf }: Options) {
  const source = useRef<string>();
  const [target, setTarget] = useState<DropTarget>();
  const [parent, setParent] = useState<string>();
  const finish = () => {
    source.current = undefined;
    setTarget(undefined);
    setParent(undefined);
  };
  useTreeDragCleanup(finish);
  return {
    enabled,
    target,
    parent,
    start: (event: DragEvent<HTMLElement>, key: string) => {
      event.stopPropagation();
      source.current = key;
      setParent(levelOf(key));
      event.dataTransfer.setData(PAGE_ORDER_DRAG_TYPE, key);
      allowDragEffect(event.dataTransfer, 'move');
    },
    accepts: (event: DragEvent<HTMLElement>, parent: string) =>
      enabled && event.dataTransfer.types.includes(PAGE_ORDER_DRAG_TYPE) && source.current !== undefined && levelOf(source.current) === parent,
    enter: (parent: string, index: number) => setTarget({ parent, index }),
    /** `level`: every key of the level, shown or not, so rows listed elsewhere keep their place (reorderPageEntries). */
    drop: (event: DragEvent<HTMLElement>, siblings: readonly string[], index: number, level: readonly string[] = siblings) => {
      const current = pageOrderKey(event.dataTransfer.getData(PAGE_ORDER_DRAG_TYPE));
      finish();
      const anchor = siblings[index] ?? siblings.at(-1);
      if (!enabled || current === undefined || anchor === undefined) {
        return;
      }
      const next = reorderPageEntries(
        order,
        siblings,
        {
          source: current,
          target: anchor,
          position: index < siblings.length ? 'before' : 'after',
        },
        level,
      );
      save(next);
    },
    clearTarget: () => setTarget(undefined),
    finish,
  };
}
