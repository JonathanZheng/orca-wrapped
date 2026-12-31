import fs from 'node:fs';
import path from 'node:path';
import { openReadOnly } from '../db.mjs';
import { dayOf, parseUtc, spanOf } from '../time.mjs';

const unexpected = () => Object.assign(new Error('unexpected shape'), { code: 'SCHEMA' });

const recordsOf = (db) =>
  db.prepare('SELECT record_json FROM agent_session_records').all().map((r) => JSON.parse(r.record_json));

function sessions(db, { timeZone }) {
  const records = recordsOf(db);
  if (!records.length) return null;
  const auto = records.filter((r) => r.permissionMode === 'auto' || r.permissionMode === 'full-access').length;
  const ask = records.filter((r) => r.permissionMode === 'ask').length;
  return {
    value: { total: records.length, auto, ask, other: records.length - auto - ask },
    span: spanOf(records.map((r) => r.createdAt), timeZone),
  };
}

function journal(db, { timeZone }) {
  const rows = db
    .prepare(
      `SELECT kind, message_role AS role, count(*) AS n FROM journal_items
       WHERE hidden = 0 AND subagent_row = 0 GROUP BY kind, message_role`,
    )
    .all();
  const count = (kind, role) =>
    rows.filter((r) => r.kind === kind && (!role || r.role === role)).reduce((sum, r) => sum + r.n, 0);
  const value = {
    toolCalls: count('tool-call'),
    messagesReceived: count('message', 'user'),
    approvals: count('approval'),
    questions: count('question'),
    queued: db.prepare("SELECT count(*) AS n FROM journal_queue_cards WHERE state = 'dispatched'").get().n,
  };
  if (!Object.values(value).some(Boolean)) return null;
  const { first, last } = db
    .prepare('SELECT min(turn_completed_at) AS first, max(turn_completed_at) AS last FROM journal_items')
    .get();
  return { value, span: spanOf([first, last], timeZone) };
}

function prs(db, { timeZone }) {
  const count = (kind) =>
    db
      .prepare(
        `SELECT count(*) AS n FROM
         (SELECT DISTINCT forge_host, owner, repo, number FROM pr_chat_actions WHERE kind = ?)`,
      )
      .get(kind).n;
  const value = {
    opened: count('opened'),
    pushed: count('pushed'),
    passedChecks: db
      .prepare("SELECT count(*) AS n FROM (SELECT DISTINCT pr_key, head_sha FROM pr_check_events WHERE verdict = 'success')")
      .get().n,
  };
  if (!Object.values(value).some(Boolean)) return null;
  const { first, last } = db.prepare('SELECT min(observed_at) AS first, max(observed_at) AS last FROM pr_chat_actions').get();
  return { value, span: spanOf([first, last], timeZone) };
}

const CLAUDE_TOKENS = ['totalInputTokens', 'totalOutputTokens', 'totalCacheReadTokens', 'totalCacheWriteTokens'];

/** Every session in the usage files, with the provider's own id and its token total. */
function usageSessions(orcaDir) {
  return ['claude', 'codex', 'opencode'].flatMap((agent) => {
    let list;
    try {
      list = JSON.parse(fs.readFileSync(path.join(orcaDir, `orca-${agent}-usage.json`), 'utf8')).sessions;
    } catch {
      return []; // The usage source reports a missing or broken file.
    }
    const fields = agent === 'claude' ? CLAUDE_TOKENS : ['totalTokens'];
    if (!Array.isArray(list)) throw unexpected();
    return list.map((s) => {
      const tokens = fields.reduce((sum, f) => sum + s?.[f], 0);
      const at = Date.parse(s?.lastTimestamp);
      // A missing field would shrink the totals without anyone noticing.
      if (!Number.isFinite(tokens) || tokens < 0 || Number.isNaN(at) || typeof s.sessionId !== 'string') throw unexpected();
      return { key: `${agent}:${s.sessionId}`, tokens, at };
    });
  });
}

/** Maps each provider session to the Orca session that ran it. */
function orcaSessionIds(records) {
  const ids = new Map();
  for (const record of records) {
    for (const { handle } of record.providerHandleChain ?? []) {
      // Each provider names these differently.
      const provider = (handle?.provider ?? handle?.agent)?.replace('opencode2', 'opencode');
      const id = handle?.sessionId ?? handle?.threadId ?? handle?.nativeId;
      if (!provider || !id) continue;
      const key = `${provider}:${id}`;
      // Two Orca sessions claiming one provider session is ambiguous: count it for neither.
      ids.set(key, ids.has(key) && ids.get(key) !== record.sessionId ? null : record.sessionId);
    }
  }
  return ids;
}

function workerShare(db, { orcaDir, timeZone }) {
  const orchestration = openReadOnly(path.join(orcaDir, 'orchestration.db'));
  if (!orchestration) return null;
  let dispatches;
  try {
    dispatches = orchestration
      .prepare('SELECT assignee_orca_session_id AS session, dispatched_at AS at FROM dispatch_contexts')
      .all();
  } finally {
    orchestration.close();
  }
  const starts = dispatches.map((d) => parseUtc(d.at)).filter((t) => t !== null);
  if (!starts.length) return null;
  const since = starts.reduce((a, b) => Math.min(a, b));
  const workers = new Set(dispatches.map((d) => d.session).filter(Boolean));
  const ids = orcaSessionIds(recordsOf(db));

  const value = { matchedTokens: 0, workerTokens: 0, totalTokens: 0 };
  const times = [since];
  for (const { key, tokens, at } of usageSessions(orcaDir)) {
    if (!(at >= since)) continue;
    times.push(at);
    value.totalTokens += tokens;
    const orcaSession = ids.get(key);
    if (orcaSession) value.matchedTokens += tokens;
    if (workers.has(orcaSession)) value.workerTokens += tokens;
  }
  if (!value.matchedTokens) return null;
  return { value, span: { from: dayOf(since, timeZone), to: spanOf(times, timeZone).to } };
}

const PARTS = { sessions, journal, prs, workerShare };

export function collect(orcaDir, { timeZone }) {
  const db = openReadOnly(path.join(orcaDir, 'agent-session-domain.db'));
  if (!db) return null;
  const sections = {};
  const coverage = {};
  const skipped = [];
  try {
    // Each part stands alone, so one renamed column does not hide the rest.
    for (const [name, part] of Object.entries(PARTS)) {
      try {
        const result = part(db, { orcaDir, timeZone });
        if (!result) continue;
        sections[name] = result.value;
        if (result.span) coverage[name] = result.span;
      } catch (error) {
        const source = name === 'sessions' ? 'sessions' : `sessions:${name}`;
        skipped.push({ source, reason: error.code ?? error.name });
      }
    }
  } finally {
    db.close();
  }
  return { sections, coverage, skipped };
}
