// Desktop's Languages view (Settings > Languages): the siteLocales feature's panel with the Config screen's own host
// (src/ipc/configOptionsBridge.ts), so its changes to astro.config's `i18n` are Config's requests, written, read back
// and undone the same way. Composed here because the feature takes its host from the app layer.
import { useMemo, useRef } from 'react';
import LanguagesPanel from '../../features/siteLocales/LanguagesPanel';
import { desktopConfigOptionsHost } from '../../ipc/configOptionsBridge';
import { configAccessOf, type ConfigOptionsHost, type ConfigUndo } from '../../lib/configOptionsHost';
import { requestSettingsSection } from '../../lib/settingsSections';
import type { CodeReveal } from '../../lib/codeReveal';
import type { TranslationStatusHost } from '../../features/siteLocales/TranslationStatusView';
import type { HreflangHost } from '../../features/siteLocales/HreflangCheck';

export function DesktopLanguages({
  projectPath,
  code,
  record,
  notify,
  openFile,
  status,
  hreflang,
}: {
  readonly projectPath: string;
  readonly code: boolean;
  readonly record: (step: ConfigUndo) => void;
  readonly notify: (message: string) => void;
  /** Opens a project file in the code window, at a line when given; undefined where the role has no code. */
  readonly openFile: ((file: string, at?: CodeReveal) => void) | undefined;
  /** The translation status's reading of the project and its links; absent before the shell has handed one. */
  readonly status?: TranslationStatusHost | undefined;
  /** How the hreflang check reads the page the canvas shows (desktopHreflang.ts). */
  readonly hreflang?: HreflangHost | undefined;
}) {
  // The app's undo and file opener are read when used, so the host is not rebuilt on every render.
  const recordRef = useRef(record);
  recordRef.current = record;
  const openRef = useRef(openFile);
  openRef.current = openFile;
  const canOpen = openFile !== undefined;
  const config = useMemo(
    (): ConfigOptionsHost =>
      desktopConfigOptionsHost({
        projectPath,
        access: configAccessOf({ code }),
        record: (step) => recordRef.current(step),
        openFile: canOpen ? (file, at) => openRef.current?.(file, at) : undefined,
        openView: (target) => requestSettingsSection(target),
      }),
    [projectPath, code, canOpen],
  );
  return <LanguagesPanel config={config} notify={notify} openConfig={() => requestSettingsSection('config')} status={status} hreflang={hreflang} />;
}
