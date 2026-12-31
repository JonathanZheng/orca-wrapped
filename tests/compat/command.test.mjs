// The `orca-wrapped` command, installed from this repository the way a person would.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { temp } from '../helpers/cli.mjs';

// Resolved so that it has no trailing backslash, which would escape the closing quote on Windows.
const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const windows = process.platform === 'win32';

/** npm and what it installs are batch files on Windows, which only a shell can start. */
function run(command, args, options) {
  const quote = (text) => (windows ? `"${text}"` : text);
  // A quoted name that is looked up on PATH makes a batch file look for its own files in the current folder.
  const name = path.isAbsolute(command) ? quote(command) : command;
  return spawnSync(name, args.map(quote), { encoding: 'utf8', shell: windows, ...options });
}

test('installs as a command that builds the demo', () => {
  const [prefix, out, home] = [temp(), temp(), temp()];
  const npm = windows ? 'npm.cmd' : 'npm';
  const env = { ...process.env, npm_config_cache: temp(), HOME: home, USERPROFILE: home };
  const flags = ['--offline', '--no-audit', '--no-fund'];
  const packed = run(npm, ['pack', root, '--pack-destination', out, ...flags], { env, cwd: out });
  assert.equal(packed.status, 0, packed.stderr);
  const archive = path.join(out, fs.readdirSync(out).find((name) => name.endsWith('.tgz')));
  const installed = run(npm, ['install', '--global', '--prefix', prefix, archive, ...flags], { env, cwd: out });
  assert.equal(installed.status, 0, installed.stderr);

  const command = windows ? path.join(prefix, 'orca-wrapped.cmd') : path.join(prefix, 'bin', 'orca-wrapped');
  const story = path.join(temp(), 'story');
  const result = run(command, ['--demo', '--no-open', '--out', story], { env, cwd: out });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fs.existsSync(path.join(story, 'demo.wrapped.html')));
});
