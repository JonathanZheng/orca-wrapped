import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { personality } from '../skills/orca-wrapped/scripts/collect/personality.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const hoursAt = (counts) => Array.from({ length: 24 }, (_, hour) => counts[hour] ?? 0);
const orchestration = (extra) => ({ dispatches: 10, encores: 0, peakOverlap: 2, hours: hoursAt({ 14: 10 }), ...extra });
const usage = (models) => ({ topModels: Array.from({ length: models }, (_, i) => ({ model: `m${i}` })) });
const stats = (prsCreated) => ({ prsCreated });
const idOf = (summary) => personality(summary)?.id;

test('each rule picks its type', () => {
  assert.equal(idOf({ orchestration: orchestration({ hours: hoursAt({ 23: 2, 3: 2, 14: 6 }) }) }), 'night-diver');
  assert.equal(idOf({ orchestration: orchestration({ encores: 3 }) }), 'encore-conductor');
  assert.equal(idOf({ orchestration: orchestration({ peakOverlap: 5 }) }), 'pod-leader');
  assert.equal(idOf({ stats: stats(20) }), 'shipper');
  assert.equal(idOf({ usage: usage(4) }), 'explorer');
  assert.equal(idOf({ orchestration: orchestration({ peakOverlap: 1 }) }), 'lone-hunter');
  assert.equal(idOf({ stats: stats(1), usage: usage(2) }), 'cruiser');
});

test('the first matching rule wins', () => {
  assert.equal(idOf({ orchestration: orchestration({ encores: 9, peakOverlap: 9 }), stats: stats(99) }), 'encore-conductor');
});

test('hour 5 is morning, not night', () => {
  assert.equal(idOf({ orchestration: orchestration({ hours: hoursAt({ 5: 10 }) }) }), 'cruiser');
});

test('nothing to go on gives no type', () => {
  assert.equal(personality({}), undefined);
});

test('a type has a name and a blurb', () => {
  const type = personality({ stats: stats(20) });
  assert.deepEqual(Object.keys(type), ['id', 'name', 'blurb']);
  assert.equal(type.name, 'The Shipper');
  assert.ok(type.blurb.length > 20);
});

test('the summary carries the type', () => {
  const spec = { 'orca-stats.json': { aggregates: { totalAgentsSpawned: 1, totalPRsCreated: 25, totalAgentTimeMs: 0, firstEventAt: 1 } } };
  assert.equal(collect(makeOrcaDir(spec), { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) }).personality.id, 'shipper');
});

test('counters that are all zero give no type', () => {
  assert.equal(personality({ stats: { agentsSpawned: 0, prsCreated: 0, agentHours: 0 } }), undefined);
});
