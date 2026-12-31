// Drives an installed Chrome over its own debugging protocol, so the tests need no packages.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const INSTALLED = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
  win32: [`${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`],
};

export const chromePath = [process.env.CHROME_PATH, ...(INSTALLED[process.platform] ?? [])].find((p) => p && fs.existsSync(p));

function portOf(child) {
  return new Promise((resolve, reject) => {
    let log = '';
    const timer = setTimeout(() => reject(new Error(`Chrome did not start: ${log.slice(-500)}`)), 30_000);
    child.stderr.on('data', (data) => {
      log += data;
      const match = /ws:\/\/127\.0\.0\.1:(\d+)\//.exec(log);
      if (!match) return;
      clearTimeout(timer);
      resolve(match[1]);
    });
    child.once('exit', () => reject(new Error(`Chrome stopped: ${log.slice(-500)}`)));
  });
}

export async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'orca-chrome-'));
  const sandbox = process.env.CI && process.platform === 'linux' ? ['--no-sandbox'] : [];
  const child = spawn(
    chromePath,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      // The tests click from a script, which Chrome does not count as a person, so it would warn about the music.
      '--autoplay-policy=no-user-gesture-required',
      ...sandbox,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const port = await portOf(child);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

  let last = 0;
  const waiting = new Map();
  const listeners = new Set();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach((listen) => listen(message));
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++last, { resolve, reject });
      socket.send(JSON.stringify({ id: last, method, params }));
    });

  return {
    send,
    listen: (listener) => listeners.add(listener),
    /** Runs a function in the page and returns what it returns. */
    async run(fn, ...args) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: `(${fn})(...${JSON.stringify(args)})`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async close() {
      // 'close' comes once Chrome and every helper it started have let go of the pipe.
      const gone = new Promise((resolve) => child.once('close', resolve));
      // Asked to quit, Chrome takes its helpers with it. Killed, it can leave them writing to the profile.
      send('Browser.close').catch(() => {});
      const forced = setTimeout(() => {
        child.kill('SIGKILL');
        child.stderr.destroy();
      }, 10_000);
      await gone;
      clearTimeout(forced);
      socket.close();
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
      } catch {
        // Something left in the temporary folder is not a failed test.
      }
    },
  };
}
