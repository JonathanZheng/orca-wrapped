import fs from 'node:fs';
import path from 'node:path';

// Only the macOS location has been checked against a real install.
function platformDefault(env, platform, home) {
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'orca');
  if (platform === 'win32') return env.APPDATA ? path.join(env.APPDATA, 'orca') : null;
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'orca');
}

export function resolveOrcaDir({ env, platform, home, override }) {
  const dir = override || env.ORCA_WRAPPED_DATA_DIR || platformDefault(env, platform, home);
  return dir && fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ? dir : null;
}
