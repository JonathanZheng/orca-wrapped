// Opening the story, from a user folder with a space in its name.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { runCli, temp } from '../helpers/cli.mjs';

const recorder = new URL('../helpers/record-spawn.mjs', import.meta.url).href;

/** The program and arguments the command opens the demo with. */
function launch() {
  const home = path.join(temp(), 'Jane Q Public');
  fs.mkdirSync(home);
  const log = path.join(temp(), 'spawned.json');
  const result = runCli(['--demo'], { home, node: ['--import', recorder], env: { SPAWN_LOG: log } });
  assert.equal(result.status, 0, result.stderr);
  return { call: JSON.parse(fs.readFileSync(log, 'utf8')), story: path.join(home, 'orca-wrapped-report', 'demo.wrapped.html') };
}

test('hands the whole path to this system’s opener as one argument', () => {
  const { call, story } = launch();
  const expected = { darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'] }[process.platform] ?? ['xdg-open'];
  assert.deepEqual(call, [...expected, story]);
});

// Registers a made-up file type, so it only runs on a CI machine that is thrown away afterwards.
const realWindows = process.platform === 'win32' && Boolean(process.env.CI);

test('Windows passes a path with a space through to the program for the file', { skip: !realWindows }, async () => {
  const tools = temp();
  const seen = path.join(tools, 'seen.txt');
  const script = path.join(tools, 'record.cjs');
  fs.writeFileSync(script, "require('node:fs').writeFileSync(require('node:path').join(__dirname, 'seen.txt'), process.argv[2]);\n");
  const register = path.join(tools, 'register.cmd');
  fs.writeFileSync(
    register,
    `@echo off\r\nassoc .orcaopentest=OrcaOpenTest\r\nftype OrcaOpenTest="${process.execPath}" "${script}" "%%1"\r\n`,
  );
  const registered = spawnSync('cmd', ['/d', '/c', register], { encoding: 'utf8' });
  assert.equal(registered.status, 0, registered.stderr);

  const folder = path.join(temp(), 'Jane Q Public');
  fs.mkdirSync(folder);
  const file = path.join(folder, 'story.orcaopentest');
  fs.writeFileSync(file, 'x');
  const [command, ...args] = launch().call;
  spawnSync(command, [...args.slice(0, -1), file], { stdio: 'ignore' });

  for (let waited = 0; waited < 60_000 && !fs.existsSync(seen); waited += 500) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.ok(fs.existsSync(seen), 'the program for the file never ran');
  assert.equal(fs.realpathSync.native(fs.readFileSync(seen, 'utf8')), fs.realpathSync.native(file));
});
