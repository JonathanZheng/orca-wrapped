import fs from 'node:fs';
import path from 'node:path';
import { cleanLabel, cleanModel } from '../sanitize.mjs';
import { inYear, isDay } from '../time.mjs';

const AGENTS = {
  // Claude reports cached tokens beside input. The others already include them in the total.
  claude: ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens'],
  codex: ['totalTokens'],
  opencode: ['totalTokens'],
};

function read(file, fields) {
  const { sessions, dailyAggregates } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const valid =
    Array.isArray(sessions) &&
    sessions.every((s) => s && typeof s === 'object') &&
    Array.isArray(dailyAggregates) &&
    dailyAggregates.every(
      (r) => r && isDay(r.day) && [...fields, 'outputTokens'].every((f) => Number.isInteger(r[f]) && r[f] >= 0),
    );
  if (!valid) throw Object.assign(new Error('unexpected shape'), { code: 'SCHEMA' });
  return { sessions, rows: dailyAggregates };
}

const add = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);

export function collect(orcaDir, { timeZone, year } = {}) {
  const inside = inYear(year, timeZone);
  const byAgent = [];
  const skipped = [];
  const models = new Map();
  const projects = new Map();
  const days = new Set();
  let mixedModelSessions = 0;
  let spanning = false;

  for (const [agent, fields] of Object.entries(AGENTS)) {
    const file = path.join(orcaDir, `orca-${agent}-usage.json`);
    if (!fs.existsSync(file)) continue;
    let usage;
    try {
      usage = read(file, fields);
    } catch (error) {
      skipped.push({ source: `usage:${agent}`, reason: error.code ?? error.name });
      continue;
    }
    if (year) {
      usage = {
        rows: usage.rows.filter((r) => r.day.startsWith(`${year}-`)),
        // A session that ran across two years counts in the one where it was last used.
        sessions: usage.sessions.filter((s) => inside(Date.parse(s.lastTimestamp))),
      };
    }
    // A fresh install writes the file before there is anything in it.
    if (!usage.sessions.length && !usage.rows.length) continue;
    let tokens = 0;
    for (const row of usage.rows) {
      const total = fields.reduce((sum, f) => sum + row[f], 0);
      tokens += total;
      days.add(row.day);
      add(models, JSON.stringify([cleanModel(row.model), agent]), row.outputTokens);
      const label = cleanLabel(row.projectLabel);
      if (label) add(projects, label, total);
    }
    // Whether a session switched model is known only for the whole of it, so it must have started in the year too.
    for (const session of usage.sessions.filter((s) => s.hasMixedModels)) {
      if (inside(Date.parse(session.firstTimestamp)) || !year) mixedModelSessions += 1;
      else spanning = true;
    }
    byAgent.push({ agent, tokens, sessions: usage.sessions.length });
  }

  if (!byAgent.length) return skipped.length ? { sections: {}, coverage: {}, skipped } : null;
  const sorted = [...days].sort();
  return {
    sections: {
      usage: {
        byAgent,
        topModels: top(models, 5).map(([key, outputTokens]) => {
          const [model, agent] = JSON.parse(key);
          return { model, agent, outputTokens };
        }),
        mixedModelSessions,
        activeDays: days.size,
        topProjects: top(projects, 3).map(([label, tokens]) => ({ label, tokens })),
      },
    },
    coverage: sorted.length ? { usage: { from: sorted[0], to: sorted.at(-1) } } : {},
    skipped,
    leftOut: spanning ? ['spanning'] : [],
  };
}
