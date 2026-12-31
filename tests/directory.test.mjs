// The plugin submitted to the Claude directory: instructions only, within the validator's rules for
// an organization that is not Verified.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isSupported } from '../skills/orca-wrapped/scripts/node-version.mjs';

/** Enough of a version range for ours: choices split by ||, each a list of >= and < bounds. */
function satisfies(version, range) {
  const number = (text) => [...text.split('.'), 0, 0].slice(0, 3).reduce((sum, part) => sum * 1000 + Number(part), 0);
  return range.split('||').some((choice) =>
    choice.trim().split(/\s+/).every((bound) => {
      const [, sign, limit] = /^(>=|<)(.+)$/.exec(bound);
      return sign === '<' ? number(version) < number(limit) : number(version) >= number(limit);
    }),
  );
}

const root = fileURLToPath(new URL('..', import.meta.url));
const folder = path.join(root, 'plugins', 'orca-wrapped');
const read = (...parts) => fs.readFileSync(path.join(...parts), 'utf8');

const entries = () => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory());

// A short list, so that a new file is a decision and not an accident. The images are compared below.
test('holds these files and no others, as plain text apart from the icon', () => {
  const found = entries().map((e) => path.relative(folder, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
  assert.deepEqual(found.sort(), [
    '.claude-plugin/icon.png',
    '.claude-plugin/plugin.json',
    'LICENSE',
    'README.md',
    'screenshot.jpeg',
    'skills/orca-wrapped/SKILL.md',
  ]);
  for (const entry of entries()) {
    assert.ok(entry.isFile(), `${entry.name} is not a regular file`);
    if (/\.(png|jpeg)$/.test(entry.name)) continue;
    const content = fs.readFileSync(path.join(entry.parentPath, entry.name));
    assert.ok(content.length < 256 * 1024, `${entry.name} is too large`);
    assert.ok(!content.includes(0), `${entry.name} holds a NUL byte`);
    assert.equal(Buffer.from(content.toString('utf8')).compare(content), 0, `${entry.name} is not UTF-8`);
    assert.ok(!content.toString().startsWith('#!'), `${entry.name} starts with #!`);
  }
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
  // The listing shows the screenshot the repository already has, which is made from invented data.
  assert.ok(fs.readFileSync(path.join(folder, 'screenshot.jpeg')).equals(fs.readFileSync(path.join(root, 'docs', 'screenshots', 'story-page.jpeg'))));
  assert.match(read(folder, 'README.md'), /^!\[[^\]]+\]\(screenshot\.jpeg\)$/m);
});

// The person installs the program themselves. The one instruction to run anything is the command itself.
test('tells the agent to run the command and nothing else', () => {
  for (const [file, commands] of [['skills/orca-wrapped/SKILL.md', ['orca-wrapped\n']], ['README.md', []]]) {
    const text = read(folder, ...file.split('/'));
    const blocks = [...text.matchAll(/^ *(?:```|~~~)[^\n]*\n([\s\S]*?)^ *(?:```|~~~)/gm)].map((match) => match[1]);
    assert.deepEqual(blocks, commands, file);
    assert.doesNotMatch(text, /^( {4}|\t)/m, `${file} has an indented block`);
    assert.doesNotMatch(text, /\b(npm|npx|pnpm|yarn|bunx?|deno|brew|pipx?|uvx?|curl|wget|git clone)\b/i, file);
    assert.doesNotMatch(text, /\$[A-Za-z_{(]|!`/, file);
  }
});

test('the skill runs the command that the repository installs', () => {
  const skill = read(folder, 'skills', 'orca-wrapped', 'SKILL.md');
  assert.match(skill, /^---\nname: orca-wrapped\ndescription: [^\n]+\n---\n/);
  assert.match(skill, /```bash\norca-wrapped\n```/);
  const { bin: { 'orca-wrapped': bin }, engines } = JSON.parse(read(root, 'package.json'));
  // npm takes the same versions the command does.
  for (const version of ['22.12.0', '22.13.0', '22.99.0', '23.0.0', '23.3.0', '23.4.0', '24.0.0']) {
    assert.equal(satisfies(version, engines.node), isSupported(version), version);
  }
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

// The directory's readers install what the readme names, so it has to be code that cannot change under them.
test('the install command names one commit', () => {
  const section = read(root, 'README.md').split(/^### Install the command$/m)[1].split(/^\*\*/m)[0];
  const urls = section.match(/https:\/\/\S+\.tar\.gz/g);
  assert.equal(urls.length, 1);
  assert.match(urls[0], /^https:\/\/github\.com\/JonathanZheng\/orca-wrapped\/archive\/[0-9a-f]{40}\.tar\.gz$/);
});
