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

const install = (folder, spec = fullOrca()) => copyFolder(makeOrcaDir(spec), folder);

/** Data with another count, so that reading the wrong folder shows. */
function other() {
  const spec = fullOrca();
  spec['orca-stats.json'].aggregates.totalAgentsSpawned = 7;
  return spec;
}

test('finds the data where Orca keeps it on this system', () => {
  const home = temp();
  install(PLACES[process.platform](home));
  finds('default place', { home });
});

// The usual place holds other data in these, so falling back to it fails the test.
test('follows XDG_CONFIG_HOME on Linux', { skip: process.platform !== 'linux' }, () => {
  const [home, config] = [temp(), temp()];
  install(PLACES.linux(home), other());
  install(path.join(config, 'orca'));
  finds('XDG_CONFIG_HOME', { home, env: { XDG_CONFIG_HOME: config } });
});

test('ORCA_WRAPPED_DATA_DIR wins over the usual place', () => {
  const [home, folder] = [temp(), temp()];
  install(PLACES[process.platform](home), other());
  install(folder);
  finds('ORCA_WRAPPED_DATA_DIR', { home, env: { ORCA_WRAPPED_DATA_DIR: folder } });
});
