// Board Meeting – game logic (runs on the server)
//
// Knowledge board: 5 categories × 4 questions (200, 400, 600, 1000).
// The team whose turn it is names category and value, the host clicks the
// field. Right = full value, wrong / "don't know" = minus half the value.
// Then the other team may steal via its buzzer: right = plus half, wrong =
// minus a quarter, no steal = 0. The factors are in content.json ("factors").
// The team whose turn it is alternates strictly after every question.
//
// Category types: 'text' (question), 'image' (picture + question),
// 'drawing' (Animals: the host whispers the animal, a team member draws it –
// the animal never reaches the TV before the reveal).
//
// State:
//   categories – [{ name, type, questions: [{ value, question, answer,
//                  alternatives, hostNote, image, imageOk, animal, ok }] }]
//   factors    – { correct, wrong, stealCorrect, stealWrong }
//   warnings   – problems in content.json (host only)
//   used       – [{ c, q }] fields already played, in order
//   step       – 'board' | 'question' | 'steal' | 'stealAnswer' | 'reveal'
//   current    – { c, q } | null
//   turn       – team whose turn it is for the current question
//   pending    – { A, B }: points of the current question (booked at the reveal)
//   outcome    – how the question went (for the result line)
//   log        – [{ c, q, category, value, turn, outcome, A, B }]
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const IMAGES = fileURLToPath(new URL('./images/', import.meta.url));
const TEAMS = ['A', 'B'];
const TYPES = ['text', 'image', 'drawing'];
const IMAGE_NAME = /^[a-z0-9][a-z0-9._-]*\.(jpe?g|png|webp)$/i;
export const DEFAULT_FACTORS = { correct: 1, wrong: 0.5, stealCorrect: 0.5, stealWrong: 0.25 };

const other = (team) => (team === 'A' ? 'B' : 'A');
const imageExists = (name) => typeof name === 'string' && IMAGE_NAME.test(name) && existsSync(IMAGES + name);
const str = (v) => (typeof v === 'string' ? v.trim() : '');

function readFactors(f) {
  const out = {};
  for (const [key, fallback] of Object.entries(DEFAULT_FACTORS)) {
    const v = f?.[key];
    out[key] = typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10 ? v : fallback;
  }
  return out;
}

/** Points for a value and a factor – always a whole number. */
export const amount = (value, factor) => Math.round(value * factor);

/** Reads content.json → { categories, warnings } */
function readContent(content) {
  const warnings = [];
  const categories = (Array.isArray(content?.categories) ? content.categories : []).map((cat, c) => {
    const name = str(cat?.name) || `Category ${c + 1}`;
    const type = TYPES.includes(cat?.type) ? cat.type : 'text';
    if (!TYPES.includes(cat?.type)) warnings.push(`${name}: unknown type "${cat?.type}" – using "text"`);
    const questions = (Array.isArray(cat?.questions) ? cat.questions : []).map((q, i) => {
      const value = q?.value;
      const entry = {
        value: Number.isInteger(value) && value > 0 ? value : null,
        question: str(q?.question),
        answer: type === 'drawing' ? str(q?.animal) : str(q?.answer),
        alternatives: Array.isArray(q?.alternatives) ? q.alternatives.map(str).filter(Boolean) : [],
        hostNote: str(q?.hostNote) || null,
        image: type === 'image' ? str(q?.image) : null,
        imageOk: type === 'image' ? imageExists(str(q?.image)) : true,
        animal: type === 'drawing' ? str(q?.animal) : null,
      };
      const problems = [];
      if (!entry.value) problems.push('value missing');
      if (type !== 'drawing' && !entry.question) problems.push('question missing');
      if (!entry.answer) problems.push(type === 'drawing' ? 'animal missing' : 'answer missing');
      entry.ok = problems.length === 0;
      if (!entry.ok) warnings.push(`${name} #${i + 1}: ${problems.join(', ')} – field not playable`);
      if (type === 'image' && !entry.imageOk) warnings.push(`${name} ${entry.value ?? `#${i + 1}`}: image file missing (${entry.image || 'no file name'}) – the TV shows a placeholder`);
      return entry;
    });
    return { name, type, questions };
  });
  return { categories, warnings };
}

const field = (s, pos = s.current) => s.categories[pos.c].questions[pos.q];
const isUsed = (s, c, q) => s.used.some((u) => u.c === c && u.q === q);
const playableCount = (s) => s.categories.reduce((n, cat) => n + cat.questions.filter((q) => q.ok).length, 0);
const turnOnBoard = (s) => TEAMS[s.used.length % 2];

function finish(s, api, outcome) {
  const q = field(s);
  s.step = 'reveal';
  s.outcome = outcome;
  for (const t of TEAMS) if (s.pending[t] !== 0) api.addPoints(t, s.pending[t]);
  s.log.push({ c: s.current.c, q: s.current.q, category: s.categories[s.current.c].name, value: q.value, turn: s.turn, outcome, A: s.pending.A, B: s.pending.B });
  api.buzzer.reset();
  api.sound('reveal', { delay: 600 }); // after the correct / wrong sound, not on top of it
}

export default {
  init(content, api) {
    const { categories, warnings } = readContent(content);
    const s = {
      categories,
      factors: readFactors(content?.factors),
      warnings,
      used: [],
      step: 'board',
      current: null,
      turn: 'A',
      pending: { A: 0, B: 0 },
      outcome: null,
      log: [],
    };
    if (playableCount(s) === 0) api.fail('No playable questions – please fill in formats/board-meeting/content.json.');
    return s;
  },

  actions: {
    // Click in the host board
    pick(s, payload, api) {
      if (s.step !== 'board') api.fail('Finish the current question first.');
      const c = Number(payload?.c);
      const q = Number(payload?.q);
      const entry = s.categories[c]?.questions[q];
      if (!entry) api.fail('Unknown field.');
      if (!entry.ok) api.fail('This field is not playable (see the warnings).');
      if (isUsed(s, c, q)) api.fail('This field has already been played.');
      s.turn = turnOnBoard(s);
      s.used.push({ c, q });
      s.current = { c, q };
      s.step = 'question';
      s.pending = { A: 0, B: 0 };
      s.outcome = null;
      api.buzzer.reset();
      api.label(`${s.categories[c].name} ${entry.value} picked (${api.teams[s.turn]})`);
    },

    // R: right
    correct(s, payload, api) {
      const q = s.current ? field(s) : null;
      if (s.step === 'question') {
        s.pending[s.turn] += amount(q.value, s.factors.correct);
        api.sound('correct');
        finish(s, api, 'right');
        api.label(`Right: ${api.teams[s.turn]} +${s.pending[s.turn]}`);
      } else if (s.step === 'stealAnswer') {
        const thief = other(s.turn);
        s.pending[thief] += amount(q.value, s.factors.stealCorrect);
        api.sound('correct');
        finish(s, api, 'stealRight');
        api.label(`Steal right: ${api.teams[thief]} +${s.pending[thief]}`);
      } else {
        api.fail(s.step === 'steal' ? 'Nobody has buzzed for the steal yet.' : 'No answer to judge right now.');
      }
    },

    // F: wrong or "don't know"
    wrong(s, payload, api) {
      const q = s.current ? field(s) : null;
      if (s.step === 'question') {
        s.pending[s.turn] -= amount(q.value, s.factors.wrong);
        s.step = 'steal';
        api.buzzer.open([other(s.turn)]); // only the other team may buzz
        api.sound('wrong');
        api.label(`Wrong: ${api.teams[s.turn]} ${s.pending[s.turn]} – steal open for ${api.teams[other(s.turn)]}`);
      } else if (s.step === 'stealAnswer') {
        const thief = other(s.turn);
        s.pending[thief] -= amount(q.value, s.factors.stealWrong);
        api.sound('wrong');
        finish(s, api, 'stealWrong');
        api.label(`Steal wrong: ${api.teams[thief]} ${s.pending[thief]}`);
      } else {
        api.fail(s.step === 'steal' ? 'Nobody has buzzed for the steal yet – N ends without a steal.' : 'No answer to judge right now.');
      }
    },

    // N: end the steal phase without a steal (0 points for the other team)
    noSteal(s, payload, api) {
      if (s.step !== 'steal') api.fail('There is no steal phase right now.');
      finish(s, api, 'noSteal');
      api.label('No steal');
    },

    // Space: from the reveal back to the board – or the end of the game
    next(s, payload, api) {
      if (s.step === 'board') api.fail('Click a field in the board first.');
      if (s.step === 'question') api.fail('Judge the answer first: R (right) or F (wrong).');
      if (s.step === 'steal') api.fail('Steal phase: wait for the buzzer – or N for "No steal".');
      if (s.step === 'stealAnswer') api.fail('Judge the steal first: R (right) or F (wrong).');
      if (s.used.length >= playableCount(s)) return api.endFormat();
      s.step = 'board';
      s.current = null;
      s.outcome = null;
      api.label(`Back to the board (${api.teams[turnOnBoard(s)]}'s pick)`);
    },
  },

  // A buzz arrived (the core has already locked all buzzers). Only the other
  // team's buzzer is ever opened, so this is always the steal.
  onBuzz(s, team) {
    if (s.step !== 'steal' || team === s.turn) return;
    s.step = 'stealAnswer';
  },

  // Content check for the host: all questions with answers and images, plus the animals
  checkView(content) {
    const { categories, warnings } = readContent(content);
    return { factors: readFactors(content?.factors), categories, warnings };
  },

  view(s, role) {
    const host = role === 'host';
    const revealed = s.step === 'reveal';
    const inQuestion = s.step !== 'board' && s.current;
    const q = inQuestion ? field(s) : null;
    const cat = inQuestion ? s.categories[s.current.c] : null;
    const base = {
      step: s.step,
      turn: s.step === 'board' ? turnOnBoard(s) : s.turn,
      board: s.categories.map((c, ci) => ({
        name: c.name,
        fields: c.questions.map((f, qi) => ({ value: f.value, used: isUsed(s, ci, qi) || !f.ok })),
      })),
      usedCount: s.used.length,
      total: playableCount(s),
      current: inQuestion ? { ...s.current, category: cat.name, type: cat.type, value: q.value } : null,
      // The question for the TV – the animal never, the answer only at the reveal
      question: inQuestion && cat.type !== 'drawing' ? q.question : null,
      image: inQuestion && cat.type === 'image' ? (q.imageOk ? q.image : null) : null,
      answer: inQuestion && (host || revealed) ? q.answer : null,
      outcome: revealed ? s.outcome : null,
      result: revealed ? { ...s.pending } : null,
    };
    if (!host) return base;
    return {
      ...base,
      alternatives: q?.alternatives ?? [],
      hostNote: q?.hostNote ?? null,
      animal: q?.animal ?? null,
      imageFile: q?.image ?? null,
      imageOk: q?.imageOk ?? true,
      pending: s.pending,
      factors: s.factors,
      warnings: s.warnings,
      log: s.log,
    };
  },
};
