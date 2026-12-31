import * as stats from './sources/stats.mjs';

const SOURCES = { stats };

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
    } catch (error) {
      // Codes only: messages can quote file contents and paths.
      summary.skipped.push({ source: name, reason: error.code ?? error.name });
    }
  }
  return summary;
}
