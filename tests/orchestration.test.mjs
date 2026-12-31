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
  assert.deepEqual(o.timeline[0], [0, 1]);
  assert.deepEqual(o.timeline[1], [30, 2]);
  assert.equal(Math.max(...o.timeline.map(([, n]) => n)), 2);
});

test('a long timeline is cut to 200 points and keeps its peak', () => {
  const rows = [];
  for (let i = 0; i < 400; i++) rows.push(dispatch(`d${i}`, 'r', `s${i}`, clock(i), clock(i + 1)));
  rows.push(dispatch('x', 'r', 'sx', '03:00', '03:01'), dispatch('y', 'r', 'sy', '03:00', '03:01'));
  const { orchestration: o } = read(db({ dispatches: rows }));
  assert.ok(o.timeline.length <= 200);
  assert.equal(o.peakOverlap, 3);
  assert.equal(Math.max(...o.timeline.map(([, n]) => n)), 3);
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

test('a cut timeline still shows the idle gaps and ends at zero', () => {
  // 300 one minute jobs, each followed by an idle minute.
  const rows = [];
  for (let i = 0; i < 300; i++) rows.push(dispatch(`d${i}`, 'r', `s${i}`, clock(i * 2), clock(i * 2 + 1)));
  const { orchestration: o } = read(db({ dispatches: rows }));
  assert.ok(o.timeline.length <= 200);
  assert.deepEqual(o.timeline[0], [0, 1]);
  assert.deepEqual(o.timeline.at(-1), [599, 0]);
  assert.ok(o.timeline.filter(([, n]) => n === 0).length > 50);
});
