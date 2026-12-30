// Survey Says – game logic (runs on the server)
//
// Family-Feud style final without multiplier, fast money or timer. Every round
// has a survey question with 7 or 8 answers whose points add up to 100.
// Whether a spoken answer matches an answer on the board is decided by the
// host alone.
//
// One round:
//   ready      – "Round 3 of 11 · Face-off" (question hidden). Space opens it.
//   faceoff    – question on the TV, both buzzers open. The team that buzzes
//                first answers, then the other one (no buzzer). The host
//                reveals the matching answer (points go into the bank) or
//                presses X (big X, does NOT count as a strike).
//                The face-off winner follows automatically:
//                  · the first answer is the top answer      → first team
//                  · first lower answer, then X             → first team
//                  · first X, then any answer               → second team
//                  · both answers: the higher one wins (same points → the
//                    host decides with Q / P)
//                  · both X → the buzzers open again by themselves
//                The host can always pick the winner by hand (Q / P) or
//                reopen the buzzers (B).
//   playOrPass – the winner says "Play" or "Pass"; the host picks the team
//                that plays.
//   playing    – reveal answers (points into the bank) or X = strike.
//                All answers revealed → the bank goes to the playing team.
//                3 strikes → steal.
//   steal      – the other team gives exactly one answer. Revealed → points
//                into the bank, the whole bank goes to the stealing team.
//                X → the bank goes to the playing team.
//   roundEnd   – who gets the bank. The remaining answers can be revealed
//                (dimmed, no points). Space: next round / end of the game.
//
// State:
//   rounds   – [{ question, answers: [{ text, points, alternatives }], sum }]
//   warnings – problems in content.json (host only)
//   index    – current round
//   step     – see above
//   revealed – per answer: null | 'board' (revealed, scored) | 'rest' (revealed after the round)
//   bank     – points in the bank of this round
//   strikes  – 0–3 (playing phase)
//   xCount   – every X of this round (the TV flashes the big X when it grows)
//   faceoff  – { buzzed: team | null, answers: number of face-off answers since the last opening,
//                first: null | 'x' | slot of the first answer }
//   faceoffWinner, playing – teams (null until chosen)
//   result   – { team, amount, how } at the end of the round
//   results  – [{ nr, question, team, amount, how }]
const TEAMS = ['A', 'B'];
export const MAX_ANSWERS = 8;
const MIN_ANSWERS = 1;

const other = (team) => (team === 'A' ? 'B' : 'A');
const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Reads content.json → { rounds, warnings } */
function readContent(content) {
  const warnings = [];
  const rounds = [];
  (Array.isArray(content?.rounds) ? content.rounds : []).forEach((r, i) => {
    const question = str(r?.question);
    const answers = (Array.isArray(r?.answers) ? r.answers : [])
      .map((a) => ({
        text: str(a?.text),
        points: Number.isInteger(a?.points) && a.points > 0 && a.points <= 100 ? a.points : null,
        alternatives: (Array.isArray(a?.alternatives) ? a.alternatives : []).map(str).filter(Boolean),
      }))
      .filter((a) => a.text || a.points);
    const problems = [];
    if (!question) problems.push('question missing');
    if (answers.length < MIN_ANSWERS) problems.push('no answers');
    if (answers.length > MAX_ANSWERS) problems.push(`more than ${MAX_ANSWERS} answers`);
    if (answers.some((a) => !a.text || !a.points)) problems.push('an answer without text or points');
    if (problems.length) {
      warnings.push(`Round ${i + 1}: ${problems.join(', ')} – skipped`);
      return;
    }
    const sum = answers.reduce((n, a) => n + a.points, 0);
    if (sum !== 100) warnings.push(`Round ${i + 1}: the points add up to ${sum}, not 100`);
    rounds.push({ question, answers, sum });
  });
  return { rounds, warnings };
}

function freshRound(s) {
  s.step = 'ready';
  s.revealed = Array(s.rounds[s.index].answers.length).fill(null);
  s.bank = 0;
  s.strikes = 0;
  s.xCount = 0;
  s.faceoff = newFaceoff();
  s.faceoffWinner = null;
  s.playing = null;
  s.result = null;
}

const newFaceoff = () => ({ buzzed: null, answers: 0, first: null });
const round = (s) => s.rounds[s.index];
const allRevealed = (s) => s.revealed.every(Boolean);
/** Who answers in the face-off right now: first the buzzing team, then the other one */
function faceoffAnswering(s) {
  const f = s.faceoff;
  if (!f.buzzed || f.answers >= 2) return null;
  return f.answers === 0 ? f.buzzed : other(f.buzzed);
}

/** The face-off is decided: the winner says "Play" or "Pass". Returns the label text. */
function winFaceoff(s, api, team, why) {
  s.faceoffWinner = team;
  s.step = 'playOrPass';
  api.buzzer.reset();
  return `${api.teams[team]} wins the face-off (${why})`;
}

/** Highest points among the answers still hidden (incl. the one being revealed) */
function bestHidden(s) {
  return Math.max(...round(s).answers.filter((_, i) => !s.revealed[i]).map((a) => a.points));
}

function endRound(s, api, team, how) {
  const amount = s.bank;
  if (amount) api.addPoints(team, amount);
  s.result = { team, amount, how };
  s.results.push({ nr: s.index + 1, question: round(s).question, team, amount, how });
  s.step = 'roundEnd';
  api.buzzer.reset();
  api.sound('roundEnd', { delay: 900 });
}

function readSlot(s, payload, api) {
  const slot = payload?.slot;
  if (!Number.isInteger(slot) || slot < 0 || slot >= s.revealed.length) api.fail('Unknown answer.');
  if (s.revealed[slot]) api.fail(`Answer ${slot + 1} is already revealed.`);
  return slot;
}

export default {
  init(content, api) {
    const { rounds, warnings } = readContent(content);
    if (rounds.length === 0) api.fail('No playable rounds – please fill in formats/survey-says/content.json.');
    const s = { rounds, warnings, index: 0, results: [] };
    freshRound(s);
    return s;
  },

  actions: {
    // Space: open the face-off · next round · end of the game
    next(s, payload, api) {
      switch (s.step) {
        case 'ready':
          s.step = 'faceoff';
          s.faceoff = newFaceoff();
          api.buzzer.open(['A', 'B']);
          api.label(`Round ${s.index + 1}: face-off, buzzers open`);
          return;
        case 'faceoff':
          api.fail('Face-off: reveal an answer (1–8) or X – the face-off winner follows automatically (or Q / P).');
          break;
        case 'playOrPass':
          api.fail('Play or pass: pick the team that plays.');
          break;
        case 'playing':
          api.fail('Round running: reveal an answer (1–8) or X for a strike.');
          break;
        case 'steal':
          api.fail('Steal: reveal the answer (1–8) or X.');
          break;
        case 'roundEnd':
          if (s.index + 1 >= s.rounds.length) return api.endFormat();
          s.index += 1;
          freshRound(s);
          api.label(`Round ${s.index + 1} ready`);
          return;
      }
    },

    // 1–8 or a click: reveal an answer
    reveal(s, payload, api) {
      if (s.step === 'roundEnd') api.fail('The round is over – "Reveal the rest" shows the remaining answers.');
      if (s.step === 'ready') api.fail('Open the face-off first (Space).');
      if (s.step === 'playOrPass') api.fail('Pick the team that plays first.');
      const slot = readSlot(s, payload, api);
      const answer = round(s).answers[slot];
      if (s.step === 'faceoff') {
        const team = faceoffAnswering(s);
        if (!team) api.fail(s.faceoff.buzzed ? 'Both have answered – pick the face-off winner or reopen the buzzers.' : 'Wait for the buzzer first.');
        const f = s.faceoff;
        const top = answer.points >= bestHidden(s);
        s.revealed[slot] = 'board';
        s.bank += answer.points;
        f.answers += 1;
        api.sound('reveal');
        let msg = `Face-off ${api.teams[team]}: "${answer.text}" (${answer.points})`;
        if (f.answers === 1) {
          f.first = slot;
          if (top) msg += ` – ${winFaceoff(s, api, team, 'top answer')}`;
        } else if (f.first === 'x') {
          msg += ` – ${winFaceoff(s, api, team, `${api.teams[other(team)]} missed`)}`;
        } else if (!Number.isInteger(f.first)) {
          msg += ' – pick the face-off winner (Q / P)';
        } else {
          const firstPoints = round(s).answers[f.first].points;
          if (answer.points > firstPoints) msg += ` – ${winFaceoff(s, api, team, 'higher answer')}`;
          else if (answer.points < firstPoints) msg += ` – ${winFaceoff(s, api, other(team), 'higher answer')}`;
          else msg += ' – same points: pick the face-off winner (Q / P)';
        }
        api.label(msg);
        return;
      }
      s.revealed[slot] = 'board';
      s.bank += answer.points;
      if (s.step === 'steal') {
        const thief = other(s.playing);
        api.sound('correct');
        endRound(s, api, thief, 'stolen');
        api.label(`Steal: "${answer.text}" – ${api.teams[thief]} takes the bank (${s.result.amount})`);
        return;
      }
      api.sound('reveal');
      if (allRevealed(s)) {
        endRound(s, api, s.playing, 'cleared');
        api.label(`"${answer.text}" – board cleared, ${api.teams[s.playing]} takes the bank (${s.result.amount})`);
        return;
      }
      api.label(`"${answer.text}" (${answer.points}) – bank ${s.bank}`);
    },

    // X: wrong – in the face-off only the big X, in the round a strike
    strike(s, payload, api) {
      if (s.step === 'faceoff') {
        const team = faceoffAnswering(s);
        if (!team) api.fail(s.faceoff.buzzed ? 'Both have answered – pick the face-off winner or reopen the buzzers.' : 'Wait for the buzzer first.');
        const f = s.faceoff;
        f.answers += 1;
        s.xCount += 1;
        api.sound('strike');
        let msg = `Face-off ${api.teams[team]}: not on the board`;
        if (f.answers === 1) {
          f.first = 'x';
        } else if (f.first === 'x') {
          // Nobody hit the board: the buzzers open again by themselves
          s.faceoff = newFaceoff();
          api.buzzer.open(['A', 'B']);
          msg += ' – nobody on the board, buzzers open again';
        } else if (Number.isInteger(f.first)) {
          msg += ` – ${winFaceoff(s, api, other(team), 'only answer on the board')}`;
        } else {
          msg += ' – pick the face-off winner (Q / P)';
        }
        api.label(msg);
        return;
      }
      if (s.step === 'playing') {
        s.strikes += 1;
        s.xCount += 1;
        api.sound('strike');
        if (s.strikes >= 3) {
          s.step = 'steal';
          api.label(`Strike 3 – ${api.teams[other(s.playing)]} can steal`);
        } else {
          api.label(`Strike ${s.strikes}`);
        }
        return;
      }
      if (s.step === 'steal') {
        s.xCount += 1;
        api.sound('strike');
        endRound(s, api, s.playing, 'kept');
        api.label(`Steal failed – ${api.teams[s.playing]} keeps the bank (${s.result.amount})`);
        return;
      }
      api.fail('No answer to judge right now.');
    },

    // B: both missed the board in the face-off – buzzers open again
    reopen(s, payload, api) {
      if (s.step !== 'faceoff') api.fail('The buzzers can only be reopened in the face-off.');
      s.faceoff = newFaceoff();
      api.buzzer.open(['A', 'B']);
      api.label('Face-off: buzzers open again');
    },

    // Q / P: the host picks the face-off winner by hand (or corrects the automatic one)
    faceoffWinner(s, payload, api) {
      if (s.step !== 'faceoff' && s.step !== 'playOrPass') api.fail('There is no face-off running.');
      const team = payload?.team;
      if (!TEAMS.includes(team)) api.fail('Unknown team.');
      if (s.step === 'playOrPass' && s.faceoffWinner === team) return;
      s.faceoffWinner = team;
      s.step = 'playOrPass';
      api.buzzer.reset();
      api.label(`Face-off won by ${api.teams[team]} – play or pass?`);
    },

    // D / K: the team that plays (after "Play" or "Pass")
    play(s, payload, api) {
      if (s.step !== 'playOrPass') api.fail('Pick the face-off winner first.');
      const team = payload?.team;
      if (!TEAMS.includes(team)) api.fail('Unknown team.');
      s.playing = team;
      s.strikes = 0;
      s.step = 'playing';
      api.label(`${api.teams[team]} plays${team === s.faceoffWinner ? '' : ' (passed)'}`);
      if (allRevealed(s)) {
        endRound(s, api, team, 'cleared');
      }
    },

    // V: after the round – show the remaining answers (dimmed, no points)
    revealRest(s, payload, api) {
      if (s.step !== 'roundEnd') api.fail('The remaining answers can only be shown after the round.');
      if (allRevealed(s)) api.fail('All answers are already revealed.');
      s.revealed = s.revealed.map((r) => r ?? 'rest');
      api.sound('reveal');
      api.label('Remaining answers revealed');
    },
  },

  // A buzz arrived (the core has already locked both buzzers)
  onBuzz(s, team) {
    if (s.step !== 'faceoff' || s.faceoff.buzzed) return;
    s.faceoff.buzzed = team;
  },

  // Content check for the host: all rounds with answers, points and variants
  checkView(content) {
    return readContent(content);
  },

  view(s, role) {
    const host = role === 'host';
    const r = round(s);
    const open = s.step !== 'ready';
    const base = {
      step: s.step,
      nr: s.index + 1,
      total: s.rounds.length,
      question: open ? r.question : null,
      count: r.answers.length,
      // The TV only gets an answer once it is revealed
      slots: r.answers.map((a, i) => (s.revealed[i] ? { text: a.text, points: a.points, state: s.revealed[i] } : null)),
      bank: s.bank,
      strikes: s.strikes,
      xCount: s.xCount,
      buzzed: s.step === 'faceoff' ? s.faceoff.buzzed : null,
      answering: s.step === 'faceoff' ? faceoffAnswering(s) : null,
      faceoffWinner: s.faceoffWinner,
      playing: s.playing,
      result: s.result,
    };
    if (!host) return base;
    const next = s.rounds[s.index + 1] ?? null;
    return {
      ...base,
      question: r.question,
      answers: r.answers.map((a, i) => ({ ...a, state: s.revealed[i] })),
      faceoffAnswers: s.faceoff.answers,
      faceoffFirst: s.step === 'faceoff' ? s.faceoff.first ?? null : null,
      next: next ? { question: next.question } : null,
      warnings: s.warnings,
      results: s.results,
    };
  },
};
