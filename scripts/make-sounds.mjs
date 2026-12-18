// Generates all sounds of the show by synthesis (no samples, no downloads).
//
//   node scripts/make-sounds.mjs        (or: npm run sounds)
//
// Writes sounds/<name>.wav (44.1 kHz, 16 bit, mono). Every sound is
// normalized to a peak of −3 dBFS and gets a short fade-in and fade-out,
// so nothing clicks. Running it again gives exactly the same files.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const PEAK = 10 ** (-3 / 20); // −3 dBFS
const FADE = 0.006; // seconds
const OUT = fileURLToPath(new URL('../sounds/', import.meta.url));

// ---------------------------------------------------------------- building blocks

const TAU = Math.PI * 2;
const note = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI note → Hz

/** Empty buffer of a given length in seconds */
const buffer = (seconds) => new Float64Array(Math.round(seconds * RATE));

/** Band-limited-ish oscillators (a few harmonics keep them warm, not shrill) */
const WAVES = {
  sine: (p) => Math.sin(p),
  triangle: (p) => (2 / Math.PI) * Math.asin(Math.sin(p)),
  // soft square / saw: summed harmonics instead of hard edges
  square: (p) => (4 / Math.PI) * (Math.sin(p) + Math.sin(3 * p) / 3 + Math.sin(5 * p) / 5 + Math.sin(7 * p) / 7 + Math.sin(9 * p) / 9),
  saw: (p) => (2 / Math.PI) * (Math.sin(p) - Math.sin(2 * p) / 2 + Math.sin(3 * p) / 3 - Math.sin(4 * p) / 4 + Math.sin(5 * p) / 5 - Math.sin(6 * p) / 6 + Math.sin(7 * p) / 7),
};

/**
 * Adds one tone to buf.
 * freq: Hz or a function t → Hz · start, dur in seconds · env: { a, d, s, r } (seconds / level)
 * or { decay } for a plucked / bell tone · vibrato: { rate, depth } (Hz, cents)
 */
function tone(buf, { wave = 'sine', freq, start = 0, dur, gain = 1, env = { a: 0.01, d: 0.05, s: 0.8, r: 0.1 }, vibrato = null }) {
  const from = Math.round(start * RATE);
  const len = Math.round(dur * RATE);
  const osc = WAVES[wave];
  let phase = 0;
  for (let i = 0; i < len && from + i < buf.length; i++) {
    const t = i / RATE;
    let f = typeof freq === 'function' ? freq(t) : freq;
    if (vibrato) f *= 2 ** ((vibrato.depth / 1200) * Math.sin(TAU * vibrato.rate * t) * Math.min(1, t / 0.15));
    phase += (TAU * f) / RATE;
    let amp;
    if (env.decay != null) {
      amp = Math.min(1, t / (env.a ?? 0.004)) * Math.exp(-t / env.decay);
    } else {
      const { a, d, s, r } = env;
      if (t < a) amp = t / a;
      else if (t < a + d) amp = 1 - (1 - s) * ((t - a) / d);
      else amp = s;
      const left = dur - t;
      if (left < r) amp *= Math.max(0, left / r);
    }
    buf[from + i] += osc(phase) * amp * gain;
  }
}

/** Soft noise burst (for ticks and drum hits) */
function noise(buf, { start = 0, dur, gain = 1, decay = 0.02, seed = 1 }) {
  let x = seed * 9973;
  const rand = () => {
    x = (x * 16807) % 2147483647;
    return (x / 2147483647) * 2 - 1;
  };
  const from = Math.round(start * RATE);
  for (let i = 0; i < Math.round(dur * RATE) && from + i < buf.length; i++) {
    const t = i / RATE;
    buf[from + i] += rand() * Math.exp(-t / decay) * gain;
  }
}

/** One-pole low-pass – takes the edge off */
function lowpass(buf, cutoff) {
  const k = 1 - Math.exp((-TAU * cutoff) / RATE);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += k * (buf[i] - y);
    buf[i] = y;
  }
  return buf;
}

/** Short room echo for warmth */
function room(buf, { delay = 0.045, feedback = 0.25, mix = 0.18 } = {}) {
  const d = Math.round(delay * RATE);
  const out = Float64Array.from(buf);
  for (let i = d; i < out.length; i++) out[i] += out[i - d] * feedback;
  for (let i = 0; i < buf.length; i++) buf[i] = buf[i] * (1 - mix) + out[i] * mix;
  return buf;
}

/** Peak −3 dBFS, fade in/out, 16-bit WAV */
function finish(buf) {
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  const scale = peak > 0 ? PEAK / peak : 0;
  const fade = Math.round(FADE * RATE);
  const pcm = Buffer.alloc(44 + buf.length * 2);
  for (let i = 0; i < buf.length; i++) {
    let g = scale;
    if (i < fade) g *= i / fade;
    if (i > buf.length - 1 - fade) g *= (buf.length - 1 - i) / fade;
    const v = Math.max(-1, Math.min(1, buf[i] * g));
    pcm.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  // RIFF header
  pcm.write('RIFF', 0);
  pcm.writeUInt32LE(36 + buf.length * 2, 4);
  pcm.write('WAVE', 8);
  pcm.write('fmt ', 12);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20); // PCM
  pcm.writeUInt16LE(1, 22); // mono
  pcm.writeUInt32LE(RATE, 24);
  pcm.writeUInt32LE(RATE * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36);
  pcm.writeUInt32LE(buf.length * 2, 40);
  return pcm;
}

/** Bell-like "ding": fundamental plus inharmonic partials */
function bell(buf, freq, start, { decay = 0.35, gain = 1 } = {}) {
  tone(buf, { wave: 'sine', freq, start, dur: decay * 5, gain, env: { decay } });
  tone(buf, { wave: 'sine', freq: freq * 2.0, start, dur: decay * 3, gain: gain * 0.35, env: { decay: decay * 0.6 } });
  tone(buf, { wave: 'sine', freq: freq * 2.76, start, dur: decay * 2, gain: gain * 0.18, env: { decay: decay * 0.35 } });
}

/** Warm brass-like note for jingles and the fanfare */
function brass(buf, n, start, dur, gain = 1) {
  const env = { a: 0.03, d: 0.12, s: 0.75, r: Math.min(0.25, dur / 3) };
  const vib = dur > 0.5 ? { rate: 5.2, depth: 9 } : null;
  tone(buf, { wave: 'saw', freq: note(n), start, dur, gain, env, vibrato: vib });
  tone(buf, { wave: 'saw', freq: note(n) * 1.004, start, dur, gain: gain * 0.6, env, vibrato: vib });
  tone(buf, { wave: 'triangle', freq: note(n - 12), start, dur, gain: gain * 0.35, env });
}

// ---------------------------------------------------------------- the sounds

export const SOUNDS = {
  // A team buzzed – short, immediately audible (< 0.4 s)
  buzz() {
    const b = buffer(0.32);
    const env = { a: 0.003, d: 0.04, s: 0.85, r: 0.06 };
    tone(b, { wave: 'square', freq: note(57), dur: 0.32, gain: 0.6, env });
    tone(b, { wave: 'square', freq: note(64), dur: 0.32, gain: 0.45, env });
    tone(b, { wave: 'sine', freq: note(45), dur: 0.32, gain: 0.5, env });
    return lowpass(b, 2600);
  },

  // Right – bright two-note step upwards
  correct() {
    const b = buffer(0.95);
    bell(b, note(76), 0, { decay: 0.22 });
    tone(b, { wave: 'triangle', freq: note(76), dur: 0.2, gain: 0.35, env: { decay: 0.12 } });
    bell(b, note(83), 0.14, { decay: 0.32, gain: 1.05 });
    tone(b, { wave: 'triangle', freq: note(83), start: 0.14, dur: 0.4, gain: 0.35, env: { decay: 0.2 } });
    return room(lowpass(b, 6500));
  },

  // Wrong – dull tone sliding down
  wrong() {
    const b = buffer(0.75);
    const env = { a: 0.01, d: 0.1, s: 0.8, r: 0.15 };
    tone(b, { wave: 'square', freq: (t) => note(55) * 2 ** (-t * 0.9), dur: 0.7, gain: 0.7, env });
    tone(b, { wave: 'triangle', freq: (t) => note(43) * 2 ** (-t * 0.9), dur: 0.7, gain: 0.6, env });
    return lowpass(b, 900);
  },

  // Survey Says strike – the classic hard "ehhh" (≈ 0.8 s)
  strike() {
    const b = buffer(0.8);
    const env = { a: 0.004, d: 0.05, s: 0.9, r: 0.08 };
    for (const [n, g, detune] of [
      [41, 0.8, 1],
      [42, 0.55, 1.003],
      [48, 0.5, 0.998],
      [53, 0.35, 1],
    ]) {
      tone(b, { wave: 'saw', freq: note(n) * detune, dur: 0.8, gain: g, env });
    }
    tone(b, { wave: 'square', freq: note(41) / 2, dur: 0.8, gain: 0.35, env });
    return lowpass(b, 1800);
  },

  // Answer / clue revealed – short "ding"
  reveal() {
    const b = buffer(0.7);
    bell(b, note(81), 0, { decay: 0.16 });
    bell(b, note(88), 0.002, { decay: 0.1, gain: 0.25 });
    return room(lowpass(b, 7000));
  },

  // Global points count up – a few soft ticks
  scoreUpdate() {
    const b = buffer(0.62);
    for (let i = 0; i < 6; i++) {
      const at = i * 0.1;
      tone(b, { wave: 'sine', freq: note(84 + i), start: at, dur: 0.06, gain: 0.5, env: { decay: 0.012, a: 0.001 } });
      noise(b, { start: at, dur: 0.03, gain: 0.08, decay: 0.004, seed: i + 3 });
    }
    return lowpass(b, 5000);
  },

  // End of a round – short major chord
  roundEnd() {
    const b = buffer(1.3);
    for (const [n, at] of [
      [60, 0],
      [64, 0.035],
      [67, 0.07],
      [72, 0.105],
    ]) {
      brass(b, n, at, 1.1 - at, 0.5);
    }
    tone(b, { wave: 'triangle', freq: note(48), dur: 1.1, gain: 0.5, env: { a: 0.02, d: 0.3, s: 0.5, r: 0.4 } });
    return room(lowpass(b, 3200), { mix: 0.22 });
  },

  // A game starts – small jingle (≈ 2.5 s)
  formatIntro() {
    const b = buffer(2.6);
    const seq = [
      [67, 0.0, 0.14],
      [72, 0.16, 0.14],
      [76, 0.32, 0.14],
      [79, 0.48, 0.28],
      [76, 0.8, 0.14],
      [79, 0.96, 0.9],
    ];
    for (const [n, at, dur] of seq) {
      tone(b, { wave: 'square', freq: note(n), start: at, dur, gain: 0.35, env: { a: 0.006, d: 0.08, s: 0.6, r: 0.06 } });
      bell(b, note(n), at, { decay: 0.12, gain: 0.35 });
    }
    // closing chord
    for (const n of [60, 64, 67, 72]) brass(b, n, 0.96, 1.5, 0.3);
    tone(b, { wave: 'triangle', freq: note(36), start: 0.96, dur: 1.5, gain: 0.5, env: { a: 0.02, d: 0.3, s: 0.6, r: 0.6 } });
    noise(b, { start: 0.96, dur: 0.3, gain: 0.25, decay: 0.05, seed: 7 });
    return room(lowpass(b, 3800), { mix: 0.22 });
  },

  // Final screen – festive fanfare (≈ 5 s)
  finale() {
    const b = buffer(5.4);
    const call = [
      [67, 0.0, 0.16],
      [67, 0.18, 0.16],
      [67, 0.36, 0.16],
      [72, 0.56, 0.75],
      [67, 1.36, 0.22],
      [72, 1.6, 0.22],
      [76, 1.84, 0.5],
      [74, 2.38, 0.2],
      [76, 2.6, 0.2],
      [79, 2.82, 2.3],
    ];
    for (const [n, at, dur] of call) brass(b, n, at, dur, 0.55);
    // harmony under the last note
    for (const n of [64, 67, 72]) brass(b, n, 2.82, 2.3, 0.3);
    // bass line
    for (const [n, at, dur] of [
      [48, 0.56, 0.75],
      [43, 1.36, 0.46],
      [48, 1.84, 0.95],
      [36, 2.82, 2.3],
    ]) {
      tone(b, { wave: 'triangle', freq: note(n), start: at, dur, gain: 0.55, env: { a: 0.02, d: 0.2, s: 0.7, r: 0.3 } });
    }
    // timpani-like hits
    for (const [at, seed] of [
      [0.56, 1],
      [1.84, 2],
      [2.82, 3],
    ]) {
      tone(b, { wave: 'sine', freq: (t) => note(36) * (1 + 0.15 * Math.exp(-t * 30)), start: at, dur: 0.9, gain: 0.7, env: { decay: 0.25, a: 0.003 } });
      noise(b, { start: at, dur: 0.15, gain: 0.15, decay: 0.03, seed });
    }
    return room(lowpass(b, 3600), { delay: 0.06, feedback: 0.3, mix: 0.25 });
  },
};

// ---------------------------------------------------------------- write

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  mkdirSync(OUT, { recursive: true });
  for (const [name, make] of Object.entries(SOUNDS)) {
    const wav = finish(make());
    writeFileSync(join(OUT, `${name}.wav`), wav);
    console.log(`sounds/${name}.wav  ${((wav.length - 44) / 2 / RATE).toFixed(2)} s`);
  }
}
