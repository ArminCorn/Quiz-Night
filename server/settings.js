// Device settings that are NOT game state (e.g. buzzer mapping).
// Stored in data/settings.json, survive "New game" and cannot be undone.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Keys that are not allowed as keyboard buzzers (used by the core).
export const RESERVED_KEYS = [' ', 'z'];

export function defaultSettings(config) {
  const keys = config?.buzzer?.keys ?? {};
  return {
    buzzer: {
      // Gamepad button per team: { pad: gamepad index, button: button index, name: device name } or null
      gamepad: { A: null, B: null },
      // Keyboard substitute per team (one character, lower case)
      keys: { A: normalizeKey(keys.A) ?? 'a', B: normalizeKey(keys.B) ?? 'l' },
    },
  };
}

export function createSettingsStore({ dataDir, config }) {
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, 'settings.json');
  let settings = defaultSettings(config);

  if (existsSync(file)) {
    try {
      settings = validate(JSON.parse(readFileSync(file, 'utf8')), settings);
    } catch (err) {
      console.error(`[settings] data/settings.json unreadable (${err.message}) – using defaults.`);
    }
  }

  function save() {
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(settings, null, 2));
    renameSync(tmp, file);
  }

  return {
    get: () => settings,
    /** Partial update of the buzzer settings. Throws for invalid values. */
    updateBuzzer(patch) {
      const next = validate({ buzzer: { ...settings.buzzer, ...patch } }, settings);
      settings = next;
      save();
      return settings;
    },
  };
}

function normalizeKey(key) {
  if (typeof key !== 'string' || key.length !== 1) return null;
  const k = key.toLowerCase();
  return /^[a-z0-9]$/.test(k) && !RESERVED_KEYS.includes(k) ? k : null;
}

function validMapping(m) {
  if (m == null) return null;
  const pad = Number(m.pad);
  const button = Number(m.button);
  if (!Number.isInteger(pad) || pad < 0 || pad > 15) throw new Error('Invalid gamepad index.');
  if (!Number.isInteger(button) || button < 0 || button > 63) throw new Error('Invalid gamepad button.');
  return { pad, button, name: String(m.name ?? '').slice(0, 120) };
}

function validate(input, fallback) {
  const b = input?.buzzer ?? {};
  const gamepad = { A: validMapping(b.gamepad?.A), B: validMapping(b.gamepad?.B) };
  if (gamepad.A && gamepad.B && gamepad.A.pad === gamepad.B.pad && gamepad.A.button === gamepad.B.button) {
    throw new Error('Both teams have the same gamepad button.');
  }
  const keys = { A: normalizeKey(b.keys?.A), B: normalizeKey(b.keys?.B) };
  if (!keys.A || !keys.B) throw new Error('Keyboard buzzers: one letter or digit each, please (not Space or Z).');
  if (keys.A === keys.B) throw new Error('Both teams have the same key.');
  return { ...fallback, buzzer: { gamepad, keys } };
}
