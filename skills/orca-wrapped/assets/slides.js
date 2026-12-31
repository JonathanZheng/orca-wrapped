/* Turns a summary into slides and their markup. No DOM access, so Node can test it. */
(() => {
  'use strict';

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // 22:00 up to 05:00, the same hours the personality rule uses.
  const NIGHT = [22, 23, 0, 1, 2, 3, 4];

  /* formatting */
  const fmt = (n) => Math.round(n || 0).toLocaleString('en-US');
  const short = (n) => {
    for (const [size, unit] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
      if (n >= size) return `${(n / size).toFixed(n / size >= 100 ? 0 : 1).replace(/\.0$/, '')}${unit}`;
    }
    return fmt(n);
  };
  const esc = (text) =>
    String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);
  const percent = (part, whole) => {
    const p = whole > 0 ? (part / whole) * 100 : 0;
    return p > 0 && p < 1 ? 'under 1%' : `${Math.round(p)}%`;
  };
  const dayText = (day) => {
    const [y, m, d] = String(day).split('-').map(Number);
    return `${MONTHS[m - 1]} ${d}, ${y}`;
  };
  const rangeText = ({ from, to }) => (from === to ? dayText(from) : `${dayText(from)} to ${dayText(to)}`);
  const hourText = (h) => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  const minutesText = (m) => (m < 60 ? `${m} ${plural(m, 'minute')}` : `${Math.floor(m / 60)}h ${m % 60}m`);
  // The day where the report was made. Cutting the UTC timestamp can give the day before or after.
  const asOf = (summary) =>
    dayText(new Intl.DateTimeFormat('en-CA', { timeZone: summary.timeZone }).format(new Date(summary.generatedAt)));

  // A one year story is never dated by the day it was made, which can be in another year.
  const undated = (summary) => (summary.year ? String(summary.year) : `As of ${asOf(summary)}`);

  /** The whole period any source covers. */
  function period(summary) {
    const spans = Object.values(summary.coverage ?? {});
    if (!spans.length) return undated(summary);
    return rangeText({
      from: spans.map((s) => s.from).sort()[0],
      to: spans.map((s) => s.to).sort().at(-1),
    });
  }
  const rangeOf = (summary, key) => {
    const span = summary.coverage?.[key];
    return span ? rangeText(span) : undated(summary);
  };

  /* slides */
  function build(summary) {
    const { stats, usage, orchestration: o, workerShare, sessions, journal, prs, profile, personality } = summary;
    const slides = [];
    const add = (id, theme, section, props, extra) =>
      slides.push({ id, theme, dur: 7500, energy: 2, ...(section && { range: rangeOf(summary, section) }), props, ...extra });

    add('cover', 'abyss', null, { period: period(summary), year: summary.year }, { dur: 0, energy: 0 });

    const spawned = stats?.agentsSpawned ?? 0;
    if (spawned > 0) {
      const options = [Math.round(spawned * 0.4), spawned, Math.round(spawned * 2.3)];
      const turn = spawned % 3;
      add('agents-quiz', 'sun', 'stats', { spawned }, {
        dur: 0,
        energy: 3,
        quiz: { answer: spawned, options: [...options.slice(turn), ...options.slice(0, turn)] },
      });
    }
    const minutes = Math.round((stats?.agentHours ?? 0) * 60);
    if (minutes > 0) add('agent-time', 'reef', 'stats', { minutes, hours: stats.agentHours });

    if (o?.peakOverlap > 0) {
      // Not a near-black slide: the orcas are black and would vanish into it.
      // The footer names the days the chart draws, which work past midnight can carry beyond the other slides'.
      const [first, last] = [o.dailyPeaks[0], o.dailyPeaks.at(-1)];
      add('pod', 'lagoon', 'orchestration', { peak: o.peakOverlap, dailyPeaks: o.dailyPeaks }, {
        dur: 9500,
        energy: 4,
        cue: 'impact',
        ...(first && { range: rangeText({ from: first.day, to: last.day }) }),
      });
    }

    const agents = (usage?.byAgent ?? []).filter((a) => a.tokens > 0 || a.sessions > 0).sort((a, b) => b.tokens - a.tokens);
    const models = (usage?.topModels ?? []).filter((m) => m.outputTokens > 0);
    if (agents.length || models.length) {
      add('headliners', 'buoy', 'usage', { agents, models, projects: usage.topProjects ?? [] }, { dur: 9500 });
    }
    if (usage?.mixedModelSessions > 0) add('crossover', 'coral', 'usage', { sessions: usage.mixedModelSessions });

    const total = agents.reduce((sum, a) => sum + a.tokens, 0);
    if (total > 0) {
      const share = workerShare?.matchedTokens > 0 ? workerShare : null;
      add('tokens', 'foam', 'usage', {
        total,
        agents,
        share: share && percent(share.workerTokens, share.matchedTokens),
        shareRange: share && rangeOf(summary, 'workerShare'),
      }, { dur: 9500 });
    }

    if (o?.encores > 0) add('encore', 'lagoon', 'orchestration', { encores: o.encores }, { energy: 3 });
    if (o?.dispatches > 0 && (o.longestTaskMinutes > 0 || o.biggestRun > 0)) {
      add('deep-dives', 'abyss', 'orchestration', {
        longest: o.longestTaskMinutes,
        biggestRun: o.biggestRun,
        busiest: o.busiestDay,
        runs: o.runs,
      });
    }
    const ended = o ? o.outcomes.succeeded + o.outcomes.failed + o.outcomes.stopped : 0;
    if (ended > 0) add('outcomes', 'kelp', 'orchestration', { ...o.outcomes, ended, escalations: o.escalations });

    const night = o ? NIGHT.reduce((sum, h) => sum + o.hours[h], 0) : 0;
    if (night > 0) {
      add('night', 'ink', 'orchestration', {
        hours: o.hours,
        share: percent(night, o.hours.reduce((a, b) => a + b, 0)),
        peak: o.hours.indexOf(Math.max(...o.hours)),
      });
    }
    if (sessions?.auto > 0) add('trust', 'sun', 'sessions', { share: percent(sessions.auto, sessions.total), ...sessions });
    if (profile?.bots > 0) add('crew', 'coral', 'profile', { bots: profile.bots });
    if (journal?.queued > 0) add('queue', 'reef', 'journal', { queued: journal.queued });
    if (journal?.toolCalls > 0 && journal.messagesReceived > 0) add('actions', 'buoy', 'journal', { ...journal }, { dur: 9000 });
    if (profile?.sshTargets + profile?.pairedDevices > 0) {
      add('places', 'lagoon', 'profile', { ssh: profile.sshTargets, devices: profile.pairedDevices });
    }

    const counted = stats?.prsCreated ?? 0;
    if (counted > 0 || prs?.opened > 0) {
      add('shipped', 'foam', counted > 0 ? 'stats' : 'prs', {
        counted,
        opened: prs?.opened ?? 0,
        passed: prs?.passedChecks ?? 0,
        prsRange: prs && rangeOf(summary, 'prs'),
      });
    }
    if (profile?.features.length > 0) add('features', 'kelp', 'profile', { features: profile.features.slice(0, 6) }, { dur: 9000 });
    if (personality) add('personality', 'reef', null, personality, { dur: 10000, energy: 4, cue: 'impact' });
    add('card', 'abyss', null, {}, { dur: 0, energy: 1 });
    return slides;
  }

  /* art: our own orca, drawn as paths so the page and the card share it */
  const ORCA = {
    body: 'M10 55C30 30 80 22 125 32C150 38 168 46 178 50L196 34C194 46 192 52 188 54C194 58 196 66 196 74L176 58C150 72 110 80 70 78C40 76 18 68 10 55Z',
    dorsal: 'M84 29C90 10 102 2 114 2C106 12 108 22 117 31Z',
    fin: 'M62 72C60 87 70 97 83 96C80 86 82 80 91 75Z',
    belly: 'M13 59C30 66 60 68 90 66C115 64 135 66 160 60C136 72 110 79 70 78C43 76 23 69 13 59Z',
    patch: 'M28 49C30 43 39 40 48 42C47 48 38 53 30 53C28 52 27 51 28 49Z',
    saddle: 'M117 33C129 34 141 39 147 45C135 45 122 40 113 34Z',
  };
  const COLOURS = { body: '#05090D', dorsal: '#05090D', fin: '#05090D', belly: '#F4FBFA', patch: '#F4FBFA', saddle: '#93A5AE' };
  const orca = (cls = '', style = '') =>
    `<svg class="orca ${cls}" style="${style}" viewBox="0 0 200 100" aria-hidden="true">${Object.entries(ORCA)
      .map(([part, d]) => `<path d="${d}" fill="${COLOURS[part]}"/>`)
      .join('')}</svg>`;

  /* markup */
  const big = (n, text = fmt(n)) =>
    `<div class="big a" style="--d:.25s;font-size:${Math.min(30, 135 / Math.max(3, text.length))}cqw"><span ${
      text === fmt(n) ? `data-count="${n}"` : ''
    }>${text}</span></div>`;
  const title = (text) => `<h2 class="h2 a" style="--d:.1s">${text}</h2>`;
  const line = (text, delay = 0.5) => `<p class="body a mt2" style="--d:${delay}s">${text}</p>`;
  const foot = (slide) => `<div class="spacer"></div><p class="range a" style="--d:.9s">${slide.range}</p>`;
  const bars = (rows) => {
    const top = Math.max(1, ...rows.map((r) => r.value));
    return `<div class="bars-list">${rows
      .map(
        (r, i) => `<div class="barrow a" style="--d:${0.35 + i * 0.12}s"><span class="lab">${esc(r.label)}</span>
<span class="track"><i class="fill" data-w="${Math.max(2, (r.value / top) * 100).toFixed(1)}"></i></span><span class="val">${r.text}</span></div>`,
      )
      .join('')}</div>`;
  };
  const tiles = (list) =>
    `<div class="tiles">${list
      .map((t, i) => `<div class="tile pop" style="--d:${0.3 + i * 0.15}s"><b>${t[0]}</b><span>${t[1]}</span></div>`)
      .join('')}</div>`;

  // More than this and the bars get too thin to read on a phone, so days are merged.
  const MAX_BARS = 30;
  function podChart(dailyPeaks) {
    const size = Math.max(1, Math.ceil(dailyPeaks.length / MAX_BARS));
    const peaks = Array.from({ length: Math.ceil(dailyPeaks.length / size) }, (_, i) =>
      Math.max(...dailyPeaks.slice(i * size, (i + 1) * size).map((d) => d.peak)),
    );
    const top = Math.max(1, ...peaks);
    const caption = size === 1 ? 'Biggest pod each day' : `Biggest pod in each ${size} days`;
    const bars = peaks
      .map((n) => `<i class="${n === top ? 'top' : n ? '' : 'quiet'}" style="height:${n ? ((n / top) * 100).toFixed(1) : 6}%"></i>`)
      .join('');
    return `<div class="podbars a" style="--d:.7s" role="img" aria-label="${caption}, the biggest ${top}">${bars}</div>
<p class="small a" style="--d:.8s">${caption}</p>`;
  }

  const VIEWS = {
    cover: ({ props }) => `${orca('breach')}
<div class="wave"></div>
<h1 class="h1${props.year ? ' long' : ''} a" style="--d:.15s">${props.year ? `Your ${esc(props.year)}<br>Orca Wrapped` : 'Your Orca<br>Wrapped'}</h1>
<p class="body a mt2" style="--d:.35s">${props.period}</p>
<div class="spacer"></div>
<div class="a" style="--d:.6s"><button class="start" data-start>Start</button></div>
<p class="small a mt2" style="--d:.8s">Unofficial. Made from the Orca data on this computer. Nothing leaves it.</p>`,

    'agents-quiz': (s) => `${title('How many agents did you spawn?')}
<div class="opts mt3">${s.quiz.options
      .map((n, i) => `<button class="opt a" style="--d:${0.3 + i * 0.12}s" data-guess="${n}">${fmt(n)}</button>`)
      .join('')}</div>
<p class="h3 mt3 verdict" aria-live="polite"></p>${foot(s)}`,

    'agent-time': (s) => {
      const { minutes, hours } = s.props;
      const days = hours / 24;
      return `${title('Your agents worked')}
${minutes < 120 ? big(minutes) : big(Math.round(hours))}
<p class="h3 a" style="--d:.45s">${minutes < 120 ? plural(minutes, 'minute') : 'hours'}</p>
${days >= 1 ? line(`That is ${days.toFixed(1).replace(/\.0$/, '')} days of agents working, back to back.`, 0.7) : ''}${foot(s)}`;
    },

    pod: (s) => {
      const { peak, dailyPeaks } = s.props;
      // One orca to a line runs off a phone screen past 7, so a bigger pod swims in rows.
      const crowd = peak > 7;
      const swimmers = Array.from({ length: Math.min(peak, 12) }, (_, i) =>
        orca('swim', crowd ? `--i:${i}` : `--i:${i};width:${i ? 25 : 34}cqw;margin-left:${(i * 23) % 62}cqw`),
      ).join('');
      return `${title('Your biggest pod')}
${big(peak)}
<p class="h3 a" style="--d:.45s">${plural(peak, 'overlapping assignment')}</p>
<div class="school${crowd ? ' crowd' : ''} a" style="--d:.55s">${swimmers}</div>
${podChart(dailyPeaks)}${foot(s)}`;
    },

    headliners: (s) => {
      const { agents, models, projects } = s.props;
      const named = models.length
        ? models.map((m) => [m.model, `${short(m.outputTokens)} tokens written, ${m.agent}`])
        : agents.map((a) => [a.agent, `${short(a.tokens)} tokens`]);
      return `${title('Your headliners')}
<ol class="rank mt3">${named
        .slice(0, 4)
        .map(([name, detail], i) => `<li class="row a" style="--d:${0.3 + i * 0.12}s"><span class="n">${i + 1}</span><span class="t"><b>${esc(name)}</b><small>${esc(detail)}</small></span></li>`)
        .join('')}</ol>
${projects.length ? line(`Where the work went: ${projects.map((p) => `<b class="place">${esc(p.label)}</b>`).join(', ')}`, 0.9) : ''}${foot(s)}`;
    },

    crossover: (s) => `${title('You mix your models')}
${big(s.props.sessions)}
<p class="h3 a" style="--d:.45s">${plural(s.props.sessions, 'session')} used more than one model</p>${foot(s)}`,

    tokens: (s) => `${title('Tokens through the pod')}
${big(s.props.total, short(s.props.total))}
${bars(s.props.agents.map((a) => ({ label: a.agent, value: a.tokens, text: short(a.tokens) })))}
${s.props.share ? line(`Of the tokens in sessions we could match, ${s.props.share} went to orchestration workers (${s.props.shareRange}).`, 0.9) : ''}${foot(s)}`,

    encore: (s) => `${title('Encore')}
${big(s.props.encores)}
<p class="h3 a" style="--d:.45s">${plural(s.props.encores, 'time')} you brought the same agent back for more</p>
<div class="school">${orca('swim flip', 'width:52cqw')}</div>${foot(s)}`,

    'deep-dives': (s) => {
      const p = s.props;
      return `${title('Deep dives')}<div class="mt3">${tiles(
        [
          p.longest > 0 && [minutesText(p.longest), 'your longest task'],
          p.biggestRun > 0 && [short(p.biggestRun), `${plural(p.biggestRun, 'assignment')} in your biggest run`],
          p.busiest.dispatches > 0 && [short(p.busiest.dispatches), `${plural(p.busiest.dispatches, 'assignment')} on ${dayText(p.busiest.day)}, your busiest day`],
          p.runs > 0 && [short(p.runs), plural(p.runs, 'run')],
        ].filter(Boolean),
      )}</div>${foot(s)}`;
    },

    outcomes: (s) => {
      const p = s.props;
      return `${title('How assignments ended')}<div class="mt3">${bars(
        [['succeeded', p.succeeded], ['stopped', p.stopped], ['failed', p.failed]].map(([label, value]) => ({ label, value, text: short(value) })),
      )}</div>
${line(`${percent(p.succeeded, p.ended)} succeeded. ${fmt(p.escalations)} ${plural(p.escalations, 'time')} an agent escalated to ask for help.`, 0.9)}${foot(s)}`;
    },

    night: (s) => {
      const { hours, share, peak } = s.props;
      const top = Math.max(...hours);
      return `${title('Night shift')}
${big(0, share)}
<p class="h3 a" style="--d:.45s">of assignments started between 10 pm and 5 am</p>
<div class="hours a" style="--d:.6s" role="img" aria-label="Assignments by hour">${hours
        .map((n, h) => `<i class="${NIGHT.includes(h) ? 'night' : ''}" style="height:${top ? Math.max(2, (n / top) * 100).toFixed(1) : 2}%"></i>`)
        .join('')}</div>
${line(`Your busiest hour is ${hourText(peak)}.`, 0.8)}${foot(s)}`;
    },

    trust: (s) => `${title('You trust your agents')}
${big(0, s.props.share)}
<p class="h3 a" style="--d:.45s">of sessions ran on auto</p>
${line(`${fmt(s.props.auto)} of ${fmt(s.props.total)} ${plural(s.props.total, 'session')}. ${fmt(s.props.ask)} asked you first.`, 0.7)}${foot(s)}`,

    crew: (s) => `${title('Your crew')}
${big(s.props.bots)}
<p class="h3 a" style="--d:.45s">${plural(s.props.bots, 'bot')} on the team</p>
<div class="school">${Array.from({ length: Math.min(s.props.bots, 6) }, (_, i) => orca('swim', `--i:${i};width:22cqw;margin-left:${(i * 29) % 60}cqw`)).join('')}</div>${foot(s)}`,

    queue: (s) => `${title('You plan ahead')}
${big(s.props.queued)}
<p class="h3 a" style="--d:.45s">${plural(s.props.queued, 'message')} waited in line while an agent was busy</p>${foot(s)}`,

    actions: (s) => {
      const p = s.props;
      const each = p.toolCalls / p.messagesReceived;
      const text = each >= 10 ? fmt(each) : each.toFixed(1).replace(/\.0$/, '');
      return `${title('Small words, big moves')}
${big(0, text)}
<p class="h3 a" style="--d:.45s">${text === '1' ? 'tool call' : 'tool calls'} for each of the messages your agents received</p>
<div class="mt3">${tiles([
        [short(p.toolCalls), plural(p.toolCalls, 'tool call')],
        [short(p.messagesReceived), `${plural(p.messagesReceived, 'message')} your agents received`],
        [short(p.approvals), plural(p.approvals, 'approval')],
        [short(p.questions), plural(p.questions, 'question')],
      ])}</div>${foot(s)}`;
    },

    places: (s) => `${title('Beyond this desk')}<div class="mt3">${tiles(
      [
        s.props.ssh > 0 && [short(s.props.ssh), plural(s.props.ssh, 'SSH target')],
        s.props.devices > 0 && [short(s.props.devices), plural(s.props.devices, 'paired device')],
      ].filter(Boolean),
    )}</div>${foot(s)}`,

    shipped: (s) => {
      const { counted, opened, passed, prsRange } = s.props;
      const main = counted || opened;
      const extra = [
        counted && opened ? `<b>${fmt(opened)}</b> ${plural(opened, 'was', 'were')} opened from your chats` : '',
        passed ? `<b>${fmt(passed)}</b> ${plural(passed, 'commit')} passed checks` : '',
      ].filter(Boolean);
      return `${title('Shipped')}
${big(main)}
<p class="h3 a" style="--d:.45s">${plural(main, 'pull request')} ${counted ? 'counted by Orca' : 'opened from your chats'}</p>
${extra.length ? line(`${extra.join('. ')}. Chat records: ${prsRange}.`, 0.7) : ''}${foot(s)}`;
    },

    features: (s) => `${title('Your toolkit')}
<ul class="rank mt3">${s.props.features
      .map((f, i) => `<li class="row a" style="--d:${0.3 + i * 0.1}s"><span class="t"><b>${esc(f.id.replace(/-/g, ' '))}</b><small>used ${fmt(f.count)} ${plural(f.count, 'time')} since ${dayText(f.firstDay)}</small></span></li>`)
      .join('')}</ul>${foot(s)}`,

    personality: ({ props }) => `<div class="spacer"></div>
<p class="h3 a" style="--d:.2s">Your Orca type is</p>
<h2 class="h1 pop" style="--d:.9s">${esc(props.name)}</h2>
${line(esc(props.blurb), 1.5)}
<div class="school">${orca('swim', 'width:70cqw')}</div>
<div class="spacer"></div>`,

    card: () => `<h2 class="h3 a" style="--d:.1s">Your card. Pick up to three numbers.</h2>
<div class="chips"></div>
<canvas class="cardimg" aria-label="Preview of the image that will be saved"></canvas>
<div class="actions"><button data-save>Save image</button><button class="ghost" data-save-story>Save story</button><button class="ghost" data-replay>Play again</button></div>
<p class="small">The story file holds your project names. The image does not.</p>`,
  };

  const view = (slide) => VIEWS[slide.id](slide);

  globalThis.OrcaSlides = { build, view, period, fmt, short, ORCA, COLOURS };
})();
