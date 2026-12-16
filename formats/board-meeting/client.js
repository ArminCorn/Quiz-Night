// Board Meeting – screen view and host controls (runs in the browser)
import { fitText, h, replay, setText } from '@core/dom.js';
import './format.css';

const TEAMS = ['A', 'B'];
const SCORE_DELAY = 1600; // the score bug updates after the result line has appeared
const ZOOM_IN_MS = 720;
const ZOOM_OUT_MS = 420;
const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)'; // soft ease-in-out
// Size of the picture area on the question screen (stage pixels, see format.css)
const IMG_BOX = { w: 1560, h: 470 };
const MAX_UPSCALE = 2; // small pictures are enlarged at most 2× (no visible mush)

// Landmarks pictures: built into the page when it starts (npm start), served locally.
const imageUrls = {};
for (const [path, url] of Object.entries(import.meta.glob('./images/*.{jpg,jpeg,png,webp}', { eager: true, query: '?url', import: 'default' }))) {
  imageUrls[path.split('/').pop()] = url;
}
const imageUrl = (file) => (file && imageUrls[file]) || null;

const STEPS = [
  ['question', 'Question'],
  ['steal', 'Steal phase'],
  ['stealAnswer', 'Steal answer'],
  ['reveal', 'Reveal'],
];

const other = (t) => (t === 'A' ? 'B' : 'A');
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '±0');
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** "Team A −200 · Team B +200" – only the teams that played this question */
function resultText(view, fv) {
  const r = fv.result;
  const turn = fv.turn;
  const parts = [`${view.teams[turn]} ${signed(r[turn])}`];
  if (fv.outcome === 'stealRight' || fv.outcome === 'stealWrong') parts.push(`${view.teams[other(turn)]} ${signed(r[other(turn)])}`);
  return parts.join(' · ');
}

export default {
  buzzer: true,

  lowerThird(fv, view) {
    if (!fv) return null;
    if (fv.step === 'board' || !fv.current) return `${view.teams[fv.turn]}'s pick`;
    const base = `${fv.current.category} · ${fv.current.value}`;
    if (fv.step === 'steal' || fv.step === 'stealAnswer') return `${base} · Steal`;
    if (fv.step === 'reveal') return `${base} · Reveal`;
    return base;
  },

  scoreDelay(fv, prevFv) {
    return prevFv && prevFv.step !== 'reveal' && fv?.step === 'reveal' ? SCORE_DELAY : 0;
  },

  nextStep(fv, view) {
    if (!fv) return { label: 'Next step' };
    const T = view.teams;
    switch (fv.step) {
      case 'board':
        return { label: `${T[fv.turn]}'s pick – click a field`, detail: 'The team names category and value.', disabled: true };
      case 'question':
        return { label: `${T[fv.turn]} answers`, detail: 'R = right, F = wrong / don\'t know', disabled: true };
      case 'steal':
        return { label: `Steal phase: ${T[other(fv.turn)]} may buzz`, detail: 'N = no steal', disabled: true };
      case 'stealAnswer':
        return { label: `${T[other(fv.turn)]} steals`, detail: 'R = right, F = wrong', disabled: true };
      case 'reveal':
        return fv.usedCount >= fv.total
          ? { label: 'End the game → game winner', detail: 'All fields played. The standings follow.' }
          : { label: 'Back to the board', detail: `Then ${T[other(fv.turn)]} picks.` };
      default:
        return { label: 'Next step' };
    }
  },

  shortcuts: [
    { key: 'r', action: 'correct', label: 'Right' },
    { key: 'f', action: 'wrong', label: "Wrong / don't know" },
    { key: 'n', action: 'noSteal', label: 'No steal' },
    { key: '1', buzz: 'A', label: (v) => `Manual buzz: ${v.teams.A}` },
    { key: '2', buzz: 'B', label: (v) => `Manual buzz: ${v.teams.B}` },
  ],

  mountScreen,
  mountHost,
  mountCheck,
};

/** Picture (or test-card placeholder). fit: { w, h } enlarges at most MAX_UPSCALE× */
function pictureEl(cls, file, label, fit) {
  const url = imageUrl(file);
  if (!url) {
    return h(
      'div',
      { class: `${cls} bm-ph` },
      h('div', { class: 'bm-ph-bars' }, ['#C9C6BD', '#D8C12F', '#3DB2BE', '#44A35A', '#B0479B', '#C9362E', '#2C4BA8'].map((c) => h('span', { style: { background: c } }))),
      h('div', { class: 'bm-ph-label label' }, label),
    );
  }
  const img = h('img', { class: `${cls} bm-img`, src: url, alt: '', decoding: 'async' });
  if (fit) {
    const size = () => {
      const s = Math.min(fit.w / img.naturalWidth, fit.h / img.naturalHeight, MAX_UPSCALE);
      img.style.width = `${Math.round(img.naturalWidth * s)}px`;
      img.style.height = `${Math.round(img.naturalHeight * s)}px`;
    };
    if (img.complete && img.naturalWidth) size();
    else img.addEventListener('load', size, { once: true });
  }
  return img;
}

// ================================================================ Screen

function mountScreen(root) {
  // ---- Board
  const turnName = h('span', { class: 'bm-turn-name' });
  const turn = h('div', { class: 'bm-turn display' }, turnName, h('span', { class: 'bm-turn-label' }, 'pick'));
  const grid = h('div', { class: 'bm-grid' });
  const board = h('div', { class: 'bm-board' }, turn, grid);
  let tiles = []; // tiles[c][q]
  let boardKey = null;

  // ---- Question screen: background (grows out of the field) + content
  const panelBg = h('div', { class: 'bm-panel-bg', 'aria-hidden': 'true' });
  const pCat = h('div', { class: 'bm-p-cat label' });
  const pValue = h('div', { class: 'bm-p-value display num' });
  const pTeam = h('div', { class: 'bm-p-team label' });
  const pMain = h('div', { class: 'bm-p-main' });
  const pSteal = h('div', { class: 'bm-p-steal label' });
  const panel = h('div', { class: 'bm-panel' }, h('div', { class: 'bm-p-head' }, h('div', { class: 'bm-p-catbox' }, pCat, pValue), pTeam), pMain, pSteal);

  // ---- Overlays
  const stealTeam = h('span', { class: 'bm-steal-team label' });
  const steal = h('div', { class: 'bm-steal', hidden: true }, h('span', { class: 'bm-steal-word display' }, 'Steal'), stealTeam);
  const flash = h('div', { class: 'bm-flash display', 'aria-hidden': 'true' }, 'Wrong');
  // Remove the class once it has played: otherwise showing the area again (after a reveal) replays it
  flash.addEventListener('animationend', () => flash.classList.remove('is-playing'));

  const el = h('div', { class: 'bm-screen' }, board, panelBg, panel, steal, flash);
  root.append(el);

  let mainKey = null;
  let mode = null; // 'board' | 'panel'

  function buildBoard(fv) {
    const key = JSON.stringify(fv.board.map((c) => [c.name, c.fields.map((f) => f.value)]));
    if (key === boardKey) return;
    boardKey = key;
    grid.style.setProperty('--cols', fv.board.length);
    grid.style.setProperty('--rows', Math.max(...fv.board.map((c) => c.fields.length)));
    tiles = fv.board.map(() => []);
    const cells = [];
    fv.board.forEach((c, ci) => {
      const head = h('div', { class: 'bm-head display' }, c.name);
      head.style.gridColumn = String(ci + 1);
      head.style.gridRow = '1';
      cells.push(head);
      c.fields.forEach((f, qi) => {
        const tile = h('div', { class: 'bm-tile' }, h('span', { class: 'bm-tile-value display num' }, f.value ?? ''));
        tile.style.gridColumn = String(ci + 1);
        tile.style.gridRow = String(qi + 2);
        tiles[ci][qi] = tile;
        cells.push(tile);
      });
    });
    grid.replaceChildren(...cells);
    requestAnimationFrame(() => {
      for (const head of grid.querySelectorAll('.bm-head')) fitText(head, { max: 40, min: 22, step: 2 });
    });
  }

  /** Transform that puts the full panel exactly over a tile (stage pixels) */
  function tileTransform(tile) {
    const rr = el.getBoundingClientRect();
    const tr = tile.getBoundingClientRect();
    if (!rr.width || !tr.width) return null;
    const scale = rr.width / el.offsetWidth; // the stage itself is scaled to the window
    const x = (tr.left - rr.left) / scale;
    const y = (tr.top - rr.top) / scale;
    return `translate(${x}px, ${y}px) scale(${tr.width / rr.width}, ${tr.height / rr.height})`;
  }

  const stopAnimations = () => {
    for (const node of [board, panelBg, panel]) for (const a of node.getAnimations()) a.cancel();
  };

  function showBoardNow() {
    stopAnimations();
    mode = 'board';
    board.classList.remove('is-off');
    panelBg.classList.add('is-off');
    panel.classList.add('is-off');
  }
  function showPanelNow() {
    stopAnimations();
    mode = 'panel';
    board.classList.add('is-off');
    panelBg.classList.remove('is-off');
    panel.classList.remove('is-off');
  }

  // Board → question: the field grows softly to the full content area
  function zoomIn(tile) {
    const from = tile && !reducedMotion() ? tileTransform(tile) : null;
    showPanelNow();
    board.classList.remove('is-off');
    const done = () => board.classList.add('is-off');
    if (!from) {
      board.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease-out', fill: 'forwards' }).finished.then(done, () => {});
      panelBg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out', fill: 'backwards' });
      panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out', fill: 'backwards' });
      return;
    }
    tile.classList.add('is-picked');
    panelBg.animate([{ transform: from, opacity: 1 }, { transform: 'none', opacity: 1 }], { duration: ZOOM_IN_MS, easing: EASE, fill: 'backwards' });
    board.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ZOOM_IN_MS * 0.6, easing: 'ease-in-out', fill: 'forwards' }).finished.then(done, () => {});
    panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 340, delay: ZOOM_IN_MS - 260, easing: 'ease-out', fill: 'backwards' });
  }

  // Question → board: shorter, calmer way back into the (now used) field
  function zoomOut(tile) {
    const to = tile && !reducedMotion() ? (board.classList.remove('is-off'), tileTransform(tile)) : null;
    stopAnimations();
    mode = 'board';
    board.classList.remove('is-off');
    const hidePanel = () => {
      panelBg.classList.add('is-off');
      panel.classList.add('is-off');
    };
    if (!to) {
      panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }).finished.then(hidePanel, () => {});
      panelBg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
      board.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, easing: 'ease-out' });
      return;
    }
    panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' });
    panelBg
      .animate([{ transform: 'none', opacity: 1 }, { transform: to, opacity: 0.6 }], { duration: ZOOM_OUT_MS, delay: 60, easing: EASE, fill: 'forwards' })
      .finished.then(hidePanel, () => {});
    board.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ZOOM_OUT_MS, delay: 80, easing: 'ease-out', fill: 'backwards' });
  }

  function renderMain(fv, view) {
    const key = JSON.stringify([fv.current, fv.step === 'reveal', fv.answer, fv.question, fv.image]);
    if (key === mainKey) return false;
    mainKey = key;
    const cur = fv.current;
    if (fv.step === 'reveal') {
      const answer = h('div', { class: 'bm-ans-text display' }, fv.answer);
      pMain.replaceChildren(
        h(
          'div',
          { class: 'bm-ans' },
          h('div', { class: 'bm-ans-kicker label' }, cur.type === 'drawing' ? 'The animal' : 'Answer'),
          answer,
          h('div', { class: `bm-ans-result label${fv.outcome === 'right' || fv.outcome === 'stealRight' ? ' is-plus' : ''}` }, resultText(view, fv)),
        ),
      );
      const fit = () => fitText(answer, { max: cur.type === 'drawing' ? 180 : 110, min: 40, maxHeight: 380, step: 4 });
      requestAnimationFrame(fit);
      document.fonts?.ready.then(fit);
      return true;
    }
    if (cur.type === 'drawing') {
      pMain.replaceChildren(h('div', { class: 'bm-draw' }, h('div', { class: 'bm-draw-word display' }, 'Draw!'), h('div', { class: 'bm-draw-team label' }, `${view.teams[fv.turn]} draws`)));
      return true;
    }
    const q = h('div', { class: 'bm-q-text' }, fv.question);
    if (cur.type === 'image') {
      pMain.replaceChildren(
        h('div', { class: 'bm-q-image' }, h('div', { class: 'bm-q-imgbox' }, pictureEl('bm-q-img', fv.image, 'Image missing', IMG_BOX)), q),
      );
      const fit = () => fitText(q, { max: 52, min: 30, maxHeight: 64, step: 2 });
      requestAnimationFrame(fit);
      document.fonts?.ready.then(fit);
    } else {
      pMain.replaceChildren(h('div', { class: 'bm-q' }, q));
      const fit = () => fitText(q, { max: 84, min: 40, maxHeight: 500, step: 2 });
      requestAnimationFrame(fit);
      document.fonts?.ready.then(fit);
    }
    return true;
  }

  return {
    update(fv, view, { animate, prev }) {
      if (!fv) return;
      const prevFv = prev?.phase === 'play' && prev.current?.id === view.current.id ? prev.format : null;
      buildBoard(fv);

      // ---- Board: turn + fields
      setText(turnName, `${view.teams[fv.turn]}'s`);
      fv.board.forEach((c, ci) =>
        c.fields.forEach((f, qi) => {
          const tile = tiles[ci]?.[qi];
          if (!tile) return;
          // the field being played stays "open" on the board until the way back
          const current = fv.current && fv.current.c === ci && fv.current.q === qi;
          tile.classList.toggle('is-used', f.used && !current);
          tile.classList.toggle('is-picked', Boolean(current));
        }),
      );

      // ---- Which view, with the zoom between them
      const wantPanel = fv.step !== 'board' && fv.current;
      if (wantPanel) {
        renderMain(fv, view);
        const cur = fv.current;
        setText(pCat, cur.category);
        setText(pValue, String(cur.value));
        const answering = fv.step === 'steal' || fv.step === 'stealAnswer' ? other(fv.turn) : fv.turn;
        // (the drawing screen names the team itself; in the steal phase the hint below does)
        const showTeam = fv.step === 'question' ? cur.type !== 'drawing' : fv.step === 'stealAnswer';
        setText(pTeam, showTeam ? `${view.teams[answering]}${fv.step === 'stealAnswer' ? ' steals' : ' answers'}` : '');
        pTeam.hidden = !pTeam.textContent;
        setText(pSteal, `Steal chance · ${view.teams[other(fv.turn)]} – buzz now`);
        pSteal.hidden = fv.step !== 'steal';
        if (mode !== 'panel') {
          const fromBoard = animate && prevFv?.step === 'board';
          if (fromBoard) zoomIn(tiles[cur.c]?.[cur.q]);
          else showPanelNow();
        }
        if (animate && prevFv?.step === 'question' && fv.step === 'steal') replay(flash, 'is-playing');
        if (animate && prevFv && prevFv.step !== 'reveal' && fv.step === 'reveal') {
          const ans = pMain.querySelector('.bm-ans');
          if (ans) {
            replay(ans.children[1], 'is-revealing');
            replay(ans.children[2], 'is-appearing');
          }
        }
      } else if (mode !== 'board') {
        const back = animate && prevFv?.step === 'reveal' && prevFv.current;
        if (back) zoomOut(tiles[prevFv.current.c]?.[prevFv.current.q]);
        else showBoardNow();
        mainKey = null;
      }
      if (!animate) flash.classList.remove('is-playing');

      // ---- STEAL
      if (fv.step === 'stealAnswer') {
        setText(stealTeam, view.teams[other(fv.turn)]);
        steal.hidden = false;
        if (animate && prevFv?.step !== 'stealAnswer') replay(steal, 'is-entering');
      } else {
        steal.hidden = true;
      }
    },
  };
}

// ================================================================ Host

function mountHost(root, { send, buzz }) {
  const warn = h('details', { class: 'bm-h-warn' });
  const turnLine = h('div', { class: 'bm-h-turn' });
  const grid = h('div', { class: 'bm-h-grid' });
  let gridKey = null;
  let buttons = [];

  const qHead = h('div', { class: 'bm-h-label label' });
  const qText = h('div', { class: 'bm-h-q' });
  const qAnimal = h('div', { class: 'bm-h-animal' });
  const qImage = h('div', { class: 'bm-h-image' });
  const qAnswer = h('div', { class: 'bm-h-answer' });
  const qAlt = h('div', { class: 'bm-h-alt' });
  const qNote = h('div', { class: 'bm-h-note' });
  const qBox = h('div', { class: 'bm-h-block bm-h-qbox' }, qHead, qAnimal, qImage, qText, qAnswer, qAlt, qNote);

  const steps = STEPS.map(([key, label]) => ({ key, el: h('li', { class: 'bm-h-step' }, label) }));
  const stepHint = h('div', { class: 'bm-h-hint' });
  const buzzState = {};
  for (const t of TEAMS) buzzState[t] = h('div', { class: 'bm-h-buzz' });

  const btnRight = h('button', { class: 'btn btn-big bm-h-right', onClick: () => send('correct') }, 'Right', h('kbd', {}, 'R'));
  const btnWrong = h('button', { class: 'btn btn-big bm-h-wrong', onClick: () => send('wrong') }, "Wrong / don't know", h('kbd', {}, 'F'));
  const btnNoSteal = h('button', { class: 'btn', onClick: () => send('noSteal') }, 'No steal', h('kbd', {}, 'N'));
  const btnBuzzA = h('button', { class: 'btn', onClick: () => buzz('A') });
  const btnBuzzB = h('button', { class: 'btn', onClick: () => buzz('B') });
  const points = h('div', { class: 'bm-h-points' });
  const log = h('table', { class: 'bm-h-log' });
  const logBox = h('div', { class: 'bm-h-block' }, h('div', { class: 'bm-h-label label' }, 'Questions so far'), log);

  root.append(
    warn,
    h('div', { class: 'bm-h-block bm-h-boardbox' }, turnLine, grid),
    qBox,
    h('div', { class: 'bm-h-block' }, h('ol', { class: 'bm-h-steps' }, steps.map((s) => s.el)), stepHint),
    h('div', { class: 'bm-h-block bm-h-buzzrow' }, h('div', { class: 'bm-h-label label' }, 'Buzzers'), buzzState.A, buzzState.B),
    h('div', { class: 'bm-h-buttons' }, btnRight, btnWrong, btnNoSteal, btnBuzzA, btnBuzzB),
    h('div', { class: 'bm-h-block' }, h('div', { class: 'bm-h-label label' }, 'Points'), points),
    logBox,
  );

  let imgKey = null;

  return {
    update(fv, view) {
      if (!fv) return;
      const T = view.teams;

      warn.hidden = fv.warnings.length === 0;
      const wkey = JSON.stringify(fv.warnings);
      if (fv.warnings.length && warn._key !== wkey) {
        warn._key = wkey;
        warn.replaceChildren(h('summary', {}, `${fv.warnings.length} ${fv.warnings.length === 1 ? 'warning' : 'warnings'} (see "Check content")`), h('ul', {}, fv.warnings.map((w) => h('li', {}, w))));
      }

      // ---- Board (click = pick)
      const key = JSON.stringify(fv.board.map((c) => [c.name, c.fields.map((f) => f.value)]));
      if (key !== gridKey) {
        gridKey = key;
        grid.style.setProperty('--cols', fv.board.length);
        buttons = fv.board.map((c, ci) => c.fields.map((f, qi) => h('button', { class: 'bm-h-field num', onClick: () => send('pick', { c: ci, q: qi }) }, String(f.value ?? '–'))));
        grid.replaceChildren(
          ...fv.board.map((c) => h('div', { class: 'bm-h-head' }, c.name)),
          ...buttons[0].map((_, qi) => buttons.map((col) => col[qi])).flat(),
        );
      }
      const onBoard = fv.step === 'board';
      fv.board.forEach((c, ci) =>
        c.fields.forEach((f, qi) => {
          const b = buttons[ci][qi];
          const cur = fv.current && fv.current.c === ci && fv.current.q === qi;
          const entry = fv.log.find((l) => l.c === ci && l.q === qi);
          b.classList.toggle('is-used', f.used && !cur);
          b.classList.toggle('is-current', Boolean(cur));
          b.disabled = !onBoard || f.used;
          b.title = entry ? `${T[entry.turn]}: ${T.A} ${signed(entry.A)} · ${T.B} ${signed(entry.B)}` : '';
        }),
      );
      setText(turnLine, onBoard ? `${T[fv.turn]}'s pick – click the field the team names (${fv.usedCount} of ${fv.total} played)` : `${T[fv.turn]}'s question (${fv.usedCount} of ${fv.total} fields picked)`);
      turnLine.classList.toggle('is-active', onBoard);

      // ---- Current question (cheat sheet)
      qBox.hidden = !fv.current;
      if (fv.current) {
        const cur = fv.current;
        setText(qHead, `${cur.category} · ${cur.value}${cur.type === 'image' ? ' · picture' : cur.type === 'drawing' ? ' · drawing' : ''}`);
        qAnimal.hidden = cur.type !== 'drawing';
        if (cur.type === 'drawing') {
          qAnimal.replaceChildren(h('span', { class: 'label' }, 'Whisper to one player of ' + T[fv.turn] + ':'), h('strong', {}, fv.animal));
        }
        setText(qText, cur.type === 'drawing' ? 'They draw it for their team – you time 30 seconds. R = guessed in time, F = time up or wrong.' : fv.question);
        qText.classList.toggle('is-plain', cur.type === 'drawing');
        const ik = `${cur.c}|${cur.q}`;
        qImage.hidden = cur.type !== 'image';
        if (cur.type === 'image' && imgKey !== ik) {
          imgKey = ik;
          const ok = fv.imageOk && imageUrl(fv.imageFile);
          qImage.replaceChildren(pictureEl('bm-h-img', ok ? fv.imageFile : null, 'Image missing'), ok ? '' : h('div', { class: 'bm-h-imgwarn' }, `Image missing (${fv.imageFile || 'no file name'}) – the TV shows a placeholder.`));
        }
        qAnswer.replaceChildren(h('span', { class: 'label' }, cur.type === 'drawing' ? 'Animal' : 'Answer'), ' ', h('strong', {}, fv.answer));
        qAlt.hidden = fv.alternatives.length === 0;
        setText(qAlt, fv.alternatives.length ? `Also accepted: ${fv.alternatives.join(' · ')}` : '');
        qNote.hidden = !fv.hostNote;
        setText(qNote, fv.hostNote ?? '');
      } else {
        imgKey = null;
      }

      // ---- Steps
      const idx = STEPS.findIndex(([k]) => k === fv.step);
      steps.forEach((s, i) => {
        s.el.className = `bm-h-step${i === idx ? ' is-current' : idx > i ? ' is-done' : ''}`;
      });
      const thief = T[other(fv.turn)];
      const f = fv.factors;
      const v = fv.current?.value ?? 0;
      const amt = (x) => Math.round(v * x);
      let hint = 'Click a field in the board above.';
      if (fv.step === 'question') hint = `${T[fv.turn]} answers. R = +${amt(f.correct)}, F = −${amt(f.wrong)} and the steal opens.`;
      else if (fv.step === 'steal') hint = `Only ${thief}'s buzzer is open. N = no steal (0).`;
      else if (fv.step === 'stealAnswer') hint = `${thief} gives exactly one answer. R = +${amt(f.stealCorrect)}, F = −${amt(f.stealWrong)}.`;
      else if (fv.step === 'reveal') hint = fv.usedCount >= fv.total ? 'All fields played – Space ends the game.' : `Space: back to the board (${thief}'s pick).`;
      setText(stepHint, hint);

      // ---- Buzzers
      for (const t of TEAMS) {
        let text = 'closed';
        let cls = '';
        if (fv.step === 'stealAnswer' && t === other(fv.turn)) [text, cls] = ['stealing', 'is-answering'];
        else if (view.buzzer.open[t]) [text, cls] = ['open (steal)', 'is-open'];
        else if ((fv.step === 'steal' || fv.step === 'stealAnswer') && t === fv.turn) [text, cls] = ['locked (had the question)', 'is-locked'];
        buzzState[t].className = `bm-h-buzz ${cls}`;
        buzzState[t].replaceChildren(h('strong', {}, T[t]), ` ${text}`);
      }

      btnRight.disabled = btnWrong.disabled = !(fv.step === 'question' || fv.step === 'stealAnswer');
      btnNoSteal.disabled = fv.step !== 'steal';
      btnBuzzA.replaceChildren(`Buzz ${T.A}`, h('kbd', {}, '1'));
      btnBuzzB.replaceChildren(`Buzz ${T.B}`, h('kbd', {}, '2'));
      btnBuzzA.disabled = !view.buzzer.open.A;
      btnBuzzB.disabled = !view.buzzer.open.B;

      const pend = fv.current ? `This question: ${T.A} ${signed(fv.pending.A)} · ${T.B} ${signed(fv.pending.B)}${fv.step === 'reveal' ? ' (booked)' : ' (booked at the reveal)'}\n` : '';
      setText(points, `${pend}Game: ${T.A} ${view.formatPoints.A} : ${view.formatPoints.B} ${T.B}`);

      logBox.hidden = fv.log.length === 0;
      const outcomeText = { right: 'right', noSteal: 'wrong · no steal', stealRight: 'wrong · steal right', stealWrong: 'wrong · steal wrong' };
      log.replaceChildren(
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Field'), h('th', {}, 'Turn'), h('th', {}, 'How'), h('th', { class: 'num' }, T.A), h('th', { class: 'num' }, T.B)),
        ...fv.log.map((l, i) =>
          h('tr', {}, h('td', { class: 'num' }, String(i + 1)), h('td', {}, `${l.category} ${l.value}`), h('td', {}, T[l.turn]), h('td', {}, outcomeText[l.outcome]), h('td', { class: 'num' }, signed(l.A)), h('td', { class: 'num' }, signed(l.B))),
        ),
      );
    },
  };
}

// ================================================================ Content check (host only)

function mountCheck(root, data) {
  const f = data.factors;
  const total = data.categories.reduce((n, c) => n + c.questions.length, 0);
  const ok = data.categories.reduce((n, c) => n + c.questions.filter((q) => q.ok && (c.type !== 'image' || (q.imageOk && imageUrl(q.image)))).length, 0);
  root.append(
    h('p', { class: 'hint bm-c-summary' }, `${ok} of ${total} fields complete. Factors: right ×${f.correct}, wrong −×${f.wrong}, steal right ×${f.stealCorrect}, steal wrong −×${f.stealWrong}. Columns in board order.`),
    data.warnings.length ? h('ul', { class: 'bm-c-warn' }, data.warnings.map((w) => h('li', {}, w))) : null,
    ...data.categories.map((c) =>
      h(
        'section',
        { class: 'bm-c-cat' },
        h('h3', { class: 'bm-c-catname' }, c.name, h('span', { class: 'label' }, c.type === 'image' ? 'pictures' : c.type === 'drawing' ? 'drawing – animals' : 'questions')),
        h(
          'ol',
          { class: 'bm-c-list' },
          c.questions.map((q) => {
            const missingBuilt = c.type === 'image' && q.imageOk && !imageUrl(q.image);
            return h(
              'li',
              { class: `bm-c-row${!q.ok || (c.type === 'image' && !q.imageOk) || missingBuilt ? ' is-problem' : ''}` },
              h('div', { class: 'bm-c-value num' }, String(q.value ?? '–')),
              h(
                'div',
                { class: 'bm-c-main' },
                c.type === 'drawing' ? h('div', { class: 'bm-c-q' }, 'Animal: ', h('strong', {}, q.animal || '—')) : h('div', { class: 'bm-c-q' }, q.question || '—'),
                c.type === 'drawing' ? null : h('div', { class: 'bm-c-a' }, h('span', { class: 'label' }, 'Answer'), ' ', q.answer || '—'),
                q.alternatives.length ? h('div', { class: 'bm-c-alt' }, `Also accepted: ${q.alternatives.join(' · ')}`) : null,
                q.hostNote ? h('div', { class: 'bm-c-note' }, q.hostNote) : null,
                c.type === 'image' ? h('div', { class: 'bm-c-file label' }, q.image || 'no image file') : null,
                c.type === 'image' && !q.imageOk ? h('div', { class: 'bm-c-problem' }, 'Image file missing – the TV shows a placeholder') : null,
                missingBuilt ? h('div', { class: 'bm-c-problem' }, 'Image not built yet – restart with npm start') : null,
                !q.ok ? h('div', { class: 'bm-c-problem' }, 'Incomplete – field not playable') : null,
              ),
              c.type === 'image' ? pictureEl('bm-c-img', q.imageOk ? q.image : null, 'Image missing') : null,
            );
          }),
        ),
      ),
    ),
  );
}
