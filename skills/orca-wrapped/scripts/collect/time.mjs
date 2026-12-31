/** The calendar day, 'YYYY-MM-DD', of a moment in the given time zone. */
export function dayOf(ms, timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}
