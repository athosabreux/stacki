// Builds this fork's macOS app for the machine it runs on: unsigned, Apple silicon only, as a
// plain .app folder, and with no update feed. The official installers update themselves from
// flowtricks' release feed; a fork that kept that feed would be replaced by the next official
// release and lose its own changes, so the feed is removed (`publish=null`), which leaves the
// app without an app-update.yml and the updater with nothing to download.
// The signing overrides are the ones scripts/release/distMacUnsigned.ts uses.
// Usage: `node scripts/fork/buildMac.mts` (after `npm ci`); the result is release/mac-arm64/Stacki.app.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const BUILDER_OVERRIDES = [
  '--mac',
  'dir',
  '--arm64',
  '-c.publish=null',
  '-c.mac.forceCodeSigning=false',
  '-c.mac.notarize=false',
  '-c.mac.identity=null',
  '-c.electronFuses.resetAdHocDarwinSignature=true',
] as const;

function run(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error !== undefined) {
    console.error(`${command} could not start: ${result.error.message}`);
    process.exit(1);
  } else if (result.status === 0) {
    return;
  } else {
    process.exit(result.status ?? 1);
  }
}

run(NPM, ['run', 'build']);
run(process.execPath, [fileURLToPath(new URL('../../node_modules/electron-builder/cli.js', import.meta.url)), ...BUILDER_OVERRIDES]);
console.log('Built release/mac-arm64/Stacki.app');
