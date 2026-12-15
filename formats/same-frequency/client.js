// Same Frequency – screen view and host controls (runs in the browser)
//
// The website never knows the players' secret numbers or any names. The TV
// shows the category and the two ends of the scale; after the round it shows
// how the matches went (Exact / Close / Far) and the round total.
import { fitText, formatNumber, h, replay, setText } from '@core/dom.js';
import { playSound } from '@core/sound.js';
import './format.css';

const TILE_START = 500; // first result tile after the round is closed (ms)
const TILE_GAP = 650; // between two tiles
const TOTAL_GAP = 450; // last tile → round total
const SCORE_AFTER_TOTAL = 1400; // round total → score bug counts

const MARK = {
  exact: { name: 'Exact', host: 'Exact', key: 'E', sound: 'correct' },
  close: { name: 'Close', host: 'Off by one', key: 'O', sound: 'wrong' },
  far: { name: 'Far', host: 'Further', key: 'W', sound: 'wrong' },
};
const MARK_KEYS = Object.keys(MARK);

const signed = (n) => (n > 0 ? `+${n}` : formatNumber(n));
const totalAt = (rows) => TILE_START + (rows - 1) * TILE_GAP + TOTAL_GAP;

export default {
  buzzer: false,

  lowerThird(fv, view) {
    if (!fv) return null;
    return `Round ${Math.max(fv.nr, 1)} · ${view.teams[fv.team]}`;
  },

  // The score bug counts once the round total is on the TV
  scoreDelay(fv, prevFv) {
    return prevFv?.step === 'play' && fv?.step === 'result' && prevFv.nr === fv.nr ? totalAt(fv.rows) + SCORE_AFTER_TOTAL : 0;
  },

  nextStep(fv, view) {
    if (!fv) return { label: 'Next step' };
    const T = view.teams;
    switch (fv.step) {
      case 'ready':
        return { label: `Start round 1 (${T[fv.team]})`, detail: 'Shows the category and the scale.' };
      case 'play': {
        const open = fv.marks.filter((m) => !m).length;
        if (open) return { label: `Fill in all rows (${open} still empty)`, detail: 'E / O / W or the buttons.', disabled: true };
        return { label: `Close round ${fv.nr}: ${T[fv.team]} ${signed(fv.liveTotal)}`, detail: 'Shows the results on the TV and books the points.' };
      }
      case 'result':
        return fv.next
          ? { label: `On to round ${fv.nr + 1} (${T[fv.next.team]})`, detail: `${fv.next.category}: ${fv.next.low} → ${fv.next.high}` }
          : { label: 'End the game → game winner', detail: 'That was the last round. The standings follow.' };
      default:
        return { label: 'Next step' };
    }
  },

  shortcuts: [
    { key: 'e', hostCommand: 'mark:exact', label: (v) => `Exact (${signed(v.format?.points?.exact ?? 3)}) for the highlighted row` },
    { key: 'o', hostCommand: 'mark:close', label: (v) => `Off by one (${signed(v.format?.points?.close ?? -1)}) for the highlighted row` },
    { key: 'w', hostCommand: 'mark:far', label: (v) => `Further (${signed(v.format?.points?.far ?? -2)}) for the highlighted row` },
    { key: 'arrowup', keyLabel: '↑', hostCommand: 'row:up', label: 'Highlight the row above' },
    { key: 'arrowdown', keyLabel: '↓', hostCommand: 'row:down', label: 'Highlight the row below' },
  ],

  mountScreen,
  mountHost,
  mountCheck,
};

/** Horizontal scale – only its two ends are labelled, no ticks */
function scaleEl(cls) {
  const low = h('span', { class: 'sf-end-text' });
  const high = h('span', { class: 'sf-end-text' });
  const el = h(
    'div',
    { class: `sf-scale ${cls}` },
    h('div', { class: 'sf-bar' }, h('div', { class: 'sf-cap num' }, '1'), h('div', { class: 'sf-track' }), h('div', { class: 'sf-cap num' }, '10')),
    h('div', { class: 'sf-ends' }, h('div', { class: 'sf-end' }, h('span', { class: 'num' }, '1 · '), low), h('div', { class: 'sf-end is-high' }, h('span', { class: 'num' }, '10 · '), high)),
  );
  return {
    el,
    set(lo, hi) {
      setText(low, lo);
      setText(high, hi);
    },
  };
}

// ================================================================ Screen

function mountScreen(root, ctx) {
  // ---- Before round 1
  const readyKicker = h('div', { class: 'sf-kicker label' });
  const readyTitle = h('div', { class: 'sf-ready-title display' }, 'Get ready');
  const ready = h('div', { class: 'sf-ready' }, readyKicker, readyTitle);

  // ---- Round: team, category, scale
  const team = h('div', { class: 'sf-team label' });
  const category = h('div', { class: 'sf-category display' });
  const scale = scaleEl('sf-scale-big');
  const round = h('div', { class: 'sf-round' }, team, category, scale.el);

  // ---- Result: category small, tiles, round total
  const rsHead = h('div', { class: 'sf-rs-head label' });
  const tiles = h('div', { class: 'sf-tiles' });
  const totalText = h('span', { class: 'sf-total-text display' });
  const total = h('div', { class: 'sf-total' }, totalText);
  const result = h('div', { class: 'sf-result' }, rsHead, tiles, total);

  const el = h('div', { class: 'sf-screen' }, ready, round, result);
  root.append(el);

  let timers = [];
  const clearTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const sound = (name) => {
    if (!ctx?.preview) playSound(name);
  };
  const fitCategory = () => fitText(category, { max: 160, min: 64, maxHeight: 360, step: 4 });

  return {
    update(fv, view, { animate, prev }) {
      if (!fv) return;
      const prevFv = prev?.phase === 'play' && prev.current?.id === view.current.id ? prev.format : null;
      const T = view.teams;

      ready.hidden = fv.step !== 'ready';
      round.hidden = fv.step !== 'play';
      result.hidden = fv.step !== 'result';

      if (fv.step === 'ready') {
        clearTimers();
        setText(readyKicker, `Round 1 · ${T[fv.team]}`);
        return;
      }

      if (fv.step === 'play') {
        clearTimers();
        setText(team, T[fv.team]);
        team.dataset.team = fv.team;
        if (category.textContent !== fv.category) {
          setText(category, fv.category);
          fitCategory();
          document.fonts?.ready.then(fitCategory);
        }
        scale.set(fv.low, fv.high);
        const entered = animate && (!prevFv || prevFv.step !== 'play' || prevFv.nr !== fv.nr);
        if (entered) {
          replay(team, 'is-entering');
          replay(category, 'is-entering');
          replay(scale.el, 'is-entering');
        }
        return;
      }

      // ---- Result
      setText(rsHead, `${fv.category} · ${fv.low} → ${fv.high}`);
      const justClosed = animate && prevFv?.step === 'play' && prevFv.nr === fv.nr;
      const key = `${fv.nr}|${fv.marks.join(',')}|${fv.roundTotal}`;
      if (tiles._key === key && !justClosed) return;
      tiles._key = key;
      clearTimers();

      tiles.style.setProperty('--n', String(fv.marks.length));
      tiles.replaceChildren(
        ...fv.marks.map((m) =>
          h(
            'div',
            { class: `sf-tile is-${m}` },
            h('div', { class: 'sf-tile-name display' }, MARK[m]?.name ?? '—'),
            h('div', { class: 'sf-tile-pts num' }, signed(fv.points[m] ?? 0)),
          ),
        ),
      );
      setText(totalText, `${T[fv.team]} ${signed(fv.roundTotal)}`);
      total.classList.toggle('is-negative', fv.roundTotal < 0);
      fitText(totalText, { max: 120, min: 48 });

      if (!justClosed) {
        // Reload / re-entry: everything at once, silently
        [...tiles.children].forEach((t) => t.classList.add('is-shown'));
        total.classList.add('is-shown');
        return;
      }
      total.classList.remove('is-shown');
      [...tiles.children].forEach((t, i) => {
        later(TILE_START + i * TILE_GAP, () => {
          t.classList.add('is-shown', 'is-entering');
          sound(MARK[fv.marks[i]]?.sound ?? 'wrong');
        });
      });
      later(totalAt(fv.marks.length), () => {
        total.classList.add('is-shown');
        replay(total, 'is-entering');
        sound('roundEnd');
      });
    },
    destroy() {
      clearTimers();
    },
  };
}

// ================================================================ Host

function mountHost(root, { send }) {
  const warn = h('details', { class: 'sf-h-warn' });
  const progress = h('div', { class: 'sf-h-label label' });
  const teamLine = h('div', { class: 'sf-h-team' });
  const category = h('div', { class: 'sf-h-category' });
  const scale = scaleEl('sf-scale-small');
  const nextLine = h('div', { class: 'sf-h-next' });

  const rowsBox = h('div', { class: 'sf-h-rows' });
  const rowsHint = h('div', { class: 'sf-h-hint' });
  const liveTotal = h('div', { class: 'sf-h-live' });
  const btnClose = h('button', { class: 'btn btn-big sf-h-close', onClick: () => send('next') });
  const score = h('div', { class: 'sf-h-score' });
  const results = h('table', { class: 'sf-h-results' });
  const resultsBox = h('div', { class: 'sf-h-block' }, h('div', { class: 'sf-h-label label' }, 'Rounds so far'), results);

  root.append(
    warn,
    h('div', { class: 'sf-h-block' }, progress, teamLine, category, scale.el),
    h('div', { class: 'sf-h-block' }, h('div', { class: 'sf-h-label label' }, 'Matches of the guesser (one row per teammate)'), rowsBox, rowsHint, liveTotal, btnClose),
    h('div', { class: 'sf-h-block' }, h('div', { class: 'sf-h-label label' }, 'Points'), score),
    h('div', { class: 'sf-h-block' }, h('div', { class: 'sf-h-label label' }, 'Up next'), nextLine),
    resultsBox,
  );

  let fv = null;
  let active = 0;
  let rowEls = [];

  const firstEmpty = (marks, from) => {
    for (let i = 0; i < marks.length; i += 1) {
      const r = (from + i) % marks.length;
      if (!marks[r]) return r;
    }
    return -1;
  };

  function setMark(row, mark) {
    if (!fv || fv.step !== 'play') return;
    if (!send('mark', { row, mark })) return;
    // Highlight the next empty row (as if the mark were already set)
    const marks = [...fv.marks];
    marks[row] = mark;
    const next = firstEmpty(marks, row + 1);
    active = next === -1 ? row : next;
    paintActive();
  }

  function paintActive() {
    rowEls.forEach((r, i) => r.el.classList.toggle('is-active', i === active && fv?.step === 'play'));
  }

  function buildRows(n) {
    rowEls = Array.from({ length: n }, (_, i) => {
      const buttons = {};
      for (const m of MARK_KEYS) {
        buttons[m] = h('button', { class: `btn sf-h-mark is-${m}`, onClick: () => setMark(i, m) });
      }
      const el = h(
        'div',
        { class: 'sf-h-row', onClick: (e) => {
          if (e.target === el || e.target.classList.contains('sf-h-rownr')) {
            active = i;
            paintActive();
          }
        } },
        h('div', { class: 'sf-h-rownr num' }, String(i + 1)),
        MARK_KEYS.map((m) => buttons[m]),
      );
      return { el, buttons };
    });
    rowsBox.replaceChildren(...rowEls.map((r) => r.el));
  }

  return {
    update(next, view) {
      if (!next) return;
      const prevFv = fv;
      fv = next;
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

      // Current round (before round 1: the first one)
      const shown = fv.step === 'ready' ? { nr: 1, team: fv.team, category: fv.next?.category, low: fv.next?.low, high: fv.next?.high } : fv;
      setText(progress, fv.step === 'ready' ? `Round 1 of ${fv.total} – not started yet` : `Round ${fv.nr} of ${fv.total}${fv.step === 'result' ? ' – closed' : ''}`);
      setText(teamLine, `Guessing: ${T[shown.team]}`);
      setText(category, shown.category ?? '');
      scale.set(shown.low ?? '', shown.high ?? '');

      // Rows
      if (rowEls.length !== fv.rows) buildRows(fv.rows);
      const marks = fv.step === 'play' ? fv.marks : fv.step === 'result' ? fv.results.at(-1).marks : Array(fv.rows).fill(null);
      if (fv.step === 'play' && (prevFv?.step !== 'play' || prevFv?.nr !== fv.nr)) active = Math.max(0, firstEmpty(fv.marks, 0));
      rowEls.forEach((r, i) => {
        r.el.classList.toggle('is-filled', Boolean(marks[i]));
        for (const m of MARK_KEYS) {
          r.buttons[m].replaceChildren(`${MARK[m].host} ${signed(fv.points[m])}`, h('kbd', {}, MARK[m].key));
          r.buttons[m].classList.toggle('is-on', marks[i] === m);
          r.buttons[m].disabled = fv.step !== 'play';
        }
      });
      paintActive();

      const open = fv.step === 'play' ? fv.marks.filter((m) => !m).length : 0;
      let hint = '';
      if (fv.step === 'ready') hint = 'Space starts round 1.';
      else if (fv.step === 'play') hint = open ? `${open} ${open === 1 ? 'row' : 'rows'} still empty. E / O / W fill the highlighted row, ↑ / ↓ move. Click another button to change a row.` : 'All rows filled. Space closes the round.';
      else if (fv.step === 'result') hint = fv.next ? 'Round closed. Space: next round. Z undoes it if needed.' : 'Last round closed – Space ends the game.';
      setText(rowsHint, hint);
      const sum = fv.step === 'play' ? fv.liveTotal : fv.step === 'result' ? fv.results.at(-1).total : 0;
      setText(liveTotal, fv.step === 'ready' ? '' : `${fv.step === 'play' ? 'Round so far' : 'Round total'}: ${T[fv.team]} ${signed(sum)}`);
      liveTotal.hidden = fv.step === 'ready';
      btnClose.replaceChildren('Close round', h('kbd', {}, 'Space'));
      btnClose.hidden = fv.step !== 'play';
      btnClose.disabled = fv.step !== 'play' || open > 0;

      // Points
      setText(score, `Game: ${T.A} ${formatNumber(view.formatPoints.A)} : ${formatNumber(view.formatPoints.B)} ${T.B}`);
      const upcoming = fv.step === 'ready' ? null : fv.next;
      setText(
        nextLine,
        fv.step === 'ready'
          ? `Round 1: ${T[fv.team]}`
          : upcoming
            ? `Round ${fv.nr + 1} (${T[upcoming.team]}): ${upcoming.category} – ${upcoming.low} → ${upcoming.high}`
            : 'No more rounds – after this one the game ends.',
      );

      // Rounds so far
      resultsBox.hidden = fv.results.length === 0;
      results.replaceChildren(
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Team'), h('th', {}, 'Category'), h('th', {}, 'Matches'), h('th', { class: 'num' }, 'Sum')),
        ...fv.results.map((r) =>
          h(
            'tr',
            {},
            h('td', { class: 'num' }, String(r.nr)),
            h('td', {}, T[r.team]),
            h('td', {}, r.category),
            h('td', {}, r.marks.map((m) => MARK[m]?.key ?? '–').join(' ')),
            h('td', { class: 'num' }, signed(r.total)),
          ),
        ),
      );
    },

    command(name) {
      if (!fv || fv.step !== 'play') return;
      if (name.startsWith('mark:')) setMark(active, name.slice(5));
      else if (name === 'row:up') active = (active - 1 + fv.rows) % fv.rows;
      else if (name === 'row:down') active = (active + 1) % fv.rows;
      paintActive();
    },
  };
}

// ================================================================ Content check (host only)

function mountCheck(root, data) {
  const p = data.points;
  const parts = [
    h(
      'p',
      { class: 'hint sf-c-summary' },
      `${data.rounds.length} rounds · ${data.rows} rows per round · Exact ${signed(p.exact)}, off by one ${signed(p.close)}, further ${signed(p.far)}. Order here = order of play.`,
    ),
    data.warnings.length ? h('ul', { class: 'sf-c-warn' }, data.warnings.map((w) => h('li', {}, w))) : null,
    h(
      'ol',
      { class: 'sf-c-list' },
      data.rounds.map((r, i) =>
        h(
          'li',
          { class: 'sf-c-row' },
          h('div', { class: 'sf-c-nr num' }, String(i + 1).padStart(2, '0')),
          h('div', { class: 'sf-c-team label' }, `Team ${r.team}`),
          h('div', { class: 'sf-c-main' }, h('div', { class: 'sf-c-cat' }, r.category), h('div', { class: 'sf-c-scale' }, `1 · ${r.low}  →  10 · ${r.high}`)),
        ),
      ),
    ),
  ];
  root.append(...parts.filter(Boolean));
}
