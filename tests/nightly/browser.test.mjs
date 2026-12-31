// The built page in a real browser.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildHtml } from '../../skills/orca-wrapped/scripts/build.mjs';
import { chromePath, launch } from '../helpers/chrome.mjs';
import { temp } from '../helpers/cli.mjs';

// Skipping quietly on CI would look like a pass.
const skip = !chromePath && !process.env.CI && 'Chrome is not installed';
const demo = JSON.parse(fs.readFileSync(new URL('../../skills/orca-wrapped/assets/demo.json', import.meta.url)));
const PHONE = { width: 360, height: 640 };
let browser;
let problems = [];
let requests = [];

before(async () => {
  if (skip) return;
  browser = await launch();
  browser.listen(({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') problems.push(params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type)) problems.push(params.type);
    if (method === 'Log.entryAdded' && ['error', 'warning'].includes(params.entry.level)) problems.push(params.entry.text);
    if (method === 'Network.requestWillBeSent') requests.push(params.request.url);
  });
  for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await browser.send(`${domain}.enable`);
});
after(() => browser?.close());

/** Loads the story built from a summary. `still` asks for reduced motion. */
async function open(summary, { size = PHONE, still = false } = {}) {
  const file = path.join(temp(), 'story.html');
  fs.writeFileSync(file, buildHtml(summary));
  await browser.send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: true });
  await browser.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: still ? 'reduce' : 'no-preference' }],
  });
  problems = [];
  requests = [];
  const loaded = new Promise((resolve) => browser.listen(({ method }) => method === 'Page.loadEventFired' && resolve()));
  await browser.send('Page.navigate', { url: pathToFileURL(file).href });
  await loaded;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits for `check` to return something truthy, and returns it. */
async function until(check, what, ms = 30_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const value = await check();
    if (value) return value;
  }
  assert.fail(what);
}

/** Where a finger would press the button, once it is wholly on screen, visible and on top. */
const spot = (selector) =>
  until(
    () =>
      browser.run((s) => {
        const el = document.querySelector(s);
        const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
        const [x, y] = [left + width / 2, top + height / 2];
        const onScreen = width > 0 && height > 0 && left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
        const seen = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
        return onScreen && seen && el.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
      }, selector),
    `${selector} cannot be tapped`,
    5_000,
  );

async function tap(selector) {
  const at = await spot(selector);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  }
}

/** Starts the story unless it has been, pauses it and goes on to the named slide. Runs in the page. */
function goTo(id, started) {
  const active = () => document.querySelector('.slide.active');
  const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
  if (!started) document.querySelector('[data-start]').click();
  key('p');
  for (let i = 0; i < 40 && active().dataset.id !== id; i++) key('ArrowRight');
  return active().dataset.id;
}

test('the demo has no errors and asks for nothing from the network', { skip }, async () => {
  await open(demo);
  assert.equal(await browser.run(goTo, 'card'), 'card');
  await browser.run(() => document.fonts.ready.then(() => true));
  assert.deepEqual(problems, []);
  assert.ok(requests.length > 0);
  assert.deepEqual(requests.filter((url) => !/^(file|data|blob):/.test(url)), []);
});

test('the card saves as a 1080 by 1920 PNG', { skip }, async () => {
  await open(demo);
  await browser.run(goTo, 'card');
  const folder = temp();
  await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
  await tap('.slide.active [data-save]');
  // Chrome downloads under another name and renames the file when it is complete.
  const file = path.join(folder, 'orca-wrapped.png');
  await until(() => fs.existsSync(file), 'nothing was downloaded');
  const png = fs.readFileSync(file);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.toString('latin1', 12, 16), 'IHDR');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920]);
});

test('the saved story is the page exactly as it was built', { skip }, async () => {
  const save = async (folder) => {
    await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await tap('.slide.active [data-save-story]');
    const file = path.join(folder, 'orca.wrapped.html');
    await until(() => fs.existsSync(file), 'nothing was downloaded');
    return fs.readFileSync(file, 'utf8');
  };
  // Text that a careless rebuild of the page would mangle.
  const summary = structuredClone(demo);
  summary.usage.topProjects[0].label = 'caf\u00e9 </script> /*__CARD__*/ $&';
  await open(summary);
  // Get well into the story, and add what a browser extension might, before saving.
  await browser.run(goTo, 'card');
  await browser.run(() => {
    document.body.dataset.injected = 'yes';
    document.body.append(document.createElement('aside'));
    for (const id of ['fonts', 'wrapped-data']) document.getElementById(id).append(' ');
  });
  const folder = temp();
  const first = await save(folder);
  assert.equal(first, buildHtml(summary));

  const loaded = new Promise((resolve) => browser.listen(({ method }) => method === 'Page.loadEventFired' && resolve()));
  problems = [];
  await browser.send('Page.navigate', { url: pathToFileURL(path.join(folder, 'orca.wrapped.html')).href });
  await loaded;
  assert.equal(await browser.run(() => document.querySelector('.slide.active').dataset.id), 'cover');
  assert.equal(await browser.run(goTo, 'card'), 'card');
  assert.deepEqual(problems, []);
  assert.equal(await save(temp()), first);
});

test('the pod chart bars are wide enough to see on a phone', { skip }, async () => {
  await open(stress(), { still: true });
  await browser.run(goTo, 'pod');
  const widths = await browser.run(() => [...document.querySelectorAll('.slide.active .podbars i')].map((bar) => bar.getBoundingClientRect().width));
  assert.ok(widths.length > 0, 'no bars');
  assert.ok(Math.min(...widths) >= 6, `thinnest bar is ${Math.min(...widths)}px`);
});

test("a year's cover headline keeps to two lines", { skip }, async () => {
  for (const size of [PHONE, { width: 320, height: 568 }]) {
    await open({ ...demo, year: 2026 }, { size, still: true });
    const lines = await browser.run(async () => {
      await document.fonts.ready;
      const headline = document.createRange();
      headline.selectNodeContents(document.querySelector('.slide.active h1'));
      return new Set([...headline.getClientRects()].filter((box) => box.width).map((box) => Math.round(box.top))).size;
    });
    assert.equal(lines, 2, `at ${size.width} wide`);
  }
});

test('the buttons on the last slide each keep to one line', { skip }, async () => {
  for (const size of [PHONE, { width: 320, height: 568 }]) {
    await open(demo, { size, still: true });
    await browser.run(goTo, 'card');
    await browser.run(() => document.fonts.ready.then(() => true));
    const { lines, outside } = await browser.run(() => {
      const stage = document.querySelector('#stage').getBoundingClientRect();
      const buttons = [...document.querySelectorAll('.slide.active .actions button')];
      return {
        lines: buttons.map((button) => {
          const text = document.createRange();
          text.selectNodeContents(button);
          return text.getClientRects().length;
        }),
        outside: [...buttons, document.querySelector('.slide.active .actions+.small')].filter((element) => {
          const box = element.getBoundingClientRect();
          return box.left < stage.left || box.right > stage.right || box.bottom > stage.bottom;
        }).length,
      };
    });
    assert.deepEqual(lines, [1, 1, 1], `at ${size.width} wide`);
    assert.equal(outside, 0, `off the stage at ${size.width} wide`);
  }
});

/** Every slide of the demo, with numbers in the hundreds of millions and the longest names. */
function stress() {
  const big = (value) => {
    if (typeof value === 'number') return 987_654_321;
    if (Array.isArray(value)) return value.map(big);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, big(v)]));
    return value;
  };
  const summary = { ...big(demo), generatedAt: demo.generatedAt, coverage: demo.coverage, personality: demo.personality };
  summary.orchestration.peakOverlap = 240;
  summary.orchestration.dailyPeaks = Array.from({ length: 365 }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), peak: (i % 9) + 1 }));
  summary.usage.topProjects = ['W', 'M', 'N'].map((letter) => ({ label: letter.repeat(40), tokens: 987_654_321 }));
  summary.usage.topModels = summary.usage.topModels.map((m) => ({ ...m, model: 'W'.repeat(40) }));
  summary.profile.features = demo.profile.features.map((f) => ({ ...f, id: 'w'.repeat(40), count: 987_654_321 }));
  return summary;
}

test('no slide runs off a 360 by 640 screen, however big the values', { skip }, async () => {
  await open(stress(), { still: true });
  const seen = await browser.run(() => {
    const active = () => document.querySelector('.slide.active');
    const key = (k) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    const right = document.querySelector('#stage').getBoundingClientRect().right;
    const slides = [];
    const over = [];
    document.querySelector('[data-start]').click();
    for (let i = 0; i < 40; i++) {
      const page = active();
      slides.push(page.dataset.id);
      if (page.scrollHeight - page.clientHeight > 1) over.push(`${page.dataset.id}: too tall`);
      for (const el of page.querySelectorAll('p, h2, li, .tiles, .barrow, .chips')) {
        const past = Math.max(el.scrollWidth - el.clientWidth, el.getBoundingClientRect().right - right);
        if (past > 1) over.push(`${page.dataset.id}: ${el.tagName} too wide`);
      }
      if (page.dataset.id === 'card') break;
      key('ArrowRight');
    }
    return { slides, over };
  });
  assert.equal(seen.slides.length, 19);
  assert.deepEqual(seen.over, []);
});

test('with reduced motion, a slide waits to be tapped', { skip }, async () => {
  const secondSlide = async (still) => {
    await open(demo, { still });
    await browser.run(() => {
      document.querySelector('[data-start]').click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    });
  };
  const current = () => browser.run(() => document.querySelector('.slide.active').dataset.id);
  // With motion on, time how long this machine takes to move on by itself, then wait that long and more.
  await secondSlide(false);
  const started = Date.now();
  await until(async () => (await current()) !== 'agent-time', 'the slide never moved on with motion on', 60_000);
  const took = Date.now() - started;
  await secondSlide(true);
  await sleep(took + 3000);
  assert.equal(await current(), 'agent-time');
});

test('after Play again the quiz can be answered again', { skip }, async () => {
  await open(demo);
  const verdict = await browser.run((goToSource) => {
    const active = () => document.querySelector('.slide.active');
    document.querySelector('[data-start]').click();
    active().querySelector('[data-guess]').click();
    new Function(`return (${goToSource})`)()('card');
    active().querySelector('[data-replay]').click();
    active().querySelector('[data-guess="420"]').click();
    return active().querySelector('.verdict').textContent;
  }, goTo.toString());
  assert.equal(verdict, 'You guessed it.');
});

test('at 640 by 360, Start and Save can be tapped', { skip }, async () => {
  await open(demo, { size: { width: 640, height: 360 }, still: true });
  await tap('[data-start]');
  assert.equal(await browser.run(goTo, 'card', true), 'card');
  await spot('.slide.active [data-save]');
});
