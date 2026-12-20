// The Languages panel's translation status on Desktop: the project's Astro files from the scan (pages, layouts and
// components, the files whose calls the canvas reads too), read through the same host the canvas's texts use, and the
// two places a text to translate opens: a dictionary entry in the code window, a CMS document in the CMS panel with
// the language to translate chosen (src/ui/cmsLanguageRequest.ts).
import type { ShellView } from '../App';
import type { TranslationStatusHost } from '../../features/siteLocales/TranslationStatusView';
import { projectRelativePath } from '../../lib/projectPath';
import { requestCmsLanguage } from '../../ui/cmsLanguageRequest';
import { boundTextHost } from './desktopCanvasText';

/** The role's code permission is applied by the Settings panel, which knows the role (DesktopSettings.tsx). */
export function desktopLanguageStatus(app: ShellView): TranslationStatusHost {
  const host = boundTextHost(app);
  const root = app.project.path;
  return {
    projectPath: root,
    files: () => {
      const { pages, layouts, components } = app.scan;
      const paths = [...pages.map((page) => page.path), ...layouts.map((layout) => layout.path), ...components.map((component) => component.path)];
      const relative = paths.filter((file) => file.endsWith('.astro')).map((file) => projectRelativePath(root, file, window.avb.platform));
      return [...new Set(relative)];
    },
    readFile: host.readFile,
    readModule: host.readModule,
    openCode: (file, line) => void app.openProjectFile(file, { line }),
    openCms: (connection, target) => {
      requestCmsLanguage({ document: target.document, language: target.language });
      app.setCmsRemote({ connection, collection: target.collection, item: { id: target.document, title: target.title } });
      app.setLeftTab('cms');
    },
  };
}
