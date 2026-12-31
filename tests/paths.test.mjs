import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { resolveOrcaDir } from '../skills/orca-wrapped/scripts/collect/paths.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const home = makeOrcaDir({
  'Library/Application Support/orca/x': '',
  'AppData/orca/x': '',
  '.config/orca/x': '',
  'xdg/orca/x': '',
  'elsewhere/x': '',
});
const at = (...parts) => path.join(home, ...parts);

test('finds the data folder for each platform', () => {
  assert.equal(resolveOrcaDir({ env: {}, platform: 'darwin', home }), at('Library', 'Application Support', 'orca'));
  assert.equal(resolveOrcaDir({ env: { APPDATA: at('AppData') }, platform: 'win32', home }), at('AppData', 'orca'));
  assert.equal(resolveOrcaDir({ env: {}, platform: 'linux', home }), at('.config', 'orca'));
  assert.equal(resolveOrcaDir({ env: { XDG_CONFIG_HOME: at('xdg') }, platform: 'linux', home }), at('xdg', 'orca'));
});

test('an explicit folder beats the environment, which beats the platform default', () => {
  const env = { ORCA_WRAPPED_DATA_DIR: at('elsewhere') };
  assert.equal(resolveOrcaDir({ env, platform: 'darwin', home }), at('elsewhere'));
  assert.equal(resolveOrcaDir({ env, platform: 'darwin', home, override: at('xdg') }), at('xdg'));
});

test('returns null when the path is a file', () => {
  const file = at('elsewhere', 'x');
  assert.equal(resolveOrcaDir({ env: {}, platform: 'darwin', home, override: file }), null);
  assert.equal(resolveOrcaDir({ env: { ORCA_WRAPPED_DATA_DIR: file }, platform: 'darwin', home }), null);
});

test('returns null when the folder is missing', () => {
  assert.equal(resolveOrcaDir({ env: {}, platform: 'darwin', home: at('nobody') }), null);
  assert.equal(resolveOrcaDir({ env: {}, platform: 'darwin', home, override: at('nope') }), null);
  assert.equal(resolveOrcaDir({ env: {}, platform: 'win32', home }), null);
});
