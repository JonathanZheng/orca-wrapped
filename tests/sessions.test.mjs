import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const ctx = { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) };
const read = (spec) => collect(makeOrcaDir(spec), ctx);
const MAY_1 = Date.UTC(2026, 4, 1, 12);
const MAY_3 = Date.UTC(2026, 4, 3, 12);

const record = (sessionId, permissionMode, handle) => ({
  session_id: sessionId,
  record_json: JSON.stringify({
    sessionId,
    permissionMode,
    createdAt: MAY_1,
    location: 'CANARY path',
    providerHandleChain: handle ? [{ linkId: 'l', handle }] : [],
  }),
});
const item = (kind, extra = {}) => ({ kind, message_role: null, hidden: 0, subagent_row: 0, turn_completed_at: null, ...extra });
const pr = (number, kind) => ({ forge_host: 'host', owner: 'CANARY-owner', repo: 'CANARY-repo', number, kind, observed_at: MAY_1 });

function sessionDb({ records = [], items = [], cards = [], actions = [], checks = [] } = {}) {
  return {
    agent_session_records: { columns: ['session_id', 'record_json'], rows: records },
    journal_items: { columns: ['kind', 'message_role', 'hidden', 'subagent_row', 'turn_completed_at', 'payload_json'], rows: items },
    journal_queue_cards: { columns: ['state', 'payload_json'], rows: cards },
    pr_chat_actions: { columns: ['forge_host', 'owner', 'repo', 'number', 'kind', 'observed_at'], rows: actions },
    pr_check_events: { columns: ['pr_key', 'head_sha', 'verdict'], rows: checks },
  };
}

test('sorts sessions by permission mode', () => {
  const records = [record('a', 'auto'), record('b', 'full-access'), record('c', 'ask'), record('d', 'own')];
  const s = read({ 'agent-session-domain.db': sessionDb({ records }) });
  assert.deepEqual(s.sessions, { total: 4, auto: 2, ask: 1, other: 1 });
  assert.deepEqual(s.coverage.sessions, { from: '2026-05-01', to: '2026-05-01' });
});

test('counts journal activity, ignoring hidden and subagent rows', () => {
  const items = [
    item('message', { message_role: 'user', turn_completed_at: MAY_1 }),
    item('message', { message_role: 'user', turn_completed_at: MAY_3 }),
    item('message', { message_role: 'user', hidden: 1 }),
    item('message', { message_role: 'user', subagent_row: 1 }),
    item('message', { message_role: 'assistant', payload_json: 'CANARY reply' }),
    item('tool-call'),
    item('tool-call'),
    item('approval'),
    item('question'),
  ];
  const cards = [{ state: 'dispatched', payload_json: 'CANARY' }, { state: 'withdrawn' }];
  const s = read({ 'agent-session-domain.db': sessionDb({ items, cards }) });
  assert.deepEqual(s.journal, { toolCalls: 2, messagesReceived: 2, approvals: 1, questions: 1, queued: 1 });
  assert.deepEqual(s.coverage.journal, { from: '2026-05-01', to: '2026-05-03' });
});

test('counts each pull request once per action and each passing commit once', () => {
  const actions = [pr(1, 'opened'), pr(1, 'opened'), pr(1, 'pushed'), pr(2, 'pushed')];
  const checks = [
    { pr_key: 'CANARY-1', head_sha: 'a', verdict: 'success' },
    { pr_key: 'CANARY-1', head_sha: 'a', verdict: 'success' },
    { pr_key: 'CANARY-1', head_sha: 'b', verdict: 'failure' },
  ];
  const s = read({ 'agent-session-domain.db': sessionDb({ actions, checks }) });
  assert.deepEqual(s.prs, { opened: 1, pushed: 2, passedChecks: 1 });
});

test('an empty session database gives no sections and no warnings', () => {
  const s = read({ 'agent-session-domain.db': sessionDb() });
  assert.deepEqual([s.sessions, s.journal, s.prs, s.workerShare], [undefined, undefined, undefined, undefined]);
  assert.deepEqual(s.skipped, []);
});

test('a renamed column drops only the part that uses it', () => {
  const spec = sessionDb({ records: [record('a', 'auto')], items: [item('tool-call')] });
  spec.journal_items.columns = spec.journal_items.columns.filter((c) => c !== 'hidden');
  const s = read({ 'agent-session-domain.db': spec });
  assert.ok(s.sessions);
  assert.equal(s.journal, undefined);
  assert.deepEqual(s.skipped.map((x) => x.source), ['sessions:journal']);
});

// Worker share: Claude, Codex and ACP-style handles each name the provider's id differently.
const shareSpec = () => ({
  'agent-session-domain.db': sessionDb({
    records: [
      record('orca-1', 'auto', { provider: 'claude', sessionId: 'claude-1', leafUuid: 'u' }),
      record('orca-2', 'auto', { provider: 'codex', threadId: 'codex-1' }),
      record('orca-3', 'auto', { transport: 'acp', agent: 'opencode2', nativeId: 'open-1' }),
    ],
  }),
  'orchestration.db': {
    dispatch_contexts: {
      columns: ['id', 'assignee_orca_session_id', 'dispatched_at'],
      rows: [
        { id: 'd1', assignee_orca_session_id: 'orca-2', dispatched_at: '2026-05-01 00:00:00' },
        { id: 'd2', assignee_orca_session_id: 'orca-3', dispatched_at: '2026-05-02 00:00:00' },
      ],
    },
  },
  'orca-claude-usage.json': {
    dailyAggregates: [],
    sessions: [
      { sessionId: 'claude-1', lastTimestamp: '2026-05-02T00:00:00.000Z', totalInputTokens: 40, totalOutputTokens: 30, totalCacheReadTokens: 20, totalCacheWriteTokens: 10 },
      { sessionId: 'before-orchestration', lastTimestamp: '2026-04-01T00:00:00.000Z', totalInputTokens: 999, totalOutputTokens: 0, totalCacheReadTokens: 0, totalCacheWriteTokens: 0 },
    ],
  },
  'orca-codex-usage.json': {
    dailyAggregates: [],
    sessions: [
      { sessionId: 'codex-1', lastTimestamp: '2026-05-02T00:00:00.000Z', totalTokens: 150 },
      { sessionId: 'outside-orca', lastTimestamp: '2026-05-02T00:00:00.000Z', totalTokens: 700 },
    ],
  },
  'orca-opencode-usage.json': {
    dailyAggregates: [],
    sessions: [{ sessionId: 'open-1', lastTimestamp: '2026-05-04T00:00:00.000Z', totalTokens: 50 }],
  },
});

test('measures the worker share over sessions it can match', () => {
  const s = read(shareSpec());
  assert.deepEqual(s.workerShare, { matchedTokens: 300, workerTokens: 200, totalTokens: 1000 });
  assert.deepEqual(s.coverage.workerShare, { from: '2026-05-01', to: '2026-05-04' });
});

test('no matching session means no worker share', () => {
  const spec = shareSpec();
  spec['agent-session-domain.db'] = sessionDb({ records: [record('orca-9', 'auto')] });
  assert.equal(read(spec).workerShare, undefined);
});

test('nothing private from records, journal or pull requests is kept', () => {
  const spec = shareSpec();
  const db = spec['agent-session-domain.db'];
  db.pr_chat_actions.rows = [pr(1, 'opened')];
  db.journal_items.rows = [item('message', { message_role: 'user', payload_json: 'CANARY prompt' })];
  const s = read(spec);
  assert.ok(s.prs && s.journal && s.sessions);
  assert.doesNotMatch(JSON.stringify(s), /CANARY|claude-1|orca-1/);
});

test('a provider session claimed by two Orca sessions is left out, whatever the order', () => {
  const handle = { provider: 'codex', threadId: 'codex-1' };
  for (const extra of ['before', 'after']) {
    const spec = shareSpec();
    const rows = spec['agent-session-domain.db'].agent_session_records.rows;
    rows[extra === 'before' ? 'unshift' : 'push'](record('orca-other', 'auto', handle));
    assert.deepEqual(read(spec).workerShare, { matchedTokens: 150, workerTokens: 50, totalTokens: 1000 }, extra);
  }
});

test('a usage session without a date or id is reported, not silently dropped', () => {
  for (const field of ['lastTimestamp', 'sessionId']) {
    const spec = shareSpec();
    delete spec['orca-codex-usage.json'].sessions[0][field];
    const s = read(spec);
    assert.equal(s.workerShare, undefined, field);
    const own = s.skipped.filter((x) => x.source.startsWith('sessions'));
    assert.deepEqual(own, [{ source: 'sessions:workerShare', reason: 'SCHEMA' }], field);
  }
});
