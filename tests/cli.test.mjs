import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isSupported } from '../skills/orca-wrapped/scripts/node-version.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const root = new URL('..', import.meta.url);
const cli = fileURLToPath(new URL('skills/orca-wrapped/scripts/wrapped.mjs', root));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orca-cli-'));
const readJson = (file) => JSON.parse(fs.readFileSync(new URL(file, root), 'utf8'));

// No warning flag here: people run it as plain "node wrapped.mjs".
function run(args, { cwd = temp(), home = temp() } = {}) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, ORCA_WRAPPED_DATA_DIR: '' };
  return spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: 'utf8' });
}

const fixture = () =>
  makeOrcaDir({
    'orca-stats.json': {
      aggregates: { totalAgentsSpawned: 12, totalPRsCreated: 3, totalAgentTimeMs: 7_200_000, firstEventAt: Date.UTC(2026, 2, 1) },
    },
  });

test('builds the story and prints only its path', () => {
  const out = temp();
  const result = run(['--orca-dir', fixture(), '--out', out, '--no-open']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\.wrapped\.html\n$/);
  assert.equal(result.stdout.trim(), path.join(out, 'orca.wrapped.html'));
  assert.equal(result.stderr, '');
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, 'summary.json'), 'utf8')).stats.agentsSpawned, 12);
});

test('writes to the home folder and never to the current one', () => {
  const cwd = temp();
  const home = temp();
  const result = run(['--orca-dir', fixture(), '--no-open'], { cwd, home });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(fs.readdirSync(cwd), []);
  assert.ok(fs.existsSync(path.join(home, 'orca-wrapped-report', 'orca.wrapped.html')));
});

test('lists what it had to skip on stderr', () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, 'orca-claude-usage.json'), '{broken');
  const result = run(['--orca-dir', dir, '--out', temp(), '--no-open']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /skipped usage:claude \(SyntaxError\)/);
});

test('exits 2 when there is no Orca data', () => {
  for (const dir of ['/nonexistent', temp()]) {
    const home = temp();
    const result = run(['--orca-dir', dir, '--no-open'], { home });
    assert.equal(result.status, 2, dir);
    assert.match(result.stderr, /no Orca data/i);
    assert.equal(result.stdout, '');
    assert.deepEqual(fs.readdirSync(home), []);
  }
});

test('an unknown option exits 1', () => {
  const result = run(['--nope']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage/);
});

test('the demo needs no Orca data and leaves a real summary alone', () => {
  const out = temp();
  fs.writeFileSync(path.join(out, 'summary.json'), 'mine');
  const result = run(['--demo', '--out', out, '--no-open']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), path.join(out, 'demo.wrapped.html'));
  assert.equal(fs.readFileSync(path.join(out, 'summary.json'), 'utf8'), 'mine');
});

test('knows which Node versions can run it', () => {
  for (const version of ['22.13.0', '23.4.0', '24.0.0', '25.2.1']) assert.ok(isSupported(version), version);
  for (const version of ['18.20.0', '20.19.0', '22.12.0', '23.3.0']) assert.ok(!isSupported(version), version);
});

test('the plugin files name the plugin and the skill alike', () => {
  const plugin = readJson('.claude-plugin/plugin.json');
  assert.equal(plugin.name, 'orca-wrapped');
  // Plugin users only get an update when this changes, so a release raises it.
  assert.match(plugin.version, /^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/);
  assert.equal(plugin.author.name, 'JonathanZheng');
  const market = readJson('.claude-plugin/marketplace.json');
  assert.equal(market.name, 'orca-wrapped');
  assert.equal(market.owner.name, 'JonathanZheng');
  assert.deepEqual([market.plugins[0].name, market.plugins[0].source], ['orca-wrapped', './']);
  const skill = fs.readFileSync(new URL('skills/orca-wrapped/SKILL.md', root), 'utf8');
  assert.match(skill, /^---\nname: orca-wrapped\n/);
  assert.match(skill, /scripts\/wrapped\.mjs/);
  assert.doesNotMatch(skill, /CLAUDE_PLUGIN_ROOT/);
});

test('an output name linked to another file is replaced, not written through', () => {
  const out = temp();
  fs.writeFileSync(path.join(out, 'summary.json'), 'mine');
  // A hard link, because Windows needs extra rights to make a symbolic one.
  fs.linkSync(path.join(out, 'summary.json'), path.join(out, 'demo-summary.json'));
  const result = run(['--demo', '--out', out, '--no-open']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(path.join(out, 'summary.json'), 'utf8'), 'mine');
});

test('a blocked output writes neither file', () => {
  for (const blocked of ['demo.wrapped.html', 'demo-summary.json']) {
    const out = temp();
    fs.mkdirSync(path.join(out, blocked));
    const result = run(['--demo', '--out', out, '--no-open']);
    assert.equal(result.status, 1, blocked);
    assert.equal(result.stdout, '');
    assert.deepEqual(fs.readdirSync(out), [blocked]);
  }
});

test('the files can be read only by their owner', { skip: process.platform === 'win32' }, () => {
  const out = temp();
  assert.equal(run(['--demo', '--out', out, '--no-open']).status, 0);
  for (const file of ['demo.wrapped.html', 'demo-summary.json']) {
    assert.equal(fs.statSync(path.join(out, file)).mode & 0o777, 0o600, file);
  }
});

test('says how to open the story when the browser does not', { skip: process.platform === 'win32' }, () => {
  const bin = temp();
  for (const name of ['open', 'xdg-open']) fs.writeFileSync(path.join(bin, name), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const out = temp();
  const home = temp();
  const env = { ...process.env, HOME: home, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const result = spawnSync(process.execPath, [cli, '--demo', '--out', out], { env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /did not open.*browser/i);
  assert.equal(result.stdout, `${path.join(out, 'demo.wrapped.html')}\n`);
});

test('the stated Node versions match the ones accepted', () => {
  for (const file of ['README.md', 'skills/orca-wrapped/SKILL.md']) {
    assert.match(fs.readFileSync(new URL(file, root), 'utf8'), /22\.13 or later \(on Node 23, 23\.4 or later\)/, file);
  }
});

// Runs the demo with a helper loaded first, to fail in ways a real disk does.
function runWith(helper, out, env = {}) {
  const preload = new URL(`helpers/${helper}`, import.meta.url).href;
  const args = ['--import', preload, cli, '--demo', '--out', out, '--no-open'];
  return spawnSync(process.execPath, args, { env: { ...process.env, ...env }, encoding: 'utf8' });
}

test('a write that fails halfway leaves nothing behind', () => {
  const out = temp();
  const result = runWith('full-disk.mjs', out);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /ENOSPC/);
  assert.deepEqual(fs.readdirSync(out), []);
});

test('a file that already has a temporary name is left alone', () => {
  const out = temp();
  const result = runWith('taken-name.mjs', out, { TAKEN_IN: out });
  assert.equal(result.status, 1, result.stderr);
  const [kept, ...others] = fs.readdirSync(out);
  assert.deepEqual(others, []);
  assert.equal(fs.readFileSync(path.join(out, kept), 'utf8'), 'mine');
});

// The plugin directory's limits: a square PNG, 512 to 2048 pixels a side, under 2 MB.
test('the plugin has an icon the directory accepts', () => {
  const icon = fs.readFileSync(new URL('.claude-plugin/icon.png', root));
  assert.equal(icon.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG signature');
  assert.equal(icon.subarray(12, 16).toString(), 'IHDR');
  const [width, height] = [icon.readUInt32BE(16), icon.readUInt32BE(20)];
  assert.equal(width, height);
  assert.ok(width >= 512 && width <= 2048, `${width} pixels`);
  assert.ok(icon.length < 2_000_000, `${icon.length} bytes`);
});

const thisYear = new Date().getFullYear();
const totalsFrom = (day) =>
  makeOrcaDir({
    'orca-stats.json': { aggregates: { totalAgentsSpawned: 12, totalPRsCreated: 3, totalAgentTimeMs: 7_200_000, firstEventAt: day } },
    'orca-claude-usage.json': {
      sessions: [],
      dailyAggregates: [{ day: `${thisYear}-01-01`, model: 'claude-opus-4', inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }],
    },
  });

test('a year gets its own files and says what it left out', () => {
  const out = temp();
  const result = run(['--orca-dir', totalsFrom(Date.UTC(2021, 0, 2)), '--out', out, '--no-open', '--year', String(thisYear)]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), path.join(out, `orca.wrapped.${thisYear}.html`));
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, `summary.${thisYear}.json`), 'utf8')).year, thisYear);
  assert.match(result.stderr, /left out .*agents spawned/);
  assert.deepEqual(fs.readdirSync(out).sort(), [`orca.wrapped.${thisYear}.html`, `summary.${thisYear}.json`]);
});

test('a year with no data says which year and exits 2', () => {
  const result = run(['--orca-dir', totalsFrom(Date.UTC(2021, 0, 2)), '--out', temp(), '--no-open', '--year', '2022']);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /no Orca data for 2022/);
  // There is data, only not for that year, and the difference should show.
  assert.match(result.stderr, /left out of 2022.*agents spawned/);
});

test('refuses a year that is not one, and a year for the demo', () => {
  for (const args of [['--year', 'last'], ['--year', '1999'], ['--year', String(thisYear + 1)], ['--year', String(thisYear), '--demo']]) {
    const out = temp();
    const result = run([...args, '--out', out, '--no-open']);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, /--year/);
    assert.deepEqual(fs.readdirSync(out), []);
  }
});

