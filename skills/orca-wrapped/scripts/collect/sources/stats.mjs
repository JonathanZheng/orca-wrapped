import fs from 'node:fs';
import path from 'node:path';
import { dayOf, inYear } from '../time.mjs';

const isCount = (n) => Number.isInteger(n) && n >= 0;

// A number that cannot be true means the file no longer means what we think it does.
const isValid = (a, now) =>
  isCount(a?.totalAgentsSpawned) &&
  isCount(a.totalPRsCreated) &&
  Number.isFinite(a.totalAgentTimeMs) &&
  a.totalAgentTimeMs >= 0 &&
  Number.isFinite(a.firstEventAt) &&
  a.firstEventAt > 0 &&
  a.firstEventAt <= now;

export function collect(orcaDir, { timeZone, now, year }) {
  const file = path.join(orcaDir, 'orca-stats.json');
  if (!fs.existsSync(file)) return null;
  const a = JSON.parse(fs.readFileSync(file, 'utf8')).aggregates;
  if (!isValid(a, now)) {
    throw Object.assign(new Error('unexpected shape'), { code: 'SCHEMA' });
  }
  // These are running totals, so they are a year's own only if everything in them happened in it.
  // Orca does not date the latest of them, but it cannot be newer than the file.
  const last = year ? Math.min(fs.statSync(file).mtimeMs, now) : now;
  const inside = inYear(year, timeZone);
  if (!inside(a.firstEventAt) || !inside(last)) return { sections: {}, coverage: {}, leftOut: ['stats'] };
  return {
    sections: {
      stats: {
        agentsSpawned: a.totalAgentsSpawned,
        prsCreated: a.totalPRsCreated,
        agentHours: Math.round(a.totalAgentTimeMs / 360_000) / 10,
      },
    },
    coverage: { stats: { from: dayOf(a.firstEventAt, timeZone), to: dayOf(last, timeZone) } },
  };
}
