/** True for Node versions where node:sqlite works without a flag: 22.13+, 23.4+ and 24+. */
export function isSupported(version) {
  const [major, minor] = version.split('.').map(Number);
  if (major === 22) return minor >= 13;
  if (major === 23) return minor >= 4;
  return major > 23;
}
