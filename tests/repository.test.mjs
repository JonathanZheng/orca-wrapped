// Mistakes made once in this repository, checked so they are not made again. See AGENTS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// A saved summary.json was once ignored by git: the tests passed here and failed on CI.
test('git ignores nothing under tests or plugins', (t) => {
  const result = spawnSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--', 'tests', 'plugins'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) return t.skip('not a git checkout');
  assert.deepEqual(result.stdout.split('\n').filter((file) => file && !file.endsWith('.DS_Store')), []);
});
