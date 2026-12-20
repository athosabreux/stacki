import { TreeDropGap } from '../../ui/TreeDragDrop';
import type { PageOrderDrag } from './usePageOrderDrag';

export function PageOrderGap({
  reorder,
  parent,
  depth,
  siblings,
  index,
  level = siblings,
}: {
  readonly reorder: PageOrderDrag;
  readonly parent: string;
  readonly depth: number;
  readonly siblings: readonly string[];
  readonly index: number;
  /** Every key of the level, shown or not (default: `siblings`). */
  readonly level?: readonly string[];
}) {
  return (
    <TreeDropGap
      layout="overlay"
      interactive={reorder.enabled && reorder.parent === parent}
      parent={parent}
      depth={depth}
      index={index}
      behavior={{
        active: reorder.target?.parent === parent && reorder.target.index === index,
        accepts: (event) => reorder.accepts(event, parent),
        enter: () => reorder.enter(parent, index),
        drop: (event) => reorder.drop(event, siblings, index, level),
      }}
    />
  );
}
