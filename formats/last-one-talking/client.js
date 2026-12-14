// Last One Talking – screen view and host controls (runs in the browser)
import { fitText, h, replay, setText } from '@core/dom.js';
import { numberField } from '@core/forms.js';
import './format.css';

const BANNER_MS = 2600; // "Team A +7 · Team B +5" banner; the score bug updates afterwards

const scoreText = (view, s) => `${view.teams.A} +${s.A} · ${view.teams.B} +${s.B}`;

export default {
  // Extra text in the lower third: "LAST ONE TALKING · Category 3 of 10"
  lowerThird(fv) {
    return fv && fv.nr >= 1 ? `Category ${fv.nr} of ${fv.total}` : null;
  },

  // What does Space do? (shown in the host view)
  nextStep(fv, view) {
    if (!fv) return { label: 'Next step' };
    if (fv.stage === 'show') {
      return { label: 'Enter the points of both teams', detail: 'Enter → Team A, Enter → Team B, Enter → save. Then Space for the next category.', disabled: true };
    }
    if (fv.next) {
      return { label: `Reveal category ${fv.nr + 1} of ${fv.total}`, detail: `"${fv.next}" · ${view.teams[fv.nextStarter]} starts` };
    }
    return { label: 'End the game → game winner', detail: 'All categories have been played.' };
  },

  // Enter puts the cursor into the points field (Space and Z come from the core)
  shortcuts: [{ key: 'enter', keyLabel: 'Enter', hostCommand: 'focusScore', label: 'Enter the points (Enter → next field → save)' }],

  // The score bug only shows the new points once the banner is gone
  scoreDelay(fv, prevFv) {
    return prevFv?.stage === 'show' && fv?.stage === 'scored' && prevFv.nr === fv.nr ? BANNER_MS : 0;
  },

  mountScreen,
  mountHost,
};

// ================================================================ Screen

function mountScreen(root) {
  const kickerText = h('span');
  const kicker = h('div', { class: 'lot-kicker label' }, h('span', { class: 'lot-kicker-bar' }), kickerText);
  const title = h('div', { class: 'lot-title display' });
  const starter = h('div', { class: 'lot-starter label' });
  const result = h('div', { class: 'lot-result label' });
  const waiting = h('div', { class: 'lot-waiting label' }, 'First category coming up');
  const card = h('div', { class: 'lot-card' }, kicker, title, starter, result);
  const bannerText = h('span', { class: 'lot-banner-text display' });
  const banner = h('div', { class: 'lot-banner', 'aria-hidden': 'true' }, bannerText);
  const el = h('div', { class: 'lot-screen' }, waiting, card, banner);
  root.append(el);

  let shown = null; // "nr|title" of the category shown
  const fit = () => fitText(title, { max: 168, min: 56, maxHeight: 460 });
  document.fonts?.ready.then(() => shown && fit());

  return {
    update(fv, view, { animate, prev }) {
      if (!fv) return;
      const prevFv = prev?.phase === 'play' && prev.current?.id === view.current.id ? prev.format : null;

      const hasCategory = fv.nr >= 1 && fv.title;
      waiting.hidden = Boolean(hasCategory);
      card.hidden = !hasCategory;
      if (!hasCategory) {
        shown = null;
        banner.classList.remove('is-playing');
        return;
      }

      // New category revealed
      const key = `${fv.nr}|${fv.title}`;
      if (key !== shown) {
        shown = key;
        setText(kickerText, `Category ${fv.nr} of ${fv.total}`);
        setText(title, fv.title);
        fit();
        if (animate) {
          replay(kicker, 'is-revealing');
          replay(title, 'is-revealing');
          replay(starter, 'is-revealing');
        }
      }
      setText(starter, `${view.teams[fv.starter]} starts`);

      // Points entered
      const scored = fv.stage === 'scored' && fv.lastScore;
      card.classList.toggle('is-decided', Boolean(scored));
      const justScored = animate && scored && prevFv?.stage === 'show' && prevFv.nr === fv.nr;
      if (scored) {
        setText(result, scoreText(view, fv.lastScore));
        result.classList.remove('is-placeholder');
        result.classList.toggle('is-delayed', Boolean(justScored));
        if (justScored) replay(result, 'is-appearing');
      } else {
        // Space stays reserved so the title doesn't jump when the points come in
        setText(result, '–');
        result.classList.add('is-placeholder');
        result.classList.remove('is-appearing');
      }

      if (justScored) {
        setText(bannerText, scoreText(view, fv.lastScore));
        fitText(bannerText, { max: 96, min: 40 });
        replay(banner, 'is-playing');
      } else if (!scored) {
        banner.classList.remove('is-playing');
      }
    },
  };
}

// ================================================================ Host

function mountHost(root, { send, toast }) {
  const progress = h('div', { class: 'lot-h-label label' });
  const current = h('div', { class: 'lot-h-current' });
  const starter = h('div', { class: 'lot-h-starter' });
  const note = h('div', { class: 'lot-h-note' });
  const status = h('div', { class: 'lot-h-status' });
  const rules = h(
    'div',
    { class: 'lot-h-rules' },
    h('span', { class: 'label' }, 'Rules (say them out loud)'),
    'Take turns. +1 point per valid answer. Repeat one or take too long → out for this category, the other team keeps collecting alone. You count along; the TV shows no counter.',
  );

  // ---- Points entry: Enter in Team A → Team B, Enter in Team B → save
  const fields = {};
  const submit = () => {
    if (current.dataset.stage !== 'show') return;
    if (send('score', { A: fields.A.get(), B: fields.B.get() })) document.activeElement?.blur();
  };
  fields.A = numberField({ label: 'Team A', max: 999, placeholder: '0', onEnter: () => fields.B.input.focus() });
  fields.B = numberField({ label: 'Team B', max: 999, placeholder: '0', onEnter: submit });
  for (const f of Object.values(fields)) f.input.addEventListener('focus', () => f.input.select());
  const saveBtn = h('button', { class: 'btn btn-primary lot-h-save', type: 'button', onClick: submit }, 'Save points', h('kbd', {}, 'Enter'));
  const form = h('div', { class: 'lot-h-form' }, fields.A.el, fields.B.el, saveBtn);
  const formHint = h('div', { class: 'lot-h-formhint' });

  const nextTitle = h('div', { class: 'lot-h-next' });
  const nextInfo = h('div', { class: 'lot-h-nextinfo' });
  const results = h('table', { class: 'lot-h-results' });
  const resultsBox = h('div', { class: 'lot-h-block' }, h('div', { class: 'lot-h-label label' }, 'Points so far'), results);

  root.append(
    h('div', { class: 'lot-h-block lot-h-now' }, progress, current, starter, note, status),
    h('div', { class: 'lot-h-block' }, h('div', { class: 'lot-h-label label' }, 'Points for this category'), form, formHint),
    h('div', { class: 'lot-h-block' }, h('div', { class: 'lot-h-label label' }, 'Up next'), nextTitle, nextInfo),
    resultsBox,
    h('div', { class: 'lot-h-block' }, rules),
  );

  let shownKey = null;

  return {
    command(name) {
      if (name !== 'focusScore') return;
      if (current.dataset.stage !== 'show') return toast('No category is waiting for points right now.');
      fields.A.input.focus();
    },

    update(fv, view) {
      if (!fv) return;
      const running = fv.stage === 'show';
      current.dataset.stage = fv.stage;

      setText(progress, fv.nr >= 1 ? `Category ${fv.nr} of ${fv.total}` : `${fv.total} categories ready`);
      setText(current, fv.title ?? 'No category revealed yet');
      current.classList.toggle('is-empty', !fv.title);
      setText(starter, fv.starter ? `${view.teams[fv.starter]} starts` : '');
      starter.hidden = !fv.starter;
      setText(note, fv.hostNote ? `Rule hint: ${fv.hostNote}` : '');
      note.hidden = !fv.hostNote;

      let statusText = 'Space reveals the first category.';
      if (running) statusText = 'Category running. When it is over: Enter, type the points, Enter, Enter.';
      else if (fv.stage === 'scored' && fv.lastScore) statusText = `Saved: ${scoreText(view, fv.lastScore)}. Space reveals the next category.`;
      setText(status, statusText);
      status.classList.toggle('is-running', running);

      // Points form: only active while a category is waiting for points
      fields.A.el.querySelector('.form-label').textContent = view.teams.A;
      fields.B.el.querySelector('.form-label').textContent = view.teams.B;
      for (const f of Object.values(fields)) f.input.disabled = !running;
      saveBtn.disabled = !running;
      const key = `${fv.nr}|${fv.stage}`;
      if (key !== shownKey) {
        // New category or points saved → empty the fields
        shownKey = key;
        for (const f of Object.values(fields)) f.input.value = '';
      }
      setText(formHint, running ? 'Empty field = 0. Whole numbers from 0.' : 'Available while a category is running.');

      setText(nextTitle, fv.next ?? 'No more categories – Space ends the game.');
      nextTitle.classList.toggle('is-empty', !fv.next);
      setText(nextInfo, fv.next ? `${view.teams[fv.nextStarter]} starts${fv.nextNote ? ` · Rule hint: ${fv.nextNote}` : ''}` : '');
      nextInfo.hidden = !fv.next;

      // Points per category
      resultsBox.hidden = fv.results.length === 0;
      const sum = fv.results.reduce((acc, r) => ({ A: acc.A + r.A, B: acc.B + r.B }), { A: 0, B: 0 });
      results.replaceChildren(
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Category'), h('th', {}, 'Start'), h('th', {}, view.teams.A), h('th', {}, view.teams.B))),
        h(
          'tbody',
          {},
          fv.results.map((r) =>
            h('tr', {}, h('td', { class: 'num' }, String(r.nr)), h('td', {}, r.title), h('td', {}, r.starter), h('td', { class: 'num' }, String(r.A)), h('td', { class: 'num' }, String(r.B))),
          ),
          h('tr', { class: 'lot-h-sum' }, h('td'), h('td', {}, 'Total'), h('td'), h('td', { class: 'num' }, String(sum.A)), h('td', { class: 'num' }, String(sum.B))),
        ),
      );
    },
  };
}
