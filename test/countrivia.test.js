// Tests for the game "Countrivia" with the real registry.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ActionError, createEngine, createInitialState } from '../server/engine.js';
import { loadRegistry } from '../server/registry.js';

const formatsDir = join(fileURLToPath(new URL('..', import.meta.url)), 'formats');
const registry = await loadRegistry({ formatsDir, formatOrder: ['last-one-talking', 'quiz', 'countrivia'] });
const engine = createEngine(registry, { globalPoints: { winner: 10 } });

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

test('Registry: Countrivia is playable, placeholders are skipped and reported', () => {
  assert.equal(registry.get('countrivia').playable, true);
  const { get, host } = start();
  assert.equal(get().formatState.countries.length, 3);
  assert.equal(host().format.warnings.length, 7);
  assert.deepEqual(host().format.warnings[0].problems, ['country missing', 'hint missing', 'ISO code missing', 'continent must be one of Europe, Asia, Africa, North America, South America, Oceania', 'colors missing or not #RRGGBB values', 'flag file missing', 'outline file missing']);
  assert.equal(host().format.example, true);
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
  // Winner: A hits twice, B once
  let t = start();
  for (const team of ['A', 'B', 'A']) {
    t.run('core', 'next');
    buzz(t.run, team);
    t.run('format', 'correct');
    t.run('core', 'next'); // next country / end of game after the last one
  }
  assert.equal(t.get().phase, 'summary');
  assert.equal(t.get().summary.step, 'result');
  assert.deepEqual(t.get().summary.formatPoints, { A: 200, B: 100 });
  assert.equal(t.get().summary.winner, 'A');
  assert.deepEqual(t.get().summary.add, { A: 10, B: 0 });

  // Tie: A and B once each on clue 1, third country without a hit
  t = start();
  for (const team of ['A', 'B', null]) {
    t.run('core', 'next');
    if (team) {
      buzz(t.run, team);
      t.run('format', 'correct');
    } else {
      t.run('format', 'resolve');
    }
    t.run('core', 'next');
  }
  assert.equal(t.get().summary.winner, null);
  assert.deepEqual(t.get().summary.add, { A: 10, B: 10 }, 'tie: both teams get the global points');
});
