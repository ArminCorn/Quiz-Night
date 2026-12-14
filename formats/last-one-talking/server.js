// Last One Talking – game logic (runs on the server)
//
// Rules: teams take turns naming things that fit the category. +1 point per
// valid answer. Whoever repeats an answer or takes too long is out for this
// category (no penalty); the other team keeps collecting alone. The hosts
// count along – the website does NOT count live, has no timer and does not
// show whose turn it is. After each category the host enters both teams'
// points. The starting team alternates: category 1 Team A, 2 Team B, …
//
// State:
//   items   – [{ title, hostNote }] from content.json, fixed order
//   index   – current category (-1 = none revealed yet)
//   stage   – 'idle' (before the first) | 'show' (category running, points
//             not entered yet) | 'scored' (points entered)
//   results – [{ nr, title, starter, A, B }]
const MAX_POINTS = 999;

const starterFor = (index) => (index % 2 === 0 ? 'A' : 'B');

export default {
  init(content, api) {
    const raw = Array.isArray(content?.categories) ? content.categories : [];
    const items = raw
      .map((entry) =>
        typeof entry === 'string'
          ? { title: entry.trim(), hostNote: null }
          : { title: String(entry?.title ?? '').trim(), hostNote: entry?.hostNote ? String(entry.hostNote) : null },
      )
      .filter((item) => item.title);
    if (items.length === 0) api.fail('No categories found – please fill in formats/last-one-talking/content.json.');
    return { items, index: -1, stage: 'idle', results: [] };
  },

  actions: {
    // Space: reveal the next category – or end the game after the last one.
    next(fs, payload, api) {
      if (fs.stage === 'show') api.fail('Enter the points first (Enter).');
      if (fs.index + 1 >= fs.items.length) {
        api.endFormat();
        return;
      }
      fs.index += 1;
      fs.stage = 'show';
      api.sound('reveal');
      api.label(`Category ${fs.index + 1} revealed`);
    },

    // Enter: points of both teams for the current category (empty = 0).
    score(fs, payload, api) {
      if (fs.stage !== 'show') api.fail('No category is waiting for points right now.');
      const read = (value, team) =>
        value == null || (typeof value === 'string' && value.trim() === '')
          ? 0
          : api.cleanInt(value, { min: 0, max: MAX_POINTS, label: `Points for ${api.teams[team]}` });
      const A = read(payload.A, 'A');
      const B = read(payload.B, 'B');
      if (A > 0) api.addPoints('A', A);
      if (B > 0) api.addPoints('B', B);
      fs.results.push({ nr: fs.index + 1, title: fs.items[fs.index].title, starter: starterFor(fs.index), A, B });
      fs.stage = 'scored';
      api.sound('roundEnd');
      api.label(`Category ${fs.index + 1}: ${api.teams.A} +${A} · ${api.teams.B} +${B}`);
    },
  },

  // The screen only gets the current category – no host notes, no next one.
  view(fs, role) {
    const current = fs.items[fs.index] ?? null;
    const last = fs.stage === 'scored' ? fs.results.at(-1) : null;
    const base = {
      nr: fs.index + 1,
      total: fs.items.length,
      stage: fs.stage,
      title: current?.title ?? null,
      starter: current ? starterFor(fs.index) : null,
      lastScore: last ? { A: last.A, B: last.B } : null,
    };
    if (role !== 'host') return base;
    const next = fs.items[fs.index + 1] ?? null;
    return {
      ...base,
      hostNote: current?.hostNote ?? null,
      next: next?.title ?? null,
      nextStarter: next ? starterFor(fs.index + 1) : null,
      nextNote: next?.hostNote ?? null,
      results: fs.results,
    };
  },
};
