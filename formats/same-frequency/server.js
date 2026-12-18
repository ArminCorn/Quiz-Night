// Same Frequency – game logic (runs on the server)
//
// Each round one team gets a category with a scale from 1 to 10. Every player
// draws a secret number from physical cards and names something that fits it;
// the guesser then matches names to numbers. The website NEVER knows the
// numbers or any names: it only shows the scale and records, per teammate of
// the guesser, how the match went – exact, close (one off) or far.
//
// State:
//   rounds   – [{ team, category, low, high }] from content.json, fixed order
//   points   – { exact, close, far } points per match (from content.json)
//   rows     – number of input rows per round (teammates of the guesser)
//   warnings – problems in content.json (host only)
//   index    – current round (-1 = none started yet)
//   step     – 'ready' (before round 1) | 'play' (round running, input open)
//              | 'result' (round closed, result on the TV)
//   marks    – current round: [ 'exact' | 'close' | 'far' | null ] × rows
//   results  – [{ nr, team, category, marks, total }]
const TEAMS = ['A', 'B'];
export const MARKS = ['exact', 'close', 'far'];
export const DEFAULT_POINTS = { exact: 3, close: -1, far: -2 };
const DEFAULT_ROWS = 4;

const str = (v) => (typeof v === 'string' ? v.trim() : '');

function readPoints(p) {
  // content.json uses the names from the rules: exact, offByOne, further
  const source = { exact: p?.exact, close: p?.offByOne, far: p?.further };
  const out = {};
  for (const [key, fallback] of Object.entries(DEFAULT_POINTS)) {
    const v = source[key];
    out[key] = Number.isInteger(v) && Math.abs(v) <= 100 ? v : fallback;
  }
  return out;
}
const readRows = (r) => (Number.isInteger(r) && r >= 1 && r <= 10 ? r : DEFAULT_ROWS);

function readRounds(content) {
  const warnings = [];
  const rounds = [];
  (Array.isArray(content?.rounds) ? content.rounds : []).forEach((r, i) => {
    const round = { team: TEAMS.includes(r?.team) ? r.team : null, category: str(r?.category), low: str(r?.low), high: str(r?.high) };
    const problems = [];
    if (!round.category) problems.push('category missing');
    if (!round.low || !round.high) problems.push('scale ends missing');
    if (problems.length) {
      warnings.push(`Round ${i + 1}: ${problems.join(', ')} – skipped`);
      return;
    }
    if (!round.team) {
      round.team = TEAMS[rounds.length % 2];
      warnings.push(`Round ${i + 1}: team must be "A" or "B" – using ${round.team}`);
    }
    rounds.push(round);
  });
  return { rounds, warnings };
}

const sum = (s, marks) => marks.reduce((n, m) => n + (m ? s.points[m] : 0), 0);

export default {
  init(content, api) {
    const { rounds, warnings } = readRounds(content);
    if (rounds.length === 0) api.fail('No playable rounds – please fill in formats/same-frequency/content.json.');
    const rows = readRows(content?.rows);
    return { rounds, points: readPoints(content?.points), rows, warnings, index: -1, step: 'ready', marks: Array(rows).fill(null), results: [] };
  },

  actions: {
    // Space: start round · close round · next round / end of game
    next(s, payload, api) {
      if (s.step === 'play') {
        const open = s.marks.filter((m) => !m).length;
        if (open) api.fail(`Fill in all rows first (${open} still empty).`);
        const round = s.rounds[s.index];
        const total = sum(s, s.marks);
        if (total !== 0) api.addPoints(round.team, total);
        s.results.push({ nr: s.index + 1, team: round.team, category: round.category, marks: [...s.marks], total });
        s.step = 'result';
        // Sounds in step with the tiles on the TV (TILE_START / TILE_GAP / TOTAL_GAP in client.js)
        s.marks.forEach((m, i) => api.sound(m === 'exact' ? 'correct' : 'wrong', { delay: 500 + i * 650 }));
        api.sound('roundEnd', { delay: 500 + (s.marks.length - 1) * 650 + 450 });
        api.label(`Round ${s.index + 1} closed: ${api.teams[round.team]} ${total >= 0 ? '+' : '−'}${Math.abs(total)}`);
        return;
      }
      if (s.index + 1 >= s.rounds.length) return api.endFormat();
      s.index += 1;
      s.step = 'play';
      s.marks = Array(s.rows).fill(null);
      api.sound('reveal');
      api.label(`Round ${s.index + 1} started (${api.teams[s.rounds[s.index].team]})`);
    },

    // E / O / W or a click: result of one match (row = teammate of the guesser)
    mark(s, payload, api) {
      if (s.step !== 'play') api.fail('No round is open for input right now.');
      const row = payload?.row;
      if (!Number.isInteger(row) || row < 0 || row >= s.rows) api.fail('Unknown row.');
      const mark = payload?.mark ?? null;
      if (mark !== null && !MARKS.includes(mark)) api.fail('Unknown result.');
      s.marks[row] = mark;
      const name = { exact: 'Exact', close: 'Off by one', far: 'Further' }[mark] ?? 'cleared';
      api.label(`Row ${row + 1}: ${name}`);
    },
  },

  // Content check for the host: all rounds with team, category and scale
  checkView(content) {
    const { rounds, warnings } = readRounds(content);
    return { rounds, warnings, points: readPoints(content?.points), rows: readRows(content?.rows) };
  },

  view(s, role) {
    const round = s.rounds[s.index] ?? null;
    const closed = s.step === 'result';
    const base = {
      step: s.step,
      nr: s.index + 1,
      total: s.rounds.length,
      team: round?.team ?? s.rounds[0].team,
      category: round?.category ?? null,
      low: round?.low ?? null,
      high: round?.high ?? null,
      rows: s.rows,
      // The TV gets the matches only once the round is closed
      marks: closed ? s.results.at(-1).marks : null,
      roundTotal: closed ? s.results.at(-1).total : null,
      points: s.points,
    };
    if (role !== 'host') return base;
    const next = s.rounds[s.index + 1] ?? null;
    return { ...base, marks: s.marks, liveTotal: sum(s, s.marks), next, warnings: s.warnings, results: s.results };
  },
};
