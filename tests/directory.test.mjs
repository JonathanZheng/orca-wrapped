// The plugin submitted to the Claude directory: instructions only, within the validator's rules for
// an organization that is not Verified.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const folder = path.join(root, 'plugins', 'orca-wrapped');
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');

const IMAGES = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico'];
const TEXT = ['.md', '.txt', '.json', '.yml', '.yaml'];
const entries = () => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory());

test('holds only the file types the directory accepts from anyone', () => {
  let bytes = 0;
  for (const entry of entries()) {
    const file = path.join(entry.parentPath, entry.name);
    const extension = path.extname(entry.name).toLowerCase();
    assert.ok(entry.isFile(), `${entry.name} is not a regular file`);
    assert.ok([...IMAGES, ...TEXT].includes(extension) || entry.name === 'LICENSE', `${entry.name} is not allowed`);
    if (IMAGES.includes(extension)) continue;
    const content = fs.readFileSync(file);
    bytes += content.length;
    assert.ok(!content.includes(0), `${entry.name} holds a NUL byte`);
    assert.equal(Buffer.from(content.toString('utf8')).compare(content), 0, `${entry.name} is not UTF-8`);
    assert.ok(!content.toString().startsWith('#!'), `${entry.name} starts with #!`);
  }
  assert.ok(bytes < 256 * 1024);
});

test('has the manifest, readme, licence and icon a listing needs', () => {
  const plugin = JSON.parse(read(folder, '.claude-plugin', 'plugin.json'));
  const whole = JSON.parse(read(root, '.claude-plugin', 'plugin.json'));
  assert.deepEqual([plugin.name, plugin.version, plugin.license], [whole.name, whole.version, 'MIT']);
  const prose = read(folder, 'README.md').replace(/```[\s\S]*?```/g, ' ');
  assert.ok(prose.split(/\s+/).filter(Boolean).length >= 40);
  assert.equal(read(folder, 'LICENSE'), read(root, 'LICENSE'));
  const icon = (base) => fs.readFileSync(path.join(base, '.claude-plugin', 'icon.png'));
  assert.ok(icon(folder).equals(icon(root)));
});

// The person installs the program themselves. Nothing here may fetch it, or read a key from their machine.
test('neither installs anything nor reads a variable', () => {
  for (const entry of entries().filter((e) => e.name.endsWith('.md'))) {
    const text = read(entry.parentPath, entry.name);
    assert.doesNotMatch(text, /\b(npm|npx|pnpm|yarn|bun|brew|pip|uvx?|git|curl|wget)\s+(i|install|add|exec|clone|run|x)\b/, entry.name);
    assert.doesNotMatch(text, /\$[A-Za-z_{(]|!`/, entry.name);
  }
});

test('the skill runs the command that the repository installs', () => {
  const skill = read(folder, 'skills', 'orca-wrapped', 'SKILL.md');
  assert.match(skill, /^---\nname: orca-wrapped\ndescription: [^\n]+\n---\n/);
  assert.match(skill, /```bash\norca-wrapped\n```/);
  const bin = JSON.parse(read(root, 'package.json')).bin['orca-wrapped'];
  assert.ok(read(root, bin).startsWith('#!/usr/bin/env node\n'));
  // The link both files give has to lead to a heading in the repository's readme.
  const link = 'https://github.com/JonathanZheng/orca-wrapped#install-the-command';
  assert.ok(skill.includes(link) && read(folder, 'README.md').includes(link));
  assert.match(read(root, 'README.md'), /^#+ Install the command$/m);
});

test('gives the listing its documentation, support and privacy links', () => {
  const plugin = JSON.parse(read(folder, '.claude-plugin', 'plugin.json'));
  const repository = 'https://github.com/JonathanZheng/orca-wrapped';
  assert.equal(plugin.displayName, 'Orca Wrapped');
  assert.equal(plugin.documentationUrl, `${repository}#readme`);
  assert.equal(plugin.supportUrl, `${repository}/issues`);
  assert.equal(plugin.privacyPolicyUrl, `${repository}#privacy`);
  // A privacy policy has to say what is collected and how long it is kept.
  const privacy = read(root, 'README.md').split(/^## Privacy$/m)[1].split(/^## /m)[0];
  assert.match(privacy, /author collects nothing/);
  assert.match(privacy, /until you delete them/);
});
