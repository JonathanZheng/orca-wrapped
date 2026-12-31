import { personality } from './personality.mjs';
import * as orchestration from './sources/orchestration.mjs';
import * as profile from './sources/profile.mjs';
import * as sessions from './sources/sessions.mjs';
import * as stats from './sources/stats.mjs';
import * as usage from './sources/usage.mjs';

const SOURCES = { stats, usage, orchestration, sessions, profile };

/** Reads every source into one summary. A source that fails is listed and left out. */
export function collect(orcaDir, { timeZone, now }) {
  const summary = {
    schemaVersion: 1,
    generatedAt: new Date(now).toISOString(),
    timeZone,
    coverage: {},
    skipped: [],
  };
  for (const [name, source] of Object.entries(SOURCES)) {
    try {
      const result = source.collect(orcaDir, { timeZone, now, partial: summary });
      if (!result) continue;
      Object.assign(summary, result.sections);
      Object.assign(summary.coverage, result.coverage);
      // A source made of several files reports the ones it had to leave out.
      summary.skipped.push(...(result.skipped ?? []));
    } catch (error) {
      // Codes only: messages can quote file contents and paths.
      summary.skipped.push({ source: name, reason: error.code ?? error.name });
    }
  }
  const type = personality(summary);
  if (type) summary.personality = type;
  return summary;
}
