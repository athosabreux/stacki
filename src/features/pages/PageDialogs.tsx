import Popup from '../../ui/Popup';
import React, { useState } from 'react';
import type { ScanComponent } from '../../../shared/properties/projectScan';
import Dropdown from '../../ui/Dropdown';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { newPagePath } from './pageTree';

// On a site that builds every language from one page file, a new page goes beside those files by default (under the
// language folder, which the panel does not draw), so it exists in every language. The dialog says so and offers the
// other place: the root, where the page is in one language only.
export function NewPageModal({
  layouts,
  languageFolder = '',
  onClose,
  onCreate,
}: {
  readonly layouts: readonly ScanComponent[];
  /** The folder a site routes its languages through (`[...lang]`), where new pages go by default; `''` for any other site. */
  readonly languageFolder?: string;
  readonly onClose: () => void;
  readonly onCreate: (name: string, layout: string | undefined) => void;
}) {
  const translate = useTranslate();
  const [name, setName] = useState('');
  const [layout, setLayout] = useState(layouts.at(0)?.name ?? '');
  const [folder, setFolder] = useState(languageFolder);
  const submit = (): void => {
    const clean = name.trim();
    if (clean) {
      onCreate(newPagePath(clean, folder), layout || undefined);
    }
  };
  return (
    <Popup className="modal" onClose={onClose} dismissible={true}>
      {({ close }) => (
        <>
          <div className="modal-header">{translate('pages.new.title')}</div>
          <div className="modal-body">
            <div>
              <label>{translate('pages.new.nameLabel')}</label>
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    submit();
                  }
                }}
                placeholder={translate('pages.new.namePlaceholder')}
              />
            </div>
            {languageFolder !== '' && (
              <div>
                <label>{translate('pages.new.languages.label')}</label>
                <Dropdown
                  ariaLabel={translate('pages.new.languages.label')}
                  value={folder}
                  options={[
                    { value: languageFolder, label: translate('pages.new.languages.all') },
                    { value: '', label: translate('pages.new.languages.root') },
                  ]}
                  onChange={setFolder}
                />
              </div>
            )}
            <div>
              <label>{translate('pages.layout')}</label>
              <Dropdown
                value={layout}
                options={[{ value: '', label: translate('pages.new.noLayout'), dim: true }, ...layouts.map((item) => ({ value: item.name, label: item.name }))]}
                onChange={setLayout}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button onClick={close}>{translate('ui.cancel')}</button>
            <button className="primary" disabled={!name.trim()} onClick={submit}>
              {translate('pages.new.create')}
            </button>
          </div>
        </>
      )}
    </Popup>
  );
}
