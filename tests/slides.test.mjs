import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../skills/orca-wrapped/assets/slides.js';

const { build, view } = globalThis.OrcaSlides;
const demo = JSON.parse(fs.readFileSync(new URL('../skills/orca-wrapped/assets/demo.json', import.meta.url)));
const empty = { schemaVersion: 1, generatedAt: '2026-06-30T12:00:00.000Z', timeZone: 'UTC', coverage: {}, skipped: [] };
const ALL_IDS = [
  'cover', 'agents-quiz', 'agent-time', 'pod', 'headliners', 'crossover', 'tokens', 'encore', 'deep-dives', 'outcomes',
  'night', 'trust', 'crew', 'queue', 'actions', 'places', 'shipped', 'features', 'personality', 'card',
];
const ids = (summary) => build(summary).map((s) => s.id);
const slide = (summary, id) => build(summary).find((s) => s.id === id);
const page = (summary) => build(summary).map(view).join('\n');

// The smallest history a new user could have.
const sparse = {
  ...empty,
  coverage: { stats: { from: '2026-06-30', to: '2026-06-30' } },
  stats: { agentsSpawned: 1, prsCreated: 0, agentHours: 0.1 },
  usage: { byAgent: [{ agent: 'claude', tokens: 900, sessions: 1 }], topModels: [], mixedModelSessions: 0, activeDays: 1, topProjects: [] },
};

test('full data shows every slide in order', () => {
  assert.deepEqual(ids(demo), ALL_IDS);
});

test('no data leaves only the cover and the card', () => {
  assert.deepEqual(ids(empty), ['cover', 'card']);
});

test('a missing section drops its slides', () => {
  const without = ids({ ...demo, orchestration: undefined });
  for (const id of ['pod', 'encore', 'deep-dives', 'outcomes', 'night']) assert.ok(!without.includes(id), id);
});

test('a slide whose main number is zero is left out', () => {
  assert.deepEqual(ids(sparse), ['cover', 'agents-quiz', 'agent-time', 'headliners', 'tokens', 'card']);
});

test('every data slide states a date range', () => {
  for (const s of build(demo).filter((x) => !['cover', 'personality', 'card'].includes(x.id))) {
    assert.match(s.range, /\d/, s.id);
    assert.ok(view(s).includes(s.range), s.id);
  }
});

test('a slide with no coverage of its own still has a date', () => {
  assert.match(slide({ ...demo, coverage: {} }, 'crew').range, /Jun 30, 2026/);
});

test('the quiz offers the real number among two others', () => {
  const quiz = slide(demo, 'agents-quiz').quiz;
  assert.equal(quiz.answer, 420);
  assert.deepEqual([...quiz.options].sort((a, b) => a - b), [168, 420, 966]);
});

test('sparse data never prints NaN or undefined', () => {
  assert.doesNotMatch(page(sparse), /NaN|undefined/);
  assert.doesNotMatch(page(empty), /NaN|undefined/);
  assert.doesNotMatch(page(demo), /NaN|undefined/);
});

test('names from the data are escaped', () => {
  const nasty = '</script><img src=x>';
  const summary = structuredClone(demo);
  summary.usage.topProjects[0].label = nasty;
  summary.usage.topModels[0].model = nasty;
  summary.profile.features[0].id = nasty;
  assert.doesNotMatch(page(summary), /<img src=x>/);
});

test('fixed wording', () => {
  assert.match(view(slide(demo, 'pod')), /overlapping assignments/);
  assert.match(view(slide(demo, 'actions')), /messages your agents received/);
  assert.match(view(slide(demo, 'tokens')), /sessions we could match/);
  assert.match(view(slide(demo, 'cover')), /Unofficial/);
});

const podWith = (dailyPeaks) => view(slide({ ...demo, orchestration: { ...demo.orchestration, peakOverlap: 7, dailyPeaks } }, 'pod'));
const days = (peaks) => peaks.map((peak, i) => ({ day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), peak }));
const bars = (html) => [...html.matchAll(/<i class="([^"]*)" style="height:([\d.]+)%/g)].map((m) => [m[1], Number(m[2])]);

test('the pod chart has a bar for each day and marks the biggest', () => {
  const html = podWith(days([2, 0, 7]));
  assert.deepEqual(bars(html).map(([cls]) => cls), ['', 'quiet', 'top']);
  assert.equal(bars(html)[2][1], 100);
  assert.match(html, /Biggest pod each day/);
});

test('a long period merges days so the bars stay wide', () => {
  const html = podWith(days(Array.from({ length: 365 }, (_, i) => (i === 200 ? 7 : 1))));
  assert.ok(bars(html).length <= 30, `${bars(html).length} bars`);
  assert.equal(bars(html).filter(([cls]) => cls === 'top').length, 1);
  assert.match(html, /Biggest pod in each 13 days/);
});

test('the dates under the pod chart are the ones it draws', () => {
  // Work that started on May 1 and ran past midnight.
  const summary = {
    ...demo,
    coverage: { ...demo.coverage, orchestration: { from: '2026-05-01', to: '2026-05-01' } },
    orchestration: { ...demo.orchestration, dailyPeaks: [{ day: '2026-05-01', peak: 1 }, { day: '2026-05-02', peak: 1 }] },
  };
  assert.match(view(slide(summary, 'pod')), /May 1, 2026 to May 2, 2026/);
});

test('the cover names the year of a one year story', () => {
  assert.match(view(slide({ ...demo, year: 2025 }, 'cover')), /Your 2025<br>Orca Wrapped/);
  assert.match(view(slide(demo, 'cover')), /Your Orca<br>Wrapped/);
});

test('a year story with no dated span shows the year, not the day it was made', () => {
  assert.equal(slide({ ...empty, year: 2025 }, 'cover').props.period, '2025');
});

test('the last slide warns that the story file names projects', () => {
  const html = view(slide(demo, 'card'));
  assert.match(html, /data-save-story/);
  assert.match(html, /story file holds your project names/);
});

test('a big pod swims in rows so it stays on screen', () => {
  const pod = (peakOverlap) => view(slide({ ...demo, orchestration: { ...demo.orchestration, peakOverlap } }, 'pod'));
  assert.doesNotMatch(pod(7), /crowd/);
  assert.match(pod(240), /school crowd/);
  assert.equal(pod(240).match(/class="orca /g).length, 12);
});

test('tile numbers stay short enough for two columns', () => {
  const summary = structuredClone(demo);
  Object.assign(summary.journal, { approvals: 123456789, questions: 123456789 });
  Object.assign(summary.profile, { sshTargets: 123456789, pairedDevices: 123456789 });
  summary.orchestration.biggestRun = 123456789;
  for (const id of ['actions', 'places', 'deep-dives']) {
    const html = view(slide(summary, id));
    assert.match(html, /<b>123M<\/b>/, id);
    assert.doesNotMatch(html, /123,456,789<\/b>/, id);
  }
});

test('orca counters and chat pull requests are shown apart, not added', () => {
  const html = view(slide(demo, 'shipped'));
  assert.match(html, />57</);
  assert.match(html, />44</);
  assert.doesNotMatch(html, />101</);
});

test('the fallback date is the day in the report time zone, not in UTC', () => {
  const cover = (generatedAt, timeZone) => slide({ ...empty, generatedAt, timeZone }, 'cover').props.period;
  assert.equal(cover('2026-06-30T20:00:00.000Z', 'Asia/Singapore'), 'As of Jul 1, 2026');
  assert.equal(cover('2026-07-01T03:00:00.000Z', 'America/Los_Angeles'), 'As of Jun 30, 2026');
});

test('each project name is cut short on its own, so a long one stays on the slide', () => {
  const topProjects = ['W', 'M', 'N'].map((letter) => ({ label: letter.repeat(40), tokens: 10 }));
  const html = view(slide({ ...demo, usage: { ...demo.usage, topProjects } }, 'headliners'));
  assert.equal(html.match(/<b class="place">[WMN]{40}<\/b>/g)?.length, 3);
});

// The demo with every number swapped, so each slide is seen with its smallest value and with none.
const numbers = (value, n) => {
  if (typeof value === 'number') return n;
  if (Array.isArray(value)) return value.map((v) => numbers(v, n));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, numbers(v, n)]));
  return value;
};
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('every slide shows with its smallest value, worded for one of a thing', () => {
  const ones = { ...numbers(demo, 1), generatedAt: demo.generatedAt, coverage: demo.coverage };
  assert.deepEqual(ids(ones), ALL_IDS);
  const text = textOf(page(ones));
  assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  const plural =
    /(^| )1 (overlapping assignments|assignments|sessions|times|messages|tool calls|approvals|questions|pull requests|commits|runs|minutes|bots|SSH targets|paired devices)\b/g;
  assert.deepEqual(text.match(plural), null);
});

test('every slide with a number goes when its numbers are all zero', () => {
  const zeros = { ...numbers(demo, 0), coverage: demo.coverage, personality: undefined };
  zeros.profile.features = [];
  assert.deepEqual(ids(zeros), ['cover', 'card']);
});
