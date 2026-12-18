// Jam Session – game logic (runs on the server)
//
// Music quiz. The host plays each song from his phone (Spotify, Bluetooth
// speaker) – the website plays NO music, it only follows along by key press.
//
// Per song (at most 3 points per team):
//   - Title AND artist right in the 2-point stage: 2 points.
//   - 1-point stage (unlocked by the host): title OR artist is enough: 1 point.
//   - Wrong or only half right: 0 points, the team is locked for this song.
//   - Release year: +1 bonus per team if the guess is at most 1 year off
//     (the host toggles it per team).
//
// State:
//   songs     – playable songs [{ nr, title, artist, year, cover, coverOk }]
//   warnings  – skipped entries / missing covers (host only)
//   index     – current song
//   step      – 'ready'   song not started yet
//               'play'    song running, buzzers open for unlocked teams
//               'solved'  a team got it, waiting for the reveal
//               'reveal'  cover, title, artist on the TV (year hidden)
//               'year'    year on the TV, host sets the bonus points
//               'result'  "Team A +3 · Team B +1" on the TV
//   level     – 2 (2-point stage) or 1 (1-point stage), during 'play'
//   answering – team that buzzed and is answering right now (during 'play')
//   locked    – { A, B }: team is locked for this song
//   hit       – { team, points } | null
//   bonus     – { A, B }: year bonus given
//   results   – [{ nr, title, artist, hit, bonus, A, B }]
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const COVERS = fileURLToPath(new URL('./covers/', import.meta.url));
const TEAMS = ['A', 'B'];
const COVER_NAME = /^[a-z0-9][a-z0-9._-]*\.(jpe?g|png|webp)$/i;

const coverExists = (name) => typeof name === 'string' && COVER_NAME.test(name) && existsSync(COVERS + name);

/** Checks a JSON entry. Returns { song } or { problems }. */
function checkEntry(e, nr) {
  const problems = [];
  const title = typeof e?.title === 'string' ? e.title.trim() : '';
  const artist = typeof e?.artist === 'string' ? e.artist.trim() : '';
  const year = e?.year;
  if (!title) problems.push('title missing');
  if (!artist) problems.push('artist missing');
  if (!Number.isInteger(year) || year < 1900 || year > 2100) problems.push('year missing or not a whole number');
  if (problems.length) return { problems };
  const cover = typeof e?.cover === 'string' ? e.cover.trim() : '';
  return { song: { nr, title, artist, year, cover, coverOk: coverExists(cover) } };
}

const songPoints = (s, team) => (s.hit?.team === team ? s.hit.points : 0) + (s.bonus[team] ? 1 : 0);
const unlocked = (s) => TEAMS.filter((t) => !s.locked[t]);

function startSong(s) {
  s.step = 'ready';
  s.level = 2;
  s.answering = null;
  s.locked = { A: false, B: false };
  s.hit = null;
  s.bonus = { A: false, B: false };
}

function reveal(s, api) {
  s.step = 'reveal';
  s.answering = null;
  api.buzzer.reset();
  api.sound('reveal');
}

export default {
  init(content, api) {
    const songs = [];
    const warnings = [];
    (Array.isArray(content?.songs) ? content.songs : []).forEach((entry, i) => {
      const { song, problems } = checkEntry(entry, i + 1);
      if (song) {
        songs.push(song);
        if (!song.coverOk) warnings.push({ nr: i + 1, name: song.title, problems: [`cover file missing (${song.cover || 'no file name'}) – the TV shows a placeholder`] });
      } else warnings.push({ nr: i + 1, name: entry?.title ?? null, problems: [...problems, 'song skipped'] });
    });
    if (songs.length === 0) api.fail('No playable songs – please fill in formats/jam-session/content.json.');
    const s = { songs, warnings, index: 0, results: [] };
    startSong(s);
    return s;
  },

  actions: {
    // Space: start song · reveal · show year · result · next song / end of game
    next(s, payload, api) {
      const song = s.songs[s.index];
      switch (s.step) {
        case 'ready':
          s.step = 'play';
          s.level = 2;
          api.buzzer.open(['A', 'B']);
          api.label(`Song ${s.index + 1} started`);
          return;
        case 'play':
          if (s.answering) api.fail('Judge the answer first: R (right) or F (wrong).');
          if (s.level === 2 && unlocked(s).length > 0) {
            api.fail('Still in the 2-point stage. U unlocks the 1-point stage – or click "Reveal without a hit".');
          }
          reveal(s, api);
          api.label(`Song ${s.index + 1} revealed without a hit`);
          return;
        case 'solved':
          reveal(s, api);
          api.label(`Song ${s.index + 1} revealed`);
          return;
        case 'reveal':
          s.step = 'year';
          api.sound('reveal');
          api.label(`Year shown (${song.year})`);
          return;
        case 'year': {
          s.step = 'result';
          const A = songPoints(s, 'A');
          const B = songPoints(s, 'B');
          s.results.push({ nr: song.nr, title: song.title, artist: song.artist, hit: s.hit, bonus: { ...s.bonus }, A, B });
          // no sound here: during Jam Session the website only sounds on buzz, right, wrong and reveal
          api.label(`Song ${s.index + 1}: ${api.teams.A} +${A} · ${api.teams.B} +${B}`);
          return;
        }
        case 'result':
          if (s.index + 1 >= s.songs.length) return api.endFormat();
          s.index += 1;
          startSong(s);
          api.label(`Song ${s.index + 1} ready`);
          return;
      }
    },

    // R: answer right – 2 points (2-point stage) or 1 point (1-point stage)
    correct(s, payload, api) {
      if (s.step !== 'play' || !s.answering) api.fail('Nobody is answering right now.');
      const team = s.answering;
      const points = s.level;
      api.addPoints(team, points);
      s.hit = { team, points };
      s.answering = null;
      s.step = 'solved';
      api.buzzer.reset();
      api.sound('correct');
      api.label(`Right: ${api.teams[team]} +${points}`);
    },

    // F: wrong or only half right – the team is locked for this song
    wrong(s, payload, api) {
      if (s.step !== 'play' || !s.answering) api.fail('Nobody is answering right now.');
      const team = s.answering;
      s.locked[team] = true;
      s.answering = null;
      const open = unlocked(s);
      if (open.length) api.buzzer.open(open);
      else api.buzzer.reset();
      api.sound('wrong');
      api.label(`Wrong: ${api.teams[team]} locked for this song`);
    },

    // U: unlock the 1-point stage (title OR artist is enough)
    unlock(s, payload, api) {
      if (s.step !== 'play') api.fail('The 1-point stage can only be unlocked while a song is playing.');
      if (s.answering) api.fail('Judge the answer first: R (right) or F (wrong).');
      if (s.level === 1) api.fail('The 1-point stage is already unlocked.');
      const open = unlocked(s);
      if (!open.length) api.fail('Both teams are locked – Space reveals the song.');
      s.level = 1;
      api.buzzer.open(open);
      api.label('1-point stage unlocked');
    },

    // Give up: reveal without a hit (any time while the song is playing)
    resolve(s, payload, api) {
      if (s.step !== 'play') api.fail('No song is playing right now.');
      if (s.answering) api.fail('Judge the answer first: R (right) or F (wrong).');
      reveal(s, api);
      api.label(`Song ${s.index + 1} revealed without a hit`);
    },

    // G / H: year bonus for Team A / Team B on or off
    bonus(s, payload, api) {
      const team = payload?.team;
      if (!TEAMS.includes(team)) api.fail('Unknown team.');
      if (s.step !== 'year') api.fail('The year bonus is given once the year is shown.');
      s.bonus[team] = !s.bonus[team];
      api.addPoints(team, s.bonus[team] ? 1 : -1);
      api.label(`Year bonus ${api.teams[team]} ${s.bonus[team] ? 'on (+1)' : 'off (−1)'}`);
    },
  },

  // A buzz arrived (the core has already locked all buzzers)
  onBuzz(s, team) {
    if (s.step !== 'play' || s.answering || s.locked[team]) return;
    s.answering = team;
  },

  // Content check for the host: all songs with cover, title, artist, year
  checkView(content) {
    const entries = Array.isArray(content?.songs) ? content.songs : [];
    return {
      songs: entries.map((e, i) => {
        const { song, problems } = checkEntry(e, i + 1);
        const cover = typeof e?.cover === 'string' ? e.cover.trim() : '';
        const coverOk = coverExists(cover);
        return {
          nr: i + 1,
          ok: Boolean(song),
          problems: [...(problems ?? []), ...(coverOk ? [] : [`cover file missing (${cover || 'no file name'})`])],
          title: e?.title ?? '',
          artist: e?.artist ?? '',
          year: e?.year ?? null,
          cover,
          coverOk,
        };
      }),
    };
  },

  view(s, role) {
    const song = s.songs[s.index];
    const host = role === 'host';
    const revealed = ['reveal', 'year', 'result'].includes(s.step);
    const yearShown = s.step === 'year' || s.step === 'result';
    const base = {
      songNr: s.index + 1,
      songTotal: s.songs.length,
      step: s.step,
      level: s.level,
      answering: s.answering,
      hit: s.step === 'solved' || revealed ? s.hit : null,
      // Nothing about the song on the TV before the reveal
      title: host || revealed ? song.title : null,
      artist: host || revealed ? song.artist : null,
      cover: host || revealed ? (song.coverOk ? song.cover : null) : null,
      year: host || yearShown ? song.year : null,
      songScore: s.step === 'result' || host ? { A: songPoints(s, 'A'), B: songPoints(s, 'B') } : null,
    };
    if (!host) return base;
    const next = s.songs[s.index + 1];
    return {
      ...base,
      locked: s.locked,
      bonus: s.bonus,
      coverFile: song.cover,
      coverOk: song.coverOk,
      next: next ? { nr: next.nr, title: next.title, artist: next.artist } : null,
      warnings: s.warnings,
      results: s.results,
    };
  },
};
