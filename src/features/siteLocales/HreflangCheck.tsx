// The Languages panel's hreflang check (read-only): the page the canvas shows is read as the dev server renders it,
// and each of the site's languages and `x-default` is marked found or missing (hreflang.ts). Nothing is written: where
// links are missing, the panel says what they are for and offers a snippet for a layout's head to copy.
import { useState } from 'react';
import type { Result } from '../../../shared/core/result';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { CodeBlock } from '../../ui/CodeBlock';
import { useCopy } from '../../ui/copyText';
import { hreflangReport, hreflangSnippet, type HreflangReport } from './hreflang';
import { localeName, type SiteLocales } from './siteLocales';

/** The page the canvas shows and the way to read it as rendered: the app's (desktopHreflang.ts). */
export interface HreflangHost {
  /** The preview's origin and the page's route on it; undefined while no preview runs or no page is open. */
  readonly page: () => { readonly origin: string; readonly route: string } | undefined;
  /** The page's HTML as the dev server renders it, or why it could not be read. */
  readonly render: (origin: string, route: string) => Promise<Result<string, string>>;
}

type Check =
  | { readonly kind: 'idle' }
  | { readonly kind: 'checking' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'done'; readonly route: string; readonly report: HreflangReport };

export function HreflangCheck({ host, site }: { readonly host: HreflangHost; readonly site: SiteLocales }) {
  const translate = useTranslate();
  const [check, setCheck] = useState<Check>({ kind: 'idle' });
  const { state: copied, copy } = useCopy();
  const codes = site.locales.map((locale) => locale.code);
  const snippet = hreflangSnippet({
    codes,
    folders: site.locales.filter((locale) => site.prefixDefault || locale.code !== site.defaultCode).map((locale) => locale.folder),
    primary: site.defaultCode,
    base: site.base,
  });
  const run = (): void => {
    const page = host.page();
    if (page === undefined) {
      setCheck({ kind: 'failed', message: translate('languages.hreflang.noPage') });
      return;
    }
    setCheck({ kind: 'checking' });
    host.render(page.origin, page.route).then(
      (read) =>
        setCheck(
          read.ok
            ? { kind: 'done', route: page.route, report: hreflangReport(read.value, codes) }
            : { kind: 'failed', message: translate('languages.hreflang.failed', { message: read.error }) },
        ),
      (failure: unknown) => setCheck({ kind: 'failed', message: translate('languages.hreflang.failed', { message: String(failure) }) }),
    );
  };
  return (
    <section className="languages-section" data-languages-hreflang="" aria-label={translate('languages.hreflang.title')}>
      <div className="languages-section-head">
        <h3>{translate('languages.hreflang.title')}</h3>
        <button type="button" className="languages-link" disabled={check.kind === 'checking'} onClick={run}>
          {translate('languages.hreflang.check')}
        </button>
      </div>
      <p className="languages-quiet">{translate('languages.hreflang.lead')}</p>
      {check.kind === 'checking' && <p className="languages-quiet">{translate('languages.hreflang.checking')}</p>}
      {check.kind === 'failed' && <p className="languages-quiet">{check.message}</p>}
      {check.kind === 'done' && (
        <>
          <p className="languages-route">{check.route}</p>
          <ul className="languages-hreflang" data-complete={check.report.complete ? '' : undefined}>
            {check.report.languages.map((language) => (
              <li key={language.code} data-found={language.link === undefined ? undefined : ''}>
                <span className="languages-name-text">{localeName(language.code)}</span>
                <span className="languages-code">{language.link?.hreflang ?? language.code}</span>
                <span className={language.link === undefined ? 'languages-missing-mark' : 'languages-found-mark'}>
                  {translate(language.link === undefined ? 'languages.hreflang.missing' : 'languages.hreflang.found')}
                </span>
              </li>
            ))}
            <li data-found={check.report.xDefault === undefined ? undefined : ''}>
              <span className="languages-name-text">x-default</span>
              <span className="languages-code">{check.report.xDefault?.href ?? ''}</span>
              <span className={check.report.xDefault === undefined ? 'languages-missing-mark' : 'languages-found-mark'}>
                {translate(check.report.xDefault === undefined ? 'languages.hreflang.missing' : 'languages.hreflang.found')}
              </span>
            </li>
          </ul>
          {check.report.complete ? (
            <p className="languages-quiet">{translate('languages.hreflang.complete')}</p>
          ) : (
            <div className="languages-snippet">
              <p className="languages-quiet">{translate('languages.hreflang.hint')}</p>
              <CodeBlock text={snippet} language="astro" label={translate('languages.hreflang.snippet')} />
              <button type="button" className="languages-link" onClick={() => copy(snippet)}>
                {translate(
                  copied === 'copied' ? 'languages.hreflang.copied' : copied === 'failed' ? 'languages.hreflang.copyFailed' : 'languages.hreflang.copy',
                )}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
