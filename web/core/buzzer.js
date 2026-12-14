// Buzzer input via the Gamepad API.
//
// The arcade buttons are connected to a USB encoder that shows up in the
// browser as ONE gamepad with several buttons. Which button belongs to which
// team is stored in the settings (buzzer test screen in the host window).
//
// Where is it read?
//  - In the host window (it has the focus during the evening; typing happens there).
//  - Also in the screen window as a fallback: if the browser only delivers the
//    gamepad data to one of the two windows, the buzz still arrives.
//    Duplicate reports do no harm – the first valid buzz immediately locks
//    all others on the server.
//  - Not in the TV preview (iframe) inside the host window.
//
// Notes on the Gamepad API:
//  - Only available on "secure" pages. http://localhost counts as one.
//  - The browser only reports a gamepad after a button has been pressed once
//    while the page was visible.
//  - Chrome polls gamepads about every 16 ms. If both teams press within the
//    same polling cycle, a coin flip decides.

const POLL_MS = 8; // in addition to requestAnimationFrame (keeps running when rAF is throttled)

export function gamepadSupported() {
  return typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
}

/**
 * @param {object} handlers
 *   onTeam(team)               – a team's assigned button was pressed
 *   onButton({pad, button, name}) – any button was pressed (for "Assign")
 *   onChange(pads)             – raw state changed: [{ index, id, buttons: [bool] }]
 */
export function createGamepadReader({ onTeam, onButton, onChange } = {}) {
  let mapping = { A: null, B: null };
  const previous = new Map();
  let lastSignature = '';
  let running = true;

  function read() {
    if (!gamepadSupported()) return [];
    let list;
    try {
      list = [...navigator.getGamepads()];
    } catch {
      return []; // z. B. durch Permissions-Policy blockiert
    }
    return list
      .filter(Boolean)
      .map((pad) => ({
        index: pad.index,
        id: pad.id,
        buttons: pad.buttons.map((b) => Boolean(b.pressed || b.value > 0.5)),
      }));
  }

  function poll() {
    if (!running) return;
    const pads = read();
    const rising = [];
    for (const pad of pads) {
      pad.buttons.forEach((pressed, button) => {
        const key = `${pad.index}:${button}`;
        if (pressed && !previous.get(key)) rising.push({ pad: pad.index, button, name: pad.id });
        previous.set(key, pressed);
      });
    }

    if (rising.length) {
      for (const r of rising) onButton?.(r);
      const teams = ['A', 'B'].filter((team) => {
        const m = mapping[team];
        return m && rising.some((r) => r.pad === m.pad && r.button === m.button);
      });
      // Both pressed in the same polling cycle → coin flip decides the order
      if (teams.length === 2 && Math.random() < 0.5) teams.reverse();
      for (const team of teams) onTeam?.(team);
    }

    const signature = JSON.stringify(pads);
    if (signature !== lastSignature) {
      lastSignature = signature;
      onChange?.(pads);
    }
  }

  function frame() {
    poll();
    if (running) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const timer = setInterval(poll, POLL_MS);
  const refresh = () => poll();
  window.addEventListener('gamepadconnected', refresh);
  window.addEventListener('gamepaddisconnected', refresh);

  return {
    setMapping(next) {
      mapping = { A: next?.A ?? null, B: next?.B ?? null };
    },
    /** Current raw state (for the first display in the test screen). */
    snapshot: read,
    stop() {
      running = false;
      clearInterval(timer);
      window.removeEventListener('gamepadconnected', refresh);
      window.removeEventListener('gamepaddisconnected', refresh);
    },
  };
}

/** Readable description of a mapping. */
export function describeMapping(m) {
  if (!m) return 'not assigned';
  return `Gamepad ${m.pad + 1} · button ${m.button + 1}`;
}
