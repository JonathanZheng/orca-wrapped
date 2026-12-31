#!/usr/bin/env node
// Builds your Orca Wrapped from the Orca data on this computer. Nothing is uploaded.
// stdout is the path of the story; everything else goes to stderr.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { isSupported } from './node-version.mjs';

const USAGE = 'Usage: node wrapped.mjs [--orca-dir <folder>] [--out <folder>] [--no-open] [--demo]';
const SECTIONS = ['stats', 'usage', 'orchestration', 'sessions', 'journal', 'prs', 'profile'];

// Node 22 warns that node:sqlite is experimental. It is noise to the person running this.
function hideSqliteWarning() {
  const emit = process.emitWarning;
  process.emitWarning = (warning, ...rest) => {
    if (!String(warning?.message ?? warning).includes('SQLite')) emit.call(process, warning, ...rest);
  };
}

function open(file) {
  const [command, args] = {
    darwin: ['open', [file]],
    win32: ['rundll32', ['url.dll,FileProtocolHandler', file]],
  }[process.platform] ?? ['xdg-open', [file]];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
  // A launcher can start and still fail, and waiting to find out would hold up the command.
  console.error('If it did not open, open that file in a browser.');
}

// Each file is written to a new private one first and then moved into place. That replaces a link
// rather than writing through it, and leaves no half written story behind.
function publish(files) {
  for (const [file] of files) {
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) throw Object.assign(new Error(file), { code: 'EISDIR' });
  }
  const staged = [];
  try {
    for (const [file, text] of files) {
      const temporary = `${file}.${process.pid}.tmp`;
      // Listed for removal once this run has created it, so that a half written file goes too.
      const handle = fs.openSync(temporary, 'wx', 0o600);
      staged.push([temporary, file]);
      try {
        fs.writeFileSync(handle, text);
      } finally {
        fs.closeSync(handle);
      }
    }
    for (const [temporary, file] of staged) fs.renameSync(temporary, file);
  } finally {
    for (const [temporary] of staged) fs.rmSync(temporary, { force: true });
  }
}

async function readOrca(override) {
  // Loaded here, after the version check: older Node has no node:sqlite to import.
  hideSqliteWarning();
  const { collect } = await import('./collect/index.mjs');
  const { resolveOrcaDir } = await import('./collect/paths.mjs');
  const dir = resolveOrcaDir({ env: process.env, platform: process.platform, home: os.homedir(), override });
  if (!dir) return null;
  return collect(dir, { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, now: Date.now() });
}

async function main(argv) {
  if (!isSupported(process.versions.node)) {
    console.error(`Orca Wrapped needs Node 22.13 or later (on Node 23, 23.4 or later). This is Node ${process.versions.node}.`);
    return 1;
  }
  let options;
  try {
    ({ values: options } = parseArgs({
      args: argv,
      options: { 'orca-dir': { type: 'string' }, out: { type: 'string' }, 'no-open': { type: 'boolean' }, demo: { type: 'boolean' } },
    }));
  } catch {
    console.error(USAGE);
    return 1;
  }

  const summary = options.demo
    ? JSON.parse(fs.readFileSync(new URL('../assets/demo.json', import.meta.url), 'utf8'))
    : await readOrca(options['orca-dir']);
  for (const { source, reason } of summary?.skipped ?? []) console.error(`skipped ${source} (${reason})`);
  if (!summary || !SECTIONS.some((section) => summary[section])) {
    console.error('Found no Orca data. If Orca keeps it somewhere else, pass --orca-dir <folder>.');
    return 2;
  }

  // Never the current folder by default: it may be a repository, and this is personal.
  const out = path.resolve(options.out ?? path.join(os.homedir(), 'orca-wrapped-report'));
  fs.mkdirSync(out, { recursive: true });
  // The demo has its own names so that it cannot overwrite your real story.
  const [data, story] = options.demo ? ['demo-summary.json', 'demo.wrapped.html'] : ['summary.json', 'orca.wrapped.html'];
  const { buildHtml } = await import('./build.mjs');
  publish([
    [path.join(out, story), buildHtml(summary)],
    [path.join(out, data), `${JSON.stringify(summary, null, 2)}\n`],
  ]);
  console.log(path.join(out, story));
  if (!options['no-open']) open(path.join(out, story));
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`Orca Wrapped failed: ${error.code ?? error.message}`);
  process.exitCode = 1;
}
