// Folder names that break code which treats a path as text in a web address or a shell.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { copyFolder, runCli, skill, temp } from '../helpers/cli.mjs';
import { makeOrcaDir } from '../helpers/fixture.mjs';
import { fullOrca } from '../helpers/full-orca.mjs';

const ODD = "Zoë's files (1) #2 %20 & 資料";

test('runs from, reads from and writes to folders with awkward names', () => {
  const root = path.join(temp(), ODD);
  const installed = path.join(root, 'orca-wrapped');
  const data = path.join(root, 'orca data');
  const out = path.join(root, 'my report');
  copyFolder(skill, installed);
  copyFolder(makeOrcaDir(fullOrca()), data);

  for (const [args, story] of [
    [['--orca-dir', data], 'orca.wrapped.html'],
    [['--demo'], 'demo.wrapped.html'],
  ]) {
    const result = runCli([...args, '--out', out, '--no-open'], { folder: installed });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, `${path.join(out, story)}\n`);
    const html = fs.readFileSync(path.join(out, story), 'utf8');
    assert.equal(html.match(/data:font\/woff2;base64,/g).length, 2);
  }
});
