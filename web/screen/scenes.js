// Scenes of the TV view. Each scene: { el, update(view, info), destroy() }
// info = { animate, entering, prev }
//   animate  – the change came live from an action (not from a reload/undo)
//   entering – the scene was just built
//   prev     – previous view (or null)
import { fitText, formatNumber, h, setText } from '../core/dom.js';
import { formatClient } from '../core/formats.js';
import { createLowerThird, createScorebug } from './parts.js';
import { createSummaryScene } from './summary.js';

export function sceneKey(view) {
  if (view.finale) return 'finale';
  if (view.halfTime) return 'halftime';
  switch (view.phase) {
    case 'intro':
    case 'play':
      return `${view.phase}:${view.current?.id}`;
    case 'summary':
      return `summary:${view.summary?.formatId}`;
    default:
      return 'lobby';
  }
}

export function createScene(view, ctx) {
  if (view.finale) return createFinaleScene(ctx);
  if (view.halfTime) return createLobbyScene(ctx, { halfTime: true });
  switch (view.phase) {
    case 'intro':
      return createIntroScene(ctx);
    case 'play':
      return createPlayScene(view, ctx);
    case 'summary':
      return createSummaryScene(ctx);
    default:
      return createLobbyScene(ctx);
  }
}

const testbars = () =>
  h('div', { class: 'testbars', 'aria-hidden': 'true' }, Array.from({ length: 7 }, () => h('span')));

// ------------------------------------------------------------ Overview

// Overview between games – and, with { halfTime: true }, the half-time break screen
function createLobbyScene(ctx, { halfTime = false } = {}) {
  const kicker = h('div', { class: 'lobby-kicker label' });
  const nameA = h('div', { class: 'lobby-team-name display' });
  const nameB = h('div', { class: 'lobby-team-name display' });
  const totalA = h('div', { class: 'lobby-total display num' });
  const totalB = h('div', { class: 'lobby-total display num' });
  const nextName = h('span', { class: 'lobby-next-name' });
  const nextSwatch = h('span', { class: 'lobby-next-swatch' });
  const next = h('div', { class: 'lobby-next label' }, nextSwatch, nextName);

  const el = h(
    'div',
    { class: `scene scene-lobby${halfTime ? ' is-half-time' : ''}` },
    h(
      'div',
      { class: 'lobby-head' },
      h('h1', { class: 'lobby-title display' }, halfTime ? 'Half-Time Break' : ctx.config.title || 'Quiz Night'),
      testbars(),
      halfTime
        ? h('div', { class: 'lobby-sub label' }, ctx.config.title || 'Quiz Night')
        : ctx.config.subtitle
          ? h('div', { class: 'lobby-sub label' }, ctx.config.subtitle)
          : null,
    ),
    h(
      'div',
      { class: 'lobby-score' },
      kicker,
      h(
        'div',
        { class: 'lobby-teams' },
        h('div', { class: 'lobby-team' }, nameA, totalA),
        h('div', { class: 'lobby-sep display' }, ':'),
        h('div', { class: 'lobby-team' }, nameB, totalB),
      ),
    ),
    next,
  );

  return {
    el,
    update(view) {
      const played = view.chapters.some((c) => c.done);
      const allPlayed = view.chapters.every((c) => c.done);
      setText(kicker, allPlayed ? 'Final standings' : played || halfTime ? 'Standings' : 'The teams');
      setText(nameA, view.teams.A);
      setText(nameB, view.teams.B);
      setText(totalA, formatNumber(view.totalPoints.A));
      setText(totalB, formatNumber(view.totalPoints.B));
      if (view.next) {
        setText(nextName, `Up next · Game ${String(view.next.number).padStart(2, '0')} · ${view.next.name}`);
        nextSwatch.style.background = view.next.color;
        next.hidden = false;
      } else {
        // Only show when really every game of the chapter bar has been played
        next.hidden = !allPlayed;
        setText(nextName, 'All games played');
        nextSwatch.style.background = 'var(--red)';
      }
    },
  };
}

// ------------------------------------------------------------ Final screen

// "WINNER" + team name large, below the final global points of both teams.
// Tie: "IT'S A TIE!" with both teams. Only a one-time entrance animation.
function createFinaleScene(ctx) {
  const kicker = h('div', { class: 'finale-kicker label' });
  const badge = h('div', { class: 'finale-badge display' });
  const name = h('h1', { class: 'finale-name display' });
  const cols = {};
  for (const team of ['A', 'B']) {
    cols[team] = { name: h('div', { class: 'finale-team-name display' }), total: h('div', { class: 'finale-total display num' }) };
  }
  const column = (team) => h('div', { class: 'finale-team' }, cols[team].name, cols[team].total);
  const el = h(
    'div',
    { class: 'scene scene-finale' },
    h('div', { class: 'finale-head' }, kicker, badge, name),
    testbars(),
    h('div', { class: 'finale-teams' }, column('A'), h('div', { class: 'finale-sep display' }, ':'), column('B')),
  );

  return {
    el,
    update(view, { entering, animate }) {
      const { A, B } = view.totalPoints;
      const winner = A > B ? 'A' : B > A ? 'B' : null;
      setText(kicker, `${ctx.config.title || 'Quiz Night'} · Final standings`);
      setText(badge, winner ? 'Winner' : "It's a tie!");
      el.classList.toggle('is-tie', !winner);
      const title = winner ? view.teams[winner] : `${view.teams.A} & ${view.teams.B}`;
      if (name.textContent !== title) {
        setText(name, title);
        const fit = () => fitText(name, { max: winner ? 230 : 120, min: 60, maxHeight: winner ? 300 : 280 });
        fit();
        document.fonts?.ready.then(fit);
      }
      for (const team of ['A', 'B']) {
        setText(cols[team].name, view.teams[team]);
        setText(cols[team].total, formatNumber(view.totalPoints[team]));
        cols[team].total.classList.toggle('is-winner', winner === team);
      }
      if (entering) el.classList.toggle('is-animated', animate);
    },
  };
}

// ------------------------------------------------------------ Intro

// "GAME 01", the name large, below it the two rule lines from the content file
function createIntroScene() {
  const kicker = h('div', { class: 'intro-kicker label' });
  const name = h('h1', { class: 'intro-name display' });
  const bar = h('div', { class: 'intro-bar' });
  const rules = h('div', { class: 'intro-rules' });
  const el = h('div', { class: 'scene scene-intro' }, kicker, name, bar, rules);

  return {
    el,
    update(view, { entering, animate }) {
      el.style.setProperty('--fc', view.current.color);
      setText(kicker, `Game ${String(view.current.number).padStart(2, '0')}`);
      if (name.textContent !== view.current.name) {
        setText(name, view.current.name);
        const fit = () => fitText(name, { max: 200, min: 80, maxHeight: 380 });
        fit();
        document.fonts?.ready.then(fit);
      }
      const lines = view.current.rules ?? [];
      if (rules.dataset.lines !== lines.join('\n')) {
        rules.dataset.lines = lines.join('\n');
        rules.replaceChildren(...lines.map((line) => h('p', { class: 'intro-rule' }, line)));
      }
      rules.hidden = lines.length === 0;
      if (entering) el.classList.toggle('is-animated', animate);
    },
  };
}

// ------------------------------------------------------------ Game running

function createPlayScene(view, ctx) {
  const client = formatClient(view.current.id);
  const content = h('div', { class: 'play-content' });
  const lowerThird = createLowerThird();
  const scorebug = createScorebug();
  const el = h('div', { class: 'scene scene-play' }, content, lowerThird.el, scorebug.el);
  el.style.setProperty('--fc', view.current.color);

  const inner = client?.mountScreen ? client.mountScreen(content, ctx) : null;
  if (!inner) content.append(h('div', { class: 'play-missing label' }, `${view.current.name}: no TV view`));

  return {
    el,
    update(v, info) {
      const sub = client?.lowerThird ? client.lowerThird(v.format, v) : null;
      lowerThird.update(v, sub, { entrance: info.entering && info.animate, animate: info.animate });
      const prevFormat = info.prev?.phase === 'play' && info.prev.current?.id === v.current.id ? info.prev.format : null;
      scorebug.update(v, { ...info, delay: client?.scoreDelay?.(v.format, prevFormat) ?? 0, hidden: client?.hideScore?.(v.format) ?? false });
      inner?.update(v.format, v, info);
    },
    destroy() {
      inner?.destroy?.();
    },
  };
}
