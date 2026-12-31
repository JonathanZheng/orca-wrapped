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

// Changes the machine's file types, so it only runs where the workflow says the machine is thrown away afterwards.
const realWindows = process.platform === 'win32' && process.env.ORCA_TEST_REGISTER_FILE_TYPES === '1';

/** Runs lines as a batch file, which saves quoting them for the command line. */
function batch(file, ...lines) {
  fs.writeFileSync(file, ['@echo off', ...lines, ''].join('\r\n'));
  return spawnSync('cmd', ['/d', '/c', file], { encoding: 'utf8' });
}

test('Windows passes a path with a space through to the program for the file', { skip: !realWindows }, async () => {
  const tools = temp();
  const seen = path.join(tools, 'seen.txt');
  const script = path.join(tools, 'record.cjs');
  // Written under another name first, so that the file is complete as soon as it is there.
  fs.writeFileSync(
    script,
    "const fs = require('node:fs');\nconst out = require('node:path').join(__dirname, 'seen.txt');\nfs.writeFileSync(`${out}.part`, process.argv[2]);\nfs.renameSync(`${out}.part`, out);\n",
  );
  const type = `orcatest${process.pid}${Date.now()}`;
  try {
    const registered = batch(
      path.join(tools, 'register.cmd'),
      `assoc .${type}=${type}`,
      `ftype ${type}="${process.execPath}" "${script}" "%%1"`,
    );
    assert.equal(registered.status, 0, registered.stderr);

    const folder = path.join(temp(), 'Jane Q Public');
    fs.mkdirSync(folder);
    const file = path.join(folder, `story.${type}`);
    fs.writeFileSync(file, 'x');
    const [command, ...args] = launch().call;
    const launched = spawnSync(command, [...args.slice(0, -1), file], { stdio: 'ignore' });
    assert.equal(launched.status, 0, String(launched.error));

    for (let waited = 0; waited < 60_000 && !fs.existsSync(seen); waited += 500) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    assert.ok(fs.existsSync(seen), 'the program for the file never ran');
    assert.equal(fs.realpathSync.native(fs.readFileSync(seen, 'utf8')), fs.realpathSync.native(file));
  } finally {
    batch(path.join(tools, 'unregister.cmd'), `assoc .${type}=`, `ftype ${type}=`);
  }
});
