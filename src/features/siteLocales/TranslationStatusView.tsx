// The Languages panel's "Translation status": for each language other than the primary one, how many texts it
// translates and how many still inherit the primary language's words, over the dictionaries the site's Astro files
// read (counted when the panel opens, src/editor/translationInventory.ts) and, on request, the translated fields of
// its connected CMS (each document is read once, so it is never counted unasked). A language opens to the inheriting
// texts, grouped by dictionary file or CMS document; a text whose place is known opens there: a dictionary entry in
// the code window at its line, a CMS field's document in the CMS panel with that language chosen. A text with no
// known place is listed without a link.
import { useEffect, useRef, useState } from 'react';
import type { CmsConnection } from '../../../shared/properties/cmsConnections';
import { listCmsConnections, remoteCollections, remoteDocument, remoteDocuments } from '../../ipc/cmsConnectionsBridge';
import type { BoundTextModule } from '../../editor/boundText';
import { translationInventory } from '../../editor/translationInventory';
import { readTranslationSettings, TRANSLATION_SETTINGS_FILE } from '../../editor/translationSettings';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { ChevronDownIcon, ChevronRightIcon } from '../../ui/Icons';
import { translationLocalesOf } from './canvasLocales';
import { localeName, type SiteLocales } from './siteLocales';
import { cmsItems, dictionaryItems, languageStatus, lineAt, sourceId, type StatusItem, type StatusTarget } from './translationStatus';

/** What the status needs from the app: the project's Astro files and how to read them, and where a text opens. */
export interface TranslationStatusHost {
  readonly projectPath: string;
  /** The project-relative Astro files whose calls are read: pages, layouts and components. */
  readonly files: () => readonly string[];
  readonly readFile: (file: string) => Promise<string | undefined>;
  readonly readModule: (fromFile: string, spec: string) => Promise<BoundTextModule | undefined>;
  /** Opens a project file in the code window at a 1-based line; undefined where the role has no code. */
  readonly openCode: ((file: string, line: number) => void) | undefined;
  /** Opens a CMS document in the CMS panel, its translated fields showing `target.language`. */
  readonly openCms: (connection: CmsConnection, target: Extract<StatusTarget, { kind: 'cms' }>) => void;
}

type Load<T> = { readonly kind: 'idle' } | { readonly kind: 'loading' } | { readonly kind: 'failed' } | { readonly kind: 'ready'; readonly value: T };

interface CmsRead {
  readonly items: readonly StatusItem[];
  readonly connections: readonly CmsConnection[];
}

export function TranslationStatusView({ host, site }: { readonly host: TranslationStatusHost; readonly site: SiteLocales }) {
  const translate = useTranslate();
  const [round, setRound] = useState(0);
  const [dictionaries, setDictionaries] = useState<Load<readonly StatusItem[]>>({ kind: 'loading' });
  const [cms, setCms] = useState<Load<CmsRead>>({ kind: 'idle' });
  const [open, setOpen] = useState<string | undefined>(undefined);
  const others = site.locales.filter((locale) => locale.code !== site.defaultCode);
  // The site's languages are compared by content: a new reading of the same config counts nothing again.
  const siteKey = JSON.stringify(site);
  const siteRef = useRef(site);
  siteRef.current = site;
  // The app hands a new host on each of its renders; what is counted changes only with the project.
  const hostRef = useRef(host);
  hostRef.current = host;
  const project = host.projectPath;

  useEffect(() => {
    let current = true;
    setDictionaries({ kind: 'loading' });
    const count = async (): Promise<readonly StatusItem[]> => {
      const site = siteRef.current;
      const host = hostRef.current;
      const settings = readTranslationSettings(await host.readFile(TRANSLATION_SETTINGS_FILE));
      const locales = translationLocalesOf(
        site,
        site.locales.find((locale) => locale.code === site.defaultCode) ?? site.locales[0] ?? { code: '', folder: '' },
      );
      const entries = await translationInventory({
        files: host.files(),
        readFile: host.readFile,
        readModule: host.readModule,
        locales: { all: locales.all, primary: locales.primary },
        // A settings file that does not parse is read as if it were not there, as the canvas does.
        settings: settings.ok ? settings.value : undefined,
      });
      return dictionaryItems(entries);
    };
    count().then(
      (items) => {
        if (current) {
          setDictionaries({ kind: 'ready', value: items });
        }
      },
      (failure: unknown) => {
        console.warn('Counting translations failed.', failure);
        if (current) {
          setDictionaries({ kind: 'failed' });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [project, siteKey, round]);

  // Each CMS count has a ticket: one that a newer count, another project or other languages overtook is dropped.
  const cmsTicket = useRef(0);
  const countCms = (): void => {
    cmsTicket.current += 1;
    const mine = cmsTicket.current;
    setCms({ kind: 'loading' });
    readCms(host.projectPath, site).then(
      (value) => {
        if (mine === cmsTicket.current) {
          setCms({ kind: 'ready', value });
        }
      },
      (failure: unknown) => {
        console.warn('Counting CMS translations failed.', failure);
        if (mine === cmsTicket.current) {
          setCms({ kind: 'failed' });
        }
      },
    );
  };
  // CMS items are built for the languages of their count: other languages, or another project, count again on request.
  useEffect(() => {
    cmsTicket.current += 1;
    setCms({ kind: 'idle' });
  }, [project, siteKey]);

  const items = [...(dictionaries.kind === 'ready' ? dictionaries.value : []), ...(cms.kind === 'ready' ? cms.value.items : [])];
  const openTarget = (target: StatusTarget): void => {
    switch (target.kind) {
      case 'code': {
        const openCode = host.openCode;
        if (openCode !== undefined) {
          void host.readFile(target.file).then((text) => openCode(target.file, text === undefined ? 1 : lineAt(text, target.offset)));
        }
        return;
      }
      case 'cms': {
        const connection = cms.kind === 'ready' ? cms.value.connections.find((each) => each.id === target.connection) : undefined;
        if (connection !== undefined) {
          host.openCms(connection, target);
        }
        return;
      }
      default: {
        const exhaustive: never = target;
        return exhaustive;
      }
    }
  };
  const linkable = (target: StatusTarget | undefined): target is StatusTarget => target !== undefined && (target.kind === 'cms' || host.openCode !== undefined);

  return (
    <section className="languages-section" data-languages-status="" aria-label={translate('languages.status.title')}>
      <div className="languages-section-head">
        <h3>{translate('languages.status.title')}</h3>
        <button
          type="button"
          className="languages-link"
          disabled={dictionaries.kind === 'loading'}
          onClick={() => {
            setRound((value) => value + 1);
            // A CMS that was counted is counted again with the dictionaries.
            if (cms.kind === 'ready' || cms.kind === 'failed') {
              countCms();
            }
          }}
        >
          {translate('languages.status.refresh')}
        </button>
      </div>
      {dictionaries.kind === 'loading' && <p className="languages-quiet">{translate('languages.status.loading')}</p>}
      {dictionaries.kind === 'failed' && <p className="languages-quiet">{translate('languages.status.failed')}</p>}
      {dictionaries.kind === 'ready' && dictionaries.value.length === 0 && cms.kind !== 'ready' && (
        <p className="languages-quiet">{translate('languages.status.noTexts')}</p>
      )}
      {(dictionaries.kind === 'ready' || cms.kind === 'ready') && (
        <ul className="languages-status" aria-label={translate('languages.status.title')}>
          {others.map((locale) => {
            const status = languageStatus(items, locale.code);
            const expanded = open === locale.code;
            return (
              <li key={locale.code} data-language={locale.code}>
                <button
                  type="button"
                  className="languages-status-row"
                  aria-expanded={expanded}
                  disabled={status.inherits === 0}
                  onClick={() => setOpen(expanded ? undefined : locale.code)}
                >
                  <span className="languages-status-chevron" aria-hidden="true">
                    {status.inherits > 0 && (expanded ? <ChevronDownIcon size={10} /> : <ChevronRightIcon size={10} />)}
                  </span>
                  <span className="languages-name-text">{localeName(locale.code)}</span>
                  <span className="languages-status-count" data-translated={status.translated} data-inherits={status.inherits} data-total={status.total}>
                    {translate('languages.status.count', { translated: status.translated, inherits: status.inherits, total: status.total })}
                  </span>
                </button>
                {expanded && (
                  <div className="languages-missing">
                    {status.missing.map((group) => (
                      <div key={sourceId(group.source)} className="languages-missing-group">
                        <h4>{group.source.kind === 'dictionary' ? group.source.file : group.source.title}</h4>
                        <ul>
                          {group.items.map((item) => {
                            const target = item.languages.get(locale.code)?.target;
                            const usedIn = item.usedIn.length === 0 ? undefined : translate('languages.status.usedIn', { files: item.usedIn.join(', ') });
                            const content = (
                              <>
                                <span className="languages-missing-label">{item.label}</span>
                                <span className="languages-missing-words">{item.words}</span>
                              </>
                            );
                            return (
                              <li key={`${sourceId(item.source)}\u0000${item.label}`}>
                                {linkable(target) ? (
                                  <button type="button" className="languages-missing-item" data-tooltip={usedIn} onClick={() => openTarget(target)}>
                                    {content}
                                  </button>
                                ) : (
                                  <span className="languages-missing-item" data-tooltip={usedIn}>
                                    {content}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="languages-cms">
        {cms.kind === 'idle' && (
          <button type="button" className="languages-link" onClick={countCms}>
            {translate('languages.status.cmsCount')}
          </button>
        )}
        {cms.kind === 'loading' && <p className="languages-quiet">{translate('languages.status.cmsLoading')}</p>}
        {cms.kind === 'failed' && <p className="languages-quiet">{translate('languages.status.cmsFailed')}</p>}
        {cms.kind === 'ready' && cms.value.items.length === 0 && <p className="languages-quiet">{translate('languages.status.cmsNone')}</p>}
      </div>
    </section>
  );
}

// Every saved CMS connection's translated fields, read one document at a time so a large CMS is never asked all at once.
// A collection whose first document has no translated field is not read further: a schema translates the same fields
// in every document of a type.
async function readCms(projectPath: string, site: SiteLocales): Promise<CmsRead> {
  const list = await listCmsConnections(projectPath);
  const others = site.locales.filter((locale) => locale.code !== site.defaultCode).map((locale) => locale.code);
  const items: StatusItem[] = [];
  for (const connection of list.connections) {
    const collections = await remoteCollections(projectPath, connection.id);
    if (!collections.ok) {
      continue;
    }
    for (const collection of collections.value) {
      const documents = await remoteDocuments(projectPath, connection.id, collection.name);
      if (!documents.ok) {
        continue;
      }
      let read = 0;
      for (const summary of documents.value.documents) {
        const document = await remoteDocument(projectPath, connection.id, summary.id);
        if (!document.ok) {
          continue;
        }
        read += 1;
        const translated = document.value.fields.some((field) => field.type.kind === 'localized');
        if (read === 1 && !translated) {
          break;
        }
        const place = { connection: connection.id, collection: collection.name, title: summary.title };
        items.push(...cmsItems(document.value, place, { primary: site.defaultCode, others }));
      }
    }
  }
  return { items, connections: list.connections };
}
