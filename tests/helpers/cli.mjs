import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const skill = fileURLToPath(new URL('../../skills/orca-wrapped/', import.meta.url));
export const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orca-test-'));

/** Runs the command with every place it looks for Orca's data moved under `home`. */
export function runCli(args, { home = temp(), env = {}, node = [], folder = skill } = {}) {
  return spawnSync(process.execPath, [...node, path.join(folder, 'scripts', 'wrapped.mjs'), ...args], {
    cwd: temp(),
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      APPDATA: path.join(home, 'AppData', 'Roaming'),
      XDG_CONFIG_HOME: '',
      ORCA_WRAPPED_DATA_DIR: '',
      ...env,
    },
    encoding: 'utf8',
  });
}

/** Copies a folder file by file. Node 22's own copy has trouble with some names on Windows. */
export function copyFolder(from, to) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const [source, target] = [path.join(from, entry.name), path.join(to, entry.name)];
    if (entry.isDirectory()) copyFolder(source, target);
    else {
      fs.mkdirSync(to, { recursive: true });
      fs.copyFileSync(source, target);
    }
  }
}
