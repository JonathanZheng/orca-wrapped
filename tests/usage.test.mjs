import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { cleanLabel, cleanModel } from '../skills/orca-wrapped/scripts/collect/sanitize.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const ctx = { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) };

const claude = {
  sessions: [{ sessionId: 'c1' }, { sessionId: 'c2' }],
  dailyAggregates: [
    { day: '2026-04-01', model: 'claude-test', projectLabel: '/x/y/alpha', inputTokens: 100, outputTokens: 20, cacheReadTokens: 1000, cacheWriteTokens: 50, cacheWrite1hTokens: 50 },
  ],
};
const codex = {
  sessions: [{ sessionId: 'x1', hasMixedModels: true }, { sessionId: 'x2', hasMixedModels: false }],
  dailyAggregates: [
    { day: '2026-04-01', model: 'acme-internal/secret deploy', projectLabel: 'beta', inputTokens: 450, outputTokens: 50, cachedInputTokens: 400, totalTokens: 500 },
    { day: '2026-03-02', model: 'gpt-test', projectLabel: 'gamma', inputTokens: 5, outputTokens: 5, totalTokens: 10 },
  ],
};
const opencode = {
  sessions: [{ sessionId: 'o1' }],
  dailyAggregates: [
    { day: '2026-05-03', model: 'deepseek/deepseek-test', projectLabel: 'delta', inputTokens: 1, outputTokens: 30, totalTokens: 31 },
  ],
};
const files = {
  'orca-claude-usage.json': claude,
  'orca-codex-usage.json': codex,
  'orca-opencode-usage.json': opencode,
};
const usageOf = (spec) => collect(makeOrcaDir(spec), ctx);

test('totals tokens per agent from daily rows', () => {
  const { usage, coverage } = usageOf(files);
  assert.deepEqual(usage.byAgent, [
    { agent: 'claude', tokens: 100 + 20 + 1000 + 50, sessions: 2 },
    { agent: 'codex', tokens: 510, sessions: 2 },
    { agent: 'opencode', tokens: 31, sessions: 1 },
  ]);
  assert.deepEqual(coverage.usage, { from: '2026-03-02', to: '2026-05-03' });
});

test('ranks models by output and projects by tokens', () => {
  const { usage } = usageOf(files);
  assert.deepEqual(usage.topModels, [
    { model: 'custom model', agent: 'codex', outputTokens: 50 },
    { model: 'deepseek-test', agent: 'opencode', outputTokens: 30 },
    { model: 'claude-test', agent: 'claude', outputTokens: 20 },
    { model: 'gpt-test', agent: 'codex', outputTokens: 5 },
  ]);
  assert.deepEqual(usage.topProjects, [
    { label: 'alpha', tokens: 1170 },
    { label: 'beta', tokens: 500 },
    { label: 'delta', tokens: 31 },
  ]);
});

test('counts shared days once, and mixed model sessions', () => {
  const { usage } = usageOf(files);
  assert.equal(usage.activeDays, 3);
  assert.equal(usage.mixedModelSessions, 1);
});

test('one broken agent file leaves the other two and is reported', () => {
  const s = usageOf({ ...files, 'orca-codex-usage.json': '{broken' });
  assert.deepEqual(s.usage.byAgent.map((a) => a.agent), ['claude', 'opencode']);
  assert.deepEqual(s.skipped, [{ source: 'usage:codex', reason: 'SyntaxError' }]);
});

test('a renamed token field drops only that agent', () => {
  const renamed = { sessions: [], dailyAggregates: [{ day: '2026-04-01', model: 'm', total: 5 }] };
  const s = usageOf({ ...files, 'orca-opencode-usage.json': renamed });
  assert.deepEqual(s.usage.byAgent.map((a) => a.agent), ['claude', 'codex']);
  assert.deepEqual(s.skipped, [{ source: 'usage:opencode', reason: 'SCHEMA' }]);
});

test('impossible token counts drop only that agent', () => {
  for (const [name, change] of Object.entries({ negative: -5, fractional: 1.5, text: '5' })) {
    const rows = [{ ...opencode.dailyAggregates[0], totalTokens: change }];
    const s = usageOf({ ...files, 'orca-opencode-usage.json': { sessions: [], dailyAggregates: rows } });
    assert.deepEqual(s.usage.byAgent.map((a) => a.agent), ['claude', 'codex'], name);
    assert.deepEqual(s.skipped, [{ source: 'usage:opencode', reason: 'SCHEMA' }], name);
  }
});

test('a day that is not a date drops only that agent', () => {
  const rows = [{ ...opencode.dailyAggregates[0], day: 'yesterday' }];
  const s = usageOf({ ...files, 'orca-opencode-usage.json': { sessions: [], dailyAggregates: rows } });
  assert.deepEqual(s.usage.byAgent.map((a) => a.agent), ['claude', 'codex']);
  assert.deepEqual(s.skipped, [{ source: 'usage:opencode', reason: 'SCHEMA' }]);
});

test('no usage files means no usage section', () => {
  const s = usageOf({});
  assert.equal(s.usage, undefined);
  assert.equal(s.coverage.usage, undefined);
});

test('model names keep only a safe last segment', () => {
  assert.equal(cleanModel('acme-internal/secret deploy'), 'custom model');
  assert.equal(cleanModel('deepseek/deepseek-v4-pro'), 'deepseek-v4-pro');
  assert.equal(cleanModel('x'.repeat(41)), 'custom model');
  assert.equal(cleanModel(undefined), 'custom model');
});

test('project labels keep only the folder name', () => {
  assert.equal(cleanLabel('/x/y/proj'), 'proj');
  assert.equal(cleanLabel('C:\\x\\proj\\'), 'proj');
  assert.equal(cleanLabel('a\u0007b'), 'ab');
  assert.equal(cleanLabel('y'.repeat(60)).length, 40);
  assert.equal(cleanLabel(undefined), '');
});
