import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { cleanAgent, cleanLabel, cleanModel } from '../skills/orca-wrapped/scripts/collect/sanitize.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const ctx = { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) };

const claude = {
  sessions: [{ sessionId: 'c1' }, { sessionId: 'c2' }],
  dailyAggregates: [
    { day: '2026-04-01', model: 'claude-opus-4', projectLabel: '/x/y/alpha', inputTokens: 100, outputTokens: 20, cacheReadTokens: 1000, cacheWriteTokens: 50, cacheWrite1hTokens: 50 },
  ],
};
const codex = {
  sessions: [{ sessionId: 'x1', hasMixedModels: true }, { sessionId: 'x2', hasMixedModels: false }],
  dailyAggregates: [
    { day: '2026-04-01', model: 'acme-internal/secret deploy', projectLabel: 'beta', inputTokens: 450, outputTokens: 50, cachedInputTokens: 400, totalTokens: 500 },
    { day: '2026-03-02', model: 'gpt-5', projectLabel: 'gamma', inputTokens: 5, outputTokens: 5, totalTokens: 10 },
  ],
};
const opencode = {
  sessions: [{ sessionId: 'o1' }],
  dailyAggregates: [
    { day: '2026-05-03', model: 'deepseek/deepseek-v4', projectLabel: 'delta', inputTokens: 1, outputTokens: 30, totalTokens: 31 },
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
    { model: 'deepseek-v4', agent: 'opencode', outputTokens: 30 },
    { model: 'claude-opus-4', agent: 'claude', outputTokens: 20 },
    { model: 'gpt-5', agent: 'codex', outputTokens: 5 },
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

test('a private name that looks ordinary is not passed on', () => {
  for (const name of ['acme-deploy-bot', 'claude-acme-internal', 'gpt-payroll', 'titan', 'claude']) {
    if (name !== 'claude') assert.equal(cleanAgent(name), 'custom agent', name);
    assert.equal(cleanModel(name), 'custom model', name);
  }
});

test('a long number on a public model name is not passed on', () => {
  for (const name of ['gpt-6-12345678901234567890', 'claude-sonnet-4-829301', 'claude12345678-opus', 'qwen3-v482910', 'gpt-5-11-22-33-44']) {
    assert.equal(cleanModel(name), 'custom model', name);
  }
});

test('a release date is left off the model name', () => {
  assert.equal(cleanModel('claude-haiku-4-5-20251001'), 'claude-haiku-4-5');
  assert.equal(cleanModel('gpt-4o-2024-08-06'), 'gpt-4o');
  assert.equal(cleanModel('kimi-k2-0905'), 'kimi-k2');
  assert.equal(cleanModel('llama-3.1-405b-instruct'), 'llama-3.1-405b-instruct');
});

test('well known model and agent names are kept', () => {
  const models = ['claude-opus-5-5', 'claude-sonnet-4-5-20250929', 'claude-fable-5-2[1m]', 'gpt-6.3-astra', 'gpt-6.3-codex-high',
    'o3-mini', 'gemini-2.5-pro', 'deepseek-v4-pro', 'qwen2.5-coder:32b', 'kimi-k2.5', 'glm-5'];
  for (const name of models) assert.equal(cleanModel(name), name.replace('[1m]', '').replace(/-20250929$/, ''), name);
  for (const name of ['claude', 'codex', 'opencode', 'gemini', 'cursor']) assert.equal(cleanAgent(name), name);
});

test('a malformed session entry drops only that agent', () => {
  const bad = { ...codex, sessions: [null] };
  const s = usageOf({ ...files, 'orca-codex-usage.json': bad });
  assert.deepEqual(s.usage.byAgent.map((a) => a.agent), ['claude', 'opencode']);
  assert.deepEqual(s.skipped, [{ source: 'usage:codex', reason: 'SCHEMA' }]);
  assert.equal(s.usage.activeDays, 2);
});

test('only real calendar days are accepted', () => {
  const withDay = (day) => usageOf({ 'orca-opencode-usage.json': { sessions: [], dailyAggregates: [{ ...opencode.dailyAggregates[0], day }] } });
  for (const day of ['2026-02-31', '2026-02-29', '2026-04-31', '2026-13-01']) {
    assert.deepEqual(withDay(day).skipped, [{ source: 'usage:opencode', reason: 'SCHEMA' }], day);
  }
  assert.equal(withDay('2028-02-29').coverage.usage.from, '2028-02-29');
});

test('an empty usage file gives no usage and no Orca type', () => {
  const s = usageOf({ 'orca-claude-usage.json': { sessions: [], dailyAggregates: [] } });
  assert.equal(s.usage, undefined);
  assert.equal(s.personality, undefined);
  assert.deepEqual(s.skipped, []);
});
