// Host view (/host): controls, preview, keyboard shortcuts.
import '../styles/base.css';
import './host.css';
import { connect } from '../core/connection.js';
import { formatNumber, h, setText } from '../core/dom.js';
import { allFormatClients, formatClient, resolveLabel } from '../core/formats.js';
import { createGamepadReader } from '../core/buzzer.js';
import { createBuzzerPanel } from './buzzer-panel.js';
import { initSounds, playSound } from '../core/sound.js';
import { createSoundPanel } from './sound-panel.js';

const TEAMS = ['A', 'B'];
const PHASE_NAMES = { lobby: 'Overview', intro: 'Intro', play: 'Game running', summary: 'Standings' };

let view = null;
let settings = null; // device settings (buzzer mapping) from the server
const conn = connect('host', { onState, onError: toast, onStatus, onSettings, onCheck });
const send = (scope, name, payload) => conn.send(scope, name, payload);

// ---------------------------------------------------------------- Buzzer
const buzzerPanel = createBuzzerPanel({
  saveBuzzer: (patch) => conn.raw({ t: 'settings', buzzer: patch }),
  setTesting: (on) => conn.raw({ t: 'buzzerTest', on }),
  conflictsFor: keyConflict,
  toast,
  getTeams: () => view?.teams,
});
const gamepads = createGamepadReader({
  onTeam(team) {
    if (buzzerPanel.isOpen()) buzzerPanel.lamp(team);
    else buzz(team, 'gamepad');
  },
  onButton: (press) => buzzerPanel.onButton(press),
  onChange: (pads) => buzzerPanel.onPads(pads),
});

function buzz(team, source) {
  if (source === 'manual' && view && !view.buzzer?.open?.[team]) {
    return toast(`The buzzer for ${view.teams[team]} is not open right now.`);
  }
  send('core', 'buzz', { team, source });
}

/** Is the key already used? Returns a description or null. */
function keyConflict(key) {
  if (key === ' ' || key === 'z') return 'core (Space / Undo)';
  for (const [id, client] of Object.entries(allFormatClients())) {
    const hit = (client.shortcuts ?? []).find((s) => s.key.toLowerCase() === key);
    if (hit) return `game "${id}"`;
  }
  return null;
}

function buzzerKeyTeam(key) {
  const keys = settings?.buzzer?.keys;
  if (!keys) return null;
  return key === keys.A ? 'A' : key === keys.B ? 'B' : null;
}

// ================================================================ Layout

const app = document.getElementById('app');

const statusDot = h('span', { class: 'status-dot' });
const statusText = h('span', {}, 'connecting …');
const phaseBadge = h('span', { class: 'phase-badge label' });

// ---------------------------------------------------------------- Content check (host only)
// A game can offer an overview of its content (e.g. Countrivia: all countries).
// It is only sent to this window, never to the TV.
const checkTitle = h('h2', { class: 'display bp-title' });
const checkBody = h('div', { class: 'check-body' });
const checkPanel = h(
  'div',
  { class: 'buzzer-panel check-panel', hidden: true, role: 'dialog', 'aria-label': 'Content check' },
  h(
    'div',
    { class: 'bp-box check-box' },
    h('div', { class: 'bp-head' }, checkTitle, h('button', { class: 'btn', type: 'button', onClick: () => closeCheck() }, 'Done', h('kbd', {}, 'Esc'))),
    checkBody,
  ),
);
let checkOpenId = null;

function openCheck(id, name) {
  checkOpenId = id;
  setText(checkTitle, `Check: ${name}`);
  checkBody.replaceChildren(h('p', { class: 'hint' }, 'Loading …'));
  checkPanel.hidden = false;
  conn.raw({ t: 'check', id });
}

function closeCheck() {
  checkOpenId = null;
  checkPanel.hidden = true;
  checkBody.replaceChildren();
}

function onCheck(msg) {
  if (msg.id !== checkOpenId) return;
  checkBody.replaceChildren();
  formatClient(msg.id)?.mountCheck?.(checkBody, msg.data);
}

// Half-time break on/off – possible at any time
const halfTimeBtn = h('button', { class: 'btn btn-ghost', onClick: () => send('core', 'toggleHalfTime') }, 'Half-time break');
// Final screen (WINNER / IT'S A TIE!) on/off – possible at any time
const finaleBtn = h('button', { class: 'btn btn-ghost', onClick: () => send('core', 'toggleFinale') }, 'Final screen');

const header = h(
  'header',
  { class: 'host-header' },
  h('div', { class: 'brand' }, h('span', { class: 'brand-title display' }, 'Quiz Night'), h('span', { class: 'brand-sub label' }, 'Host')),
  phaseBadge,
  h(
    'div',
    { class: 'header-right' },
    h('span', { class: 'status' }, statusDot, statusText),
    halfTimeBtn,
    finaleBtn,
    h('button', { class: 'btn btn-ghost', onClick: () => buzzerPanel.open() }, 'Buzzer'),
    h('button', { class: 'btn btn-ghost', onClick: openScreenWindow }, 'Open TV window'),
    h('button', { class: 'btn btn-danger-ghost', onClick: newGame }, 'New game'),
  ),
);

// Next step
const nextLabel = h('div', { class: 'next-label' });
const nextDetail = h('div', { class: 'next-detail' });
const nextBtn = h('button', { class: 'btn btn-primary btn-big', onClick: () => send('core', 'next') }, 'Next', h('kbd', {}, 'Space'));
const nextPanel = panel('Next step', h('div', { class: 'next-row' }, h('div', { class: 'next-text' }, nextLabel, nextDetail), nextBtn), 'panel-next');

// Phase area (changes with the phase)
const phaseTitle = h('h2', { class: 'panel-title label' });
const phaseBody = h('div', { class: 'phase-body' });
const phasePanel = h('section', { class: 'panel panel-phase' }, phaseTitle, phaseBody);
let phase = null; // { key, update, destroy }

// Points
const points = createPointsPanel();

// Undo
const undoLabel = h('div', { class: 'undo-label' });
const undoBtn = h('button', { class: 'btn btn-big', onClick: undo }, 'Undo', h('kbd', {}, 'Z'));
const undoPanel = panel('Undo', h('div', { class: 'undo-row' }, undoBtn, undoLabel));

// Preview
const preview = h('iframe', { class: 'preview-frame', src: '/screen?preview=1', title: 'TV preview', tabindex: '-1' });
const previewPanel = panel('TV preview (live)', h('div', { class: 'preview-box' }, preview));

// Shortcuts
const legendList = h('dl', { class: 'legend' });
const legendPanel = panel('Keyboard shortcuts', legendList);

// Running order
const chapterList = h('ol', { class: 'chapter-list' });
const chapterPanel = panel('Running order', chapterList);

// Sound (only the host window plays sounds)
const soundPanel = createSoundPanel();
initSounds().then(() => soundPanel.refresh());

const toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });

app.append(
  header,
  h(
    'main',
    { class: 'host-main' },
    h('div', { class: 'col col-left' }, nextPanel, phasePanel, points.el),
    h('div', { class: 'col col-right' }, previewPanel, undoPanel, legendPanel, chapterPanel, soundPanel.el),
  ),
  buzzerPanel.el,
  checkPanel,
  toasts,
);

function panel(title, body, extraClass = '') {
  return h('section', { class: `panel ${extraClass}` }, h('h2', { class: 'panel-title label' }, title), body);
}

// ================================================================ State

function onStatus(online) {
  statusDot.classList.toggle('is-online', online);
  setText(statusText, online ? 'connected' : 'disconnected – reconnecting …');
  document.body.classList.toggle('is-offline', !online);
}

function onSettings(msg) {
  settings = msg.settings;
  gamepads.setMapping(settings.buzzer.gamepad);
  buzzerPanel.updateSettings(settings);
  if (view) renderLegend(view);
}

function onState(msg) {
  view = msg.view;
  for (const effect of msg.effects ?? []) if (effect.sound) playSound(effect.sound, effect.delay ?? 0);
  render();
}

function render() {
  const v = view;
  setText(phaseBadge, v.finale ? 'Final screen' : v.halfTime ? 'Half-time break' : PHASE_NAMES[v.phase] ?? v.phase);
  phaseBadge.style.setProperty('--c', v.finale || v.halfTime ? 'var(--paper)' : v.current?.color ?? 'var(--paper-faint)');
  setText(halfTimeBtn, v.halfTime ? 'End half-time break' : 'Half-time break');
  halfTimeBtn.classList.toggle('is-on', v.halfTime);
  halfTimeBtn.disabled = v.finale;
  setText(finaleBtn, v.finale ? 'Close final screen' : 'Final screen');
  finaleBtn.classList.toggle('is-on', v.finale);

  // Next step
  const step = nextStep(v);
  setText(nextLabel, step.label);
  setText(nextDetail, step.detail ?? '');
  nextDetail.hidden = !step.detail;
  nextBtn.disabled = Boolean(step.disabled);

  // Phase
  const key = v.phase === 'play' || v.phase === 'intro' ? `${v.phase}:${v.current?.id}` : v.phase;
  if (phase?.key !== key) {
    phase?.destroy?.();
    phaseBody.replaceChildren();
    phase = { key, ...createPhase(v) };
  }
  setText(phaseTitle, phase.title(v));
  phase.update(v);

  points.update(v);

  // Undo
  undoBtn.disabled = !v.undo;
  setText(undoLabel, v.undo ? `Last action: ${v.undo.label}` : 'Nothing to undo yet.');

  renderLegend(v);
  renderChapters(v);
}

// ================================================================ Next step

function nextStep(v) {
  if (v.finale) {
    return {
      label: 'The final screen is on.',
      detail: 'Space does nothing now. "Close final screen" (top right) brings back the TV picture from before.',
      disabled: true,
    };
  }
  if (v.halfTime) {
    const back = v.phase === 'lobby' ? 'the overview' : v.current ? v.current.name : 'the game';
    return { label: 'End the half-time break', detail: `The TV goes back to ${back}.` };
  }
  switch (v.phase) {
    case 'lobby':
      return v.next
        ? { label: `Start ${v.next.name}`, detail: 'The TV shows the intro screen of the game.' }
        : { label: 'Open the final screen', detail: 'All games played – the TV shows WINNER (or IT\'S A TIE!) with the final standings.' };
    case 'intro':
      return { label: `End intro – ${v.current.name} begins`, detail: 'The lower third slides in, the game points appear.' };
    case 'play': {
      const client = formatClient(v.current?.id);
      return client?.nextStep?.(v.format, v) ?? { label: 'Next step' };
    }
    case 'summary': {
      const s = v.summary;
      if (s.step === 'result') {
        return { label: 'Show the standings', detail: `Then global points: ${v.teams.A} +${s.add.A}, ${v.teams.B} +${s.add.B}.` };
      }
      if (s.applied) {
        return v.next
          ? { label: 'Back to the overview', detail: 'The TV shows the overall standings and the next game.' }
          : { label: 'Open the final screen', detail: 'The TV shows WINNER (or IT\'S A TIE!) and the final standings.' };
      }
      return {
        label: 'Add the global points to the standings',
        detail: `${v.teams.A} +${s.add.A}, ${v.teams.B} +${s.add.B} – the numbers count up.`,
      };
    }
    default:
      return { label: '–', disabled: true };
  }
}

// ================================================================ Phases

function createPhase(v) {
  switch (v.phase) {
    case 'lobby':
      return createLobbyPhase(v);
    case 'intro':
      phaseBody.append(h('p', { class: 'hint' }, 'The TV is showing the intro screen. Space starts the game.'));
      return { title: (x) => `Intro · ${x.current.name}`, update() {} };
    case 'play':
      return createPlayPhase(v);
    case 'summary':
      return createSummaryPhase();
    default:
      return { title: () => '', update() {} };
  }
}

function createLobbyPhase(v) {
  const inputs = {};
  const fields = TEAMS.map((team) => {
    inputs[team] = h('input', { type: 'text', maxlength: '30', value: v.teams[team], autocomplete: 'off', spellcheck: 'false' });
    return h('label', { class: 'field' }, h('span', { class: 'label' }, `Team ${team}`), inputs[team]);
  });
  const form = h(
    'form',
    {
      class: 'team-form',
      onSubmit(e) {
        e.preventDefault();
        send('core', 'setTeams', { A: inputs.A.value, B: inputs.B.value });
        document.activeElement?.blur();
      },
    },
    fields,
    h('button', { class: 'btn', type: 'submit' }, 'Save names'),
  );
  const hint = h('p', { class: 'hint' });
  phaseBody.append(form, hint);

  return {
    title: () => 'Overview · Teams',
    update(x) {
      for (const team of TEAMS) if (document.activeElement !== inputs[team]) inputs[team].value = x.teams[team];
      setText(
        hint,
        x.next
          ? `Space starts ${x.next.name}. To start a different game, use the running order on the right.`
          : 'All games have been played. Space opens the final screen; the button "Final screen" at the top opens and closes it at any time.',
      );
    },
  };
}

function createPlayPhase(v) {
  const client = formatClient(v.current.id);
  const box = h('div', { class: 'format-host' });
  const endBtn = h(
    'button',
    {
      class: 'btn btn-danger-ghost',
      onClick() {
        if (confirm(`End ${view.current.name} now and go to the standings?`)) send('core', 'endFormat');
      },
    },
    'End game',
  );
  phaseBody.append(box, h('div', { class: 'phase-actions' }, endBtn));

  const inner = client?.mountHost
    ? client.mountHost(box, {
        send: (name, payload) => send('format', name, payload),
        buzz: (team) => buzz(team, 'manual'),
        toast,
        formatId: v.current.id,
      })
    : null;
  if (!inner) box.append(h('p', { class: 'hint' }, 'This game has no host controls.'));

  return {
    title: (x) => x.current.name,
    update: (x) => inner?.update(x.format, x),
    command: (name) => inner?.command?.(name),
    destroy: () => inner?.destroy?.(),
  };
}

function createSummaryPhase() {
  const rows = {};
  const table = h(
    'table',
    { class: 'summary-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Team'), h('th', {}, 'Game points'), h('th', {}, 'Total before'), h('th', {}, 'Global points'), h('th', {}, 'Total after'))),
    h(
      'tbody',
      {},
      TEAMS.map((team) => {
        rows[team] = { name: h('td'), fp: h('td', { class: 'num' }), before: h('td', { class: 'num' }), add: h('td', { class: 'num' }), after: h('td', { class: 'num strong' }) };
        const r = rows[team];
        return h('tr', {}, r.name, r.fp, r.before, r.add, r.after);
      }),
    ),
  );
  const status = h('p', { class: 'hint' });
  phaseBody.append(table, status);

  return {
    title: (x) => `Standings · after ${x.summary.formatName}`,
    update(x) {
      const s = x.summary;
      for (const team of TEAMS) {
        const r = rows[team];
        setText(r.name, `${x.teams[team]}${s.winner === team ? ' (game winner)' : ''}`);
        setText(r.fp, formatNumber(s.formatPoints?.[team] ?? 0));
        setText(r.before, formatNumber(s.before[team]));
        setText(r.add, `+${formatNumber(s.add[team])}`);
        setText(r.after, formatNumber(s.before[team] + s.add[team]));
      }
      let text = 'Not added yet. Space starts the animation on the TV.';
      if (s.step === 'result') text = `The TV shows the game winner${s.winner ? '' : ' (tie: both teams get the global points)'}. Space shows the standings.`;
      else if (s.applied) text = 'Added. The TV shows the new overall standings.';
      setText(status, text);
    },
  };
}

// ================================================================ Points

function createPointsPanel() {
  const makeRows = (scope) =>
    TEAMS.map((team) => {
      const name = h('span', { class: 'pt-name' });
      const value = h('span', { class: 'pt-value num' });
      const minus = h('button', { class: 'btn btn-square', title: 'Minus 1', onClick: () => send('core', 'adjustPoints', { scope, team, delta: -1 }) }, '−');
      const plus = h('button', { class: 'btn btn-square', title: 'Plus 1', onClick: () => send('core', 'adjustPoints', { scope, team, delta: 1 }) }, '+');
      return { team, el: h('div', { class: 'pt-row' }, name, minus, value, plus), name, value, minus, plus };
    });

  const formatRows = makeRows('format');
  const totalRows = makeRows('total');
  const formatBlock = h('div', { class: 'pt-block' }, h('h3', { class: 'pt-title label' }, 'Game points'), formatRows.map((r) => r.el));
  const totalBlock = h('div', { class: 'pt-block' }, h('h3', { class: 'pt-title label' }, 'Total points (correction)'), totalRows.map((r) => r.el));
  const el = panel('Points', h('div', { class: 'pt-grid' }, formatBlock, totalBlock));

  return {
    el,
    update(v) {
      const formatActive = v.phase === 'play' || v.phase === 'intro';
      formatBlock.classList.toggle('is-disabled', !formatActive);
      for (const r of formatRows) {
        setText(r.name, v.teams[r.team]);
        setText(r.value, formatActive ? formatNumber(v.formatPoints[r.team]) : '–');
        r.minus.disabled = r.plus.disabled = !formatActive;
      }
      for (const r of totalRows) {
        setText(r.name, v.teams[r.team]);
        setText(r.value, formatNumber(v.totalPoints[r.team]));
      }
    },
  };
}

// ================================================================ Shortcuts

function activeShortcuts(v) {
  const list = [{ key: ' ', keyLabel: 'Space', label: 'Next step', run: () => send('core', 'next') }];
  if (v?.phase === 'play') {
    const client = formatClient(v.current?.id);
    for (const s of client?.shortcuts ?? []) {
      list.push({
        key: s.key.toLowerCase(),
        keyLabel: s.keyLabel ?? s.key.toUpperCase(),
        label: resolveLabel(s.label, v),
        legend: s.legend !== false, // e.g. 1–8 share one line in the legend
        run: s.buzz
          ? () => buzz(s.buzz, 'manual')
          : s.hostCommand
            ? () => phase?.command?.(s.hostCommand) // handled by the game's own host UI (e.g. focus a field)
            : () => send(s.scope === 'core' ? 'core' : 'format', s.action, s.payload ?? {}),
      });
    }
    // Only show the keyboard buzzers if the game uses buzzers
    if (client?.buzzer && settings) {
      for (const team of TEAMS) {
        list.push({
          key: settings.buzzer.keys[team],
          keyLabel: settings.buzzer.keys[team].toUpperCase(),
          label: `Keyboard buzzer ${v.teams[team]}`,
          run: () => buzz(team, 'key'),
        });
      }
    }
  }
  list.push({ key: 'z', keyLabel: 'Z', label: 'Undo', run: undo });
  return list;
}

function renderLegend(v) {
  const items = activeShortcuts(v).filter((s) => s.legend !== false).flatMap((s) => [h('dt', {}, h('kbd', {}, s.keyLabel)), h('dd', {}, s.label)]);
  legendList.replaceChildren(...items);
}

window.addEventListener('keydown', (e) => {
  if (!view) return;
  if (!checkPanel.hidden) {
    // Content check open: Esc closes it, nothing else reacts
    if (e.key === 'Escape') closeCheck();
    if (e.key === ' ') e.preventDefault();
    return;
  }
  if (buzzerPanel.isOpen()) {
    // In the test screen: Esc closes, buzzer keys light the lamp, nothing else
    if (e.key === 'Escape') return buzzerPanel.close();
    if (e.target instanceof Element && e.target.closest('input')) return;
    const team = buzzerKeyTeam(e.key.toLowerCase());
    if (team && !e.repeat) buzzerPanel.lamp(team);
    if (e.key === ' ') e.preventDefault();
    return;
  }
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable]')) return;
  if (e.altKey) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (!e.repeat) undo();
    }
    return;
  }
  const key = e.key === ' ' || e.code === 'Space' ? ' ' : e.key.toLowerCase();
  const shortcut = activeShortcuts(view).find((s) => s.key === key);
  if (!shortcut) {
    // Keyboard buzzers always work (without an open buzzer the server ignores them silently)
    const team = buzzerKeyTeam(key);
    if (team && !e.repeat) buzz(team, 'key');
    return;
  }
  e.preventDefault();
  if (e.repeat) return;
  shortcut.run();
});

// Space must never also trigger a focused button
window.addEventListener('keyup', (e) => {
  if (e.key === ' ' && !(e.target instanceof Element && e.target.closest('input, textarea'))) e.preventDefault();
});
document.addEventListener('click', (e) => {
  const button = e.target instanceof Element ? e.target.closest('button') : null;
  if (button) button.blur();
});

// ================================================================ Running order

function renderChapters(v) {
  const items = v.chapters.map((c, i) => {
    let status = 'open';
    if (c.active) status = 'running';
    else if (c.done) status = 'played';
    else if (!c.playable) status = 'not built yet';

    let action = null;
    const check = formatClient(c.id)?.mountCheck
      ? h('button', { class: 'btn btn-small', onClick: () => openCheck(c.id, c.name) }, 'Check content')
      : null;
    if (v.phase === 'lobby' && c.playable) {
      action = h(
        'button',
        {
          class: 'btn btn-small',
          onClick() {
            if (c.done && !confirm(`${c.name} has already been played. Start it again?`)) return;
            send('core', 'startFormat', { id: c.id });
          },
        },
        c.done ? 'Again' : 'Start',
      );
    }

    return h(
      'li',
      { class: `chapter-item${c.active ? ' is-active' : ''}${c.done ? ' is-done' : ''}${c.playable ? '' : ' is-soon'}` },
      h('span', { class: 'ch-num num' }, String(i + 1).padStart(2, '0')),
      h('span', { class: 'ch-swatch', style: { background: c.color } }),
      h('span', { class: 'ch-name' }, c.name),
      h('span', { class: 'ch-status' }, status),
      h('span', { class: 'ch-actions' }, check, action),
    );
  });
  // Half-time break between the games (no game, no points)
  if (v.halfTimeAfter && v.halfTimeAfter < items.length) {
    items.splice(
      v.halfTimeAfter,
      0,
      h(
        'li',
        { class: `chapter-item chapter-break-row${v.halfTime ? ' is-active' : ''}` },
        h('span', { class: 'ch-num' }, '–'),
        h('span', { class: 'ch-swatch' }),
        h('span', { class: 'ch-name' }, 'Half-time break'),
        h('span', { class: 'ch-status' }, v.halfTime ? 'on' : `after game ${v.halfTimeAfter}`),
        null,
      ),
    );
  }
  chapterList.replaceChildren(...items);
}

// ================================================================ Actions

function undo() {
  if (!view?.undo) return toast('Nothing to undo.');
  send('core', 'undo');
}

function newGame() {
  const ok = confirm(
    'Really start a NEW GAME?\n\nAll points and the progress are reset. The team names stay. The old state is kept as a backup in the folder data/.',
  );
  if (ok) send('core', 'newGame');
}

function openScreenWindow() {
  window.open('/screen', 'quiz-night-screen', 'popup,width=1280,height=720');
}

function toast(message) {
  const el = h('div', { class: 'toast' }, message);
  toasts.append(el);
  setTimeout(() => el.classList.add('is-leaving'), 3200);
  setTimeout(() => el.remove(), 3600);
}
