// The title bar's language switcher, after Webflow's locale switcher: on a site built in several languages
// (astro.config `i18n`), it says which language the canvas shows and opens the same page in another one. The page
// opens as a link followed on the canvas does, so a dynamic page keeps its template and lands on the entry of that
// language. Its menu is Webflow's: a heading that names the current language, a search box, the languages with a
// check on the current one and "Primary" on the primary one, and a last row that opens the site's language settings.
// A site in one language shows no switcher. The languages are read from the Config screen's reply and read
// again when the window is focused, so a language added in astro.config shows without reopening the project.
// The language shown is also said to whoever edits text per language (canvasLocales.ts).
import { useEffect, useState } from 'react';
import { parseIpcPayload } from '../../../shared/ipc/ipcPayloads';
import { parseConfigOptionsState, parseConfigResult } from '../../../shared/properties/configOptions/configOptionsReplies';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { onWindowReturn } from '../../lib/windowReturn';
import Dropdown from '../../ui/Dropdown';
import { publishCanvasLocales, translationLocalesOf } from './canvasLocales';
import { localeName, localeOfRoute, routeInLocale, siteLocalesOf, type SiteLocale, type SiteLocales } from './siteLocales';

interface LocaleSwitcherProps {
  readonly projectPath: string;
  /** The address the canvas shows, or undefined before the preview runs. */
  readonly liveUrl: string | undefined;
  /** Opens a route of the site as a followed link does. */
  readonly onRoute: (route: string) => void;
  /** Opens the screen where the site's languages are set (the Config screen's i18n options). */
  readonly onManage: () => void;
}

// The menu's last row is not a language: its value is one no language code can be (a code has no space).
const MANAGE = 'manage locales';

export function LocaleSwitcher({ projectPath, liveUrl, onRoute, onManage }: LocaleSwitcherProps) {
  const translate = useTranslate();
  const site = useSiteLocales(projectPath);
  const route = routeOf(liveUrl);
  const current = site === undefined || route === undefined ? undefined : localeOfRoute(route, site);
  const currentCode = current?.code;
  useEffect(() => {
    const shown = site?.locales.find((locale) => locale.code === currentCode);
    publishCanvasLocales(site === undefined || shown === undefined ? undefined : translationLocalesOf(site, shown));
  }, [site, currentCode]);
  useEffect(() => () => publishCanvasLocales(undefined), []);
  if (site === undefined || route === undefined || current === undefined) {
    return undefined;
  }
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
            onRoute(routeInLocale(route, site, target));
          }
        }}
        livePreview={false}
      />
    </span>
  );
}

function useSiteLocales(projectPath: string): SiteLocales | undefined {
  const [site, setSite] = useState<SiteLocales | undefined>(undefined);
  useEffect(() => {
    let current = true;
    const read = async (): Promise<void> => {
      const reply = parseConfigResult(await window.avb.readConfigOptions(parseIpcPayload('config:read', { projectPath })), parseConfigOptionsState);
      if (current) {
        setSite(reply.ok ? siteLocalesOf(reply.value.options) : undefined);
      }
    };
    // A config that cannot be read shows no switcher; the Config screen says why.
    const readQuietly = (): void => {
      read().catch(() => {
        if (current) {
          setSite(undefined);
        }
      });
    };
    readQuietly();
    const stop = onWindowReturn(readQuietly);
    return () => {
      current = false;
      stop();
    };
  }, [projectPath]);
  return site;
}

// Where its pages sit: `/` for a default language without a folder, else `/en`.
function localeFolder(locale: SiteLocale, site: SiteLocales): string {
  return locale.code === site.defaultCode && !site.prefixDefault ? '/' : `/${locale.folder}`;
}

function routeOf(liveUrl: string | undefined): string | undefined {
  if (liveUrl === undefined) {
    return undefined;
  }
  try {
    return new URL(liveUrl).pathname;
  } catch {
    return undefined;
  }
}
