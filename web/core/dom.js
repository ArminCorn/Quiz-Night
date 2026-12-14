// Small DOM helpers for the core and the games (import { h } from '@core/dom.js').

/**
 * Build an element: h('div', { class: 'x', onClick: fn }, 'Text', child, [more])
 * Texts are always inserted as text (no HTML) – safe for team names etc.
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, v);
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') Object.assign(el.dataset, value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** Only set the text if it changes (avoids needless repaints). */
export function setText(el, value) {
  const text = String(value ?? '');
  if (el.textContent !== text) el.textContent = text;
}

/** (Re)play a CSS animation by briefly removing the class. */
export function replay(el, className) {
  el.classList.remove(className);
  void el.offsetWidth; // Reflow erzwingen
  el.classList.add(className);
}

/**
 * Shrink the font size until the text fits its box.
 * The box (el) needs a fixed width; maxHeight limits the height.
 */
export function fitText(el, { max, min = 24, maxHeight, step = 4 }) {
  let size = max;
  el.style.fontSize = `${size}px`;
  const tooBig = () => el.scrollWidth > el.clientWidth + 1 || (maxHeight && el.scrollHeight > maxHeight);
  while (size > min && tooBig()) {
    size -= step;
    el.style.fontSize = `${size}px`;
  }
  return size;
}

/** Count a number up from a to b. A new call on the same element cancels the old one. */
export function countUp(el, from, to, duration = 1400) {
  const token = Symbol('count');
  el._countToken = token;
  const start = performance.now();
  el.textContent = formatNumber(from);
  return new Promise((resolve) => {
    function tick(now) {
      if (el._countToken !== token) return resolve(false);
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 2);
      el.textContent = formatNumber(Math.round(from + (to - from) * eased));
      if (p < 1) requestAnimationFrame(tick);
      else resolve(true);
    }
    requestAnimationFrame(tick);
  });
}

/** Cancel a running count-up and set the value directly. */
export function setCount(el, value) {
  el._countToken = null;
  setText(el, formatNumber(value));
}

/** Format a value (negative numbers with a real minus sign). */
export function formatNumber(n) {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}
