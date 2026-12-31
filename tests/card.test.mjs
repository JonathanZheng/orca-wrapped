import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../skills/orca-wrapped/assets/slides.js';
import '../skills/orca-wrapped/assets/card.js';

const { options, draw } = globalThis.OrcaCard;
const demo = JSON.parse(fs.readFileSync(new URL('../skills/orca-wrapped/assets/demo.json', import.meta.url)));
const empty = { schemaVersion: 1, generatedAt: '2026-06-30T12:00:00.000Z', coverage: {}, skipped: [] };

/** A canvas that only remembers the text drawn on it. */
function fakeCanvas() {
  const written = [];
  const context = new Proxy(
    { fillText: (text) => written.push(String(text)), measureText: (text) => ({ width: String(text).length * 20 }) },
    { get: (target, key) => target[key] ?? (() => {}), set: () => true },
  );
  return { written, getContext: () => context };
}

// Every free-text field holds a marker that must never reach the card.
const labelled = structuredClone(demo);
labelled.usage.topProjects = [{ label: 'CANARY-project', tokens: 5 }];
labelled.usage.topModels = [{ model: 'CANARY-model', agent: 'claude', outputTokens: 5 }];
labelled.orchestration.topAgents = [{ agent: 'CANARY-agent', dispatches: 5 }];
labelled.profile.features = [{ id: 'CANARY-feature', count: 5, firstDay: '2026-01-01' }];

test('offers only the allowed numbers', () => {
  assert.deepEqual(options(demo).map((o) => o.id), ['agents', 'hours', 'peak', 'tokens', 'prs', 'encores', 'activeDays']);
  assert.doesNotMatch(JSON.stringify(options(labelled)), /CANARY/);
});

test('offers nothing without data', () => {
  assert.equal(options(empty).length, 0);
});

test('draws a 1080 by 1920 card with the type, the picked numbers and the disclaimer', () => {
  const canvas = fakeCanvas();
  draw(canvas, ['peak', 'prs', 'encores'], labelled);
  assert.deepEqual([canvas.width, canvas.height], [1080, 1920]);
  const text = canvas.written.join(' | ');
  for (const part of ['Pod Leader', '7', '57', '41', 'Unofficial', 'Jan 12, 2026']) assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /CANARY|186|420/);
});

test('the card of a one year story names the year', () => {
  const canvas = fakeCanvas();
  draw(canvas, [], { ...demo, year: 2025 });
  assert.ok(canvas.written.includes('Orca Wrapped 2025'), canvas.written.join(' | '));
});

test('draws a card even with no data', () => {
  const canvas = fakeCanvas();
  draw(canvas, [], empty);
  assert.doesNotMatch(canvas.written.join(' '), /NaN|undefined/);
  assert.ok(canvas.written.join(' ').includes('Unofficial'));
});
