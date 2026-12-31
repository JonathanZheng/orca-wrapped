// This repo is public. Fails if a file holds a home folder path or a real email address.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scanRepo } from './helpers/scan.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('no file holds a home path or an email address', () => {
  assert.deepEqual(scanRepo(root), []);
});

// Canaries are put together at run time so that this file passes its own scan.
const BACKSLASH = '\\';
const address = (user, domain) => [user, domain].join('@');

function repoWith(name, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-scan-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  fs.writeFileSync(path.join(dir, name), text);
  return dir;
}

test('scans files whose names are not plain ASCII', () => {
  const dir = repoWith('café.md', address('someone', 'corp.test'));
  assert.deepEqual(scanRepo(dir), ['café.md: email address']);
});

test('catches home paths however they are written', () => {
  const paths = [
    ['', 'Users', 'someone'].join('/'),
    ['', 'home', 'émile'].join('/'),
    ['c:', 'users', 'someone'].join(BACKSLASH),
    ['D:', 'Users', 'someone'].join(BACKSLASH + BACKSLASH),
  ];
  for (const leak of paths) {
    assert.deepEqual(scanRepo(repoWith('a.txt', `see ${leak}`)), ['a.txt: home path'], leak);
  }
});

test('catches email addresses with accented letters', () => {
  assert.deepEqual(scanRepo(repoWith('a.txt', address('josé', 'corp.test'))), ['a.txt: email address']);
});

test('lets example and noreply addresses through', () => {
  const text = [address('a', 'example.com'), address('1+a', 'users.noreply.github.com'), 'uses actions/checkout@v4'].join(' ');
  assert.deepEqual(scanRepo(repoWith('a.txt', text)), []);
});
