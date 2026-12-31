import fs from 'node:fs';
import path from 'node:path';
import { openReadOnly } from '../db.mjs';
import { dayOf, inYear } from '../time.mjs';

const FEATURE_ID = /^[a-z0-9-]{1,40}$/;
const unexpected = () => Object.assign(new Error('unexpected shape'), { code: 'SCHEMA' });
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function lengthOf(list) {
  if (list === undefined) return 0;
  if (!Array.isArray(list)) throw unexpected();
  return list.length;
}

function documentsOf(file) {
  const db = openReadOnly(file);
  if (!db) return {};
  try {
    const rows = db.prepare("SELECT domain, payload FROM profile_state_documents WHERE domain IN ('bots', 'sshTargets', 'ui')").all();
    return Object.fromEntries(rows.map((r) => [r.domain, JSON.parse(r.payload)]));
  } finally {
    db.close();
  }
}

export function collect(orcaDir, { timeZone, now, year }) {
  const index = path.join(orcaDir, 'orca-profile-index.json');
  if (!fs.existsSync(index)) return null;
  const { activeProfileId } = readJson(index);
  // The id becomes part of a path.
  if (!/^[A-Za-z0-9_-]+$/.test(activeProfileId ?? '')) throw unexpected();

  const documents = documentsOf(path.join(orcaDir, 'profiles', activeProfileId, 'profile-state.db'));
  const devices = path.join(orcaDir, 'orca-devices.json');
  const inside = inYear(year, timeZone);
  // Bots, SSH targets and devices are what you have now, which says nothing about an earlier year.
  if (!inside(now)) return { sections: {}, coverage: {}, leftOut: ['profile'] };
  const used = Object.entries(documents.ui?.featureInteractions ?? {})
    .filter(
      ([id, f]) =>
        FEATURE_ID.test(id) && Number.isInteger(f?.interactionCount) && f.interactionCount > 0 && f.firstInteractedAt > 0,
    );
  // Each count runs from the first use, so it belongs to this year only if that was this year.
  const features = used
    .filter(([, f]) => inside(f.firstInteractedAt))
    .map(([id, f]) => ({ id, count: f.interactionCount, firstDay: dayOf(f.firstInteractedAt, timeZone) }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  const profile = {
    bots: lengthOf(documents.bots),
    sshTargets: lengthOf(documents.sshTargets),
    pairedDevices: fs.existsSync(devices) ? lengthOf(readJson(devices)) : 0,
    features,
  };
  const leftOut = features.length < used.length ? ['features'] : [];
  if (!profile.bots && !profile.sshTargets && !profile.pairedDevices && !features.length) {
    return { sections: {}, coverage: {}, leftOut };
  }

  const today = dayOf(now, timeZone);
  const from = features.reduce((first, f) => (f.firstDay < first ? f.firstDay : first), today);
  return { sections: { profile }, coverage: { profile: { from, to: today } }, leftOut };
}
