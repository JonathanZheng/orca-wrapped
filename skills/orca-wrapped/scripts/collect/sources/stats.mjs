import fs from 'node:fs';
import path from 'node:path';
import { dayOf } from '../time.mjs';

const FIELDS = ['totalAgentsSpawned', 'totalPRsCreated', 'totalAgentTimeMs', 'firstEventAt'];

export function collect(orcaDir, { timeZone, now }) {
  const file = path.join(orcaDir, 'orca-stats.json');
  if (!fs.existsSync(file)) return null;
  const a = JSON.parse(fs.readFileSync(file, 'utf8')).aggregates;
  if (!FIELDS.every((f) => Number.isFinite(a?.[f]))) {
    throw Object.assign(new Error('unexpected shape'), { code: 'SCHEMA' });
  }
  return {
    sections: {
      stats: {
        agentsSpawned: a.totalAgentsSpawned,
        prsCreated: a.totalPRsCreated,
        agentHours: Math.round(a.totalAgentTimeMs / 360_000) / 10,
      },
    },
    coverage: { stats: { from: dayOf(a.firstEventAt, timeZone), to: dayOf(now, timeZone) } },
  };
}
