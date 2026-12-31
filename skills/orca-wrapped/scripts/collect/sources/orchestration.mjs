import path from 'node:path';
import { openReadOnly } from '../db.mjs';
import { cleanAgent } from '../sanitize.mjs';
import { dayOf, hourOf, parseUtc } from '../time.mjs';

const MAX_POINTS = 200;

/** Joins one session's overlapping stretches so it only counts once at any moment. */
function mergeBySession(rows) {
  const sessions = Map.groupBy(
    rows.filter((r) => r.session && r.start !== null && r.end > r.start),
    (r) => r.session,
  );
  return [...sessions.values()].flatMap((stretches) => {
    const merged = [];
    for (const { start, end } of stretches.sort((a, b) => a.start - b.start)) {
      const last = merged.at(-1);
      if (last && start <= last.end) last.end = Math.max(last.end, end);
      else merged.push({ start, end });
    }
    return merged;
  });
}

/** `[minutes since the first start, how many are open]`, one point per moment of change. */
function sweep(intervals) {
  // Ends sort before starts at the same moment, so a handover does not count twice.
  const events = intervals.flatMap(({ start, end }) => [[start, 1], [end, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const points = [];
  let open = 0;
  let peak = 0;
  for (const [i, [time, change]] of events.entries()) {
    open += change;
    peak = Math.max(peak, open);
    if (events[i + 1]?.[0] !== time) points.push([Math.round((time - events[0][0]) / 60000), open]);
  }
  if (points.length <= MAX_POINTS) return { peak, timeline: points };
  // Keep the first and last points, and the highest and lowest of each slice between them,
  // so both the peak and the idle gaps survive.
  const inner = points.slice(1, -1);
  const slices = MAX_POINTS / 2 - 1;
  const kept = Array.from({ length: slices }, (_, i) => {
    const slice = inner.slice(Math.floor((i * inner.length) / slices), Math.floor(((i + 1) * inner.length) / slices));
    const high = slice.reduce((best, p) => (p[1] > best[1] ? p : best));
    const low = slice.reduce((best, p) => (p[1] < best[1] ? p : best));
    return high === low ? [high] : [low, high].sort((a, b) => a[0] - b[0]);
  });
  return { peak, timeline: [points[0], ...kept.flat(), points.at(-1)] };
}

function countBy(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

function agentOf(startOptions) {
  try {
    const { agent } = JSON.parse(startOptions);
    return typeof agent === 'string' ? cleanAgent(agent) : null;
  } catch {
    return null;
  }
}

function read(db, timeZone) {
  const rows = db
    .prepare(
      `SELECT id, run_id, assignee_orca_session_id AS session, dispatched_at, completed_at,
              follow_up_of_dispatch_id AS prior FROM dispatch_contexts`,
    )
    .all()
    .map((r) => ({ ...r, start: parseUtc(r.dispatched_at), end: parseUtc(r.completed_at) }));
  if (!rows.length) return null;

  const byId = new Map(rows.map((r) => [r.id, r]));
  const starts = rows.map((r) => r.start).filter((t) => t !== null);
  const days = countBy(starts.map((t) => dayOf(t, timeZone)));
  const [busiest] = [...days].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const hours = Array(24).fill(0);
  for (const t of starts) hours[hourOf(t, timeZone)] += 1;
  const { peak, timeline } = sweep(mergeBySession(rows));

  const taskTimes = db
    .prepare("SELECT created_at, completed_at FROM tasks WHERE status = 'completed'")
    .all()
    .map((t) => (parseUtc(t.completed_at) ?? 0) - (parseUtc(t.created_at) ?? Infinity));
  const states = countBy(db.prepare('SELECT state FROM worker_dock_facts').all().map((r) => r.state));
  const types = countBy(db.prepare('SELECT type FROM messages').all().map((r) => r.type));
  const agents = countBy(
    db.prepare('SELECT start_options FROM worker_dispatches').all().map((r) => agentOf(r.start_options)).filter(Boolean),
  );

  const sortedDays = [...days.keys()].sort();
  return {
    section: {
      runs: new Set(rows.map((r) => r.run_id)).size,
      tasks: db.prepare('SELECT count(*) AS n FROM tasks').get().n,
      dispatches: rows.length,
      biggestRun: Math.max(...countBy(rows.map((r) => r.run_id)).values()),
      peakOverlap: peak,
      timeline,
      encores: rows.filter((r) => {
        const before = byId.get(r.prior);
        return r.session && before?.session === r.session && before.run_id === r.run_id;
      }).length,
      longestTaskMinutes: Math.floor(taskTimes.reduce((max, ms) => Math.max(max, ms), 0) / 60000),
      busiestDay: busiest ? { day: busiest[0], dispatches: busiest[1] } : { day: '', dispatches: 0 },
      outcomes: {
        succeeded: states.get('succeeded') ?? 0,
        failed: states.get('failed') ?? 0,
        stopped: states.get('stopped') ?? 0,
      },
      escalations: types.get('escalation') ?? 0,
      handoffs: types.get('handoff') ?? 0,
      hours,
      topAgents: [...agents]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 3)
        .map(([agent, dispatches]) => ({ agent, dispatches })),
    },
    coverage: sortedDays.length ? { from: sortedDays[0], to: sortedDays.at(-1) } : null,
  };
}

export function collect(orcaDir, { timeZone }) {
  const db = openReadOnly(path.join(orcaDir, 'orchestration.db'));
  if (!db) return null;
  try {
    const result = read(db, timeZone);
    if (!result) return null;
    return {
      sections: { orchestration: result.section },
      coverage: result.coverage ? { orchestration: result.coverage } : {},
    };
  } finally {
    db.close();
  }
}
