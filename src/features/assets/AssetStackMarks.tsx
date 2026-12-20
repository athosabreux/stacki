// The marks a file of a stack of size variants carries in its corner (assetStacks.ts): the stack's head shows how many
// files it holds and opens or closes it on a click, like a stack in Lightroom; inside an open stack every file shows
// its size (`800w`, `@2x`, or Original). The format is the name's own extension, and the List view's second line
// gives pixels and bytes, so the marks stay short enough for the smallest thumbnail.
import { useTranslate } from '../../lib/i18n/useTranslate';
import type { Translator } from '../../lib/i18n/localeContext';
import { ChevronDownIcon, ChevronRightIcon } from '../../ui/Icons';
import { variantSizeLabel } from '../../../shared/properties/imageVariants';
import { memberSize, type AssetStack, type StackRole } from './assetStacks';
import type { AssetFile } from './assetPaths';
import './assetStacks.css';

export function AssetStackMarks({
  file,
  role,
  onToggle,
}: {
  readonly file: AssetFile;
  readonly role: StackRole;
  readonly onToggle: (stack: AssetStack) => void;
}) {
  const translate = useTranslate();
  if (role.kind === 'none') {
    return undefined;
  }
  const open = role.kind === 'member' || role.open;
  const toggleText =
    role.kind === 'head' && role.open ? translate('assets.stack.collapse') : translate('assets.stack.expand', { count: role.stack.members.length });
  return (
    <div className="asset-stack-marks">
      {role.kind === 'head' && (
        <button
          type="button"
          className="asset-stack-toggle"
          aria-expanded={role.open}
          aria-label={toggleText}
          data-tooltip={toggleText}
          // The tile picks, drags and opens on its own clicks; the toggle only opens or closes the stack.
          onClick={(event) => {
            event.stopPropagation();
            onToggle(role.stack);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
          onDragStart={(event) => event.preventDefault()}
          draggable={false}
        >
          {role.open ? <ChevronDownIcon size={9} /> : <ChevronRightIcon size={9} />}
          <span>{role.stack.members.length}</span>
        </button>
      )}
      {open && <span className="asset-stack-size">{sizeText(file, translate)}</span>}
    </div>
  );
}

function sizeText(file: AssetFile, translate: Translator): string {
  return variantSizeLabel(memberSize(file)) ?? translate('assets.stack.original');
}
