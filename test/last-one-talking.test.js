// Tests for the game "Last One Talking" with the real registry.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ActionError, createEngine, createInitialState } from '../server/engine.js';
import { loadRegistry } from '../server/registry.js';

const formatsDir = join(fileURLToPath(new URL('..', import.meta.url)), 'formats');
const registry = await loadRegistry({ formatsDir, formatOrder: ['last-one-talking'] });
const engine = createEngine(registry);

function startGame() {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'startFormat', { id: 'last-one-talking' });
  run('core', 'next'); // intro → game
  return { run, get: () => s };
}

test('Registry: Last One Talking is playable, unbuilt games are placeholders', () => {
  assert.equal(registry.order[0].id, 'last-one-talking');
  assert.equal(registry.get('last-one-talking').playable, true);
  assert.equal(registry.order.length, 6);
  assert.deepEqual(registry.order.map((g) => g.id), ['last-one-talking', 'countrivia', 'jam-session', 'board-meeting', 'same-frequency', 'survey-says']);
  assert.equal(registry.get('jam-session').playable, false);
});

test('Example content is recognizable as an example', () => {
  const content = registry.loadContent('last-one-talking');
  assert.equal(content.categories.length, 5);
  for (const c of content.categories) assert.match(typeof c === 'string' ? c : c.title, /^Example/);
});

test('Round: reveal → point → next category, the screen does not see the next one', () => {
  const { run, get } = startGame();
  let r = run('core', 'next');
  assert.deepEqual(r.effects, [{ sound: 'reveal' }]);
  assert.equal(get().formatState.stage, 'show');

  const screen = engine.view(get(), 'screen').format;
  const host = engine.view(get(), 'host').format;
  assert.equal(screen.round, 1);
  assert.equal(screen.next, undefined, 'the screen does not know the next category');
  assert.ok(host.next, 'the host sees the next category');

  // Space during the round is not allowed
  assert.throws(() => run('core', 'next'), ActionError);

  r = run('format', 'roundWin', { team: 'B' });
  assert.deepEqual(r.effects, [{ sound: 'roundEnd' }]);
  assert.deepEqual(get().formatPoints, { A: 0, B: 1 });
  assert.equal(r.label, 'Point for Blue');

  // A second point in the same round is not possible
  assert.throws(() => run('format', 'roundWin', { team: 'A' }), ActionError);
});

test('Skipping gives no point', () => {
  const { run, get } = startGame();
  run('core', 'next');
  run('format', 'skip');
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 });
  assert.equal(get().formatState.results[0].winner, null);
});

test('After the last category, Space ends the game', () => {
  const { run, get } = startGame();
  const total = get().formatState.items.length;
  for (let i = 0; i < total; i++) {
    run('core', 'next');
    run('format', 'roundWin', { team: i % 2 ? 'B' : 'A' });
  }
  run('core', 'next');
  assert.equal(get().phase, 'summary');
  assert.deepEqual(get().summary.formatPoints, { A: 3, B: 2 });
  assert.equal(get().summary.winner, 'A');
});
