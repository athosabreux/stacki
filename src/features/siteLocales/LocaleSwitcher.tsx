// The title bar's language switcher, after Webflow's locale switcher: on a site built in several languages
// (astro.config `i18n`), it says which language the canvas shows and opens the same page in another one. The page
// opens as a link followed on the canvas does, so a dynamic page keeps its template and lands on the entry of that
// language. Its menu is Webflow's: a heading that names the current language, a search box, the languages with a
// check on the current one and "Primary" on the primary one, and a last row that opens the site's language settings.
// A site in one language shows no switcher. The languages and the page's language come from the project's store
// (canvasLocales.ts), which the translation texts read too, so the switcher and the editing always agree.
import { useTranslate } from '../../lib/i18n/useTranslate';
import Dropdown from '../../ui/Dropdown';
import { useLiveValue } from '../../ui/liveValue';
import { canvasSite } from './canvasLocales';
import { localeName, routeInLocale, type SiteLocale, type SiteLocales } from './siteLocales';

interface LocaleSwitcherProps {
  /** Opens a route of the site (without its `base`) as a followed link does, for the language it is written in. */
  readonly onRoute: (route: string, target: SiteLocale) => void;
  /** Opens the screen where the site's languages are set (Settings > Languages, LanguagesPanel.tsx). */
  readonly onManage: () => void;
}

// The menu's last row is not a language: its value is one no language code can be (a code has no space).
const MANAGE = 'manage locales';

export function LocaleSwitcher({ onRoute, onManage }: LocaleSwitcherProps) {
  const translate = useTranslate();
  const shown = useLiveValue(canvasSite);
  if (shown === undefined) {
    return undefined;
  }
  const { site, route, current } = shown;
  const label = translate('shell.localeSwitcher.title');
  const heading = translate('shell.localeSwitcher.current', { name: localeName(current.code) });
  return (
    <span className="route-picker locale-picker" data-tooltip={label} aria-label={label}>
      <Dropdown
        className="route-dd"
        menuClassName="route-menu"
        value={current.code}
        searchable
        searchPlaceholder={translate('shell.localeSwitcher.search')}
        options={[
          ...site.locales.map((locale) => ({
            value: locale.code,
            label: localeName(locale.code),
            group: heading,
            keywords: `${locale.code} ${locale.folder}`,
            hint: locale.code === site.defaultCode ? translate('shell.localeSwitcher.primary') : localeFolder(locale, site),
          })),
          { value: MANAGE, label: translate('shell.localeSwitcher.manage'), pinned: true, dim: true },
        ]}
        onChange={(code: string) => {
          const target = site.locales.find((locale) => locale.code === code);
          if (code === MANAGE) {
            onManage();
          } else if (target !== undefined && target.code !== current.code) {
            onRoute(routeInLocale(route, site, target), target);
          }
        }}
        livePreview={false}
      />
    </span>
  );
}

// Where its pages sit: `/` for a default language without a folder, else `/en`.
function localeFolder(locale: SiteLocale, site: SiteLocales): string {
  return locale.code === site.defaultCode && !site.prefixDefault ? '/' : `/${locale.folder}`;
}
