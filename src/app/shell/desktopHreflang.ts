// Settings > Languages' hreflang check on Desktop: the page the canvas shows, read as the project's dev server renders
// it. The renderer cannot fetch the dev server itself (another origin, no CORS), so the read goes through main's
// `audit:render`, the Audits panel's way to a rendered page (loopback origins only, with a timeout).
import { boolean, record, text } from '../../../shared/core/boundary';
import { err, ok } from '../../../shared/core/result';
import { parseIpcPayload } from '../../../shared/ipc/ipcPayloads';
import type { HreflangHost } from '../../features/siteLocales/HreflangCheck';
import type { ShellView } from '../App';

export function desktopHreflang(app: ShellView): HreflangHost {
  const projectPath = app.project.path;
  return {
    page: () => {
      if (app.devStatus !== 'on' || !app.devUrl || !app.liveUrl) {
        return undefined;
      }
      try {
        const shown = new URL(app.liveUrl);
        return { origin: new URL(app.devUrl).origin, route: `${shown.pathname}${shown.search}` };
      } catch {
        return undefined;
      }
    },
    render: async (origin, route) => {
      const answer = record(await window.avb.renderAuditPage(parseIpcPayload('audit:render', { projectPath, devUrl: origin, route })));
      return boolean(answer['ok']) ? ok(text(answer['html'])) : err(text(answer['message']));
    },
  };
}
