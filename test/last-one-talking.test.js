// Tests for the game "Last One Talking" with the real registry and content.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ActionError, createEngine, createInitialState } from '../server/engine.js';
import { loadRegistry } from '../server/registry.js';

const formatsDir = join(fileURLToPath(new URL('..', import.meta.url)), 'formats');
const registry = await loadRegistry({ formatsDir, formatOrder: ['last-one-talking', 'countrivia'] });
const engine = createEngine(registry, { globalPoints: { 'last-one-talking': 1 } });

function startGame() {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'startFormat', { id: 'last-one-talking' });
  run('core', 'next'); // intro → game
  return { run, get: () => s, screen: () => engine.view(s, 'screen').format, host: () => engine.view(s, 'host').format };
}

test('Registry order and colors of the six games', () => {
  assert.deepEqual(
    registry.order.map((g) => `${g.id} ${g.color}`),
    ['last-one-talking #D8C12F', 'countrivia #3DB2BE', 'jam-session #44A35A', 'board-meeting #B0479B', 'same-frequency #C9362E', 'survey-says #2C4BA8'],
  );
  assert.equal(registry.get('last-one-talking').playable, true);
  assert.equal(registry.get('jam-session').playable, true);
  assert.equal(registry.get('board-meeting').playable, true);
  assert.equal(registry.get('same-frequency').playable, true);
  assert.equal(registry.get('survey-says').playable, false);
});

test('Content: the 10 real categories in order, host note, intro rules', () => {
  const content = registry.loadContent('last-one-talking');
  const titles = content.categories.map((c) => (typeof c === 'string' ? c : c.title));
  assert.deepEqual(titles, [
    'Sports played with a ball',
    'Pasta dishes',
    'Brands of beer',
    'Cities with >3M population',
    'Former British colonies',
    '"Thank you" in different languages',
    'Characters in Harry Potter',
    'Instruments',
    'Landlocked countries',
    'Pixar or Disney movies',
  ]);
  assert.equal(content.categories[3].hostNote, 'Metropolitan area counts');
  assert.deepEqual(content.introRules, ['Take turns naming things that fit the category.', "1 point per answer. Repeat one or take too long – you're out."]);
});

test('Starting team alternates: category 1 Team A, 2 Team B, …', () => {
  const { run, screen } = startGame();
  const starters = [];
  for (let i = 0; i < 4; i++) {
    run('core', 'next');
    starters.push(screen().starter);
    run('format', 'score', { A: 1, B: 1 });
  }
  assert.deepEqual(starters, ['A', 'B', 'A', 'B']);
});

test('Points entry: empty = 0, both teams at once, Space blocked until entered', () => {
  const { run, get, screen } = startGame();
  run('core', 'next');
  assert.equal(get().formatState.stage, 'show');
  assert.throws(() => run('core', 'next'), /Enter the points first/);
  const r = run('format', 'score', { A: '7', B: '' });
  assert.deepEqual(r.effects, [{ sound: 'roundEnd' }]);
  assert.equal(r.label, 'Category 1: Red +7 · Blue +0');
  assert.deepEqual(get().formatPoints, { A: 7, B: 0 });
  assert.deepEqual(screen().lastScore, { A: 7, B: 0 });
  assert.throws(() => run('format', 'score', { A: 1, B: 1 }), ActionError, 'no second entry for the same category');
  run('core', 'next');
  assert.equal(screen().nr, 2);
});

test('A category with 0 points for both teams counts as played', () => {
  const { run, get } = startGame();
  run('core', 'next');
  run('format', 'score', {});
  assert.equal(get().formatState.stage, 'scored');
  assert.deepEqual(get().formatState.results[0], { nr: 1, title: 'Sports played with a ball', starter: 'A', A: 0, B: 0 });
});

test('Invalid points are rejected and change nothing', () => {
  const { run, get } = startGame();
  run('core', 'next');
  for (const payload of [{ A: -1 }, { A: 1.5 }, { A: 'abc' }, { B: 1000 }]) {
    assert.throws(() => run('format', 'score', payload), ActionError, JSON.stringify(payload));
  }
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 });
  assert.equal(get().formatState.stage, 'show');
});

test('The screen gets no host note and no next category; the host does', () => {
  const { run, screen, host } = startGame();
  for (let i = 0; i < 3; i++) {
    run('core', 'next');
    run('format', 'score', { A: 1, B: 0 });
  }
  run('core', 'next'); // category 4 with host note
  assert.equal(screen().title, 'Cities with >3M population');
  assert.equal(screen().hostNote, undefined);
  assert.equal(screen().next, undefined);
  assert.equal(host().hostNote, 'Metropolitan area counts');
  assert.equal(host().next, 'Former British colonies');
  assert.equal(host().nextStarter, 'A');
});

test('After category 10, Space ends the game – winner and tie', () => {
  let g = startGame();
  for (let i = 0; i < 10; i++) {
    g.run('core', 'next');
    g.run('format', 'score', { A: 5, B: i === 0 ? 0 : 5 });
  }
  g.run('core', 'next');
  assert.equal(g.get().phase, 'summary');
  assert.deepEqual(g.get().summary.formatPoints, { A: 50, B: 45 });
  assert.equal(g.get().summary.winner, 'A');
  assert.deepEqual(g.get().summary.add, { A: 1, B: 0 });

  g = startGame();
  for (let i = 0; i < 10; i++) {
    g.run('core', 'next');
    g.run('format', 'score', { A: 3, B: 3 });
  }
  g.run('core', 'next');
  assert.equal(g.get().summary.winner, null);
  assert.deepEqual(g.get().summary.add, { A: 1, B: 1 }, 'tie: both teams get the global point');
});
