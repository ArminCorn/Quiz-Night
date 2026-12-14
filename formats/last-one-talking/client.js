// Last One Talking – screen view and host controls (runs in the browser)
import { fitText, h, replay, setText } from '@core/dom.js';
import './format.css';

export default {
  // Extra text in the lower third: "LAST ONE TALKING · Round 3"
  lowerThird(fv) {
    return fv && fv.round >= 1 ? `Round ${fv.round}` : null;
  },

  // What does Space do? (shown in the host view)
  nextStep(fv, view) {
    if (!fv) return { label: 'Next step' };
    if (fv.stage === 'show') {
      return {
        label: `Round ${fv.round} running – who gets the point?`,
        detail: `Key 1 = ${view.teams.A}, key 2 = ${view.teams.B}`,
        disabled: true,
      };
    }
    if (fv.next) return { label: `Reveal category ${fv.round + 1} of ${fv.total}`, detail: `"${fv.next}"` };
    return { label: 'End the game and show the standings', detail: 'All categories have been played.' };
  },

  // Extra keys (Space and Z are provided by the core)
  shortcuts: [
    { key: '1', action: 'roundWin', payload: { team: 'A' }, label: (v) => `Point for ${v.teams.A}` },
    { key: '2', action: 'roundWin', payload: { team: 'B' }, label: (v) => `Point for ${v.teams.B}` },
  ],

  mountScreen,
  mountHost,
};

// ================================================================ Screen

function mountScreen(root) {
  const kicker = h('div', { class: 'lot-kicker label' }, h('span', { class: 'lot-kicker-bar' }), 'Category');
  const title = h('div', { class: 'lot-title display' });
  const result = h('div', { class: 'lot-result label' });
  const waiting = h('div', { class: 'lot-waiting label' }, 'First category coming up');
  const card = h('div', { class: 'lot-card' }, kicker, title, result);
  const bannerText = h('span', { class: 'lot-banner-text display' });
  const banner = h('div', { class: 'lot-banner', 'aria-hidden': 'true' }, bannerText);
  const el = h('div', { class: 'lot-screen' }, waiting, card, banner);
  root.append(el);

  let shown = null; // "round|title" of the category shown
  const fit = () => fitText(title, { max: 168, min: 56, maxHeight: 520 });
  document.fonts?.ready.then(() => shown && fit());

  return {
    update(fv, view, { animate, prev }) {
      if (!fv) return;
      const prevFv = prev?.phase === 'play' && prev.current?.id === view.current.id ? prev.format : null;

      const hasCategory = fv.round >= 1 && fv.title;
      waiting.hidden = Boolean(hasCategory);
      card.hidden = !hasCategory;
      if (!hasCategory) {
        shown = null;
        banner.classList.remove('is-playing');
        return;
      }

      // New category revealed
      const key = `${fv.round}|${fv.title}`;
      if (key !== shown) {
        shown = key;
        setText(title, fv.title);
        fit();
        if (animate) {
          replay(kicker, 'is-revealing');
          replay(title, 'is-revealing');
        }
      }

      // Round decided
      const won = fv.stage === 'won';
      card.classList.toggle('is-decided', won);
      const justDecided = animate && won && prevFv?.stage === 'show' && prevFv.round === fv.round;

      if (won) {
        setText(result, fv.winner ? `Point for ${view.teams[fv.winner]}` : 'No point');
        result.classList.remove('is-placeholder');
        result.classList.toggle('is-delayed', justDecided && Boolean(fv.winner));
        if (justDecided) replay(result, 'is-appearing');
      } else {
        // Space stays reserved so the title doesn't jump when the round is decided
        setText(result, '–');
        result.classList.add('is-placeholder');
        result.classList.remove('is-appearing');
      }

      if (justDecided && fv.winner) {
        setText(bannerText, `${view.teams[fv.winner]} gets the point`);
        fitText(bannerText, { max: 96, min: 40 });
        replay(banner, 'is-playing');
      } else if (!won) {
        banner.classList.remove('is-playing');
      }
    },
  };
}

// ================================================================ Host

function mountHost(root, { send }) {
  const roundLabel = h('div', { class: 'lot-h-label label' });
  const current = h('div', { class: 'lot-h-current' });
  const note = h('div', { class: 'lot-h-note' });
  const status = h('div', { class: 'lot-h-status' });

  const btnA = h('button', { class: 'btn btn-big lot-h-team', onClick: () => send('roundWin', { team: 'A' }) });
  const btnB = h('button', { class: 'btn btn-big lot-h-team', onClick: () => send('roundWin', { team: 'B' }) });
  const btnSkip = h('button', { class: 'btn lot-h-skip', onClick: () => send('skip') }, 'Next without a point');

  const nextTitle = h('div', { class: 'lot-h-next' });
  const nextNote = h('div', { class: 'lot-h-note' });
  const results = h('ol', { class: 'lot-h-results' });
  const resultsBox = h('div', { class: 'lot-h-block' }, h('div', { class: 'lot-h-label label' }, 'Rounds so far'), results);

  root.append(
    h('div', { class: 'lot-h-block lot-h-now' }, roundLabel, current, note, status),
    h('div', { class: 'lot-h-buttons' }, btnA, btnB, btnSkip),
    h('div', { class: 'lot-h-block' }, h('div', { class: 'lot-h-label label' }, 'Up next'), nextTitle, nextNote),
    resultsBox,
  );

  return {
    update(fv, view) {
      if (!fv) return;
      const running = fv.stage === 'show';

      setText(roundLabel, fv.round >= 1 ? `Now · Round ${fv.round} of ${fv.total}` : `Now · ${fv.total} categories ready`);
      setText(current, fv.title ?? 'No category revealed yet');
      current.classList.toggle('is-empty', !fv.title);
      setText(note, fv.note ?? '');
      note.hidden = !fv.note;

      let statusText = 'Space reveals the first category.';
      if (running) statusText = 'Round running. Repeating an answer or taking too long loses.';
      else if (fv.stage === 'won') statusText = fv.winner ? `Point for ${view.teams[fv.winner]}.` : 'Round ended without a point.';
      setText(status, statusText);
      status.classList.toggle('is-running', running);

      btnA.replaceChildren(`Point for ${view.teams.A}`, h('kbd', {}, '1'));
      btnB.replaceChildren(`Point for ${view.teams.B}`, h('kbd', {}, '2'));
      btnA.disabled = btnB.disabled = btnSkip.disabled = !running;

      setText(nextTitle, fv.next ?? 'No more categories – Space ends the game.');
      nextTitle.classList.toggle('is-empty', !fv.next);
      setText(nextNote, fv.nextNote ?? '');
      nextNote.hidden = !fv.nextNote;

      resultsBox.hidden = fv.results.length === 0;
      results.replaceChildren(
        ...fv.results
          .slice()
          .reverse()
          .map((r) =>
            h(
              'li',
              {},
              h('span', { class: 'lot-h-r-round num' }, String(r.round)),
              h('span', { class: 'lot-h-r-title' }, r.title),
              h('span', { class: 'lot-h-r-winner' }, r.winner ? view.teams[r.winner] : 'no point'),
            ),
          ),
      );
    },
  };
}
