// Last One Talking – game logic (runs on the server)
//
// Flow: reveal a category → teams take turns naming things (out loud, no
// timer) → the host picks the winning team → next category.
//
// State:
//   items   – [{ title, note }] from content.json, fixed order
//   index   – current category (-1 = none revealed yet)
//   stage   – 'idle' (before the first) | 'show' (round running) | 'won' (round decided)
//   winner  – 'A' | 'B' | null (null = skipped without a point)
//   results – [{ round, title, winner }]

export default {
  init(content, api) {
    const raw = Array.isArray(content?.categories) ? content.categories : [];
    const items = raw
      .map((entry) =>
        typeof entry === 'string'
          ? { title: entry.trim(), note: null }
          : { title: String(entry?.title ?? '').trim(), note: entry?.hostNote ? String(entry.hostNote) : null },
      )
      .filter((item) => item.title);
    if (items.length === 0) api.fail('No categories found – please fill in formats/last-one-talking/content.json.');
    return { items, index: -1, stage: 'idle', winner: null, results: [] };
  },

  actions: {
    // Space: reveal the next category – or end the game when none are left.
    next(fs, payload, api) {
      if (fs.stage === 'show') {
        api.fail('Decide the round first: 1 or 2 – or "Next without a point".');
      }
      if (fs.index + 1 >= fs.items.length) {
        api.endFormat();
        return;
      }
      fs.index += 1;
      fs.stage = 'show';
      fs.winner = null;
      api.sound('reveal');
      api.label(`Category ${fs.index + 1} revealed`);
    },

    // Key 1 / 2: team wins the round point.
    roundWin(fs, { team }, api) {
      if (fs.stage !== 'show') api.fail('No round is running – reveal a category first.');
      if (team !== 'A' && team !== 'B') api.fail('Unknown team.');
      fs.stage = 'won';
      fs.winner = team;
      fs.results.push({ round: fs.index + 1, title: fs.items[fs.index].title, winner: team });
      api.addPoints(team, 1);
      api.sound('roundEnd');
      api.label(`Point for ${api.teams[team]}`);
    },

    // Close the category without a point (e.g. if it doesn't work).
    skip(fs, payload, api) {
      if (fs.stage !== 'show') api.fail('No round is running.');
      fs.stage = 'won';
      fs.winner = null;
      fs.results.push({ round: fs.index + 1, title: fs.items[fs.index].title, winner: null });
      api.label(`Category ${fs.index + 1} without a point`);
    },
  },

  // The screen only gets the current category – the next one stays secret.
  view(fs, role) {
    const current = fs.items[fs.index] ?? null;
    const base = {
      round: fs.index + 1,
      total: fs.items.length,
      stage: fs.stage,
      winner: fs.winner,
      title: current?.title ?? null,
    };
    if (role !== 'host') return base;
    const next = fs.items[fs.index + 1] ?? null;
    return { ...base, note: current?.note ?? null, next: next?.title ?? null, nextNote: next?.note ?? null, results: fs.results };
  },
};
