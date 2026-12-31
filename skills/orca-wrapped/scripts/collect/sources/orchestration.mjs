import path from 'node:path';
import { openReadOnly } from '../db.mjs';
import { cleanAgent } from '../sanitize.mjs';
import { dayOf, hourOf, inYear, nextDay, parseUtc } from '../time.mjs';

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

// Before this there was no Orca. It also keeps one corrupt timestamp from making millions of days.
const EARLIEST = Date.UTC(2020, 0, 1);
const DAY_MS = 86_400_000;

/** The biggest pod overall, and on each of the user's calendar days from the first to the last. */
function sweep(intervals, timeZone) {
  // Ends sort before starts at the same moment, so a handover does not count twice.
  const events = intervals.flatMap(({ start, end }) => [[start, 1], [end, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const busy = new Map();
  let open = 0;
  let peak = 0;
  for (const [i, [time, change]] of events.entries()) {
    open += change;
    peak = Math.max(peak, open);
    const until = events[i + 1]?.[0];
    if (!open || until === time) continue;
    // The last millisecond, so that ending at midnight does not count towards the next day.
    const lastDay = dayOf(until - 1, timeZone);
    for (let day = dayOf(time, timeZone); day <= lastDay; day = nextDay(day)) busy.set(day, Math.max(busy.get(day) ?? 0, open));
  }
  const dailyPeaks = [];
  const days = [...busy.keys()].sort();
  for (let day = days[0]; day <= days.at(-1); day = nextDay(day)) dailyPeaks.push({ day, peak: busy.get(day) ?? 0 });
  return { peak, dailyPeaks };
}

/** The days of one year, without the quiet ones at either end. */
function yearOf(days, year) {
  const own = days.filter((d) => d.day.startsWith(`${year}-`));
  const first = own.findIndex((d) => d.peak > 0);
  const dailyPeaks = first < 0 ? [] : own.slice(first, own.findLastIndex((d) => d.peak > 0) + 1);
  return { peak: dailyPeaks.reduce((top, d) => Math.max(top, d.peak), 0), dailyPeaks };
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

function read(db, timeZone, now, year) {
  const all = db
    .prepare(
      `SELECT id, run_id, assignee_orca_session_id AS session, dispatched_at, completed_at,
              follow_up_of_dispatch_id AS prior FROM dispatch_contexts`,
    )
    .all()
    .map((r) => ({ ...r, start: parseUtc(r.dispatched_at), end: parseUtc(r.completed_at) }));
  const inside = inYear(year, timeZone);
  const rows = year ? all.filter((r) => inside(r.start)) : all;
  // A year can hold work, tasks or messages without starting an assignment, so that is judged further down.
  if (!year && !rows.length) return null;

  const byId = new Map(all.map((r) => [r.id, r]));
  const ids = new Set(rows.map((r) => r.id));
  // Rows that hang off an assignment, or carry their own date, follow the year too.
  const ofYear = (list) => (year ? list.filter((x) => ids.has(x.dispatch_id)) : list);
  const madeInYear = (list) => (year ? list.filter((x) => inside(parseUtc(x.created_at))) : list);
  const starts = rows.map((r) => r.start).filter((t) => t !== null);
  const days = countBy(starts.map((t) => dayOf(t, timeZone)));
  const [busiest] = [...days].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const hours = Array(24).fill(0);
  for (const t of starts) hours[hourOf(t, timeZone)] += 1;
  // A day of leeway past now, for a clock that is a little off.
  const plausible = all.filter((r) => r.start >= EARLIEST && r.end <= now + DAY_MS);
  // Swept over everything, so that work carried over from December still counts in January.
  const swept = sweep(mergeBySession(plausible), timeZone);
  const { peak, dailyPeaks } = year ? yearOf(swept.dailyPeaks, year) : swept;

  const dated = year ? ', created_at' : '';
  const tasks = madeInYear(db.prepare('SELECT status, created_at, completed_at FROM tasks').all());
  const taskTimes = tasks
    .filter((t) => t.status === 'completed')
    .map((t) => (parseUtc(t.completed_at) ?? 0) - (parseUtc(t.created_at) ?? Infinity));
  const facts = year ? ', dispatch_id' : '';
  const states = countBy(ofYear(db.prepare(`SELECT state${facts} FROM worker_dock_facts`).all()).map((r) => r.state));
  const types = countBy(madeInYear(db.prepare(`SELECT type${dated} FROM messages`).all()).map((r) => r.type));
  const agents = countBy(
    ofYear(db.prepare(`SELECT start_options${facts} FROM worker_dispatches`).all())
      .map((r) => agentOf(r.start_options))
      .filter(Boolean),
  );

  const written = (types.get('escalation') ?? 0) + (types.get('handoff') ?? 0);
  if (!rows.length && !dailyPeaks.length && !tasks.length && !written) return null;
  const sortedDays = [...days.keys()].sort();
  // A year's dates also take in the days it was worked, which can begin before its first assignment.
  const covered = year ? [...sortedDays, ...dailyPeaks.map((d) => d.day)].sort() : sortedDays;
  return {
    section: {
      runs: new Set(rows.map((r) => r.run_id)).size,
      tasks: tasks.length,
      dispatches: rows.length,
      biggestRun: Math.max(0, ...countBy(rows.map((r) => r.run_id)).values()),
      peakOverlap: peak,
      dailyPeaks,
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
    coverage: covered.length ? { from: covered[0], to: covered.at(-1) } : null,
  };
}

export function collect(orcaDir, { timeZone, now, year }) {
  const db = openReadOnly(path.join(orcaDir, 'orchestration.db'));
  if (!db) return null;
  try {
    const result = read(db, timeZone, now, year);
    if (!result) return null;
    return {
      sections: { orchestration: result.section },
      coverage: result.coverage ? { orchestration: result.coverage } : {},
    };
  } finally {
    db.close();
  }
}
