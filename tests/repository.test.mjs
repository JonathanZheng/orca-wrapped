// Mistakes made once in this repository, checked so they are not made again. See AGENTS.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// A saved summary.json was once ignored by git: the tests passed here and failed on CI.
// A downloaded copy of the source has no .git to ask. In a checkout, git failing is a failure.
const skip = !fs.existsSync(new URL('../.git', import.meta.url)) && 'not a git checkout';

test('git ignores nothing under tests or plugins', { skip }, () => {
  const result = spawnSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', '--', 'tests', 'plugins'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, String(result.error ?? result.stderr));
  assert.deepEqual(result.stdout.split('\n').filter((file) => file && !file.endsWith('.DS_Store')), []);
});

test('commit subjects carry no scope', { skip }, () => {
  const result = spawnSync('git', ['log', '--format=%s'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, String(result.error ?? result.stderr));
  assert.deepEqual(result.stdout.split('\n').filter((subject) => /^[a-z]+\(/.test(subject)), []);
});

test('the README and both skills list every option the command takes', () => {
  const usage = /const USAGE = '([^']+)'/.exec(fs.readFileSync(new URL('../skills/orca-wrapped/scripts/wrapped.mjs', import.meta.url), 'utf8'))[1];
  const options = usage.match(/--[a-z-]+/g);
  assert.ok(options.includes('--year'));
  for (const file of ['README.md', 'skills/orca-wrapped/SKILL.md', 'plugins/orca-wrapped/skills/orca-wrapped/SKILL.md']) {
    const text = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.deepEqual(options.filter((option) => !text.includes(`| \`${option}`)), [], file);
  }
});

test('git ignores the files of a one year story, which can hold project names', { skip }, () => {
  const names = ['orca.wrapped.2026.html', 'summary.2026.json'];
  const result = spawnSync('git', ['check-ignore', ...names], { cwd: root, encoding: 'utf8' });
  assert.deepEqual(result.stdout.split('\n').filter(Boolean), names);
});
