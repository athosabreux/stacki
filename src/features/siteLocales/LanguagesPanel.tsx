// Settings > Languages, after Webflow's Localize panel: the site's languages from astro.config's `i18n` block, one row
// each with its own name, its code, the folder its pages sit in and the "Primary" mark, and the three changes a
// person makes there: add a language, remove one, make another the primary one. The language switcher's "Manage all
// locales" opens it. A new language only joins the config: its pages show the primary language's words until they
// are translated (the dictionaries and the CMS fields inherit, src/editor/translationText.ts). Removing a language
// changes only the config too, never a translation, and the dialog says so before it asks.
//
// The changes are the Config screen's own requests (`config:change`), so the write is surgical, read back, refused
// for code and undone with the app's Undo. The host is the Config screen's (src/lib/configOptionsHost.ts), handed
// in by the app layer.
import { useEffect, useState } from 'react';
import type { ConfigChange, ConfigError, ConfigErrorCode, ConfigOptionsState } from '../../../shared/properties/configOptions/configOptionsContract';
import type { MessageKey } from '../../lib/i18n/localeContext';
import { useLocale, useTranslate } from '../../lib/i18n/useTranslate';
import type { ConfigOptionsHost } from '../../lib/configOptionsHost';
import { confirmDialog } from '../../ui/ConfirmDialog';
import { reportErrorToast } from '../../ui/errorNotices';
import MoreMenu from '../../ui/MoreMenu';
import { SearchField } from '../../ui/SearchField';
import { ScreenCache, useHostScreen } from '../../ui/settingsSource/useHostScreen';
import { setCanvasSite } from './canvasLocales';
import {
  languageChoices,
  languageCodeOf,
  languageInUse,
  languagesTableOf,
  withFirstLanguage,
  withLanguageAdded,
  withLanguageRemoved,
  withPrimary,
  type LanguageRow,
  type LanguagesTable,
  type LockReason,
} from './languagesConfig';
import { localeName, siteLocalesOf } from './siteLocales';
import { TranslationStatusView, type TranslationStatusHost } from './TranslationStatusView';
import { HreflangCheck, type HreflangHost } from './HreflangCheck';
import './languagesPanel.css';

export interface LanguagesPanelProps {
  /** The Config screen's host: reads astro.config, writes the changes, records each as one undo step. */
  readonly config: ConfigOptionsHost;
  /** Says what a change did (a success toast). */
  readonly notify: (message: string) => void;
  /** Opens Settings > Config, where a config the panel cannot change is explained. */
  readonly openConfig: () => void;
  /** What the translation status reads and opens; absent where the host has no project files to read. */
  readonly status?: TranslationStatusHost | undefined;
  /** How the hreflang check reads the page the canvas shows; absent where the host has no preview to read. */
  readonly hreflang?: HreflangHost | undefined;
}

const CACHE = new ScreenCache<ConfigOptionsState>();

const ERROR_KEYS: Readonly<Record<ConfigErrorCode, MessageKey>> = {
  changed: 'config.error.changed',
  invalid: 'config.error.invalid',
  blocked: 'config.error.blocked',
  'needs-permission': 'config.error.needsPermission',
  'unusual-config': 'config.error.unusualConfig',
  'set-in-code': 'config.error.setInCode',
  unreadable: 'config.error.unreadable',
  'not-found': 'config.error.notFound',
  'too-large': 'config.error.tooLarge',
  'undo-gone': 'config.error.undoGone',
  filesystem: 'config.error.filesystem',
  'read-only': 'config.error.readOnly',
  'newer-astro': 'config.error.newerAstro',
};

const LOCK_KEYS: Readonly<Record<LockReason, MessageKey>> = {
  blocked: 'languages.locked.blocked',
  code: 'languages.locked.code',
  paths: 'languages.locked.paths',
};

export default function LanguagesPanel({ config, notify, openConfig, status, hreflang }: LanguagesPanelProps) {
  const translate = useTranslate();
  const screen = useHostScreen<ConfigOptionsState, ConfigError>(config, {
    cache: CACHE,
    errorText: (error) => translate(ERROR_KEYS[error.code]),
    undoLabel: translate('languages.undo'),
    failedText: translate('config.error.filesystem'),
  });
  const state = screen.load.kind === 'ready' ? screen.load.state : undefined;
  // The switcher and the translation texts read the languages from one store: a change here shows there at once.
  useEffect(() => {
    if (state !== undefined) {
      setCanvasSite(siteLocalesOf(state.options));
    }
  }, [state]);
  if (state === undefined) {
    return <div className="languages" data-languages-screen="" aria-busy={screen.load.kind === 'loading'} />;
  }
  const table = languagesTableOf(state);
  const site = siteLocalesOf(state.options);
  const change = async (changes: readonly ConfigChange[]): Promise<boolean> => screen.run((current) => config.change({ revision: current.revision, changes }));
  return (
    <div className="languages" data-languages-screen="">
      <p className="languages-lead">{translate('languages.lead')}</p>
      <LanguagesTableView
        table={table}
        canChange={config.access.kind === 'change'}
        inUse={(code, kind) => languageInUse(state.options, code, kind)}
        change={change}
        notify={notify}
        openConfig={openConfig}
      />
      {status !== undefined && site !== undefined && <TranslationStatusView host={status} site={site} />}
      {hreflang !== undefined && site !== undefined && <HreflangCheck host={hreflang} site={site} />}
    </div>
  );
}

function LanguagesTableView({
  table,
  canChange,
  inUse,
  change,
  notify,
  openConfig,
}: {
  readonly table: LanguagesTable;
  readonly canChange: boolean;
  /** Whether i18n.fallback or i18n.domains name the language so that the change would break the config. */
  readonly inUse: (code: string, change: 'remove' | 'primary') => boolean;
  readonly change: (changes: readonly ConfigChange[]) => Promise<boolean>;
  readonly notify: (message: string) => void;
  readonly openConfig: () => void;
}) {
  const translate = useTranslate();
  switch (table.kind) {
    case 'none': {
      // The panel is where a site's languages are set, so it is also where the first one is: its primary language.
      const setUp = async (code: string): Promise<void> => {
        const answer = await confirmDialog({
          title: translate('languages.primaryTitle', { name: localeName(code) }),
          body: translate('languages.setUpBody', { code }),
          confirmLabel: translate('languages.primaryConfirm'),
        });
        if (answer === true) {
          await change(withFirstLanguage(table, code));
        }
      };
      return (
        <div className="languages-note" data-languages-state="none">
          <p>{translate('languages.none')}</p>
          {canChange ? (
            <AddLanguage taken={[]} label={translate('languages.setUp')} add={setUp} />
          ) : (
            <p className="languages-quiet">{translate('languages.needsCode')}</p>
          )}
        </div>
      );
    }
    case 'locked':
      return (
        <>
          <LanguageRows rows={table.rows} menu={() => undefined} />
          <div className="languages-note" data-languages-state="locked" data-reason={table.reason}>
            <p>{translate(LOCK_KEYS[table.reason])}</p>
            <button type="button" className="languages-link" onClick={openConfig}>
              {translate('languages.openConfig')}
            </button>
          </div>
        </>
      );
    case 'editable': {
      const primary = table.rows.find((row) => row.primary);
      const remove = async (row: LanguageRow): Promise<void> => {
        if (inUse(row.code, 'remove')) {
          reportErrorToast(translate('languages.inUse', { name: row.name }));
          return;
        }
        const answer = await confirmDialog({
          title: translate('languages.removeTitle', { name: row.name }),
          body: translate('languages.removeBody', { code: row.code, folder: row.folder }),
          confirmLabel: translate('languages.removeConfirm'),
          danger: true,
        });
        if (answer === true) {
          await change(withLanguageRemoved(table, row.code));
        }
      };
      const promote = async (row: LanguageRow): Promise<void> => {
        if (inUse(row.code, 'primary')) {
          reportErrorToast(translate('languages.inUse', { name: row.name }));
          return;
        }
        const previous = primary?.name ?? '';
        // Without `prefixDefaultLocale` the primary language sits at the root, so promoting another moves both.
        const body = primary?.folder === '/' ? 'languages.primaryBodyRoot' : 'languages.primaryBodyPrefixed';
        const answer = await confirmDialog({
          title: translate('languages.primaryTitle', { name: row.name }),
          body: translate(body, { name: row.name, previous, previousFolder: `/${primary?.code ?? ''}/` }),
          confirmLabel: translate('languages.primaryConfirm'),
        });
        if (answer === true) {
          await change(withPrimary(table, row.code));
        }
      };
      return (
        <>
          <LanguageRows
            rows={table.rows}
            menu={(row) =>
              canChange && !row.primary
                ? [
                    { label: translate('languages.makePrimary'), onSelect: () => void promote(row) },
                    { label: translate('languages.remove'), danger: true, onSelect: () => void remove(row) },
                  ]
                : undefined
            }
          />
          {canChange ? (
            <AddLanguage
              taken={table.codes}
              add={async (code) => {
                // Asked first, as the other two changes are: what Stacki writes is the config, and whether the site
                // then has pages in the new language is up to the site's own routes.
                const answer = await confirmDialog({
                  title: translate('languages.addTitle', { name: localeName(code) }),
                  body: translate('languages.addBody', { code, folder: `/${code}/`, primary: primary?.name ?? '' }),
                  confirmLabel: translate('languages.addConfirm'),
                });
                if (answer !== true) {
                  return;
                }
                if (await change(withLanguageAdded(table, code))) {
                  notify(translate('languages.added', { name: localeName(code), primary: primary?.name ?? '' }));
                }
              }}
            />
          ) : (
            <p className="languages-quiet">{translate('languages.needsCode')}</p>
          )}
        </>
      );
    }
    default: {
      const exhaustive: never = table;
      return exhaustive;
    }
  }
}

function LanguageRows({
  rows,
  menu,
}: {
  readonly rows: readonly LanguageRow[];
  readonly menu: (row: LanguageRow) => readonly { readonly label: string; readonly danger?: boolean; readonly onSelect: () => void }[] | undefined;
}) {
  const translate = useTranslate();
  return (
    <table className="languages-table" aria-label={translate('languages.title')}>
      <thead>
        <tr>
          <th scope="col">{translate('languages.column.language')}</th>
          <th scope="col">{translate('languages.column.code')}</th>
          <th scope="col">{translate('languages.column.folder')}</th>
          <th scope="col" aria-label={translate('languages.actions')} />
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const items = menu(row);
          return (
            <tr key={row.code} data-language={row.code} data-primary={row.primary ? '' : undefined}>
              <td className="languages-name">
                <span className="languages-name-text">{row.name}</span>
                {row.primary && <span className="languages-badge">{translate('shell.localeSwitcher.primary')}</span>}
              </td>
              <td className="languages-code">{row.code}</td>
              <td className="languages-folder">{row.folder}</td>
              <td className="languages-row-actions">
                {items !== undefined && <MoreMenu items={items} title={translate('languages.actions')} width={170} className="languages-menu" />}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// The add picker: a search over common languages by code or name, and any other valid code typed in.
function AddLanguage({
  taken,
  label,
  add,
}: {
  readonly taken: readonly string[];
  /** The button's words: "Add language", or "Choose the primary language" for a site with none yet. */
  readonly label?: string;
  readonly add: (code: string) => Promise<void>;
}) {
  const translate = useTranslate();
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  if (!open) {
    return (
      <button type="button" className="primary languages-add" onClick={() => setOpen(true)}>
        {label ?? translate('languages.add')}
      </button>
    );
  }
  const choices = languageChoices(query, taken, locale);
  const typed = languageCodeOf(query, taken);
  const close = (): void => {
    setOpen(false);
    setQuery('');
  };
  return (
    <div className="languages-picker" data-languages-picker="">
      <SearchField label={translate('languages.add.search')} value={query} clearLabel={translate('languages.add.cancel')} onChange={setQuery} />
      <ul className="languages-choices" aria-label={label ?? translate('languages.add')}>
        {choices.map((choice) => (
          <li key={choice.code}>
            <button
              type="button"
              className="languages-choice"
              data-code={choice.code}
              onClick={() => {
                close();
                void add(choice.code);
              }}
            >
              <span className="languages-choice-name">{choice.typed ? translate('languages.add.typed', { code: choice.code }) : choice.name}</span>
              <span className="languages-choice-hint">{choice.typed ? choice.name : `${choice.nameShown} · ${choice.code}`}</span>
            </button>
          </li>
        ))}
      </ul>
      {choices.length === 0 && (
        <p className="languages-quiet">
          {!typed.ok && typed.error === 'taken' ? translate('languages.add.taken', { code: query.trim() }) : translate('languages.add.none')}
        </p>
      )}
      <button type="button" className="languages-link" onClick={close}>
        {translate('languages.add.cancel')}
      </button>
    </div>
  );
}
