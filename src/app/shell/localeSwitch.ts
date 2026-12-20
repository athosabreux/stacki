// The title bar's language switcher chose another language: what the canvas does about it. `route` is the page on the
// canvas in that language. The canvas goes there as it follows a link, when the site has that page (localeSwitchOf in
// ../model/previewPage.ts); `missing` says it has not, and the canvas stays where it is. A template other than the one
// shown is asked for its entries first, and is opened unasked when they cannot be read (no dev server, a failing
// getStaticPaths): the canvas then shows what the site answers.
//
// Asking takes a moment, so two things are read late: `host.view` gives the shell as it is when the entries arrive, and
// only the last choice is answered, since a second language picked meanwhile is the one the person means.
import { canvasSiteLocales } from '../../features/siteLocales/canvasLocales';
import { routeLocalesOf } from '../../features/siteLocales/siteLocales';
import { readDynamicPaths } from '../../ipc/appBridge';
import type { ShellView } from '../App';
import { dynamicEntryIndexOf, localeSwitchOf } from '../model/previewPage';

/** What the switch reads of the shell: the pages, the page on the canvas with its entries, and the dev server to ask. */
export type LocaleSwitchView = Pick<ShellView, 'scan' | 'editStack' | 'currentPage' | 'dynamicPaths' | 'devUrl' | 'project'>;

export interface LocaleSwitchHost<View extends LocaleSwitchView> {
  /** The shell as it is now: read when the choice is made, and again when a template's entries arrive. */
  readonly view: () => View;
  /** Opens the route on the canvas as a followed link does (followCanvasRoute). */
  readonly follow: (view: View, route: string) => void;
  /** Says the page does not exist in that language. */
  readonly missing: () => void;
}

let switches = 0;

export function switchCanvasLocale<View extends LocaleSwitchView>(route: string, host: LocaleSwitchHost<View>): void {
  switches += 1;
  const asked = switches;
  const app = host.view();
  const locales = routeLocalesOf(canvasSiteLocales.get());
  const shownPath = (app.editStack[0] ?? app.currentPage)?.path;
  const next = localeSwitchOf(app.scan.pages, route, { pagePath: shownPath, entries: app.dynamicPaths, locales });
  switch (next.kind) {
    case 'open':
      host.follow(app, route);
      return;
    case 'missing':
      host.missing();
      return;
    case 'ask': {
      const { devUrl } = app;
      if (devUrl === undefined || devUrl === '') {
        host.follow(app, route);
        return;
      }
      // An answer to a choice that another one followed is dropped.
      const open = (): void => {
        if (switches === asked) {
          host.follow(host.view(), route);
        }
      };
      const refuse = (): void => {
        if (switches === asked) {
          host.missing();
        }
      };
      readDynamicPaths(app.project.path, next.page.path, devUrl).then((answer) => {
        // No entries at all is a template that could not be asked: the site answers.
        if (answer.entries.length > 0 && dynamicEntryIndexOf(answer.entries, next.entry) === undefined) {
          refuse();
        } else {
          open();
        }
      }, open);
      return;
    }
    default: {
      const exhaustive: never = next;
      return exhaustive;
    }
  }
}
