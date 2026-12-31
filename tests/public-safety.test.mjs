// This repo is public. Fails if a file holds a home folder path or a real email address.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const HOME_PATH = /(\/Users\/|\/home\/|[A-Z]:\\{1,2}Users\\{1,2})[A-Za-z0-9._-]+/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const ALLOWED_EMAIL = /@(example\.com|users\.noreply\.github\.com)$/;
const BINARY = /\.(woff2?|png|jpe?g|gif|ico)$/i;

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && !BINARY.test(f) && fs.existsSync(path.join(root, f)));

test('no file holds a home path or an email address', () => {
  const found = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    if (HOME_PATH.test(text)) found.push(`${file}: home path`);
    if ((text.match(EMAIL) ?? []).some((e) => !ALLOWED_EMAIL.test(e))) found.push(`${file}: email address`);
  }
  assert.deepEqual(found, []);
});
