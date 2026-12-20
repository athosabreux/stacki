// The Assets panel's size-variant IPC (shared/ipc/assetVariants.ts): choosing files for an upload with sizes,
// writing them (electron/project/imageVariants.ts), and replacing every file of a stack from one new picture.
import * as path from 'node:path';
import type { MainHost } from './mainHost';
import { importImageVariants, replaceImageStack } from '../project/imageVariants';
import { ENCODABLE_IMAGE } from '../../shared/properties/imageVariants';
import { translateMain } from '../lib/mainLocale';

export function registerImageVariantHandlers(host: Pick<MainHost, 'ipcMain' | 'noteAppWrite' | 'send' | 'showOpenDialog'>): void {
  // Encoding many sizes is heavy; one job at a time, with no growing queue (as assets:convert).
  let running = false;
  const exclusive = async <Value>(job: () => Promise<Value>): Promise<Value> => {
    if (running) {
      throw new Error(translateMain('error.images.busy'));
    }
    running = true;
    try {
      return await job();
    } finally {
      running = false;
    }
  };

  // Only asks which files: the renderer shows the size dialog before anything is copied.
  host.ipcMain.handle('assets:pickFiles', async () => {
    const result = await host.showOpenDialog({ title: translateMain('dialog.open.assets.title'), properties: ['openFile', 'multiSelections'] });
    return { filePaths: result.canceled ? [] : result.filePaths };
  });

  host.ipcMain.handle('assets:importVariants', async (_event, { projectPath, destRel: targetRel, filePaths, options }) =>
    exclusive(async () => {
      try {
        return await importImageVariants({ projectPath, targetRel, filePaths, options, noteAppWrite: host.noteAppWrite });
      } finally {
        host.send('assets:changed', {});
      }
    }),
  );

  // A cancel replaces nothing and is no failure.
  host.ipcMain.handle('assets:replaceStack', async (_event, { projectPath, rels }) =>
    exclusive(async () => {
      const first = rels[0];
      if (first === undefined) {
        return { replaced: 0 };
      }
      const picked = await host.showOpenDialog({ title: translateMain('dialog.open.replace.title', { name: path.basename(first) }), properties: ['openFile'] });
      const source = picked.filePaths[0];
      if (picked.canceled || source === undefined) {
        return { replaced: 0 };
      }
      if (!ENCODABLE_IMAGE.test(source)) {
        throw new Error(translateMain('error.images.stackSource'));
      }
      // The panel refreshes whatever happened, also after a throw part-way: some files may already be new.
      try {
        const result = await replaceImageStack({ projectPath, rels, sourcePath: source, noteAppWrite: host.noteAppWrite });
        if (!result.ok) {
          throw new Error(result.error);
        }
        return { replaced: result.value };
      } finally {
        host.send('assets:changed', {});
      }
    }),
  );
}
