// A story for one year: what has its own date is filtered by it, and running totals are not passed off as a year's.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const NOW = Date.UTC(2026, 5, 30);
const read = (spec, year, timeZone = 'UTC') => collect(makeOrcaDir(spec), { timeZone, now: NOW, year });

const OLD = '2025-03-10';
const NEW = '2026-05-01';
const ms = (day) => Date.parse(`${day}T12:00:00Z`);

const dispatch = (id, day, run = id) => ({
  id,
  run_id: run,
  assignee_orca_session_id: id,
  dispatched_at: `${day} 10:00:00`,
  completed_at: `${day}T11:00:00.000Z`,
  follow_up_of_dispatch_id: null,
});
const orchestration = (dispatches) => ({
  dispatch_contexts: {
    columns: ['id', 'run_id', 'assignee_orca_session_id', 'dispatched_at', 'completed_at', 'follow_up_of_dispatch_id'],
    rows: dispatches,
  },
  tasks: {
    columns: ['id', 'status', 'created_at', 'completed_at'],
    rows: [
      { id: 'old', status: 'completed', created_at: `${OLD} 09:00:00`, completed_at: `${OLD} 19:00:00` },
      { id: 'new', status: 'completed', created_at: `${NEW} 09:00:00`, completed_at: `${NEW} 10:00:00` },
    ],
  },
  worker_dock_facts: {
    columns: ['dispatch_id', 'state'],
    rows: dispatches.map((d) => ({ dispatch_id: d.id, state: 'succeeded' })),
  },
  messages: {
    columns: ['id', 'type', 'created_at'],
    rows: [
      { id: 1, type: 'escalation', created_at: `${OLD} 09:00:00` },
      { id: 2, type: 'escalation', created_at: `${NEW} 09:00:00` },
    ],
  },
  worker_dispatches: {
    columns: ['dispatch_id', 'start_options'],
    rows: dispatches.map((d) => ({ dispatch_id: d.id, start_options: JSON.stringify({ agent: d.id.startsWith('old') ? 'codex' : 'claude' }) })),
  },
});

const usageRow = (day, tokens, project) => ({
  day,
  model: 'claude-opus-4',
  projectLabel: project,
  inputTokens: tokens,
  outputTokens: tokens,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
});
const usageSession = (id, day, mixed) => ({
  sessionId: id,
  lastTimestamp: `${day}T12:00:00.000Z`,
  hasMixedModels: mixed,
  totalInputTokens: 1,
  totalOutputTokens: 1,
  totalCacheReadTokens: 0,
  totalCacheWriteTokens: 0,
});
const usage = {
  sessions: [usageSession('old', OLD, true), usageSession('new', NEW, false)],
  dailyAggregates: [usageRow(OLD, 500, 'old-project'), usageRow(NEW, 7, 'new-project')],
};

const item = (day, kind, role = null) => ({
  kind,
  message_role: role,
  hidden: 0,
  subagent_row: 0,
  turn_completed_at: null,
  payload_json: JSON.stringify({ observedAt: ms(day) }),
});
const chats = ({ days = [OLD, NEW] } = {}) => ({
  agent_session_records: {
    columns: ['session_id', 'record_json'],
    rows: days.map((day) => ({ session_id: day, record_json: JSON.stringify({ sessionId: day, permissionMode: 'auto', createdAt: ms(day) }) })),
  },
  journal_items: {
    columns: ['kind', 'message_role', 'hidden', 'subagent_row', 'turn_completed_at', 'payload_json'],
    rows: days.flatMap((day) => [item(day, 'tool-call'), item(day, 'message', 'user')]),
  },
  journal_queue_cards: { columns: ['state'], rows: [{ state: 'dispatched' }] },
  pr_chat_actions: {
    columns: ['forge_host', 'owner', 'repo', 'number', 'kind', 'observed_at'],
    rows: days.map((day, number) => ({ forge_host: 'h', owner: 'o', repo: 'r', number, kind: 'opened', observed_at: ms(day) })),
  },
  pr_check_events: {
    columns: ['pr_key', 'head_sha', 'verdict', 'observed_at'],
    rows: days.map((day) => ({ pr_key: day, head_sha: 'a', verdict: 'success', observed_at: ms(day) })),
  },
});

const stats = (firstDay) => ({
  aggregates: { totalAgentsSpawned: 12, totalPRsCreated: 3, totalAgentTimeMs: 7_200_000, firstEventAt: ms(firstDay) },
});

const profile = (...features) => ({
  'orca-profile-index.json': { activeProfileId: 'p' },
  'profiles/p/profile-state.db': {
    profile_state_documents: {
      columns: ['domain', 'payload'],
      rows: [
        { domain: 'bots', payload: JSON.stringify([{}, {}]) },
        {
          domain: 'ui',
          payload: JSON.stringify({
            featureInteractions: Object.fromEntries(features.map(([id, day]) => [id, { interactionCount: 4, firstInteractedAt: ms(day) }])),
          }),
        },
      ],
    },
  },
});

const both = () => ({
  'orchestration.db': orchestration([dispatch('old1', OLD), dispatch('old2', OLD), dispatch('new1', NEW)]),
  'orca-claude-usage.json': usage,
  'agent-session-domain.db': chats(),
});

test("orchestration counts only that year's assignments", () => {
  const { orchestration: o, coverage } = read(both(), 2026);
  assert.equal(o.dispatches, 1);
  assert.equal(o.runs, 1);
  assert.equal(o.tasks, 1);
  assert.equal(o.longestTaskMinutes, 60);
  assert.equal(o.peakOverlap, 1);
  assert.deepEqual(o.dailyPeaks, [{ day: NEW, peak: 1 }]);
  assert.deepEqual(o.outcomes, { succeeded: 1, failed: 0, stopped: 0 });
  assert.equal(o.escalations, 1);
  assert.deepEqual(o.topAgents, [{ agent: 'claude', dispatches: 1 }]);
  assert.deepEqual(coverage.orchestration, { from: NEW, to: NEW });

  const old = read(both(), 2025).orchestration;
  assert.equal(old.dispatches, 2);
  assert.equal(old.peakOverlap, 2);
  assert.equal(old.longestTaskMinutes, 600);
});

test("tokens, chats and pull requests count only that year's", () => {
  const s = read(both(), 2026);
  assert.deepEqual(s.usage.byAgent, [{ agent: 'claude', tokens: 14, sessions: 1 }]);
  assert.deepEqual(s.usage.topProjects, [{ label: 'new-project', tokens: 14 }]);
  assert.equal(s.usage.mixedModelSessions, 0);
  assert.equal(s.usage.activeDays, 1);
  assert.equal(s.sessions.total, 1);
  assert.deepEqual([s.journal.toolCalls, s.journal.messagesReceived], [1, 1]);
  assert.deepEqual(s.prs, { opened: 1, pushed: 0, passedChecks: 1 });
  assert.deepEqual(s.coverage.journal, { from: NEW, to: NEW });
  assert.equal(s.year, 2026);
});

test('without a year everything is counted, as before', () => {
  const s = read(both());
  assert.equal(s.orchestration.dispatches, 3);
  assert.equal(s.journal.toolCalls, 2);
  assert.equal(s.journal.queued, 1);
  assert.ok(!('year' in s) && !('leftOut' in s));
});

test('a year is cut in the time zone of the person', () => {
  const spec = { 'orchestration.db': orchestration([{ ...dispatch('new1', NEW), dispatched_at: '2025-12-31 23:30:00', completed_at: '2025-12-31T23:45:00.000Z' }]) };
  assert.equal(read(spec, 2026, 'Asia/Tokyo').orchestration.dispatches, 1);
  assert.equal(read(spec, 2026, 'UTC').orchestration, undefined);
});

// Orca does not say when the totals last grew, but it cannot have been after the file was last written.
function totals(firstDay, lastWritten, year) {
  const dir = makeOrcaDir({ 'orca-stats.json': stats(firstDay) });
  const when = new Date(ms(lastWritten));
  fs.utimesSync(path.join(dir, 'orca-stats.json'), when, when);
  return collect(dir, { timeZone: 'UTC', now: NOW, year });
}

test('running totals belong to a year only when all of them happened in it', () => {
  assert.equal(totals(NEW, NEW, 2026).stats.agentsSpawned, 12);
  const older = totals(OLD, NEW, 2026);
  assert.equal(older.stats, undefined);
  assert.deepEqual(older.leftOut, ['stats']);
  assert.equal(totals(OLD, NEW, 2025).stats, undefined);
});

test('totals that stopped growing in a year are still that year\'s when read later', () => {
  const s = totals(OLD, OLD, 2025);
  assert.equal(s.stats.agentsSpawned, 12);
  assert.deepEqual(s.coverage.stats, { from: OLD, to: OLD });
});

test('features from an earlier year are left out, and a past year has no profile', () => {
  const spec = profile(['new-feature', NEW], ['old-feature', OLD]);
  const current = read(spec, 2026);
  assert.deepEqual(current.profile.features.map((f) => f.id), ['new-feature']);
  assert.equal(current.profile.bots, 2);
  assert.deepEqual(current.leftOut, ['features']);
  const past = read(spec, 2025);
  assert.equal(past.profile, undefined);
  assert.deepEqual(past.leftOut, ['profile']);
});

test('queued messages carry no date, so they count only when every chat is from that year', () => {
  const mixed = read({ 'agent-session-domain.db': chats() }, 2026);
  assert.equal(mixed.journal.queued, 0);
  assert.deepEqual(mixed.leftOut, ['queue']);
  assert.equal(read({ 'agent-session-domain.db': chats({ days: [NEW] }) }, 2026).journal.queued, 1);
});

test('a year with nothing in it has no sections and no warnings', () => {
  const s = read(both(), 2024);
  assert.deepEqual([s.orchestration, s.usage, s.sessions, s.journal, s.prs, s.personality], Array(6).fill(undefined));
  assert.deepEqual(s.skipped, []);
});
