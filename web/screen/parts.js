// Fixed building blocks of the TV view: chapter bar, lower third, score bug.
import { formatNumber, h, replay, setText } from '../core/dom.js';

/** Chapter bar at the top: all games, small and subdued. */
export function createChapters() {
  const el = h('div', { class: 'chapters', 'aria-hidden': 'true' });
  const items = new Map();

  return {
    el,
    update(view) {
      const ids = view.chapters.map((c) => c.id).join('|');
      if (el.dataset.ids !== ids) {
        el.dataset.ids = ids;
        el.replaceChildren();
        items.clear();
        view.chapters.forEach((chapter, i) => {
          const item = h(
            'div',
            { class: 'chapter' },
            h('span', { class: 'chapter-name' }, `${String(i + 1).padStart(2, '0')} ${chapter.name}`),
            h('span', { class: 'chapter-bar' }),
          );
          items.set(chapter.id, item);
          el.append(item);
        });
      }
      for (const chapter of view.chapters) {
        const item = items.get(chapter.id);
        item.style.setProperty('--c', chapter.color);
        item.classList.toggle('is-active', chapter.active);
        item.classList.toggle('is-done', chapter.done && !chapter.active);
      }
    },
  };
}

/** Lower third bottom left: game name + extra text (e.g. "Round 3"). */
export function createLowerThird() {
  const name = h('span', { class: 'lt-name display' });
  const sub = h('span', { class: 'lt-sub label' });
  const subBox = h('div', { class: 'lt-info' }, sub);
  const el = h('div', { class: 'lower-third' }, h('div', { class: 'lt-tab' }, name), subBox);

  return {
    el,
    update(view, subText, { entrance = false, animate = false } = {}) {
      el.style.setProperty('--fc', view.current.color);
      setText(name, view.current.name);
      const text = subText ?? '';
      const changed = sub.textContent !== text;
      setText(sub, text);
      subBox.hidden = !text;
      if (entrance) replay(el, 'is-entering');
      else if (changed && animate && text) replay(subBox, 'is-ticking');
    },
  };
}

/** Game points bottom right: "TEAM A 2 : 1 TEAM B" */
export function createScorebug() {
  const nameA = h('span', { class: 'sb-name' });
  const nameB = h('span', { class: 'sb-name' });
  const numA = h('span', { class: 'sb-num display num' });
  const numB = h('span', { class: 'sb-num display num' });
  const el = h('div', { class: 'scorebug' }, nameA, numA, h('span', { class: 'sb-sep' }, ':'), numB, nameB);

  return {
    el,
    update(view, { animate = false } = {}) {
      setText(nameA, view.teams.A);
      setText(nameB, view.teams.B);
      for (const [team, num] of [['A', numA], ['B', numB]]) {
        const value = formatNumber(view.formatPoints[team]);
        if (num.textContent !== value) {
          const hadValue = num.textContent !== '';
          setText(num, value);
          if (animate && hadValue) replay(num, 'is-bumped');
        }
      }
    },
  };
}
