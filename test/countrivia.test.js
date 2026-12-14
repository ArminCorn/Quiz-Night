// Tests for the game "Countrivia" with the real registry.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ActionError, createEngine, createInitialState } from '../server/engine.js';
import { loadRegistry } from '../server/registry.js';

const formatsDir = join(fileURLToPath(new URL('..', import.meta.url)), 'formats');
const registry = await loadRegistry({ formatsDir, formatOrder: ['last-one-talking', 'countrivia'] });
const engine = createEngine(registry, { globalPoints: { countrivia: 2 } });

function start() {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'startFormat', { id: 'countrivia' });
  run('core', 'next'); // intro → game
  return { run, get: () => s, screen: () => engine.view(s, 'screen'), host: () => engine.view(s, 'host') };
}
const buzz = (run, team) => run('core', 'buzz', { team, source: 'key' });

test('Registry: Countrivia is playable with the 20 real countries, no warnings', () => {
  assert.equal(registry.get('countrivia').playable, true);
  const { get, host } = start();
  assert.equal(get().formatState.countries.length, 20);
  assert.deepEqual(host().format.warnings, []);
  assert.equal(host().format.example, false);
});

test('Content: order, names, continents, hints and flag colors of all 20 countries', () => {
  const content = registry.loadContent('countrivia');
  const rows = content.countries.map((c) => [c.iso, c.name, c.continent, [...c.colors].sort().join(' ')]);
  assert.deepEqual(rows, [
    ['JP', 'Japan', 'Asia', '#BC002D #FFFFFF'],
    ['CU', 'Cuba', 'North America', '#002A8F #CF142B #FFFFFF'],
    ['SD', 'Sudan', 'Africa', '#000000 #007229 #D21034 #FFFFFF'],
    ['AL', 'Albania', 'Europe', '#000000 #FF0000'],
    ['NZ', 'New Zealand', 'Oceania', '#012169 #C8102E #FFFFFF'],
    ['VN', 'Vietnam', 'Asia', '#DA251D #FFFF00'],
    ['SN', 'Senegal', 'Africa', '#00853F #E31B23 #FDEF42'],
    ['MY', 'Malaysia', 'Asia', '#010066 #CC0001 #FFCC00 #FFFFFF'],
    ['CH', 'Switzerland', 'Europe', '#D52B1E #FFFFFF'],
    ['PA', 'Panama', 'North America', '#005293 #D21034 #FFFFFF'],
    ['PE', 'Peru', 'South America', '#D91023 #FFFFFF'],
    ['BE', 'Belgium', 'Europe', '#000000 #ED2939 #FAE042'],
    ['MA', 'Morocco', 'Africa', '#006233 #C1272D'],
    ['TH', 'Thailand', 'Asia', '#2D2A4A #A51931 #F4F5F8'],
    ['VE', 'Venezuela', 'South America', '#00247D #CF142B #FFCC00 #FFFFFF'],
    ['LT', 'Lithuania', 'Europe', '#006A44 #C1272D #FDB913'],
    ['GE', 'Georgia', 'Asia', '#FF0000 #FFFFFF'],
    ['DZ', 'Algeria', 'Africa', '#006233 #D21034 #FFFFFF'],
    ['LR', 'Liberia', 'Africa', '#002868 #BF0A30 #FFFFFF'],
    ['LU', 'Luxembourg', 'Europe', '#00A1DE #ED2939 #FFFFFF'],
  ]);
  assert.equal(content.countries[0].hint, '4th biggest economy in the world');
  assert.equal(content.countries[19].hint, "The world's only remaining Grand Duchy, all public transport is free");
  assert.ok(content.countries.every((c) => c.hint && !c.example));
  assert.equal(content.countries.find((c) => c.iso === 'MY').coreTerritoryOnly, false, 'Malaysia with both parts');
  assert.deepEqual(content.introRules, [
    'Guess the country from four clues: flag colors, continent, outline, hint.',
    'Buzz once per clue – the earlier, the more points (100 · 75 · 55 · 40).',
  ]);
});

test('Content check: all 20 countries with flag and outline, only via the host check', () => {
  const data = registry.module('countrivia').checkView(registry.loadContent('countrivia'));
  assert.equal(data.countries.length, 20);
  assert.ok(data.countries.every((c) => c.ok && c.flag.startsWith('<svg') && c.outline.startsWith('<svg')));
});

test('Hit on clue 1: 100 points, reveal, sounds', () => {
  const { run, get, screen } = start();
  run('core', 'next'); // clue 1
  assert.deepEqual(get().buzzer.open, { A: true, B: true });
  let r = buzz(run, 'B');
  assert.deepEqual(r.effects, [{ sound: 'buzz' }, { buzz: 'B' }]);
  assert.equal(get().formatState.phase, 'answering');
  assert.equal(screen().format.answering, 'B');
  r = run('format', 'correct');
  assert.deepEqual(r.effects.map((e) => e.sound), ['correct', 'reveal']);
  assert.deepEqual(get().formatPoints, { A: 0, B: 100 });
  assert.deepEqual(screen().format.result, { team: 'B', stage: 1, points: 100 });
  assert.equal(screen().format.name, 'Japan');
  assert.ok(screen().format.flag.startsWith('<svg'));
});

test('Wrong costs nothing and locks the team for the clue; hit on clue 4 = 40', () => {
  const { run, get } = start();
  run('core', 'next'); // clue 1
  buzz(run, 'A');
  const r = run('format', 'wrong');
  assert.deepEqual(r.effects, [{ sound: 'wrong' }]);
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 });
  assert.deepEqual(get().buzzer.open, { A: false, B: true }, 'only B may buzz now');
  assert.equal(buzz(run, 'A').changed, false, 'A may not buzz again on this clue');
  buzz(run, 'B');
  run('format', 'wrong');
  assert.deepEqual(get().buzzer.open, { A: false, B: false }, 'both have tried');
  run('core', 'next'); // clue 2: both open again
  assert.deepEqual(get().buzzer.open, { A: true, B: true });
  run('core', 'next'); // 3
  run('core', 'next'); // 4
  buzz(run, 'B');
  run('format', 'wrong');
  buzz(run, 'A');
  run('format', 'correct');
  assert.deepEqual(get().formatPoints, { A: 40, B: 0 });
  assert.deepEqual(get().formatState.result, { team: 'A', stage: 4, points: 40 });
});

test('Points per clue 100/75/55/40', () => {
  for (const [stage, points] of [[1, 100], [2, 75], [3, 55], [4, 40]]) {
    const { run, get } = start();
    for (let i = 0; i < stage; i++) run('core', 'next');
    buzz(run, 'A');
    run('format', 'correct');
    assert.equal(get().formatPoints.A, points, `clue ${stage}`);
  }
});

test('No hit: after clue 4, Space reveals with 0 points', () => {
  const { run, get, screen } = start();
  for (let i = 0; i < 4; i++) run('core', 'next');
  assert.equal(screen().format.name, null, 'name not on the screen before the reveal');
  assert.equal(screen().format.flag, null, 'flag not on the screen before the reveal');
  const r = run('core', 'next');
  assert.deepEqual(r.effects, [{ sound: 'reveal' }]);
  assert.equal(get().formatState.phase, 'resolved');
  assert.equal(get().formatState.result, null);
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 });
  assert.equal(screen().format.name, 'Japan');
});

test('The screen only sees clues after they are revealed', () => {
  const { run, screen, host } = start();
  assert.deepEqual(screen().format.stages, [null, null, null, null]);
  assert.ok(host().format.stages.every(Boolean), 'host sees all clues');
  run('core', 'next');
  run('core', 'next');
  const st = screen().format.stages;
  assert.ok(st[0].colors && st[1].continent && st[2] === null && st[3] === null);
  assert.equal(screen().format.outline, null);
  assert.equal(screen().format.iso, undefined);
});

test('Space is blocked while a team is answering', () => {
  const { run } = start();
  run('core', 'next');
  buzz(run, 'A');
  assert.throws(() => run('core', 'next'), ActionError);
});

test('End of game: game winner and global points (winner and tie)', () => {
  // play all 20 countries: hits only where given, otherwise reveal without a hit
  function playAll(hits) {
    const t = start();
    for (let i = 0; i < 20; i++) {
      t.run('core', 'next'); // clue 1
      if (hits[i]) {
        buzz(t.run, hits[i]);
        t.run('format', 'correct');
      } else {
        t.run('format', 'resolve');
      }
      t.run('core', 'next'); // next country / end of game after the last one
    }
    return t;
  }
  let t = playAll({ 0: 'A', 1: 'B', 5: 'A' });
  assert.equal(t.get().phase, 'summary');
  assert.equal(t.get().summary.step, 'result');
  assert.deepEqual(t.get().summary.formatPoints, { A: 200, B: 100 });
  assert.equal(t.get().summary.winner, 'A');
  assert.deepEqual(t.get().summary.add, { A: 2, B: 0 });

  t = playAll({ 3: 'A', 7: 'B' });
  assert.equal(t.get().summary.winner, null);
  assert.deepEqual(t.get().summary.add, { A: 2, B: 2 }, 'tie: both teams get the global points');
});
