/* The shareable image. Only the numbers listed here can ever appear on it. */
(() => {
  'use strict';

  const DISPLAY = '"Bricolage Grotesque", system-ui, sans-serif';

  /** The numbers a person can choose, in the order they are offered. */
  function options(summary) {
    const { fmt, short } = globalThis.OrcaSlides;
    const { stats, usage, orchestration } = summary;
    const tokens = usage?.byAgent.reduce((sum, a) => sum + a.tokens, 0);
    return [
      ['agents', stats?.agentsSpawned, 'agents spawned', fmt],
      ['hours', stats?.agentHours, 'hours of agent work', fmt],
      ['peak', orchestration?.peakOverlap, 'overlapping assignments at most', fmt],
      ['tokens', tokens, 'tokens', short],
      ['prs', stats?.prsCreated, 'pull requests', fmt],
      ['encores', orchestration?.encores, 'encores', fmt],
      ['activeDays', usage?.activeDays, 'active days', fmt],
    ]
      .filter(([, n]) => n >= 1)
      .map(([id, n, label, format]) => ({ id, value: format(n), label }));
  }

  function drawOrca(x, left, top, scale) {
    if (typeof Path2D !== 'function') return;
    const { ORCA, COLOURS } = globalThis.OrcaSlides;
    x.save();
    x.translate(left, top);
    x.scale(scale, scale);
    for (const [part, d] of Object.entries(ORCA)) {
      x.fillStyle = COLOURS[part];
      x.fill(new Path2D(d));
    }
    x.restore();
  }

  /** Writes text no wider than the card, shrinking the type if needed. */
  function write(x, text, top, size, weight = 800, colour = '#EDF7F6') {
    let px = size;
    do {
      x.font = `${weight} ${px}px ${DISPLAY}`;
      px -= 4;
    } while (x.measureText(text).width > 920 && px > 24);
    x.fillStyle = colour;
    x.fillText(text, 80, top);
  }

  function draw(canvas, picked, summary) {
    canvas.width = 1080;
    canvas.height = 1920;
    const x = canvas.getContext('2d');
    x.fillStyle = '#071E2E';
    x.fillRect(0, 0, 1080, 1920);
    x.strokeStyle = 'rgba(22,184,176,.22)';
    x.lineWidth = 3;
    for (let r = 160; r <= 1300; r += 190) {
      x.beginPath();
      x.arc(900, 330, r, 0, Math.PI * 2);
      x.stroke();
    }
    // A lagoon band for the orca to sit on, so its black reads.
    x.fillStyle = '#16B8B0';
    x.fillRect(0, 250, 1080, 420);
    drawOrca(x, 110, 290, 4.3);

    x.textBaseline = 'alphabetic';
    write(x, summary.year ? `Orca Wrapped ${summary.year}` : 'Orca Wrapped', 160, 76);
    let top = 800;
    if (summary.personality) {
      write(x, 'My Orca type is', top, 44, 500, '#93C9C6');
      write(x, summary.personality.name, top + 110, 120, 800, '#FFD166');
      top += 260;
    }
    for (const { value, label } of options(summary).filter((o) => picked.includes(o.id)).slice(0, 3)) {
      write(x, value, top + 90, 150);
      write(x, label, top + 150, 44, 500, '#93C9C6');
      top += 250;
    }
    write(x, globalThis.OrcaSlides.period(summary), 1790, 36, 500, '#93C9C6');
    write(x, 'Unofficial. Not made by the Orca team.', 1845, 36, 500, '#93C9C6');
  }

  globalThis.OrcaCard = { options, draw };
})();
