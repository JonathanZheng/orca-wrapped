// An Orca data folder in which every source has something to say. All of it is made up.
const MAY_1 = Date.UTC(2026, 4, 1, 12);
const MAY_2 = Date.UTC(2026, 4, 2, 23);

const usage = (sessions, rows) => ({ sessions, dailyAggregates: rows });
const session = (sessionId, extra) => ({ sessionId, lastTimestamp: '2026-05-02T10:00:00.000Z', ...extra });
const doc = (domain, value) => ({ domain, payload: JSON.stringify(value) });
const record = (sessionId, permissionMode, handle) => ({
  session_id: sessionId,
  record_json: JSON.stringify({ sessionId, permissionMode, createdAt: MAY_1, providerHandleChain: [{ handle }] }),
});
const dispatch = (id, run, orcaSession, start, end, prior = null) => ({
  id,
  run_id: run,
  assignee_orca_session_id: orcaSession,
  dispatched_at: `2026-05-01 ${start}:00`,
  completed_at: `2026-05-01T${end}:00.000Z`,
  follow_up_of_dispatch_id: prior,
});
const table = (columns, rows) => ({ columns, rows });

export const fullOrca = () => ({
  'orca-stats.json': {
    aggregates: { totalAgentsSpawned: 120, totalPRsCreated: 14, totalAgentTimeMs: 90_000_000, firstEventAt: MAY_1 },
  },
  'orca-claude-usage.json': usage(
    [
      session('c1', { totalInputTokens: 400, totalOutputTokens: 100, totalCacheReadTokens: 900, totalCacheWriteTokens: 50, hasMixedModels: true }),
    ],
    [{ day: '2026-05-01', model: 'claude-opus-4', projectLabel: 'tide-tracker', inputTokens: 400, outputTokens: 100, cacheReadTokens: 900, cacheWriteTokens: 50 }],
  ),
  'orca-codex-usage.json': usage(
    [session('x1', { totalTokens: 700 })],
    [{ day: '2026-05-02', model: 'gpt-5-codex', projectLabel: 'reef-api', outputTokens: 200, totalTokens: 700 }],
  ),
  'orca-opencode-usage.json': usage(
    [session('o1', { totalTokens: 90 })],
    [{ day: '2026-05-03', model: 'deepseek-v4', projectLabel: 'kelp-docs', outputTokens: 30, totalTokens: 90 }],
  ),
  'orchestration.db': {
    dispatch_contexts: table(
      ['id', 'run_id', 'assignee_orca_session_id', 'dispatched_at', 'completed_at', 'follow_up_of_dispatch_id'],
      [
        dispatch('a', 'r1', 's1', '10:00', '11:00'),
        dispatch('b', 'r1', 's2', '10:30', '11:30'),
        dispatch('c', 'r1', 's1', '15:00', '15:45', 'a'),
      ],
    ),
    tasks: table(['id', 'status', 'created_at', 'completed_at'], [
      { id: 't1', status: 'completed', created_at: '2026-05-01 10:00:00', completed_at: '2026-05-01T11:05:00.000Z' },
    ]),
    worker_dock_facts: table(['dispatch_id', 'state'], [{ dispatch_id: 'a', state: 'succeeded' }, { dispatch_id: 'b', state: 'failed' }]),
    messages: table(['id', 'type'], [{ id: 'm1', type: 'escalation' }]),
    worker_dispatches: table(['dispatch_id', 'start_options'], [{ dispatch_id: 'a', start_options: JSON.stringify({ agent: 'codex' }) }]),
  },
  'agent-session-domain.db': {
    agent_session_records: table(['session_id', 'record_json'], [
      record('s1', 'auto', { provider: 'claude', sessionId: 'c1' }),
      record('s9', 'ask', { provider: 'codex', threadId: 'x1' }),
    ]),
    journal_items: table(['kind', 'message_role', 'hidden', 'subagent_row', 'turn_completed_at'], [
      { kind: 'message', message_role: 'user', hidden: 0, subagent_row: 0, turn_completed_at: MAY_1 },
      { kind: 'tool-call', hidden: 0, subagent_row: 0, turn_completed_at: MAY_2 },
      { kind: 'approval', hidden: 0, subagent_row: 0 },
    ]),
    journal_queue_cards: table(['state'], [{ state: 'dispatched' }]),
    pr_chat_actions: table(['forge_host', 'owner', 'repo', 'number', 'kind', 'observed_at'], [
      { forge_host: 'host', owner: 'reef', repo: 'tide', number: 1, kind: 'opened', observed_at: MAY_1 },
    ]),
    pr_check_events: table(['pr_key', 'head_sha', 'verdict'], [{ pr_key: 'reef-1', head_sha: 'a', verdict: 'success' }]),
  },
  'orca-profile-index.json': { activeProfileId: 'local-1' },
  'profiles/local-1/profile-state.db': {
    profile_state_documents: table(['domain', 'payload'], [
      doc('bots', [{}, {}]),
      doc('sshTargets', [{}]),
      doc('ui', { featureInteractions: { tasks: { interactionCount: 4, firstInteractedAt: MAY_1 } } }),
    ]),
  },
  'orca-devices.json': [{}],
});
