// Sound module with named placeholders.
//
// The files live in the folder sounds/ (file name = sound name, e.g.
// sounds/reveal.mp3). The server lists the available files under
// /api/sounds. If a file is missing, nothing happens – silently.

/** Known names – games may use their own in addition. */
export const SOUND_NAMES = ['formatIntro', 'reveal', 'roundEnd', 'correct', 'wrong', 'scoreUpdate', 'buzz'];

const sounds = new Map();
let enabled = true;

export async function initSounds() {
  try {
    const res = await fetch('/api/sounds', { cache: 'no-store' });
    const manifest = await res.json();
    for (const [name, url] of Object.entries(manifest)) {
      const audio = new Audio(url);
      audio.preload = 'auto';
      sounds.set(name, audio);
    }
  } catch {
    // No manifest → no sounds. Not an error.
  }
}

export function setSoundEnabled(value) {
  enabled = Boolean(value);
}

export function playSound(name) {
  if (!enabled) return;
  const base = sounds.get(name);
  if (!base) return;
  try {
    // Copy, so the same sound may overlap
    const audio = base.cloneNode();
    audio.play()?.catch(() => {});
  } catch {
    // Browser blocks audio (window not clicked yet) → stay silent
  }
}
