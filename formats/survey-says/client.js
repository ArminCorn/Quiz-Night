// Survey Says – screen view and host controls (runs in the browser)
import { fitText, h, replay, setText } from '@core/dom.js';
import './format.css';

const TEAMS = ['A', 'B'];
const SLOTS = 8; // the board always has 8 places; unused ones stay empty
const BANNER_DELAY = 700; // round-end banner after the flip / the X
const BANNER_MS = 3100;
const SCORE_DELAY = 2600; // the score bug counts once the banner has been read

const other = (team) => (team === 'A' ? 'B' : 'A');

const PHASES = [
  ['faceoff', 'Face-off'],
  ['playOrPass', 'Play or pass'],
  ['playing', 'Playing'],
  ['steal', 'Steal'],
  ['roundEnd', 'Round end'],
];
const HOW = { cleared: 'board cleared', stolen: 'stolen', kept: 'steal failed' };

export default {
  buzzer: true,

  lowerThird(fv) {
    return fv ? `Round ${fv.nr} of ${fv.total}` : null;
  },

  // The score counts once the round-end banner is on the TV
  scoreDelay(fv, prevFv) {
    return prevFv && prevFv.nr === fv?.nr && prevFv.step !== 'roundEnd' && fv.step === 'roundEnd' ? SCORE_DELAY : 0;
  },

  nextStep(fv, view) {
    if (!fv) return { label: 'Next step' };
    const T = view.teams;
    switch (fv.step) {
      case 'ready':
        return { label: `Open round ${fv.nr}: face-off`, detail: 'One player per team at the buzzers. Shows the question and opens both buzzers.' };
      case 'faceoff':
        return { label: 'Face-off running', detail: 'Reveal (1–8) or X – the face-off winner follows automatically · B reopens the buzzers · Q / P = pick by hand', disabled: true };
      case 'playOrPass':
        return { label: `${T[fv.faceoffWinner]}: play or pass?`, detail: `D = ${T.A} plays · K = ${T.B} plays`, disabled: true };
      case 'playing':
        return { label: `${T[fv.playing]} plays`, detail: 'Reveal (1–8) or X for a strike', disabled: true };
      case 'steal':
        return { label: `Steal: ${T[other(fv.playing)]}`, detail: 'One answer: reveal it (1–8) or X', disabled: true };
      case 'roundEnd':
        return fv.next
          ? { label: `On to round ${fv.nr + 1}`, detail: `"${fv.next.question}"` }
          : { label: 'End the game → game winner', detail: 'That was the last round. The standings follow.' };
      default:
        return { label: 'Next step' };
    }
  },

  shortcuts: [
    ...Array.from({ length: SLOTS }, (_, i) => ({
      key: String(i + 1),
      action: 'reveal',
      payload: { slot: i },
      keyLabel: '1–8',
      label: 'Reveal answer 1–8',
      legend: i === 0, // one line in the legend for all eight
    })),
    { key: 'x', action: 'strike', label: 'Wrong / strike' },
    { key: 'b', action: 'reopen', label: 'Face-off: reopen the buzzers' },
    { key: 'q', action: 'faceoffWinner', payload: { team: 'A' }, label: (v) => `Face-off winner: ${v.teams.A}` },
    { key: 'p', action: 'faceoffWinner', payload: { team: 'B' }, label: (v) => `Face-off winner: ${v.teams.B}` },
    { key: 'd', action: 'play', payload: { team: 'A' }, label: (v) => `${v.teams.A} plays` },
    { key: 'k', action: 'play', payload: { team: 'B' }, label: (v) => `${v.teams.B} plays` },
    { key: 'v', action: 'revealRest', label: 'Reveal the remaining answers (after the round)' },
  ],

  mountScreen,
  mountHost,
  mountCheck,
};

// ================================================================ Screen

function phaseText(fv, T) {
  switch (fv.step) {
    case 'faceoff':
      if (fv.answering) return `${T[fv.answering]} answers`;
      return fv.buzzed ? 'Face-off' : 'Face-off · buzz in!';
    case 'playOrPass':
      return `${T[fv.faceoffWinner]}: play or pass?`;
    case 'playing':
      return `${T[fv.playing]} plays`;
    case 'steal':
      return `Steal · ${T[other(fv.playing)]}`;
    case 'roundEnd':
      return fv.result.amount ? `${T[fv.result.team]} +${fv.result.amount}` : 'No points this round';
    default:
      return '';
  }
}

function mountScreen(root) {
  // ---- Before the face-off
  const rdKicker = h('div', { class: 'ss-rd-kicker label' });
  const ready = h('div', { class: 'ss-ready' }, rdKicker, h('div', { class: 'ss-rd-title display' }, 'Face-off'), h('div', { class: 'ss-rd-sub' }, 'One player per team to the buzzers'));

  // ---- Board
  const question = h('div', { class: 'ss-question display' });
  const bankNum = h('div', { class: 'ss-bank-num num' });
  const bank = h('div', { class: 'ss-bank' }, h('div', { class: 'ss-bank-label label' }, 'Bank'), bankNum);
  const phase = h('div', { class: 'ss-phase display' });
  const strikeEls = Array.from({ length: 3 }, () => h('div', { class: 'ss-strike display' }, 'X'));
  const strikes = h('div', { class: 'ss-strikes' }, strikeEls);
  const status = h('div', { class: 'ss-status' }, bank, phase, strikes);

  const slots = Array.from({ length: SLOTS }, (_, i) => {
    const text = h('span', { class: 'ss-slot-text' });
    const pts = h('span', { class: 'ss-slot-pts num' });
    const card = h(
      'div',
      { class: 'ss-card' },
      h('div', { class: 'ss-face ss-front' }, h('span', { class: 'ss-slot-nr num' }, String(i + 1))),
      h('div', { class: 'ss-face ss-back' }, text, pts),
    );
    const el = h('div', { class: 'ss-slot' }, card);
    return { el, card, text, pts, key: null };
  });
  // two columns: 1–4 left, 5–8 right
  const board = h('div', { class: 'ss-board' }, slots.map((s) => s.el));

  // ---- Overlays: who buzzed, big X, STEAL, round result
  const buzzName = h('span', { class: 'ss-buzz-name display' });
  const buzz = h('div', { class: 'ss-buzz', hidden: true }, buzzName, h('span', { class: 'ss-buzz-label label' }, 'buzzed first'));
  const xBox = h('div', { class: 'ss-x', 'aria-hidden': 'true' });
  const stealTeam = h('span', { class: 'ss-steal-team display' });
  const steal = h('div', { class: 'ss-steal', hidden: true }, h('span', { class: 'ss-steal-word display' }, 'Steal'), stealTeam);
  const bannerText = h('span', { class: 'ss-banner-text display' });
  const banner = h('div', { class: 'ss-banner', 'aria-hidden': 'true' }, bannerText);

  const play = h('div', { class: 'ss-play' }, question, status, board, buzz, steal, xBox, banner);
  const el = h('div', { class: 'ss-screen' }, ready, play);
  root.append(el);

  let bannerTimer = null;
  const fitQuestion = () => fitText(question, { max: 64, min: 34, maxHeight: 150, step: 2 });
  const fitPhase = () => fitText(phase, { max: 48, min: 22, step: 2 });
  for (const node of [xBox, banner]) node.addEventListener('animationend', () => node.classList.remove('is-playing'));

  return {
    update(fv, view, { animate, prev }) {
      if (!fv) return;
      const T = view.teams;
      const prevFv = prev?.phase === 'play' && prev.current?.id === view.current.id ? prev.format : null;
      const sameRound = prevFv?.nr === fv.nr;

      ready.hidden = fv.step !== 'ready';
      play.hidden = fv.step === 'ready';
      if (fv.step === 'ready') {
        setText(rdKicker, `Round ${fv.nr} of ${fv.total}`);
        clearTimeout(bannerTimer);
        banner.classList.remove('is-playing');
        xBox.classList.remove('is-playing');
        return;
      }

      // Question
      if (question.textContent !== fv.question) {
        setText(question, fv.question);
        fitQuestion();
        document.fonts?.ready.then(fitQuestion);
        if (animate && sameRound) replay(question, 'is-entering');
      }

      // Bank, phase, strikes
      setText(bankNum, String(fv.bank));
      bankNum.classList.toggle('is-long', String(fv.bank).length > 2);
      if (animate && sameRound && prevFv.bank !== fv.bank) replay(bankNum, 'is-bumping');
      const phaseStr = phaseText(fv, T);
      if (phase.textContent !== phaseStr) {
        setText(phase, phaseStr);
        fitPhase(); // long team names must not be cut off
        document.fonts?.ready.then(fitPhase);
      }
      phase.classList.toggle('is-steal', fv.step === 'steal');
      phase.classList.toggle('is-result', fv.step === 'roundEnd');
      strikeEls.forEach((x, i) => x.classList.toggle('is-on', i < fv.strikes));

      // Answer fields
      slots.forEach((s, i) => {
        const exists = i < fv.count;
        const data = exists ? fv.slots[i] : null;
        s.el.classList.toggle('is-empty', !exists);
        const key = data ? `${fv.nr}|${data.state}` : `${fv.nr}|hidden`;
        if (s.key === key) return;
        const wasHidden = !s.key || s.key.endsWith('|hidden') || !s.key.startsWith(`${fv.nr}|`);
        s.key = key;
        setText(s.text, data?.text ?? '');
        setText(s.pts, data ? String(data.points) : '');
        s.el.classList.toggle('is-rest', data?.state === 'rest');
        const flip = Boolean(data) && animate && sameRound && wasHidden;
        s.card.classList.toggle('no-anim', !flip);
        s.card.classList.toggle('is-open', Boolean(data));
        if (!flip) void s.card.offsetWidth; // apply without transition
        if (data) fitText(s.text, { max: 46, min: 24, step: 2 });
      });

      // Who buzzed first (face-off, until the first answer)
      const showBuzz = fv.step === 'faceoff' && fv.buzzed && fv.answering === fv.buzzed;
      if (showBuzz) {
        setText(buzzName, T[fv.buzzed]);
        buzz.hidden = false;
        if (animate && !(prevFv?.buzzed === fv.buzzed && prevFv?.answering === fv.answering)) replay(buzz, 'is-entering');
      } else {
        buzz.hidden = true;
      }

      // Big X (each X of the round; in the playing phase as many as strikes)
      if (animate && sameRound && fv.xCount > prevFv.xCount) {
        const n = prevFv.step === 'playing' ? Math.max(1, fv.strikes) : 1;
        xBox.replaceChildren(...Array.from({ length: n }, () => h('span', { class: 'display' }, 'X')));
        replay(xBox, 'is-playing');
      } else if (!animate) {
        xBox.classList.remove('is-playing');
      }

      // STEAL
      if (fv.step === 'steal') {
        setText(stealTeam, T[other(fv.playing)]);
        steal.hidden = false;
        if (animate && prevFv?.step !== 'steal') replay(steal, 'is-entering');
      } else {
        steal.hidden = true;
      }

      // Round result banner
      const justEnded = animate && sameRound && prevFv.step !== 'roundEnd' && fv.step === 'roundEnd';
      if (justEnded) {
        setText(bannerText, fv.result.amount ? `${T[fv.result.team]} +${fv.result.amount}` : 'No points');
        fitText(bannerText, { max: 110, min: 48 });
        clearTimeout(bannerTimer);
        bannerTimer = setTimeout(() => replay(banner, 'is-playing'), BANNER_DELAY);
      } else if (fv.step !== 'roundEnd' || !animate) {
        clearTimeout(bannerTimer);
        banner.classList.remove('is-playing');
      }
    },
    destroy() {
      clearTimeout(bannerTimer);
    },
  };
}

// ================================================================ Host

function mountHost(root, { send, buzz }) {
  const warn = h('details', { class: 'ss-h-warn' });
  const progress = h('div', { class: 'ss-h-label label' });
  const question = h('div', { class: 'ss-h-question' });
  const steps = PHASES.map(([key, label]) => ({ key, el: h('li', { class: 'ss-h-step' }, label) }));
  const hint = h('div', { class: 'ss-h-hint' });

  const answersBox = h('div', { class: 'ss-h-answers' });
  const bank = h('div', { class: 'ss-h-bank' });
  const buzzState = {};
  for (const team of TEAMS) buzzState[team] = h('div', { class: 'ss-h-buzz' });

  const btn = (label, key, onClick, cls = '') => {
    const b = h('button', { class: `btn ${cls}`, onClick }, label, key ? h('kbd', {}, key) : null);
    return b;
  };
  const btnStrike = btn('Wrong / strike', 'X', () => send('strike'), 'btn-big ss-h-strike');
  const btnReopen = btn('Reopen buzzers', 'B', () => send('reopen'));
  const btnRest = btn('Reveal the rest', 'V', () => send('revealRest'));
  const winBtn = { A: btn('', 'Q', () => send('faceoffWinner', { team: 'A' })), B: btn('', 'P', () => send('faceoffWinner', { team: 'B' })) };
  const playBtn = { A: btn('', 'D', () => send('play', { team: 'A' })), B: btn('', 'K', () => send('play', { team: 'B' })) };
  const buzzBtn = { A: btn('', null, () => buzz('A')), B: btn('', null, () => buzz('B')) };

  const score = h('div', { class: 'ss-h-score' });
  const nextLine = h('div', { class: 'ss-h-next' });
  const results = h('table', { class: 'ss-h-results' });
  const resultsBox = h('div', { class: 'ss-h-block' }, h('div', { class: 'ss-h-label label' }, 'Rounds so far'), results);

  root.append(
    warn,
    h('div', { class: 'ss-h-block' }, progress, question, h('ol', { class: 'ss-h-steps' }, steps.map((s) => s.el)), hint),
    h('div', { class: 'ss-h-block' }, h('div', { class: 'ss-h-label label' }, 'Answers – click or 1–8 to reveal'), answersBox),
    h('div', { class: 'ss-h-block ss-h-row' }, bank, buzzState.A, buzzState.B),
    h('div', { class: 'ss-h-buttons' }, btnStrike, btnReopen, winBtn.A, winBtn.B, playBtn.A, playBtn.B, btnRest, buzzBtn.A, buzzBtn.B),
    h('div', { class: 'ss-h-block' }, h('div', { class: 'ss-h-label label' }, 'Points'), score),
    h('div', { class: 'ss-h-block' }, h('div', { class: 'ss-h-label label' }, 'Up next'), nextLine),
    resultsBox,
  );

  let rowKey = null;
  let rows = [];

  return {
    update(fv, view) {
      if (!fv) return;
      const T = view.teams;

      // Warnings
      warn.hidden = fv.warnings.length === 0;
      const wkey = JSON.stringify(fv.warnings);
      if (fv.warnings.length && warn._key !== wkey) {
        warn._key = wkey;
        warn.replaceChildren(
          h('summary', {}, `${fv.warnings.length} ${fv.warnings.length === 1 ? 'warning' : 'warnings'} (see "Check content")`),
          h('ul', {}, fv.warnings.map((w) => h('li', {}, w))),
        );
      }

      setText(progress, `Round ${fv.nr} of ${fv.total}${fv.step === 'ready' ? ' – not opened yet' : ''}`);
      setText(question, fv.question);
      const idx = PHASES.findIndex(([k]) => k === fv.step);
      steps.forEach((s, i) => {
        s.el.className = `ss-h-step${i === idx ? ' is-current' : i < idx ? ' is-done' : ''}${s.key === 'steal' && idx === 4 && fv.result?.how === 'cleared' ? ' is-skipped' : ''}`;
      });
      let text = '';
      if (fv.step === 'ready') text = 'Call one player per team to the buzzers, then Space.';
      else if (fv.step === 'faceoff') {
        if (!fv.buzzed) text = 'Buzzers open – wait for the first buzz.';
        else if (fv.answering === fv.buzzed) text = `${T[fv.buzzed]} answers (buzzed first): reveal 1–8 or X. The top answer wins the face-off right away.`;
        else if (fv.answering && fv.faceoffFirst === 'x') text = `${T[fv.answering]} answers (no buzzer): any answer on the board wins the face-off. X → the buzzers open again.`;
        else if (fv.answering) text = `${T[fv.answering]} answers (no buzzer): a higher answer wins the face-off; a lower one or X → ${T[fv.buzzed]} wins.`;
        else text = 'Same points: you decide – Q / P. Or B reopens the buzzers.';
      } else if (fv.step === 'playOrPass') text = `${T[fv.faceoffWinner]} won the face-off – "Play" or "Pass"? D = ${T.A} plays, K = ${T.B} plays. (Wrong winner? Q / P corrects it, Z undoes.)`;
      else if (fv.step === 'playing') text = `${T[fv.playing]} plays. Strike ${fv.strikes} of 3.`;
      else if (fv.step === 'steal') text = `${T[other(fv.playing)]} may steal: exactly one answer. Reveal it (1–8) → they take the bank, X → ${T[fv.playing]} keeps it.`;
      else if (fv.step === 'roundEnd') text = `${fv.result.amount ? `${T[fv.result.team]} gets ${fv.result.amount}` : 'No points'} (${HOW[fv.result.how]}). V reveals the rest, Space: ${fv.next ? 'next round' : 'end of the game'}.`;
      setText(hint, text);

      // Answers
      const key = `${fv.nr}|${fv.answers.length}`;
      if (rowKey !== key) {
        rowKey = key;
        rows = fv.answers.map((a, i) => {
          const status = h('span', { class: 'ss-h-status label' });
          const el = h(
            'button',
            { class: 'ss-h-answer', onClick: () => send('reveal', { slot: i }) },
            h('kbd', {}, String(i + 1)),
            h('span', { class: 'ss-h-atext' }, a.text, a.alternatives.length ? h('span', { class: 'ss-h-alts' }, `also: ${a.alternatives.join(', ')}`) : null),
            h('span', { class: 'ss-h-apts num' }, String(a.points)),
            status,
          );
          return { el, status };
        });
        answersBox.replaceChildren(...rows.map((r) => r.el));
      }
      const canReveal = (fv.step === 'faceoff' && fv.answering) || fv.step === 'playing' || fv.step === 'steal';
      fv.answers.forEach((a, i) => {
        const r = rows[i];
        r.el.classList.toggle('is-board', a.state === 'board');
        r.el.classList.toggle('is-rest', a.state === 'rest');
        r.el.disabled = Boolean(a.state) || !canReveal;
        setText(r.status, a.state === 'board' ? 'revealed' : a.state === 'rest' ? 'shown after' : 'hidden');
      });

      // Bank, strikes, buzzers
      bank.replaceChildren(h('span', { class: 'label' }, 'Bank '), h('strong', { class: 'num' }, String(fv.bank)), h('span', { class: 'ss-h-x' }, `  ${'X'.repeat(fv.strikes)}${'·'.repeat(3 - fv.strikes)}`));
      for (const team of TEAMS) {
        let state = 'closed';
        let cls = '';
        if (fv.buzzed === team) [state, cls] = ['buzzed', 'is-buzzed'];
        else if (view.buzzer.open[team]) [state, cls] = ['open', 'is-open'];
        buzzState[team].className = `ss-h-buzz ${cls}`;
        buzzState[team].replaceChildren(h('strong', {}, T[team]), ` ${state}`);
      }

      // Buttons
      const faceoffWait = fv.step === 'faceoff';
      btnStrike.disabled = !((fv.step === 'faceoff' && fv.answering) || fv.step === 'playing' || fv.step === 'steal');
      btnReopen.disabled = !(faceoffWait && !view.buzzer.open.A && !view.buzzer.open.B);
      btnRest.disabled = !(fv.step === 'roundEnd' && fv.answers.some((a) => !a.state));
      for (const team of TEAMS) {
        winBtn[team].replaceChildren(`Face-off: ${T[team]} wins`, h('kbd', {}, team === 'A' ? 'Q' : 'P'));
        winBtn[team].disabled = !(fv.step === 'faceoff' || (fv.step === 'playOrPass' && fv.faceoffWinner !== team));
        playBtn[team].replaceChildren(`${T[team]} plays`, h('kbd', {}, team === 'A' ? 'D' : 'K'));
        playBtn[team].disabled = fv.step !== 'playOrPass';
        playBtn[team].classList.toggle('is-winner', fv.step === 'playOrPass' && fv.faceoffWinner === team);
        buzzBtn[team].replaceChildren(`Manual buzz ${T[team]}`);
        buzzBtn[team].disabled = !view.buzzer.open[team];
      }

      // Points, next, rounds so far
      setText(score, `Game: ${T.A} ${view.formatPoints.A} : ${view.formatPoints.B} ${T.B}`);
      setText(nextLine, fv.next ? `Round ${fv.nr + 1}: "${fv.next.question}"` : 'No more rounds – after this one the game ends.');
      resultsBox.hidden = fv.results.length === 0;
      results.replaceChildren(
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Question'), h('th', {}, 'Bank to'), h('th', { class: 'num' }, 'Bank')),
        ...fv.results.map((r) =>
          h('tr', {}, h('td', { class: 'num' }, String(r.nr)), h('td', {}, r.question), h('td', {}, `${T[r.team]} (${HOW[r.how]})`), h('td', { class: 'num' }, String(r.amount))),
        ),
      );
    },
  };
}

// ================================================================ Content check (host only)

function mountCheck(root, data) {
  const parts = [
    h('p', { class: 'hint ss-c-summary' }, `${data.rounds.length} rounds. Every round must add up to 100 points. Variants are a help for you only – never shown on the TV.`),
    data.warnings.length ? h('ul', { class: 'ss-c-warn' }, data.warnings.map((w) => h('li', {}, w))) : null,
    h(
      'ol',
      { class: 'ss-c-list' },
      data.rounds.map((r, i) =>
        h(
          'li',
          { class: `ss-c-round${r.sum !== 100 ? ' is-problem' : ''}` },
          h('div', { class: 'ss-c-head' }, h('span', { class: 'ss-c-nr num' }, String(i + 1).padStart(2, '0')), h('span', { class: 'ss-c-q' }, r.question), h('span', { class: 'ss-c-sum num' }, `Σ ${r.sum}`)),
          h(
            'ol',
            { class: 'ss-c-answers' },
            r.answers.map((a) => h('li', {}, h('span', {}, a.text), h('span', { class: 'num' }, String(a.points)), h('span', { class: 'ss-c-alts' }, a.alternatives.join(', ')))),
          ),
        ),
      ),
    ),
  ];
  root.append(...parts.filter(Boolean));
}
