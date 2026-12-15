// Tests for the game "Jam Session" with the real registry.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ActionError, createEngine, createInitialState } from '../server/engine.js';
import { loadRegistry } from '../server/registry.js';
import { createStore } from '../server/store.js';

const formatsDir = join(fileURLToPath(new URL('..', import.meta.url)), 'formats');
const ORDER = ['last-one-talking', 'countrivia', 'jam-session', 'board-meeting'];
const registry = await loadRegistry({ formatsDir, formatOrder: ORDER });
const engine = createEngine(registry, { globalPoints: { 'jam-session': 3 }, halfTimeAfterGame: 3 });

function start() {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'startFormat', { id: 'jam-session' });
  run('core', 'next'); // intro → game
  return {
    run,
    get: () => s,
    set: (next) => (s = next),
    fs: () => s.formatState,
    screen: () => engine.view(s, 'screen'),
    host: () => engine.view(s, 'host'),
  };
}
const next = (run) => run('core', 'next');
const buzz = (run, team) => run('core', 'buzz', { team, source: 'key' });
const act = (run, name, payload) => run('format', name, payload);
const sounds = (r) => r.effects.filter((e) => e.sound).map((e) => e.sound);

/** Screen view before the reveal must not contain anything about the song */
function assertNothingAboutSong(view) {
  const f = view.format;
  assert.equal(f.title, null);
  assert.equal(f.artist, null);
  assert.equal(f.cover, null);
  assert.equal(f.year, null);
  const text = JSON.stringify(view);
  for (const song of registry.loadContent('jam-session').songs) {
    assert.ok(!text.includes(song.cover), `cover ${song.cover} leaked`);
    assert.ok(!text.includes(`"${song.title}"`), `title ${song.title} leaked`);
  }
}

test('Registry: Jam Session is playable as game 3, green, with the 15 songs in order, no warnings', () => {
  const entry = registry.get('jam-session');
  assert.equal(entry.playable, true);
  assert.equal(entry.color, '#44A35A');
  assert.equal(registry.order.findIndex((f) => f.id === 'jam-session'), 2);
  assert.equal(registry.get('board-meeting').playable, false);
  const { fs, host } = start();
  assert.equal(fs().songs.length, 15);
  assert.deepEqual(host().format.warnings, []);
  const rows = fs().songs.map((s) => [s.title, s.artist, s.year, s.cover, s.coverOk]);
  assert.deepEqual(rows[0], ['Redbone', 'Childish Gambino', 2016, '01-redbone.jpg', true]);
  assert.deepEqual(rows[6], ['Escapism', 'RAYE feat. 070 Shake', 2022, '07-escapism.jpg', true]);
  assert.deepEqual(rows[11], ["Gangsta's Paradise", 'Coolio feat. L.V.', 1995, '12-gangstas-paradise.jpg', true]);
  assert.deepEqual(rows[14], ['Dream On', 'Aerosmith', 1973, '15-dream-on.jpg', true]);
  assert.deepEqual(
    fs().songs.map((s) => s.year),
    [2016, 1977, 1991, 2003, 2016, 2003, 2022, 1967, 1987, 2013, 1957, 1995, 2022, 1980, 1973],
  );
});

test('Intro: GAME 03 with exactly the two rule lines', () => {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  s = engine.dispatch(s, { scope: 'core', name: 'startFormat', payload: { id: 'jam-session' } }).state;
  const v = engine.view(s, 'screen');
  assert.equal(v.current.number, 3);
  assert.deepEqual(v.current.rules, [
    'Name title and artist from the first seconds of each song.',
    'Buzz in, then guess the release year for a bonus point.',
  ]);
});

test('2-point stage: first team right → 2 points, then reveal, year, result', () => {
  const { run, fs, screen, host, get } = start();
  assert.equal(fs().step, 'ready');
  assertNothingAboutSong(screen());
  next(run); // start
  assert.equal(fs().step, 'play');
  assert.deepEqual(get().buzzer.open, { A: true, B: true });
  assertNothingAboutSong(screen());
  assert.deepEqual(sounds(buzz(run, 'A')), ['buzz']);
  assert.equal(screen().format.answering, 'A');
  assertNothingAboutSong(screen());
  assert.throws(() => next(run), /Judge the answer first/);
  assert.deepEqual(sounds(act(run, 'correct')), ['correct']);
  assert.equal(get().formatPoints.A, 2);
  assert.equal(fs().step, 'solved');
  assertNothingAboutSong(screen());
  assert.deepEqual(sounds(next(run)), ['reveal']); // reveal
  const v = screen().format;
  assert.equal(v.title, 'Redbone');
  assert.equal(v.artist, 'Childish Gambino');
  assert.equal(v.cover, '01-redbone.jpg');
  assert.equal(v.year, null, 'year still hidden');
  next(run); // year
  assert.equal(screen().format.year, 2016);
  act(run, 'bonus', { team: 'A' });
  next(run); // result
  assert.deepEqual(screen().format.songScore, { A: 3, B: 0 });
  assert.deepEqual(get().formatPoints, { A: 3, B: 0 });
  assert.deepEqual(host().format.results[0], {
    nr: 1, title: 'Redbone', artist: 'Childish Gambino', hit: { team: 'A', points: 2 }, bonus: { A: true, B: false }, A: 3, B: 0,
  });
  next(run); // next song
  assert.equal(fs().step, 'ready');
  assert.equal(fs().index, 1);
  assertNothingAboutSong(screen());
});

test('First team wrong, second team right in the 2-point stage', () => {
  const { run, fs, get } = start();
  next(run);
  buzz(run, 'B');
  assert.deepEqual(sounds(act(run, 'wrong')), ['wrong']);
  assert.deepEqual(fs().locked, { A: false, B: true });
  assert.deepEqual(get().buzzer.open, { A: true, B: false });
  buzz(run, 'B'); // locked: ignored
  assert.equal(fs().answering, null);
  buzz(run, 'A');
  act(run, 'correct');
  assert.deepEqual(get().formatPoints, { A: 2, B: 0 });
});

test('Both wrong → buzzers closed, Space reveals without points', () => {
  const { run, fs, get, screen } = start();
  next(run);
  buzz(run, 'A');
  act(run, 'wrong');
  buzz(run, 'B');
  act(run, 'wrong');
  assert.deepEqual(get().buzzer.open, { A: false, B: false });
  assert.throws(() => act(run, 'unlock'), /Both teams are locked/);
  assertNothingAboutSong(screen());
  next(run);
  assert.equal(fs().step, 'reveal');
  assert.equal(fs().hit, null);
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 });
});

test('1-point stage: only the unlocked team may buzz, 1 point', () => {
  const { run, fs, get } = start();
  next(run);
  assert.throws(() => next(run), /2-point stage/, 'Space does not reveal in the 2-point stage');
  buzz(run, 'A');
  act(run, 'wrong');
  act(run, 'unlock');
  assert.equal(fs().level, 1);
  assert.deepEqual(get().buzzer.open, { A: false, B: true });
  buzz(run, 'A'); // locked team: ignored
  assert.equal(fs().answering, null);
  buzz(run, 'B');
  act(run, 'correct');
  assert.deepEqual(get().formatPoints, { A: 0, B: 1 });
  assert.deepEqual(fs().hit, { team: 'B', points: 1 });
});

test('1-point stage: wrong locks too; Space then reveals; unlock only once', () => {
  const { run, fs } = start();
  next(run);
  act(run, 'unlock');
  assert.throws(() => act(run, 'unlock'), /already unlocked/);
  buzz(run, 'A');
  act(run, 'wrong');
  assert.equal(fs().locked.A, true);
  next(run); // B still open, but in the 1-point stage Space gives up
  assert.equal(fs().step, 'reveal');
});

test('No buzzer at all → "Reveal without a hit" goes straight to the reveal', () => {
  const { run, fs, get, screen } = start();
  next(run);
  act(run, 'resolve');
  assert.equal(fs().step, 'reveal');
  assert.equal(screen().format.title, 'Redbone');
  next(run);
  next(run);
  assert.deepEqual(screen().format.songScore, { A: 0, B: 0 });
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 });
});

test('Year bonus: both, one, none, misclick toggled back; only in the year step', () => {
  const { run, get, screen } = start();
  const playSong = (bonus) => {
    next(run);
    act(run, 'resolve');
    assert.throws(() => act(run, 'bonus', { team: 'A' }), /once the year is shown/);
    next(run); // year
    for (const t of bonus) act(run, 'bonus', { team: t });
    next(run); // result
    assert.throws(() => act(run, 'bonus', { team: 'A' }), /once the year is shown/);
    const score = screen().format.songScore;
    next(run);
    return score;
  };
  assert.deepEqual(playSong(['A', 'B']), { A: 1, B: 1 });
  assert.deepEqual(playSong(['B']), { A: 0, B: 1 });
  assert.deepEqual(playSong([]), { A: 0, B: 0 });
  assert.deepEqual(playSong(['A', 'B', 'A']), { A: 0, B: 1 }, 'misclick on A taken back');
  assert.deepEqual(get().formatPoints, { A: 1, B: 3 });
});

test('Locked team still gets the year bonus; max 3 points per song', () => {
  const { run, screen } = start();
  next(run);
  buzz(run, 'A');
  act(run, 'wrong');
  buzz(run, 'B');
  act(run, 'correct');
  next(run);
  next(run);
  act(run, 'bonus', { team: 'A' });
  act(run, 'bonus', { team: 'B' });
  next(run);
  assert.deepEqual(screen().format.songScore, { A: 1, B: 3 });
});

test('Screen view: score hidden data and lower third; host gets cheat sheet and next song', () => {
  const { run, screen, host } = start();
  const h = host().format;
  assert.equal(h.title, 'Redbone');
  assert.equal(h.year, 2016);
  assert.deepEqual(h.next, { nr: 2, title: 'Vienna', artist: 'Billy Joel' });
  assert.equal(screen().format.locked, undefined, 'locked teams are not sent to the TV');
  next(run);
  buzz(run, 'A');
  act(run, 'wrong');
  assert.equal(screen().format.locked, undefined);
});

test('Undo takes back every action: buzz, judgement, stage, bonus, song change (also after a restart)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'jam-'));
  try {
    const config = { teams: { A: 'Red', B: 'Blue' } };
    let store = createStore({ dataDir: dir, engine, config });
    const send = (scope, name, payload) => store.dispatch({ scope, name, payload });
    send('core', 'startFormat', { id: 'jam-session' });
    send('core', 'next');
    const strip = (x) => JSON.stringify(x);
    const history = [];
    const step = (scope, name, payload) => {
      history.push(strip(store.state));
      send(scope, name, payload);
    };
    step('core', 'next'); // start song
    step('core', 'buzz', { team: 'A', source: 'key' });
    step('format', 'wrong');
    step('format', 'unlock');
    step('core', 'buzz', { team: 'B', source: 'key' });
    step('format', 'correct');
    step('core', 'next'); // reveal
    step('core', 'next'); // year
    step('format', 'bonus', { team: 'B' });
    step('format', 'bonus', { team: 'A' });
    step('core', 'next'); // result
    step('core', 'next'); // next song
    assert.equal(store.state.formatState.index, 1);
    // Restart mid-way (reload / crash): state and undo history are kept
    store = createStore({ dataDir: dir, engine, config });
    assert.equal(store.restored, true);
    assert.equal(store.state.formatState.index, 1);
    for (let i = history.length - 1; i >= 0; i--) {
      send('core', 'undo');
      assert.equal(strip(store.state), history[i], `undo step ${i}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('End of game by click mid-song: winner gets 3 global points, then half-time break', () => {
  const { run, get } = start();
  next(run);
  buzz(run, 'B');
  act(run, 'correct');
  run('core', 'endFormat');
  assert.equal(get().phase, 'summary');
  assert.equal(get().summary.winner, 'B');
  assert.deepEqual(get().summary.add, { A: 0, B: 3 });
  next(run); // standings
  next(run); // add global points
  assert.deepEqual(get().totalPoints, { A: 0, B: 3 });
  next(run); // → half-time break
  assert.equal(get().phase, 'lobby');
  assert.equal(get().halfTime, true);
});

test('End of game on a tie: both teams get 3 global points', () => {
  const { run, get } = start();
  next(run);
  act(run, 'resolve');
  next(run);
  act(run, 'bonus', { team: 'A' });
  act(run, 'bonus', { team: 'B' });
  next(run);
  run('core', 'endFormat');
  assert.equal(get().summary.winner, null);
  assert.deepEqual(get().summary.add, { A: 3, B: 3 });
});

test('After the last song Space ends the game', () => {
  const { run, get, fs } = start();
  for (let i = 0; i < 15; i++) {
    next(run);
    act(run, 'resolve');
    next(run);
    next(run);
    if (i < 14) next(run);
  }
  assert.equal(fs().index, 14);
  next(run);
  assert.equal(get().phase, 'summary');
});

test('Wrong actions are refused with a clear message', () => {
  const { run } = start();
  assert.throws(() => act(run, 'correct'), (e) => e instanceof ActionError && /Nobody is answering/.test(e.message));
  assert.throws(() => act(run, 'unlock'), /while a song is playing/);
  assert.throws(() => act(run, 'resolve'), /No song is playing/);
  assert.throws(() => act(run, 'bonus', { team: 'X' }), /Unknown team/);
});

test('Content check: 15 songs with cover files present', () => {
  const data = registry.module('jam-session').checkView(registry.loadContent('jam-session'));
  assert.equal(data.songs.length, 15);
  assert.ok(data.songs.every((s) => s.ok && s.coverOk && s.problems.length === 0));
});

test('Missing cover and broken entries: warning, placeholder, game still playable', () => {
  const mod = registry.module('jam-session');
  const content = {
    songs: [
      { title: 'A', artist: 'B', year: 2000, cover: 'does-not-exist.jpg' },
      { title: '', artist: 'B', year: 2000, cover: '01-redbone.jpg' },
      { title: 'C', artist: 'D', year: 1999 },
    ],
  };
  const fail = (m) => {
    throw new Error(m);
  };
  const s = mod.init(content, { fail });
  assert.equal(s.songs.length, 2);
  assert.equal(s.warnings.length, 3);
  assert.equal(mod.view(s, 'screen').cover, null);
  const check = mod.checkView(content);
  assert.equal(check.songs[0].coverOk, false);
  assert.match(check.songs[0].problems.join(), /cover file missing/);
  assert.equal(check.songs[1].ok, false);
});
