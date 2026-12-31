import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';

const ctx = { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) };
const DISPATCH = ['id', 'run_id', 'assignee_orca_session_id', 'dispatched_at', 'completed_at', 'follow_up_of_dispatch_id'];

const at = (time) => `2026-05-01 ${time}:00`;
const iso = (time) => `2026-05-01T${time}:00.000Z`;
const dispatch = (id, run, session, start, end, prior) => ({
  id,
  run_id: run,
  assignee_orca_session_id: session,
  dispatched_at: at(start),
  completed_at: end && iso(end),
  follow_up_of_dispatch_id: prior,
});

/** Builds an orchestration.db; pass only the tables a test cares about. */
function db({ dispatches = [], tasks = [], facts = [], messages = [], workers = [], columns = DISPATCH } = {}) {
  return {
    'orchestration.db': {
      dispatch_contexts: { columns, rows: dispatches },
      tasks: { columns: ['id', 'status', 'created_at', 'completed_at', 'spec', 'task_title'], rows: tasks },
      worker_dock_facts: { columns: ['dispatch_id', 'state'], rows: facts },
      messages: { columns: ['id', 'type', 'body', 'subject'], rows: messages },
      worker_dispatches: { columns: ['dispatch_id', 'start_options'], rows: workers },
    },
  };
}

// A 10:00-11:00, B 10:30-11:30, C 11:00-12:00, and a second stretch for A's session inside A.
const team = [
  dispatch('a', 'r1', 's1', '10:00', '11:00'),
  dispatch('b', 'r1', 's2', '10:30', '11:30'),
  dispatch('c', 'r1', 's3', '11:00', '12:00'),
  dispatch('a2', 'r1', 's1', '10:10', '10:20', 'a'),
  dispatch('other-run', 'r2', 's1', '13:00', '13:05', 'a'),
  dispatch('other-session', 'r2', 's9', '13:10', '13:15', 'a'),
  dispatch('open', 'r2', 's4', '14:00', null),
];
const read = (spec, context = ctx) => collect(makeOrcaDir(spec), context);
const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

test('counts runs, dispatches and the biggest run', () => {
  const { orchestration: o, coverage } = read(db({ dispatches: team, tasks: [{ id: 't1' }, { id: 't2' }] }));
  assert.equal(o.dispatches, 7);
  assert.equal(o.runs, 2);
  assert.equal(o.biggestRun, 4);
  assert.equal(o.tasks, 2);
  assert.deepEqual(coverage.orchestration, { from: '2026-05-01', to: '2026-05-01' });
});

test('overlap merges one session and lets an end free its place before a start', () => {
  const { orchestration: o } = read(db({ dispatches: team }));
  assert.equal(o.peakOverlap, 2);
  assert.deepEqual(o.dailyPeaks, [{ day: '2026-05-01', peak: 2 }]);
});

test('an encore needs the same session and the same run', () => {
  assert.equal(read(db({ dispatches: team })).orchestration.encores, 1);
});

test('longest task comes from completed tasks only', () => {
  const tasks = [
    { id: 't1', status: 'completed', created_at: at('10:00'), completed_at: iso('11:30') },
    { id: 't2', status: 'ready', created_at: at('01:00'), completed_at: iso('12:00') },
  ];
  assert.equal(read(db({ dispatches: team, tasks })).orchestration.longestTaskMinutes, 90);
});

test('counts outcomes, escalations and handoffs', () => {
  const facts = [
    { dispatch_id: 'a', state: 'succeeded' },
    { dispatch_id: 'b', state: 'stopped' },
    { dispatch_id: 'c', state: 'running' },
  ];
  const messages = [{ type: 'escalation' }, { type: 'handoff' }, { type: 'handoff' }, { type: 'status' }];
  const { orchestration: o } = read(db({ dispatches: team, facts, messages }));
  assert.deepEqual(o.outcomes, { succeeded: 1, failed: 0, stopped: 1 });
  assert.equal(o.escalations, 1);
  assert.equal(o.handoffs, 2);
});

test('top agents come from start options, cleaned', () => {
  const agent = (name) => ({ start_options: JSON.stringify({ agent: name, repo: 'CANARY' }) });
  const workers = [agent('codex'), agent('codex'), agent('claude'), agent('my company/secret bot'), { start_options: 'oops' }];
  const { orchestration: o } = read(db({ dispatches: team, workers }));
  assert.deepEqual(o.topAgents, [
    { agent: 'codex', dispatches: 2 },
    { agent: 'claude', dispatches: 1 },
    { agent: 'custom agent', dispatches: 1 },
  ]);
});

test('days and hours follow the reader time zone', () => {
  const late = [dispatch('a', 'r', 's', '17:00', '17:10')];
  const { orchestration: o } = read(db({ dispatches: late }), { ...ctx, timeZone: 'Asia/Singapore' });
  assert.deepEqual(o.busiestDay, { day: '2026-05-02', dispatches: 1 });
  assert.equal(o.hours.length, 24);
  assert.equal(o.hours[1], 1);
});

test('a database with no dispatches gives no section and no warning', () => {
  const s = read(db());
  assert.equal(s.orchestration, undefined);
  assert.deepEqual(s.skipped, []);
});

test('a renamed column drops only this source', () => {
  const spec = db({ columns: DISPATCH.filter((c) => c !== 'run_id') });
  spec['orca-stats.json'] = { aggregates: { totalAgentsSpawned: 1, totalPRsCreated: 0, totalAgentTimeMs: 0, firstEventAt: 1 } };
  const s = read(spec);
  assert.deepEqual(s.skipped.map((x) => x.source), ['orchestration']);
  assert.ok(s.stats);
});

test('a date in an unknown format drops this source', () => {
  const bad = [{ ...team[0], dispatched_at: '01/05/2026' }];
  assert.deepEqual(read(db({ dispatches: bad })).skipped, [{ source: 'orchestration', reason: 'SCHEMA' }]);
});

test('a locked database is skipped with a reason', () => {
  const dir = makeOrcaDir(db({ dispatches: team }));
  const writer = new DatabaseSync(path.join(dir, 'orchestration.db'));
  writer.exec('PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE');
  try {
    assert.deepEqual(collect(dir, ctx).skipped.map((x) => x.source), ['orchestration']);
  } finally {
    writer.close();
  }
});

test('task text and message bodies never reach the summary', () => {
  const tasks = [{ id: 't', spec: 'CANARY spec', task_title: 'CANARY title' }];
  const messages = [{ type: 'escalation', body: 'CANARY body', subject: 'CANARY subject' }];
  const s = read(db({ dispatches: team, tasks, messages }));
  assert.ok(s.orchestration);
  assert.doesNotMatch(JSON.stringify(s), /CANARY/);
});

const run = (id, start, end) => ({ id, run_id: 'r', assignee_orca_session_id: id, dispatched_at: start, completed_at: end });
const peaks = (rows, timeZone = 'UTC') => read(db({ dispatches: rows }), { ...ctx, timeZone }).orchestration.dailyPeaks;

test('a quiet day between two busy ones has a peak of zero', () => {
  const rows = [run('a', '2026-05-01 10:00:00', '2026-05-01 11:00:00'), run('b', '2026-05-03 10:00:00', '2026-05-03 11:00:00')];
  assert.deepEqual(peaks(rows), [
    { day: '2026-05-01', peak: 1 },
    { day: '2026-05-02', peak: 0 },
    { day: '2026-05-03', peak: 1 },
  ]);
});

test('an assignment past midnight counts on both days, one ending at midnight does not', () => {
  assert.deepEqual(peaks([run('a', '2026-05-01 23:00:00', '2026-05-02 01:00:00')]), [
    { day: '2026-05-01', peak: 1 },
    { day: '2026-05-02', peak: 1 },
  ]);
  assert.deepEqual(peaks([run('a', '2026-05-01 23:00:00', '2026-05-02 00:00:00')]), [{ day: '2026-05-01', peak: 1 }]);
});

test("days are the user's own, not UTC's", () => {
  // 23:30 in UTC is already the next morning in Tokyo.
  const rows = [run('a', '2026-05-01 23:30:00', '2026-05-01 23:45:00')];
  assert.deepEqual(peaks(rows, 'Asia/Tokyo'), [{ day: '2026-05-02', peak: 1 }]);
});

test('a date Orca could not have written is left out of the pod, however far off it is', () => {
  const good = run('good', '2026-05-01 10:00:00', '2026-05-01 11:00:00');
  const rows = [
    good,
    run('ancient', '1800-01-01 00:00:00', '2026-05-01 12:00:00'),
    run('endless', '2026-05-01 10:00:00', '9999-12-31 00:00:00'),
    run('later', '2026-05-01 10:00:00', '2026-07-02 00:00:00'),
  ];
  const { orchestration: o } = read(db({ dispatches: rows }));
  assert.deepEqual(o.dailyPeaks, [{ day: '2026-05-01', peak: 1 }]);
  assert.equal(o.peakOverlap, 1);
});
