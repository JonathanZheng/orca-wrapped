/** True for a 'YYYY-MM-DD' string naming a day that exists. */
export function isDay(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const ms = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(text);
}

/** The calendar day, 'YYYY-MM-DD', of a moment in the given time zone. */
export function dayOf(ms, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}

/** The hour, 0 to 23, of a moment in the given time zone. */
export function hourOf(ms, timeZone) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(ms));
}

/** The calendar day after a 'YYYY-MM-DD' day. */
export function nextDay(day) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** A test for whether a moment falls in the chosen year. With no year, every moment does. */
export function inYear(year, timeZone) {
  if (!year) return () => true;
  // One formatter for all of them: there can be tens of thousands.
  const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric' });
  return (ms) => Number.isFinite(ms) && format.format(ms) === String(year);
}

// Orca writes both 'YYYY-MM-DD HH:MM:SS' and ISO timestamps. Both are UTC.
const STAMP = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)Z?$/;

/** Milliseconds for one of Orca's timestamps, null when empty, throws when the format is new. */
export function parseUtc(text) {
  if (text === null || text === undefined) return null;
  const match = STAMP.exec(text);
  const ms = match ? Date.parse(`${match[1]}T${match[2]}Z`) : NaN;
  if (Number.isNaN(ms)) throw Object.assign(new Error('unexpected date'), { code: 'SCHEMA' });
  return ms;
}

/** The first and last day among some moments, or null when there are none. */
export function spanOf(times, timeZone) {
  const known = times.filter((t) => Number.isFinite(t) && t > 0);
  if (!known.length) return null;
  const ends = [Math.min, Math.max].map((pick) => known.reduce((a, b) => pick(a, b)));
  return { from: dayOf(ends[0], timeZone), to: dayOf(ends[1], timeZone) };
}
