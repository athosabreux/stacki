// The Assets panel's size-variant IPC (shared/ipc/assetVariants.ts): replacing every file of a stack of size
// variants from one new picture (electron/project/imageVariants.ts).
import * as path from 'node:path';
import type { MainHost } from './mainHost';
import { replaceImageStack } from '../project/imageVariants';
import { ENCODABLE_IMAGE } from '../../shared/properties/imageVariants';
import { translateMain } from '../lib/mainLocale';

export function registerImageVariantHandlers(host: Pick<MainHost, 'ipcMain' | 'noteAppWrite' | 'send' | 'showOpenDialog'>): void {
  // Encoding several sizes is heavy; one job at a time, with no growing queue (as assets:convert).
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
      const result = await replaceImageStack({ projectPath, rels, sourcePath: source, noteAppWrite: host.noteAppWrite });
      host.send('assets:changed', {});
      if (!result.ok) {
        throw new Error(result.error);
      }
      return { replaced: result.value };
    }),
  );
}
