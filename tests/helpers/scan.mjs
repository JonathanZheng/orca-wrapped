// Finds private data in the files of a git repo, tracked or about to be.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Names can hold any letter, including accents stored as separate marks (\p{M}).
const UNIX_HOME = /\/(Users|home)\/[\p{L}\p{M}\p{N}._-]+/u;
const WINDOWS_HOME = /[A-Z]:\\{1,2}Users\\{1,2}[\p{L}\p{M}\p{N}._-]+/iu;
const EMAIL = /[\p{L}\p{M}\p{N}._%+-]+@[\p{L}\p{M}\p{N}.-]+\.\p{L}{2,}/gu;
const ALLOWED_EMAIL = /@(example\.com|users\.noreply\.github\.com)$/;
const BINARY = /\.(woff2?|png|jpe?g|gif|ico)$/i;

export function scanRepo(root) {
  // -z keeps names as they are. Without it git quotes unusual ones and they would be missed.
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && !BINARY.test(f) && fs.existsSync(path.join(root, f)));
  const found = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    if (UNIX_HOME.test(text) || WINDOWS_HOME.test(text)) found.push(`${file}: home path`);
    if ((text.match(EMAIL) ?? []).some((e) => !ALLOWED_EMAIL.test(e))) found.push(`${file}: email address`);
  }
  return found;
}
