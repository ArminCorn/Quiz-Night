// Tests for the game "Same Frequency" with the real registry.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createEngine, createInitialState } from '../server/engine.js';
import { loadRegistry } from '../server/registry.js';
import { createStore } from '../server/store.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const formatsDir = join(root, 'formats');
const ORDER = ['last-one-talking', 'countrivia', 'jam-session', 'board-meeting', 'same-frequency', 'survey-says'];
const registry = await loadRegistry({ formatsDir, formatOrder: ORDER });
const engine = createEngine(registry, { globalPoints: { 'same-frequency': 5 }, halfTimeAfterGame: 3 });
const content = registry.loadContent('same-frequency');
const mod = registry.module('same-frequency');

function start() {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'startFormat', { id: 'same-frequency' });
  run('core', 'next'); // intro → game (ready)
  return { run, get: () => s, screen: () => engine.view(s, 'screen').format, host: () => engine.view(s, 'host').format };
}
const space = (run) => run('core', 'next');
const mark = (run, row, m) => run('format', 'mark', { row, mark: m });
const fill = (run, marks) => marks.forEach((m, i) => mark(run, i, m));
const sounds = (r) => r.effects.filter((e) => e.sound).map((e) => e.sound);

/** Server module alone with a small fake api (for custom content) */
function direct(custom) {
  const points = { A: 0, B: 0 };
  let ended = false;
  const api = {
    teams: { A: 'Team A', B: 'Team B' },
    addPoints: (team, n) => (points[team] += n),
    sound() {},
    label() {},
    endFormat: () => (ended = true),
    fail: (msg) => {
      throw new Error(msg);
    },
  };
  const s = mod.init(custom, api);
  const run = (name, payload) => mod.actions[name](s, payload, api);
  return { s, run, points, ended: () => ended };
}

test('Registry: Same Frequency is playable as game 5 in red, 10 rounds, no warnings', () => {
  const entry = registry.get('same-frequency');
  assert.equal(entry.playable, true);
  assert.equal(entry.color, '#C9362E');
  assert.equal(registry.order.findIndex((f) => f.id === 'same-frequency'), 4);
  assert.equal(registry.get('survey-says').playable, true);
  const data = mod.checkView(content);
  assert.deepEqual(data.warnings, []);
  assert.equal(data.rows, 4);
  assert.deepEqual(data.points, { exact: 3, close: -1, far: -2 });
  assert.deepEqual(
    data.rounds.map((r) => [r.team, r.category, r.low, r.high]),
    [
      ['A', 'Animals', 'Ugliest', 'Cutest'],
      ['B', 'First date spots', 'WTF', 'Ideal'],
      ['A', 'Fitness exercises', 'Horror', 'Fun'],
      ['B', 'Meals', 'Easy to prepare', 'Impossible'],
      ['A', 'Cities', 'Uninhabitable', 'Livable'],
      ['B', 'Superpowers', 'Completely useless', 'Overpowered'],
      ['A', 'Places to get engaged', 'No, thanks bro', 'Always & forever'],
      ['B', 'Things to say during sex', 'Instant mood killer', 'Instant turn-on'],
      ['A', 'Ways to die', 'Stupidest', 'Legendary'],
      ['B', 'Excuses for being late', 'Instantly fired', 'Everyone forgives you'],
    ],
  );
});

test('Intro: GAME 05 with exactly the two rule lines', () => {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  s = engine.dispatch(s, { scope: 'core', name: 'startFormat', payload: { id: 'same-frequency' } }).state;
  const v = engine.view(s, 'screen');
  assert.equal(v.current.number, 5);
  assert.deepEqual(v.current.rules, [
    'Everyone draws a secret number from 1 to 10 and names something that fits it.',
    'The guesser matches names to numbers: exact +3, one off −1, further −2.',
  ]);
});

test('Round flow: start shows category and scale; all exact = +12 for the team of the round', () => {
  const { run, get, screen } = start();
  assert.equal(screen().step, 'ready');
  assert.equal(screen().team, 'A');
  assert.equal(screen().category, null);
  const r = space(run);
  assert.deepEqual(sounds(r), ['reveal']);
  assert.deepEqual([screen().step, screen().nr, screen().team, screen().category, screen().low, screen().high], ['play', 1, 'A', 'Animals', 'Ugliest', 'Cutest']);
  fill(run, ['exact', 'exact', 'exact', 'exact']);
  const closed = space(run);
  assert.deepEqual(
    closed.effects.filter((e) => e.sound),
    [
      { sound: 'correct', delay: 500 },
      { sound: 'correct', delay: 1150 },
      { sound: 'correct', delay: 1800 },
      { sound: 'correct', delay: 2450 },
      { sound: 'roundEnd', delay: 2900 },
    ],
    'one sound per tile in step with the TV, then roundEnd',
  );
  assert.equal(screen().step, 'result');
  assert.deepEqual(screen().marks, ['exact', 'exact', 'exact', 'exact']);
  assert.equal(screen().roundTotal, 12);
  assert.deepEqual(get().formatPoints, { A: 12, B: 0 });
});

test('All far = −8, a negative total is booked and shown', () => {
  const { run, get, screen } = start();
  space(run);
  fill(run, ['far', 'far', 'far', 'far']);
  space(run);
  assert.equal(screen().roundTotal, -8);
  assert.deepEqual(get().formatPoints, { A: -8, B: 0 });
});

test('Mixed +3 +3 −1 −2 = +3; a row can be changed before closing; live sum on the host', () => {
  const { run, get, host } = start();
  space(run);
  fill(run, ['exact', 'exact', 'close', 'far']);
  assert.equal(host().liveTotal, 3);
  mark(run, 2, 'far');
  assert.equal(host().liveTotal, 2);
  mark(run, 2, 'close');
  assert.equal(host().liveTotal, 3);
  space(run);
  assert.deepEqual(get().formatPoints, { A: 3, B: 0 });
  assert.deepEqual(host().results, [{ nr: 1, team: 'A', category: 'Animals', marks: ['exact', 'exact', 'close', 'far'], total: 3 }]);
});

test('Closing with an empty row is impossible; input only while a round is open', () => {
  const { run, get, screen } = start();
  assert.throws(() => mark(run, 0, 'exact'), /No round is open/);
  space(run);
  fill(run, ['exact', 'exact', 'exact']);
  assert.throws(() => space(run), /Fill in all rows first \(1 still empty\)/);
  mark(run, 3, 'exact');
  mark(run, 1, null); // clear again
  assert.throws(() => space(run), /1 still empty/);
  assert.equal(screen().step, 'play');
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 });
  assert.throws(() => mark(run, 4, 'exact'), /Unknown row/);
  assert.throws(() => mark(run, 0, 'maybe'), /Unknown result/);
  mark(run, 1, 'exact');
  space(run);
  assert.throws(() => mark(run, 0, 'far'), /No round is open/);
});

test('rows = 3 and own point values from content.json work', () => {
  const custom = { ...content, rows: 3, points: { exact: 5, offByOne: 0, further: -3 } };
  const g = direct(custom);
  assert.equal(g.s.rows, 3);
  assert.deepEqual(g.s.marks, [null, null, null]);
  g.run('next');
  ['exact', 'close', 'far'].forEach((m, row) => g.run('mark', { row, mark: m }));
  assert.throws(() => g.run('mark', { row: 3, mark: 'exact' }), /Unknown row/);
  g.run('next');
  assert.deepEqual(g.points, { A: 2, B: 0 });
  assert.equal(g.s.results[0].marks.length, 3);
  // broken values fall back to the defaults
  const broken = mod.checkView({ ...content, rows: 0, points: { exact: 'x' } });
  assert.equal(broken.rows, 4);
  assert.deepEqual(broken.points, { exact: 3, close: -1, far: -2 });
});

test('Teams alternate by round; undo restores the team (also after a restart)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sf-'));
  try {
    const config = { teams: { A: 'Red', B: 'Blue' } };
    let store = createStore({ dataDir: dir, engine, config });
    const send = (scope, name, payload) => store.dispatch({ scope, name, payload });
    const screen = () => engine.view(store.state, 'screen').format;
    send('core', 'startFormat', { id: 'same-frequency' });
    send('core', 'next');
    const history = [];
    const step = (scope, name, payload) => {
      history.push(JSON.stringify(store.state));
      send(scope, name, payload);
    };
    const teams = [];
    for (let i = 0; i < 3; i++) {
      step('core', 'next'); // start round
      teams.push(screen().team);
      ['exact', 'close', 'far', 'exact'].forEach((m, row) => step('format', 'mark', { row, mark: m }));
      step('core', 'next'); // close
    }
    step('core', 'next'); // round 4
    assert.deepEqual(teams, ['A', 'B', 'A']);
    assert.equal(screen().team, 'B');
    assert.deepEqual(store.state.formatPoints, { A: 6, B: 3 });
    store = createStore({ dataDir: dir, engine, config });
    assert.equal(store.restored, true);
    for (let i = history.length - 1; i >= 0; i--) {
      send('core', 'undo');
      assert.equal(JSON.stringify(store.state), history[i], `undo step ${i}`);
      if (i === history.length - 1) assert.equal(screen().team, 'A', 'undoing "next round" brings back the team of round 3');
    }
    assert.equal(screen().step, 'ready');
    assert.deepEqual(store.state.formatPoints, { A: 0, B: 0 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('After 10 rounds Space ends the game; winner gets 5 global points', () => {
  const { run, get, screen } = start();
  for (let i = 0; i < 10; i++) {
    space(run);
    assert.equal(screen().team, i % 2 === 0 ? 'A' : 'B');
    fill(run, i % 2 === 0 ? ['exact', 'exact', 'exact', 'exact'] : ['close', 'close', 'far', 'far']);
    space(run);
  }
  assert.deepEqual(get().formatPoints, { A: 60, B: -30 });
  assert.equal(get().phase, 'play');
  space(run);
  assert.equal(get().phase, 'summary');
  assert.equal(get().summary.winner, 'A');
  assert.deepEqual(get().summary.add, { A: 5, B: 0 });
});

test('End early by click: tie → both teams get 5 global points', () => {
  const { run, get } = start();
  space(run);
  fill(run, ['exact', 'exact', 'close', 'far']);
  space(run);
  space(run);
  fill(run, ['far', 'close', 'exact', 'exact']);
  space(run);
  assert.deepEqual(get().formatPoints, { A: 3, B: 3 });
  run('core', 'endFormat');
  assert.equal(get().summary.winner, null);
  assert.deepEqual(get().summary.add, { A: 5, B: 5 });
});

test('Secrecy: no player numbers or names anywhere – the TV only sees results after closing', () => {
  const { run, screen, host, get } = start();
  space(run);
  fill(run, ['exact', 'close', 'far', 'exact']);
  // While the round is open the TV knows nothing about the matches
  assert.equal(screen().marks, null);
  assert.equal(screen().roundTotal, null);
  assert.equal('liveTotal' in screen(), false);
  assert.deepEqual(Object.keys(screen()).sort(), ['category', 'high', 'low', 'marks', 'nr', 'points', 'roundTotal', 'rows', 'step', 'team', 'total']);
  // The state only holds Exact / Close / Far per row – no numbers, no names
  const fsState = get().formatState;
  assert.deepEqual(Object.keys(fsState).sort(), ['index', 'marks', 'points', 'results', 'rounds', 'rows', 'step', 'warnings']);
  assert.ok(fsState.marks.every((m) => ['exact', 'close', 'far', null].includes(m)));
  assert.ok(host().marks.every((m) => ['exact', 'close', 'far', null].includes(m)));
  // Extra payload fields are ignored
  run('format', 'mark', { row: 0, mark: 'exact', number: 7, name: 'Alex' });
  assert.ok(!JSON.stringify(get()).includes('Alex'));
  // Source: no input fields and no number handling in the game files
  const client = readFileSync(join(formatsDir, 'same-frequency', 'client.js'), 'utf8');
  assert.ok(!/['"](input|textarea|select)['"]/.test(client), 'no input fields in the client');
  const json = readFileSync(join(formatsDir, 'same-frequency', 'content.json'), 'utf8');
  assert.ok(!/"(names|numbers|players)"/.test(json));
});

test('No timer and no buzzer in this game', () => {
  const { run, get } = start();
  space(run);
  const r = run('core', 'buzz', { team: 'A', source: 'key' });
  assert.equal(get().formatState.step, 'play');
  assert.deepEqual(sounds(r), []);
  assert.ok(!/timer|deadline|countdown/i.test(JSON.stringify(engine.view(get(), 'screen').format)));
});
