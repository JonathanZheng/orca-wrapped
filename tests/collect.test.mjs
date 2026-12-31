import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { openReadOnly } from '../skills/orca-wrapped/scripts/collect/db.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const ctx = { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) };
const aggregates = {
  totalAgentsSpawned: 12,
  totalPRsCreated: 3,
  totalAgentTimeMs: 7_200_000,
  countedPRs: ['https://github.com/CANARY-owner/CANARY-repo/pull/1'],
  firstEventAt: Date.UTC(2026, 2, 1, 12),
};

test('reads the Orca counters', () => {
  const s = collect(makeOrcaDir({ 'orca-stats.json': { schemaVersion: 1, events: [], aggregates } }), ctx);
  assert.deepEqual(s.stats, { agentsSpawned: 12, prsCreated: 3, agentHours: 2 });
  assert.deepEqual(s.coverage.stats, { from: '2026-03-01', to: '2026-06-30' });
  assert.equal(s.schemaVersion, 1);
  assert.equal(s.generatedAt, '2026-06-30T00:00:00.000Z');
  assert.equal(s.timeZone, 'UTC');
  assert.deepEqual(s.skipped, []);
  assert.doesNotMatch(JSON.stringify(s), /CANARY/);
});

test('dates follow the requested time zone', () => {
  const dir = makeOrcaDir({ 'orca-stats.json': { aggregates: { ...aggregates, firstEventAt: Date.UTC(2026, 2, 1, 17) } } });
  assert.equal(collect(dir, { ...ctx, timeZone: 'Asia/Singapore' }).coverage.stats.from, '2026-03-02');
});

test('a missing source is left out without being reported', () => {
  const s = collect(makeOrcaDir({}), ctx);
  assert.equal(s.stats, undefined);
  assert.deepEqual(s.skipped, []);
});

test('an unreadable source is reported by code, never by message', () => {
  const s = collect(makeOrcaDir({ 'orca-stats.json': '{broken CANARY' }), ctx);
  assert.equal(s.stats, undefined);
  assert.deepEqual(s.skipped, [{ source: 'stats', reason: 'SyntaxError' }]);
});

test('a renamed field drops the source', () => {
  const { totalAgentsSpawned, ...rest } = aggregates;
  const s = collect(makeOrcaDir({ 'orca-stats.json': { aggregates: { ...rest, agentsStarted: 12 } } }), ctx);
  assert.equal(s.stats, undefined);
  assert.deepEqual(s.skipped, [{ source: 'stats', reason: 'SCHEMA' }]);
});

test('impossible numbers drop the source', () => {
  const bad = {
    'negative agents': { totalAgentsSpawned: -1 },
    'fractional agents': { totalAgentsSpawned: 1.5 },
    'fractional PRs': { totalPRsCreated: 2.5 },
    'negative PRs': { totalPRsCreated: -3 },
    'negative agent time': { totalAgentTimeMs: -7_200_000 },
    'start after the report': { firstEventAt: ctx.now + 86_400_000 },
    'start before time began': { firstEventAt: -1 },
    'start as text': { firstEventAt: '2026-03-01' },
  };
  for (const [name, change] of Object.entries(bad)) {
    const s = collect(makeOrcaDir({ 'orca-stats.json': { aggregates: { ...aggregates, ...change } } }), ctx);
    assert.equal(s.stats, undefined, name);
    assert.deepEqual(s.skipped, [{ source: 'stats', reason: 'SCHEMA' }], name);
  }
});

test('a brand new install with all zeros is still valid', () => {
  const zeros = { totalAgentsSpawned: 0, totalPRsCreated: 0, totalAgentTimeMs: 0, firstEventAt: ctx.now };
  const s = collect(makeOrcaDir({ 'orca-stats.json': { aggregates: zeros } }), ctx);
  assert.deepEqual(s.stats, { agentsSpawned: 0, prsCreated: 0, agentHours: 0 });
});

test('databases open read-only, and a missing one is null', () => {
  const dir = makeOrcaDir({ 'a.db': { t: [{ n: 1 }] } });
  assert.equal(openReadOnly(path.join(dir, 'missing.db')), null);
  const db = openReadOnly(path.join(dir, 'a.db'));
  assert.equal(db.prepare('SELECT n FROM t').get().n, 1);
  assert.throws(() => db.exec('INSERT INTO t VALUES (2)'));
  db.close();
});
