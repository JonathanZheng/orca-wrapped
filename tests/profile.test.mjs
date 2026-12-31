import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const ctx = { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) };
const read = (spec) => collect(makeOrcaDir(spec), ctx);
const MARCH_2 = Date.UTC(2026, 2, 2);

const doc = (domain, value) => ({ domain, payload: JSON.stringify(value) });
const profileDir = (docs, devices) => ({
  'orca-profile-index.json': { activeProfileId: 'local-1' },
  'profiles/local-1/profile-state.db': { profile_state_documents: { columns: ['domain', 'payload'], rows: docs } },
  ...(devices && { 'orca-devices.json': devices }),
});

const documents = [
  doc('bots', [{ name: 'CANARY bot' }, { name: 'CANARY bot two' }]),
  doc('sshTargets', [{ host: 'CANARY.internal' }]),
  doc('ui', {
    lastActiveRepoId: 'CANARY',
    featureInteractions: {
      tasks: { interactionCount: 2, firstInteractedAt: MARCH_2 },
      browser: { interactionCount: 9, firstInteractedAt: Date.UTC(2026, 3, 1) },
      'CANARY Not An Id': { interactionCount: 5, firstInteractedAt: MARCH_2 },
      broken: { interactionCount: 'many', firstInteractedAt: MARCH_2 },
    },
  }),
];

test('counts bots, SSH targets, devices and features used', () => {
  const s = read(profileDir(documents, [{ tokenHash: 'CANARY' }]));
  assert.deepEqual(s.profile, {
    bots: 2,
    sshTargets: 1,
    pairedDevices: 1,
    features: [
      { id: 'browser', count: 9, firstDay: '2026-04-01' },
      { id: 'tasks', count: 2, firstDay: '2026-03-02' },
    ],
  });
  assert.deepEqual(s.coverage.profile, { from: '2026-03-02', to: '2026-06-30' });
  assert.doesNotMatch(JSON.stringify(s), /CANARY/);
});

test('an unused profile gives no section', () => {
  const s = read(profileDir([doc('ui', {})]));
  assert.equal(s.profile, undefined);
  assert.deepEqual(s.skipped, []);
});

test('no profile index gives no section', () => {
  assert.equal(read({}).profile, undefined);
});

test('a profile id cannot point outside the profiles folder', () => {
  const s = read({ 'orca-profile-index.json': { activeProfileId: '../..' } });
  assert.deepEqual(s.skipped, [{ source: 'profile', reason: 'SCHEMA' }]);
});

test('a changed shape drops only the profile', () => {
  const spec = profileDir([doc('bots', { not: 'a list' })]);
  spec['orca-stats.json'] = { aggregates: { totalAgentsSpawned: 1, totalPRsCreated: 0, totalAgentTimeMs: 0, firstEventAt: 1 } };
  const s = read(spec);
  assert.deepEqual(s.skipped, [{ source: 'profile', reason: 'SCHEMA' }]);
  assert.ok(s.stats);
});
