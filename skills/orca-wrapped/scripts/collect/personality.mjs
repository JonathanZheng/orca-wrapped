// 22:00 up to 05:00.
const NIGHT = [22, 23, 0, 1, 2, 3, 4];

const nightShare = (o) => NIGHT.reduce((sum, hour) => sum + o.hours[hour], 0) / o.dispatches;

// First match wins.
const TYPES = [
  ['night-diver', 'The Night Diver', 'You send your agents down after dark. The deep work happens while others sleep.',
    (s) => s.orchestration && nightShare(s.orchestration) >= 0.35],
  ['encore-conductor', 'The Encore Conductor', 'One pass is never enough. You call your agents back until it is right.',
    (s) => s.orchestration && s.orchestration.encores / s.orchestration.dispatches >= 0.3],
  ['pod-leader', 'The Pod Leader', 'Why run one agent when a whole pod can surface at once?',
    (s) => s.orchestration?.peakOverlap >= 5],
  ['shipper', 'The Shipper', 'Ideas go in, pull requests come out. You keep the harbour busy.',
    (s) => s.stats?.prsCreated >= 20],
  ['explorer', 'The Explorer', 'You do not settle for one model. Every current is worth a try.',
    (s) => s.usage?.topModels.length >= 4],
  ['lone-hunter', 'The Lone Hunter', 'One agent, one target, full attention.',
    (s) => s.orchestration?.dispatches > 0 && s.orchestration.peakOverlap <= 1],
  ['cruiser', 'The Cruiser', 'Steady swimming. You use what you need and keep moving.', () => true],
];

/** True once there is any actual use to judge, not just files that exist. */
const hasActivity = ({ stats, usage, orchestration }) =>
  Object.values(stats ?? {}).some((n) => n > 0) ||
  usage?.topModels?.length > 0 ||
  usage?.byAgent?.some((a) => a.tokens > 0 || a.sessions > 0) ||
  orchestration?.dispatches > 0;

export function personality(summary) {
  if (!hasActivity(summary)) return undefined;
  const match = TYPES.find(([, , , fits]) => fits(summary));
  if (!match) return undefined;
  const [id, name, blurb] = match;
  return { id, name, blurb };
}
