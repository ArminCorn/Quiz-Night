// Tests for the core engine with a minimal test game.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ActionError, createEngine, createInitialState, formatAward } from '../server/engine.js';
import { createStore } from '../server/store.js';

// A mini game: "tap" gives a point, "next" counts up and ends after 2 steps.
const tapFormat = {
  init: (content) => ({ steps: 0, max: content?.max ?? 2 }),
  actions: {
    next(fs, payload, api) {
      if (fs.steps >= fs.max) return api.endFormat();
      fs.steps += 1;
      api.sound('reveal');
    },
    tap(fs, { team }, api) {
      api.addPoints(team, 1);
      api.label(`Point for ${api.teams[team]}`);
    },
  },
};

function fakeRegistry() {
  const order = [
    { id: 'tap', name: 'Tap', color: '#D8C12F', playable: true },
    { id: 'soon', name: 'Soon', color: '#3DB2BE', playable: false },
  ];
  return {
    order,
    get: (id) => order.find((f) => f.id === id) ?? null,
    module: (id) => (id === 'tap' ? tapFormat : null),
    loadContent: () => ({ max: 2 }),
  };
}

const config = { teams: { A: 'Red', B: 'Blue' } };

test('Complete flow: overview → intro → game → standings → overview', () => {
  const engine = createEngine(fakeRegistry());
  let s = createInitialState(config);
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };

  let r = run('core', 'next');
  assert.equal(s.phase, 'intro');
  assert.equal(s.current, 'tap');
  assert.deepEqual(r.effects, [{ sound: 'formatIntro' }]);

  run('core', 'next');
  assert.equal(s.phase, 'play');

  run('format', 'tap', { team: 'A' });
  run('format', 'tap', { team: 'A' });
  run('format', 'tap', { team: 'B' });
  assert.deepEqual(s.formatPoints, { A: 2, B: 1 });
  assert.deepEqual(s.totalPoints, { A: 0, B: 0 });

  run('core', 'next'); // step 1
  run('core', 'next'); // step 2
  r = run('core', 'next'); // game ends by itself
  assert.equal(s.phase, 'summary');
  assert.deepEqual(s.summary, {
    formatId: 'tap',
    formatPoints: { A: 2, B: 1 },
    winner: 'A',
    before: { A: 0, B: 0 },
    add: { A: 1, B: 0 }, // winner gets the global points (no config → game number 1)
    step: 'result',
    applied: false,
  });
  assert.deepEqual(s.done, ['tap']);

  run('core', 'next'); // game winner screen → standings
  assert.equal(s.summary.step, 'standings');
  assert.deepEqual(s.totalPoints, { A: 0, B: 0 });

  r = run('core', 'next'); // add
  assert.equal(s.summary.applied, true);
  assert.deepEqual(s.totalPoints, { A: 1, B: 0 });
  assert.deepEqual(r.effects, [{ sound: 'scoreUpdate' }]);

  run('core', 'next'); // back to the overview
  assert.equal(s.phase, 'lobby');
  assert.equal(s.current, null);

  // No playable game left
  assert.throws(() => run('core', 'next'), ActionError);
});

test('Invalid actions throw ActionError and change nothing', () => {
  const engine = createEngine(fakeRegistry());
  const s = createInitialState(config);
  assert.throws(() => engine.dispatch(s, { scope: 'format', name: 'tap', payload: { team: 'A' } }), ActionError);
  assert.throws(() => engine.dispatch(s, { scope: 'core', name: 'startFormat', payload: { id: 'soon' } }), ActionError);
  assert.throws(() => engine.dispatch(s, { scope: 'core', name: 'nope' }), ActionError);
  assert.throws(() => engine.dispatch(s, { scope: 'core', name: '__proto__' }), ActionError);
  assert.throws(() => engine.dispatch(s, { scope: 'core', name: 'adjustPoints', payload: { scope: 'format', team: 'A', delta: 1 } }), ActionError);
  assert.deepEqual(s, createInitialState(config));
});

test('Corrections and team names', () => {
  const engine = createEngine(fakeRegistry());
  let s = createInitialState(config);
  s = engine.dispatch(s, { scope: 'core', name: 'adjustPoints', payload: { scope: 'total', team: 'B', delta: 3 } }).state;
  assert.equal(s.totalPoints.B, 3);
  s = engine.dispatch(s, { scope: 'core', name: 'setTeams', payload: { A: '  Foxes ', B: 'Owls' } }).state;
  assert.deepEqual(s.teams, { A: 'Foxes', B: 'Owls' });
  assert.throws(() => engine.dispatch(s, { scope: 'core', name: 'setTeams', payload: { A: '   ' } }), ActionError);
});

test('View: chapters, current game, next game', () => {
  const engine = createEngine(fakeRegistry());
  let s = createInitialState(config);
  let v = engine.view(s, 'screen');
  assert.equal(v.next.id, 'tap');
  assert.equal(v.chapters.length, 2);
  assert.equal(v.chapters[1].playable, false);
  s = engine.dispatch(s, { scope: 'core', name: 'next' }).state;
  v = engine.view(s, 'screen');
  assert.equal(v.current.id, 'tap');
  assert.equal(v.current.number, 1);
  assert.equal(v.chapters[0].active, true);
});

test('Store: saves, restores after a restart, undo also after a restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'quiz-'));
  try {
    const engine = createEngine(fakeRegistry());
    let store = createStore({ dataDir: dir, engine, config });
    assert.equal(store.restored, false);
    store.dispatch({ scope: 'core', name: 'next' });
    store.dispatch({ scope: 'core', name: 'next' });
    store.dispatch({ scope: 'format', name: 'tap', payload: { team: 'B' } });
    assert.equal(store.undoInfo().label, 'Point for Blue');

    // "Neustart"
    store = createStore({ dataDir: dir, engine, config });
    assert.equal(store.restored, true);
    assert.equal(store.state.phase, 'play');
    assert.deepEqual(store.state.formatPoints, { A: 0, B: 1 });

    const r = store.dispatch({ scope: 'core', name: 'undo' });
    assert.equal(r.animate, false);
    assert.deepEqual(store.state.formatPoints, { A: 0, B: 0 });

    // A no-op action does not end up in the history
    const count = store.undoInfo().count;
    store.dispatch({ scope: 'core', name: 'setTeams', payload: { A: 'Red' } });
    assert.equal(store.undoInfo().count, count);

    store.dispatch({ scope: 'core', name: 'setTeams', payload: { A: 'Green' } });
    store.dispatch({ scope: 'core', name: 'newGame' });
    assert.equal(store.state.phase, 'lobby');
    assert.equal(store.state.teams.A, 'Green', 'team names stay on New game');
    assert.equal(store.undoInfo(), null);
    assert.throws(() => store.dispatch({ scope: 'core', name: 'undo' }), ActionError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Store: broken file leads to a new game instead of a crash', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quiz-'));
  try {
    const { writeFileSync, readdirSync } = await import('node:fs');
    writeFileSync(join(dir, 'state.json'), '{ kaputt');
    const store = createStore({ dataDir: dir, engine: createEngine(fakeRegistry()), config });
    assert.equal(store.state.phase, 'lobby');
    assert.ok(readdirSync(dir).some((f) => f.startsWith('state.unusable-')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Input helpers for input forms: cleanText and cleanInt', () => {
  const engine = createEngine(fakeRegistry());
  // reachable via api in a game action
  const probe = {
    init: () => ({ items: [] }),
    actions: {
      add(fs, { name, votes }, api) {
        fs.items.push({ name: api.cleanText(name, { max: 10, label: 'Name' }), votes: api.cleanInt(votes, { min: 0, max: 20, label: 'Stimmen' }) });
      },
    },
  };
  const reg = fakeRegistry();
  reg.module = () => probe;
  const e = createEngine(reg);
  let s = createInitialState(config);
  s = e.dispatch(s, { scope: 'core', name: 'next' }).state;
  s = e.dispatch(s, { scope: 'core', name: 'next' }).state;
  s = e.dispatch(s, { scope: 'format', name: 'add', payload: { name: '  Anna   Maria ', votes: '3' } }).state;
  assert.deepEqual(s.formatState.items, [{ name: 'Anna Maria', votes: 3 }]);
  for (const payload of [
    { name: '', votes: 1 },
    { name: 'x'.repeat(11), votes: 1 },
    { name: 5, votes: 1 },
    { name: 'ok', votes: 'abc' },
    { name: 'ok', votes: 21 },
    { name: 'ok', votes: 1.5 },
  ]) {
    assert.throws(() => e.dispatch(s, { scope: 'format', name: 'add', payload }), ActionError, JSON.stringify(payload));
  }
  assert.ok(engine);
});

test('Global points: game n gives its value to the winner, both teams on a tie', () => {
  const cfg = { 'last-one-talking': 1, countrivia: 2 };
  assert.deepEqual(formatAward('last-one-talking', { A: 3, B: 2 }, cfg), { winner: 'A', add: { A: 1, B: 0 } });
  assert.deepEqual(formatAward('countrivia', { A: 0, B: 155 }, cfg), { winner: 'B', add: { A: 0, B: 2 } });
  assert.deepEqual(formatAward('countrivia', { A: 100, B: 100 }, cfg), { winner: null, add: { A: 2, B: 2 } });
  assert.deepEqual(formatAward('survey-says', { A: 1, B: 0 }, cfg, 6), { winner: 'A', add: { A: 6, B: 0 } }, 'missing entry → game number');

  // via the engine with configuration
  const engine = createEngine(fakeRegistry(), { globalPoints: { tap: 5 } });
  let s = createInitialState(config);
  for (const [scope, name, payload] of [['core', 'next'], ['core', 'next'], ['format', 'tap', { team: 'B' }], ['format', 'tap', { team: 'A' }], ['core', 'endFormat']]) {
    s = engine.dispatch(s, { scope, name, payload }).state;
  }
  assert.equal(s.summary.winner, null);
  assert.deepEqual(s.summary.add, { A: 5, B: 5 });
});

test('Store: a state from an older version is backed up and a new game starts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quiz-'));
  try {
    const { writeFileSync, readdirSync } = await import('node:fs');
    const old = { state: { ...createInitialState(config), version: 1, phase: 'play', current: 'an-old-game-id' }, history: [] };
    writeFileSync(join(dir, 'state.json'), JSON.stringify(old));
    const store = createStore({ dataDir: dir, engine: createEngine(fakeRegistry()), config });
    assert.equal(store.restored, false);
    assert.equal(store.state.phase, 'lobby');
    assert.equal(store.state.version, 2);
    assert.ok(readdirSync(dir).some((f) => f.startsWith('state.unusable-')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Half-time break: after the configured game, toggle any time, Space ends it', () => {
  const engine = createEngine(fakeRegistry(), { halfTimeAfterGame: 1 });
  let s = createInitialState(config);
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'next'); // intro
  run('core', 'next'); // play
  run('format', 'tap', { team: 'A' });

  // Toggle during a game: buzzers and game actions are paused, the game continues afterwards
  run('core', 'toggleHalfTime');
  assert.equal(s.halfTime, true);
  assert.equal(engine.view(s, 'screen').halfTime, true);
  assert.throws(() => run('format', 'tap', { team: 'A' }), ActionError);
  assert.equal(run('core', 'buzz', { team: 'A' }).changed, false);
  run('core', 'next'); // Space ends the break
  assert.equal(s.halfTime, false);
  assert.equal(s.phase, 'play');
  run('format', 'tap', { team: 'A' });
  assert.deepEqual(s.formatPoints, { A: 2, B: 0 });

  // Normal flow: after game 1 (halfTimeAfterGame: 1) the break follows the standings
  run('core', 'endFormat');
  run('core', 'next'); // standings
  run('core', 'next'); // add
  const r = run('core', 'next'); // → lobby with half-time break
  assert.equal(s.phase, 'lobby');
  assert.equal(s.halfTime, true);
  assert.equal(r.label, 'Half-time break');
  assert.throws(() => run('core', 'startFormat', { id: 'tap' }), ActionError);
  run('core', 'next');
  assert.equal(s.halfTime, false);
});

test('Final screen: after the standings of the last game, toggle any time, Space does nothing', () => {
  const engine = createEngine(fakeRegistry());
  let s = createInitialState(config);
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  assert.equal(s.finale, false);
  run('core', 'next'); // intro
  run('core', 'next'); // play
  run('format', 'tap', { team: 'A' });

  // Opened by hand during a game: game actions, buzzers, Space and the break are blocked
  let r = run('core', 'toggleFinale');
  assert.equal(s.finale, true);
  assert.deepEqual(r.effects, [{ sound: 'finale' }]);
  assert.equal(r.label, 'Final screen opened');
  assert.equal(engine.view(s, 'screen').finale, true);
  assert.throws(() => run('format', 'tap', { team: 'A' }), /final screen is on/);
  assert.throws(() => run('core', 'next'), /final screen is on/);
  assert.throws(() => run('core', 'toggleHalfTime'), /final screen is on/);
  assert.equal(run('core', 'buzz', { team: 'A' }).changed, false);
  assert.equal(run('core', 'toggleFinale', { on: true }).changed, false);
  r = run('core', 'toggleFinale');
  assert.equal(s.finale, false);
  assert.equal(r.label, 'Final screen closed');
  assert.deepEqual(r.effects, []);
  assert.equal(s.phase, 'play');
  run('format', 'tap', { team: 'A' });
  assert.deepEqual(s.formatPoints, { A: 2, B: 0 });

  // Last game (the only playable one): standings → Space → final screen
  run('core', 'endFormat');
  run('core', 'next'); // standings
  r = run('core', 'next'); // add
  assert.equal(s.finale, false);
  assert.deepEqual(r.effects, [{ sound: 'scoreUpdate' }]);
  r = run('core', 'next');
  assert.equal(s.phase, 'lobby');
  assert.equal(s.finale, true);
  assert.equal(s.halfTime, false);
  assert.deepEqual(r.effects, [{ sound: 'finale' }]);
  assert.deepEqual(s.totalPoints, { A: 1, B: 0 });
  assert.throws(() => run('core', 'next'), ActionError);
  assert.throws(() => run('core', 'startFormat', { id: 'tap' }), ActionError);

  // Total-point corrections stay possible (the TV updates the final screen)
  run('core', 'adjustPoints', { team: 'B', delta: 1, scope: 'total' });
  assert.deepEqual(engine.view(s, 'screen').totalPoints, { A: 1, B: 1 });

  // Closed → overview with the final standings; Space opens it again
  run('core', 'toggleFinale', { on: false });
  assert.equal(s.finale, false);
  assert.equal(engine.view(s, 'host').next, null);
  r = run('core', 'next');
  assert.equal(s.finale, true);
  assert.deepEqual(r.effects, [{ sound: 'finale' }]);

  // A broken value in the saved state is repaired
  assert.equal(engine.sanitize({ ...s, finale: 'yes' }).finale, false);
  assert.equal(engine.sanitize({ ...s, finale: true }).finale, true);
});

test('Not built games cannot be started', () => {
  const engine = createEngine(fakeRegistry());
  const s = createInitialState(config);
  assert.throws(() => engine.dispatch(s, { scope: 'core', name: 'startFormat', payload: { id: 'soon' } }), /not built yet/);
  assert.throws(() => engine.dispatch(s, { scope: 'core', name: 'startFormat', payload: { id: 'nope' } }), /Unknown game/);
});

test('Intro rules come from the content file (max. two lines)', () => {
  const reg = fakeRegistry();
  reg.loadContent = () => ({ max: 2, introRules: ['Line one.', '  Line two.  ', 'Line three.'] });
  const engine = createEngine(reg);
  const s = engine.dispatch(createInitialState(config), { scope: 'core', name: 'next' }).state;
  assert.deepEqual(engine.view(s, 'screen').current.rules, ['Line one.', 'Line two.']);
});
