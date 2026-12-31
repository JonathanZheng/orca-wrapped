import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { buildHtml } from '../skills/orca-wrapped/scripts/build.mjs';

const demo = JSON.parse(fs.readFileSync(new URL('../skills/orca-wrapped/assets/demo.json', import.meta.url)));
const html = buildHtml(demo);
// Font data is base64, which can spell anything by chance.
const text = html.replace(/data:font\/woff2;base64,[A-Za-z0-9+/=]+/g, 'data:font');
const dataOf = (page) => page.match(/<script id="wrapped-data" type="application\/json">([\s\S]*?)<\/script>/)[1];

test('the page makes no network requests', () => {
  assert.doesNotMatch(text, /(src|href)=["']https?:|url\(\s*["']?https?:|fetch\(|XMLHttpRequest|sendBeacon|@import/);
  assert.match(html, /default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:/);
});

test('fonts, scripts and data are all inlined', () => {
  assert.equal((html.match(/data:font\/woff2;base64,/g) ?? []).length, 2);
  assert.doesNotMatch(html, /__(FONTS|SLIDES|CARD|WRAPPED_DATA)__/);
  assert.deepEqual(JSON.parse(dataOf(html)), demo);
});

test('every inline script parses', () => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length >= 1);
  for (const code of scripts) assert.doesNotThrow(() => new vm.Script(code));
});

test('a label cannot close the data script', () => {
  const summary = structuredClone(demo);
  summary.usage.topProjects[0].label = '</script><img>/*__CARD__*/$&';
  const page = buildHtml(summary);
  assert.doesNotMatch(page, /<\/script><img>/);
  assert.deepEqual(JSON.parse(dataOf(page)), summary);
});

test('the page says it is unofficial and carries no other branding', () => {
  assert.match(html, /Unofficial/);
  assert.doesNotMatch(text, /\bAIS\b|googleapis|Claude Wrapped/);
  assert.match(html, /Nate Herk/);
});

test('motion can be turned off', () => {
  assert.match(html, /prefers-reduced-motion: reduce/);
});

test('each bundled font ships with its licence', () => {
  const fonts = new URL('../skills/orca-wrapped/assets/fonts/', import.meta.url);
  const names = fs.readdirSync(fonts);
  for (const font of names.filter((n) => n.endsWith('.woff2'))) {
    const licence = `${font.replace(/\.woff2$/, '')}.OFL.txt`;
    assert.ok(names.includes(licence), licence);
    assert.match(fs.readFileSync(new URL(licence, fonts), 'utf8'), /SIL Open Font License/i);
  }
});
