// Every source, when its data is missing, broken or renamed by a newer Orca.
import test from 'node:test';
import assert from 'node:assert/strict';
import { collect } from '../skills/orca-wrapped/scripts/collect/index.mjs';
import { makeOrcaDir } from './helpers/fixture.mjs';
import { fullOrca } from './helpers/full-orca.mjs';

const ctx = { timeZone: 'UTC', now: Date.UTC(2026, 5, 30) };
const SECTIONS = ['stats', 'usage', 'orchestration', 'sessions', 'journal', 'prs', 'workerShare', 'profile'];
const BROKEN = 'CANARY{not data';
const read = (spec) => collect(makeOrcaDir(spec), ctx);
const present = (summary) => SECTIONS.filter((s) => summary[s]);
const without = (...gone) => SECTIONS.filter((s) => !gone.includes(s));

function renameColumn(spec, file, table, from) {
  const def = spec[file][table];
  def.columns = def.columns.map((c) => (c === from ? `${from}_v2` : c));
  def.rows = def.rows.map(({ [from]: value, ...row }) => ({ ...row, [`${from}_v2`]: value }));
}

function renameField(object, from) {
  object[`${from}V2`] = object[from];
  delete object[from];
}

/** `gone` is what the loss takes with it, `skipped` what gets reported. */
const CASES = {
  'stats counters': {
    files: ['orca-stats.json'],
    rename: (spec) => renameField(spec['orca-stats.json'].aggregates, 'totalAgentsSpawned'),
    gone: ['stats'],
    skipped: ['stats'],
  },
  orchestration: {
    files: ['orchestration.db'],
    rename: (spec) => renameColumn(spec, 'orchestration.db', 'dispatch_contexts', 'dispatched_at'),
    gone: ['orchestration', 'workerShare'],
    skipped: ['orchestration', 'sessions:workerShare'],
  },
  'session records': {
    rename: (spec) => renameColumn(spec, 'agent-session-domain.db', 'agent_session_records', 'record_json'),
    gone: ['sessions', 'workerShare'],
    skipped: ['sessions', 'sessions:workerShare'],
  },
  'session journal': {
    rename: (spec) => renameColumn(spec, 'agent-session-domain.db', 'journal_items', 'kind'),
    gone: ['journal'],
    skipped: ['sessions:journal'],
  },
  'session pull requests': {
    rename: (spec) => renameColumn(spec, 'agent-session-domain.db', 'pr_chat_actions', 'kind'),
    gone: ['prs'],
    skipped: ['sessions:prs'],
  },
  profile: {
    files: ['orca-profile-index.json', 'profiles/local-1/profile-state.db', 'orca-devices.json'],
    rename: (spec) => renameColumn(spec, 'profiles/local-1/profile-state.db', 'profile_state_documents', 'payload'),
    gone: ['profile'],
    skipped: ['profile'],
  },
};

test('the full folder fills every section and skips nothing', () => {
  const summary = read(fullOrca());
  assert.deepEqual(present(summary), SECTIONS);
  assert.deepEqual(summary.skipped, []);
});

const reported = (summary) => summary.skipped.map((s) => s.source).sort();
const onlyCodes = (summary) => {
  for (const { reason } of summary.skipped) assert.match(reason, /^[A-Za-z_]+$/);
  assert.doesNotMatch(JSON.stringify(summary), /CANARY/);
};

for (const [name, { files, rename, gone, skipped }] of Object.entries(CASES)) {
  test(`${name}: a renamed field or column is reported, and the rest still shows`, () => {
    const spec = fullOrca();
    rename(spec);
    const summary = read(spec);
    assert.deepEqual(present(summary), without(...gone));
    assert.deepEqual(reported(summary), [...skipped].sort());
    onlyCodes(summary);
  });

  // The three session cases share one database, tested as a whole below.
  if (!files) continue;

  test(`${name}: missing files are left out without a warning`, () => {
    const spec = fullOrca();
    for (const file of files) delete spec[file];
    const summary = read(spec);
    assert.deepEqual(present(summary), without(...gone));
    assert.deepEqual(summary.skipped, []);
  });

  test(`${name}: a broken file is reported, and the rest still shows`, () => {
    const spec = fullOrca();
    spec[files[0]] = BROKEN;
    const summary = read(spec);
    assert.deepEqual(present(summary), without(...gone));
    assert.deepEqual(reported(summary), [...skipped].sort());
    onlyCodes(summary);
  });
}

test('the session database: missing leaves four sections out without a warning', () => {
  const spec = fullOrca();
  delete spec['agent-session-domain.db'];
  const summary = read(spec);
  assert.deepEqual(present(summary), without('sessions', 'journal', 'prs', 'workerShare'));
  assert.deepEqual(summary.skipped, []);
});

test('the session database: broken is reported for each part', () => {
  const summary = read({ ...fullOrca(), 'agent-session-domain.db': BROKEN });
  assert.deepEqual(present(summary), without('sessions', 'journal', 'prs', 'workerShare'));
  assert.deepEqual(reported(summary), ['sessions', 'sessions:journal', 'sessions:prs', 'sessions:workerShare']);
  onlyCodes(summary);
});

for (const agent of ['claude', 'codex', 'opencode']) {
  const file = `orca-${agent}-usage.json`;
  const others = ['claude', 'codex', 'opencode'].filter((a) => a !== agent);
  const agents = (summary) => summary.usage.byAgent.map((a) => a.agent);

  test(`${agent} usage: a missing file leaves the other agents, without a warning`, () => {
    const spec = fullOrca();
    delete spec[file];
    const summary = read(spec);
    assert.deepEqual(agents(summary), others);
    assert.deepEqual(summary.skipped, []);
  });

  test(`${agent} usage: a broken file is reported and leaves the other agents`, () => {
    const summary = read({ ...fullOrca(), [file]: BROKEN });
    assert.deepEqual(agents(summary), others);
    assert.deepEqual(reported(summary), [`usage:${agent}`]);
    onlyCodes(summary);
  });

  test(`${agent} usage: renamed daily rows are reported and leave the other agents`, () => {
    const spec = fullOrca();
    renameField(spec[file], 'dailyAggregates');
    const summary = read(spec);
    assert.deepEqual(agents(summary), others);
    assert.deepEqual(reported(summary), [`usage:${agent}`]);
  });
}
