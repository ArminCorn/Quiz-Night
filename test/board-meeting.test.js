// Tests for the game "Board Meeting" with the real registry.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createEngine, createInitialState } from '../server/engine.js';
import { loadRegistry } from '../server/registry.js';
import { createStore } from '../server/store.js';

const formatsDir = join(fileURLToPath(new URL('..', import.meta.url)), 'formats');
const ORDER = ['last-one-talking', 'countrivia', 'jam-session', 'board-meeting', 'same-frequency', 'survey-says'];
const registry = await loadRegistry({ formatsDir, formatOrder: ORDER });
const engine = createEngine(registry, { globalPoints: { 'board-meeting': 4 }, halfTimeAfterGame: 3 });
const content = registry.loadContent('board-meeting');

// Category indexes
const HISTORY = 0;
const ECONOMICS = 1;
const POP = 2;
const LANDMARKS = 3;
const ANIMALS = 4;

function start() {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'startFormat', { id: 'board-meeting' });
  run('core', 'next'); // intro → game
  return { run, get: () => s, fs: () => s.formatState, screen: () => engine.view(s, 'screen'), host: () => engine.view(s, 'host') };
}
const act = (run, name, payload) => run('format', name, payload);
const pick = (run, c, q) => act(run, 'pick', { c, q });
const buzz = (run, team) => run('core', 'buzz', { team, source: 'key' });
const space = (run) => run('core', 'next');
const sounds = (r) => r.effects.filter((e) => e.sound).map((e) => e.sound);

/** The answer must not be anywhere in the screen view before the reveal */
function assertNoAnswer(view, c, q) {
  const entry = content.categories[c].questions[q];
  const secret = entry.answer ?? entry.animal;
  const text = JSON.stringify(view);
  assert.ok(!text.includes(secret), `answer "${secret}" leaked to the TV`);
  for (const alt of entry.alternatives ?? []) assert.ok(!text.includes(alt), `alternative "${alt}" leaked`);
  assert.equal(view.format.answer, null);
}

test('Registry: Board Meeting is playable as game 4 in magenta, content complete, no warnings', () => {
  const entry = registry.get('board-meeting');
  assert.equal(entry.playable, true);
  assert.equal(entry.color, '#B0479B');
  assert.equal(registry.order.findIndex((f) => f.id === 'board-meeting'), 3);
  assert.equal(registry.get('same-frequency').playable, false);
  assert.equal(registry.get('survey-says').playable, false);
  const { host } = start();
  const f = host().format;
  assert.deepEqual(f.warnings, []);
  assert.deepEqual(f.board.map((c) => c.name), ['History', 'Economics', 'Pop Culture', 'Landmarks', 'Animals']);
  for (const c of f.board) assert.deepEqual(c.fields.map((x) => x.value), [200, 400, 600, 1000]);
  assert.equal(f.total, 20);
  assert.deepEqual(f.factors, { correct: 1, wrong: 0.5, stealCorrect: 0.5, stealWrong: 0.25 });
  assert.deepEqual(content.categories.map((c) => c.type), ['text', 'text', 'text', 'image', 'drawing']);
  assert.deepEqual(content.categories[ANIMALS].questions.map((q) => q.animal), ['Cow', 'Peacock', 'Narwhal', 'Guinea pig']);
  assert.deepEqual(content.categories[LANDMARKS].questions.map((q) => q.image), ['200-athens.jpg', '400-las-vegas.jpg', '600-petra.jpg', '1000-registan.jpg']);
  assert.equal(content.categories[POP].questions[3].question, 'Name all five original members of One Direction (full names).');
  assert.match(content.categories[POP].questions[3].hostNote, /all five/);
});

test('Intro: GAME 04 with exactly the two rule lines', () => {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  s = engine.dispatch(s, { scope: 'core', name: 'startFormat', payload: { id: 'board-meeting' } }).state;
  const v = engine.view(s, 'screen');
  assert.equal(v.current.number, 4);
  assert.deepEqual(v.current.rules, ['Pick a category and a value – the higher, the harder.', 'Wrong answer costs half the value – the other team can steal.']);
});

test('Team whose turn it is answers right → full value; answer only at the reveal', () => {
  const { run, get, fs, screen } = start();
  assert.equal(screen().format.turn, 'A');
  pick(run, HISTORY, 1);
  assert.equal(fs().step, 'question');
  assertNoAnswer(screen(), HISTORY, 1);
  assert.equal(screen().format.question, 'In which modern country lies the ancient city of Carthage?');
  const r = act(run, 'correct');
  assert.deepEqual(sounds(r), ['correct', 'reveal']);
  assert.equal(fs().step, 'reveal');
  assert.equal(screen().format.answer, 'Tunisia');
  assert.deepEqual(screen().format.result, { A: 400, B: 0 });
  assert.deepEqual(get().formatPoints, { A: 400, B: 0 });
  space(run);
  assert.equal(fs().step, 'board');
  assert.equal(screen().format.turn, 'B');
  assert.equal(screen().format.board[HISTORY].fields[1].used, true);
});

test('Wrong, then steal right → −half for the team, +half for the other', () => {
  const { run, get, fs, screen } = start();
  pick(run, ECONOMICS, 3); // 1000
  const r = act(run, 'wrong');
  assert.deepEqual(sounds(r), ['wrong']);
  assert.equal(fs().step, 'steal');
  assert.deepEqual(get().buzzer.open, { A: false, B: true }, 'only the other team is open');
  assert.deepEqual(get().formatPoints, { A: 0, B: 0 }, 'points are booked at the reveal');
  assertNoAnswer(screen(), ECONOMICS, 3);
  buzz(run, 'B');
  assert.equal(fs().step, 'stealAnswer');
  assertNoAnswer(screen(), ECONOMICS, 3);
  act(run, 'correct');
  assert.deepEqual(screen().format.result, { A: -500, B: 500 });
  assert.deepEqual(get().formatPoints, { A: -500, B: 500 });
  assert.equal(screen().format.outcome, 'stealRight');
});

test('Wrong, steal wrong → −half and −quarter', () => {
  const { run, get } = start();
  pick(run, POP, 3);
  act(run, 'wrong');
  buzz(run, 'B');
  act(run, 'wrong');
  assert.deepEqual(get().formatPoints, { A: -500, B: -250 });
});

test('Wrong, host ends without a steal → 0 for the other team', () => {
  const { run, get, fs } = start();
  pick(run, HISTORY, 0);
  act(run, 'wrong');
  assert.throws(() => space(run), /No steal/);
  act(run, 'noSteal');
  assert.equal(fs().step, 'reveal');
  assert.deepEqual(get().formatPoints, { A: -100, B: 0 });
  assert.deepEqual(get().buzzer.open, { A: false, B: false });
});

test('Steal phase: a buzz of the team whose turn it is is ignored', () => {
  const { run, get, fs } = start();
  pick(run, HISTORY, 0);
  act(run, 'wrong');
  const r = buzz(run, 'A');
  assert.equal(r.changed, false);
  assert.equal(fs().step, 'steal');
  assert.deepEqual(get().buzzer.open, { A: false, B: true });
  assert.throws(() => act(run, 'correct'), /Nobody has buzzed/);
});

test('No buzzer is open while the team answers the question', () => {
  const { run, get, fs } = start();
  pick(run, HISTORY, 0);
  assert.deepEqual(get().buzzer.open, { A: false, B: false });
  buzz(run, 'B');
  assert.equal(fs().step, 'question');
});

test('All values give the right amounts (factors 1 · ½ · ½ · ¼)', () => {
  const expected = { 200: [200, -100, 100, -50], 400: [400, -200, 200, -100], 600: [600, -300, 300, -150], 1000: [1000, -500, 500, -250] };
  for (const [q, value] of [200, 400, 600, 1000].entries()) {
    // right
    let t = start();
    pick(t.run, HISTORY, q);
    act(t.run, 'correct');
    assert.equal(t.get().formatPoints.A, expected[value][0], `${value} right`);
    // wrong + steal right
    t = start();
    pick(t.run, HISTORY, q);
    act(t.run, 'wrong');
    buzz(t.run, 'B');
    act(t.run, 'correct');
    assert.deepEqual(t.get().formatPoints, { A: expected[value][1], B: expected[value][2] }, `${value} steal right`);
    // wrong + steal wrong
    t = start();
    pick(t.run, HISTORY, q);
    act(t.run, 'wrong');
    buzz(t.run, 'B');
    act(t.run, 'wrong');
    assert.deepEqual(t.get().formatPoints, { A: expected[value][1], B: expected[value][3] }, `${value} steal wrong`);
  }
});

test('Turn alternates strictly after every question – also after a steal and after right answers', () => {
  const { run, screen } = start();
  const turns = [];
  const play = (c, q, how) => {
    turns.push(screen().format.turn);
    pick(run, c, q);
    if (how === 'right') act(run, 'correct');
    else if (how === 'steal') {
      act(run, 'wrong');
      const thief = screen().format.turn === 'A' ? 'B' : 'A';
      buzz(run, thief);
      act(run, 'correct');
    } else {
      act(run, 'wrong');
      act(run, 'noSteal');
    }
    space(run);
  };
  play(HISTORY, 0, 'right');
  play(HISTORY, 1, 'steal');
  play(HISTORY, 2, 'right');
  play(HISTORY, 3, 'none');
  play(ECONOMICS, 0, 'steal');
  assert.deepEqual(turns, ['A', 'B', 'A', 'B', 'A']);
  assert.equal(screen().format.turn, 'B');
});

test('Animals: the TV gets neither the animal nor a time; F opens the steal; reveal shows the animal', () => {
  const { run, screen, host, fs, get } = start();
  pick(run, ANIMALS, 2); // Narwhal, 600
  const v = screen().format;
  assert.equal(v.current.type, 'drawing');
  assert.equal(v.question, null);
  assertNoAnswer(screen(), ANIMALS, 2);
  assert.ok(!JSON.stringify(screen().format).match(/time|second|timer/i), 'no time on the TV');
  assert.equal(host().format.animal, 'Narwhal');
  act(run, 'wrong'); // time is up
  assert.equal(fs().step, 'steal');
  assertNoAnswer(screen(), ANIMALS, 2);
  buzz(run, 'B');
  act(run, 'correct');
  assert.equal(screen().format.answer, 'Narwhal');
  assert.deepEqual(get().formatPoints, { A: -300, B: 300 });
});

test('Landmarks: the picture file goes to the TV, the answer does not', () => {
  const { run, screen } = start();
  pick(run, LANDMARKS, 1);
  const v = screen().format;
  assert.equal(v.image, '400-las-vegas.jpg');
  assert.equal(v.question, 'In which city is this?');
  assertNoAnswer(screen(), LANDMARKS, 1);
});

test('Scores can go negative', () => {
  const { run, get } = start();
  pick(run, HISTORY, 3);
  act(run, 'wrong');
  act(run, 'noSteal');
  space(run);
  pick(run, HISTORY, 2); // Team B
  act(run, 'wrong');
  buzz(run, 'A');
  act(run, 'wrong');
  assert.deepEqual(get().formatPoints, { A: -650, B: -300 });
});

test('Fields cannot be picked twice; actions in the wrong step are refused', () => {
  const { run } = start();
  assert.throws(() => space(run), /Click a field/);
  assert.throws(() => act(run, 'correct'), /No answer to judge/);
  pick(run, HISTORY, 0);
  assert.throws(() => pick(run, HISTORY, 1), /Finish the current question/);
  assert.throws(() => space(run), /Judge the answer first/);
  assert.throws(() => act(run, 'noSteal'), /no steal phase/);
  act(run, 'correct');
  space(run);
  assert.throws(() => pick(run, HISTORY, 0), /already been played/);
  assert.throws(() => pick(run, 9, 9), /Unknown field/);
});

test('Undo takes back every action incl. the team whose turn it is (also after a restart)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bm-'));
  try {
    const config = { teams: { A: 'Red', B: 'Blue' } };
    let store = createStore({ dataDir: dir, engine, config });
    const send = (scope, name, payload) => store.dispatch({ scope, name, payload });
    send('core', 'startFormat', { id: 'board-meeting' });
    send('core', 'next');
    const history = [];
    const step = (scope, name, payload) => {
      history.push(JSON.stringify(store.state));
      send(scope, name, payload);
    };
    step('format', 'pick', { c: 0, q: 0 });
    step('format', 'correct');
    step('core', 'next'); // back to the board – turn B
    step('format', 'pick', { c: 1, q: 3 });
    step('format', 'wrong');
    step('core', 'buzz', { team: 'A', source: 'key' });
    step('format', 'correct');
    step('core', 'next');
    step('format', 'pick', { c: 4, q: 0 });
    step('format', 'wrong');
    step('format', 'noSteal');
    step('core', 'next');
    assert.equal(engine.view(store.state, 'screen').format.turn, 'B');
    store = createStore({ dataDir: dir, engine, config });
    assert.equal(store.restored, true);
    for (let i = history.length - 1; i >= 0; i--) {
      send('core', 'undo');
      assert.equal(JSON.stringify(store.state), history[i], `undo step ${i}`);
    }
    assert.equal(engine.view(store.state, 'screen').format.turn, 'A');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('After 20 fields Space ends the game; winner gets 4 global points; no half-time break after game 4', () => {
  const { run, get } = start();
  let n = 0;
  for (let c = 0; c < 5; c++) {
    for (let q = 0; q < 4; q++) {
      pick(run, c, q);
      // Team A gets everything right, Team B answers wrong without a steal
      if (n % 2 === 0) act(run, 'correct');
      else {
        act(run, 'wrong');
        act(run, 'noSteal');
      }
      n++;
      if (n < 20) space(run);
    }
  }
  space(run);
  assert.equal(get().phase, 'summary');
  assert.equal(get().summary.winner, 'A');
  assert.deepEqual(get().summary.add, { A: 4, B: 0 });
  space(run);
  space(run);
  space(run);
  assert.equal(get().phase, 'lobby');
  assert.equal(get().halfTime, false);
  assert.deepEqual(get().totalPoints, { A: 4, B: 0 });
});

test('End early by click: tie → both teams get 4 global points', () => {
  const { run, get } = start();
  pick(run, HISTORY, 0);
  act(run, 'correct');
  space(run);
  pick(run, HISTORY, 1); // B, 400
  act(run, 'wrong');
  buzz(run, 'A');
  act(run, 'wrong'); // B −200, A −100 → A 100, B −200
  space(run);
  pick(run, ECONOMICS, 1); // A 400 wrong → A −100
  act(run, 'wrong');
  buzz(run, 'B');
  act(run, 'correct'); // B +200 → B 0
  assert.deepEqual(get().formatPoints, { A: -100, B: 0 });
  space(run);
  pick(run, ECONOMICS, 0); // B 200 wrong → B −100
  act(run, 'wrong');
  act(run, 'noSteal');
  assert.deepEqual(get().formatPoints, { A: -100, B: -100 });
  run('core', 'endFormat');
  assert.equal(get().summary.winner, null);
  assert.deepEqual(get().summary.add, { A: 4, B: 4 });
});

test('Content check: all questions, answers, pictures and the animals', () => {
  const data = registry.module('board-meeting').checkView(content);
  assert.equal(data.categories.length, 5);
  assert.deepEqual(data.warnings, []);
  assert.ok(data.categories.every((c) => c.questions.every((q) => q.ok)));
  assert.ok(data.categories[LANDMARKS].questions.every((q) => q.imageOk));
  assert.deepEqual(data.categories[HISTORY].questions[2].alternatives, ['Andean', 'Moche', 'Tiwanaku']);
});

test('Missing picture: warning, placeholder on the TV, field still playable', () => {
  const mod = registry.module('board-meeting');
  const broken = {
    categories: [
      { name: 'Pics', type: 'image', questions: [{ value: 200, question: 'Where?', answer: 'Here', image: 'nope.jpg' }, { value: 400, question: '', answer: 'x' }] },
    ],
  };
  const s = mod.init(broken, { fail: (m) => { throw new Error(m); } });
  assert.equal(s.warnings.length, 3); // picture missing + incomplete field (+ its missing picture)
  assert.match(s.warnings.join(' '), /image file missing/);
  assert.match(s.warnings.join(' '), /not playable/);
  s.step = 'question';
  s.current = { c: 0, q: 0 };
  assert.equal(mod.view(s, 'screen').image, null);
  assert.equal(mod.view(s, 'screen').board[0].fields[1].used, true, 'broken field is shown as used');
});
