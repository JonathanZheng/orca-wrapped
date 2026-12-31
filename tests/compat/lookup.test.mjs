// Finding Orca's data on the system the tests run on, with no folder given.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyFolder, runCli, temp } from '../helpers/cli.mjs';
import { makeOrcaDir } from '../helpers/fixture.mjs';
import { fullOrca } from '../helpers/full-orca.mjs';

const PLACES = {
  darwin: (home) => path.join(home, 'Library', 'Application Support', 'orca'),
  win32: (home) => path.join(home, 'AppData', 'Roaming', 'orca'),
  linux: (home) => path.join(home, '.config', 'orca'),
};

function finds(data, options) {
  const out = temp();
  const result = runCli(['--out', out, '--no-open'], options);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '', data);
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'summary.json'), 'utf8')).stats.agentsSpawned, 120);
}

const install = (folder) => copyFolder(makeOrcaDir(fullOrca()), folder);

test('finds the data where Orca keeps it on this system', () => {
  const home = temp();
  install(PLACES[process.platform](home));
  finds('default place', { home });
});

test('follows XDG_CONFIG_HOME on Linux', { skip: process.platform !== 'linux' }, () => {
  const config = temp();
  install(path.join(config, 'orca'));
  finds('XDG_CONFIG_HOME', { env: { XDG_CONFIG_HOME: config } });
});

test('ORCA_WRAPPED_DATA_DIR wins over the usual place', () => {
  const folder = temp();
  install(folder);
  finds('ORCA_WRAPPED_DATA_DIR', { env: { ORCA_WRAPPED_DATA_DIR: folder } });
});
