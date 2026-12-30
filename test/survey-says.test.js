// Tests for the game "Survey Says" with the real registry.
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
const engine = createEngine(registry, { globalPoints: { 'survey-says': 6 }, halfTimeAfterGame: 3 });
const content = registry.loadContent('survey-says');
const mod = registry.module('survey-says');

function start() {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  const run = (scope, name, payload) => {
    const r = engine.dispatch(s, { scope, name, payload });
    s = r.state;
    return r;
  };
  run('core', 'startFormat', { id: 'survey-says' });
  run('core', 'next'); // intro → game
  return { run, get: () => s, screen: () => engine.view(s, 'screen').format, host: () => engine.view(s, 'host').format };
}
const space = (run) => run('core', 'next');
const act = (run, name, payload) => run('format', name, payload);
const reveal = (run, slot) => act(run, 'reveal', { slot });
const strike = (run) => act(run, 'strike');
const buzz = (run, team) => run('core', 'buzz', { team, source: 'key' });
const sounds = (r) => r.effects.filter((e) => e.sound).map((e) => e.sound);

/** Face-off: A buzzes and hits the top answer (wins automatically) and plays */
function faceoffAPlays(run) {
  space(run); // open the face-off
  buzz(run, 'A');
  reveal(run, 0);
  act(run, 'play', { team: 'A' });
}

test('Registry: Survey Says is playable as game 6 in blue; 11 rounds, each exactly 100 points', () => {
  const entry = registry.get('survey-says');
  assert.equal(entry.playable, true);
  assert.equal(entry.color, '#2C4BA8');
  assert.equal(registry.order.findIndex((f) => f.id === 'survey-says'), 5);
  const data = mod.checkView(content);
  assert.deepEqual(data.warnings, []);
  assert.equal(data.rounds.length, 11);
  for (const [i, r] of data.rounds.entries()) {
    assert.equal(r.answers.reduce((n, a) => n + a.points, 0), 100, `round ${i + 1}`);
    assert.ok(r.answers.length === 7 || r.answers.length === 8, `round ${i + 1}: 7 or 8 answers`);
  }
  assert.equal(data.rounds[0].question, 'Name a country you would emigrate to.');
  assert.deepEqual(data.rounds[10].answers.map((a) => a.text).slice(0, 2), ['Nicotine / smoking', 'Drugs']);
  // Pizza: pepperoni means the sausage – grouped with salami
  assert.equal(data.rounds[7].question, 'Name a pizza topping.');
  assert.equal(data.rounds[7].answers[1].text, 'Salami / pepperoni');
  assert.deepEqual(data.rounds[7].answers[4].alternatives, ['peppers', 'jalapeños']);
});

test('Content check warns when a round does not add up to 100', () => {
  const broken = structuredClone(content);
  broken.rounds[2].answers[0].points = 40;
  const data = mod.checkView(broken);
  assert.deepEqual(data.warnings, ['Round 3: the points add up to 97, not 100']);
  assert.equal(data.rounds[2].sum, 97);
});

test('Intro: GAME 06 with exactly the two rule lines', () => {
  let s = createInitialState({ teams: { A: 'Red', B: 'Blue' } });
  s = engine.dispatch(s, { scope: 'core', name: 'startFormat', payload: { id: 'survey-says' } }).state;
  const v = engine.view(s, 'screen');
  assert.equal(v.current.number, 6);
  assert.deepEqual(v.current.rules, ['Guess the most popular answers from our campus survey.', 'Three strikes and the other team can steal the bank.']);
});

test('Face-off with the top answer → play → board cleared → bank to the playing team', () => {
  const { run, get, screen } = start();
  assert.equal(screen().step, 'ready');
  assert.equal(screen().question, null, 'the question stays hidden until Space');
  space(run);
  assert.equal(screen().question, 'Name a country you would emigrate to.');
  assert.deepEqual(get().buzzer.open, { A: true, B: true });
  assert.throws(() => reveal(run, 0), /Wait for the buzzer/);
  const b = buzz(run, 'B');
  assert.deepEqual(sounds(b), ['buzz']);
  assert.equal(screen().buzzed, 'B');
  assert.equal(screen().answering, 'B');
  const top = reveal(run, 0);
  assert.deepEqual(sounds(top), ['reveal']);
  assert.equal(screen().bank, 29);
  // Top answer: B wins the face-off right away, A does not answer
  assert.equal(screen().step, 'playOrPass');
  assert.equal(screen().faceoffWinner, 'B');
  assert.match(top.label, /Blue wins the face-off \(top answer\)/);
  assert.deepEqual(get().buzzer.open, { A: false, B: false });
  act(run, 'play', { team: 'B' });
  assert.equal(screen().playing, 'B');
  for (let i = 1; i < 6; i++) reveal(run, i);
  assert.equal(screen().step, 'playing');
  const last = reveal(run, 6);
  assert.deepEqual(sounds(last), ['reveal', 'roundEnd']);
  assert.equal(screen().step, 'roundEnd');
  assert.deepEqual(screen().result, { team: 'B', amount: 100, how: 'cleared' });
  assert.deepEqual(get().formatPoints, { A: 0, B: 100 });
});

test('Face-off: two X (no strikes) reopen the buzzers by themselves; lower answer + X → first team; pass', () => {
  const { run, get, screen } = start();
  space(run);
  buzz(run, 'A');
  const x1 = strike(run);
  assert.deepEqual(sounds(x1), ['strike']);
  assert.equal(screen().answering, 'B', 'the other team answers without a buzzer');
  assert.equal(engine.view(get(), 'host').format.faceoffFirst, 'x');
  assert.deepEqual(get().buzzer.open, { A: false, B: false });
  const x2 = strike(run);
  assert.deepEqual(sounds(x2), ['strike']);
  assert.equal(screen().strikes, 0, 'an X in the face-off is not a strike');
  assert.equal(screen().xCount, 2);
  assert.equal(screen().step, 'faceoff');
  assert.equal(screen().buzzed, null);
  assert.deepEqual(get().buzzer.open, { A: true, B: true }, 'nobody on the board → buzzers open again');
  assert.throws(() => reveal(run, 1), /Wait for the buzzer/);
  buzz(run, 'B');
  reveal(run, 3); // Canada 11 – not the top answer
  assert.equal(screen().step, 'faceoff');
  assert.equal(screen().answering, 'A');
  strike(run); // A: miss → B wins automatically
  assert.equal(screen().step, 'playOrPass');
  assert.equal(screen().faceoffWinner, 'B');
  assert.equal(screen().xCount, 3);
  act(run, 'play', { team: 'A' }); // B passes
  assert.equal(screen().playing, 'A');
  assert.equal(screen().bank, 11);
  assert.equal(screen().strikes, 0);
});

test('Face-off, both answer: the higher answer wins (either order); first X + any answer → second team', () => {
  // A buzzes: Portugal 10, then B: Canada 11 → B
  let g = start();
  space(g.run);
  buzz(g.run, 'A');
  reveal(g.run, 4);
  const r = reveal(g.run, 3);
  assert.equal(g.screen().faceoffWinner, 'B');
  assert.match(r.label, /Blue wins the face-off \(higher answer\)/);
  assert.equal(g.screen().bank, 21);
  // A buzzes: Canada 11, then B: Portugal 10 → A
  g = start();
  space(g.run);
  buzz(g.run, 'A');
  reveal(g.run, 3);
  reveal(g.run, 4);
  assert.equal(g.screen().faceoffWinner, 'A');
  // A buzzes: X, then B: the lowest answer (8) → B
  g = start();
  space(g.run);
  buzz(g.run, 'A');
  strike(g.run);
  reveal(g.run, 6);
  assert.equal(g.screen().step, 'playOrPass');
  assert.equal(g.screen().faceoffWinner, 'B');
  assert.equal(g.screen().bank, 8);
});

test('Face-off: same points → the host decides; Q / P corrects an automatic winner', () => {
  const { run, screen, host } = start();
  // Round 2 (ice cream): answers 2 and 3 both have 16 points
  faceoffAPlays(run);
  for (let i = 0; i < 4; i++) strike(run);
  space(run);
  space(run);
  buzz(run, 'B');
  reveal(run, 1);
  const r = reveal(run, 2);
  assert.match(r.label, /same points/);
  assert.equal(screen().step, 'faceoff');
  assert.equal(screen().answering, null);
  assert.throws(() => strike(run), /Both have answered/);
  act(run, 'faceoffWinner', { team: 'A' });
  assert.equal(screen().faceoffWinner, 'A');
  assert.equal(screen().step, 'playOrPass');
  // Correction in "play or pass": Q / P switch the winner, the same team again changes nothing
  act(run, 'faceoffWinner', { team: 'B' });
  assert.equal(host().faceoffWinner, 'B');
  assert.equal(act(run, 'faceoffWinner', { team: 'B' }).changed, false);
  act(run, 'play', { team: 'B' });
  assert.throws(() => act(run, 'faceoffWinner', { team: 'A' }), /no face-off/);
});

test('Face-off: with two equal top answers either one wins right away', () => {
  const { run, screen } = start();
  // Rounds 1–3 quickly, then round 4 (drinks): 27 and 27 on top
  for (let i = 0; i < 3; i++) {
    faceoffAPlays(run);
    for (let k = 0; k < 4; k++) strike(run);
    space(run);
  }
  space(run);
  assert.equal(screen().question, 'Name a fun non-alcoholic drink.');
  buzz(run, 'B');
  reveal(run, 1); // the second 27
  assert.equal(screen().step, 'playOrPass');
  assert.equal(screen().faceoffWinner, 'B');
});

test('3 strikes → steal right: the stealing team takes the whole bank incl. the steal answer', () => {
  const { run, get, screen } = start();
  faceoffAPlays(run); // bank 29
  reveal(run, 1); // 21 → 50
  strike(run);
  strike(run);
  assert.equal(screen().strikes, 2);
  strike(run);
  assert.equal(screen().step, 'steal');
  assert.throws(() => act(run, 'revealRest'), /after the round/);
  const r = reveal(run, 2); // Denmark 13 → 63 to B
  assert.deepEqual(sounds(r), ['correct', 'roundEnd']);
  assert.deepEqual(screen().result, { team: 'B', amount: 63, how: 'stolen' });
  assert.deepEqual(get().formatPoints, { A: 0, B: 63 });
});

test('3 strikes → steal wrong: the playing team keeps the bank; then reveal the rest (no points)', () => {
  const { run, get, screen } = start();
  faceoffAPlays(run);
  strike(run);
  strike(run);
  strike(run);
  const r = strike(run);
  assert.deepEqual(sounds(r), ['strike', 'roundEnd']);
  assert.deepEqual(screen().result, { team: 'A', amount: 29, how: 'kept' });
  act(run, 'revealRest');
  assert.ok(screen().slots.every(Boolean));
  assert.deepEqual(screen().slots.map((x) => x.state), ['board', 'rest', 'rest', 'rest', 'rest', 'rest', 'rest']);
  assert.deepEqual(get().formatPoints, { A: 29, B: 0 });
  assert.throws(() => act(run, 'revealRest'), /already revealed/);
  space(run);
  assert.equal(screen().nr, 2);
  assert.equal(screen().step, 'ready');
  assert.deepEqual(screen().slots, Array(8).fill(null));
});

test('The TV never gets hidden answers', () => {
  const { run, screen, host } = start();
  faceoffAPlays(run);
  const tv = JSON.stringify(screen());
  for (const a of content.rounds[0].answers.slice(1)) assert.ok(!tv.includes(a.text), `${a.text} leaked`);
  assert.equal(host().answers.length, 7);
  assert.equal(screen().count, 7);
  assert.equal('answers' in screen(), false);
});

test('Undo takes back every action (also after a restart)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ss-'));
  try {
    const config = { teams: { A: 'Red', B: 'Blue' } };
    let store = createStore({ dataDir: dir, engine, config });
    const send = (scope, name, payload) => store.dispatch({ scope, name, payload });
    send('core', 'startFormat', { id: 'survey-says' });
    send('core', 'next');
    const history = [];
    const step = (scope, name, payload) => {
      history.push(JSON.stringify(store.state));
      send(scope, name, payload);
    };
    step('core', 'next'); // face-off open
    step('core', 'buzz', { team: 'A', source: 'key' });
    step('format', 'strike');
    step('format', 'strike'); // both missed → buzzers open again
    step('core', 'buzz', { team: 'B', source: 'key' });
    step('format', 'reveal', { slot: 3 });
    step('format', 'reopen'); // by hand
    step('core', 'buzz', { team: 'B', source: 'key' });
    step('format', 'reveal', { slot: 0 }); // top answer → B wins the face-off
    step('format', 'faceoffWinner', { team: 'A' }); // correction by hand
    step('format', 'play', { team: 'B' }); // A passes
    step('format', 'reveal', { slot: 1 });
    step('format', 'strike');
    step('format', 'strike');
    step('format', 'strike');
    step('format', 'reveal', { slot: 2 }); // steal → bank to A
    step('format', 'revealRest');
    step('core', 'next'); // round 2
    assert.deepEqual(store.state.formatPoints, { A: 74, B: 0 });
    store = createStore({ dataDir: dir, engine, config });
    assert.equal(store.restored, true);
    for (let i = history.length - 1; i >= 0; i--) {
      send('core', 'undo');
      assert.equal(JSON.stringify(store.state), history[i], `undo step ${i}`);
    }
    assert.equal(engine.view(store.state, 'screen').format.step, 'ready');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Space only moves on where it should; after 11 rounds the game ends, winner gets 6 global points', () => {
  const { run, get, screen } = start();
  for (let i = 0; i < 11; i++) {
    faceoffAPlays(run);
    assert.throws(() => space(run), /Round running/);
    strike(run);
    strike(run);
    strike(run);
    strike(run); // steal fails → A keeps the top answer
    space(run);
  }
  assert.equal(get().phase, 'summary');
  assert.equal(get().summary.winner, 'A');
  assert.deepEqual(get().summary.add, { A: 6, B: 0 });
  assert.ok(get().summary.formatPoints.A > 300 && get().summary.formatPoints.B === 0);
});

test('End early by click: tie → both teams get 6 global points', () => {
  const { run, get } = start();
  faceoffAPlays(run); // A 29 after steal fails
  for (let i = 0; i < 4; i++) strike(run);
  space(run);
  space(run);
  buzz(run, 'B');
  reveal(run, 0); // round 2: Chocolate 27 → B wins the face-off
  act(run, 'play', { team: 'B' });
  reveal(run, 7); // Yogurt 3 → 30
  for (let i = 0; i < 3; i++) strike(run);
  reveal(run, 6); // steal: Mango 6 → 36 to A
  assert.deepEqual(get().formatPoints, { A: 65, B: 0 });
  run('core', 'adjustPoints', { team: 'B', delta: 65 });
  run('core', 'endFormat');
  assert.equal(get().summary.winner, null);
  assert.deepEqual(get().summary.add, { A: 6, B: 6 });
});
