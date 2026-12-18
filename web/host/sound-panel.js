// Host panel "Sound": volume, mute (both saved in this browser) and a sound test.
// The host window is the only window that plays sounds.
import { h, setText } from '../core/dom.js';
import { SOUND_NAMES, playSound, setMuted, setVolume, soundState } from '../core/sound.js';

export function createSoundPanel() {
  const state = soundState();
  const muteBtn = h('button', { class: 'btn sound-mute', onClick: () => {
    setMuted(!soundState().muted);
    refresh();
  } });
  const volume = h('input', { class: 'sound-volume', type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(state.volume * 100)), 'aria-label': 'Volume' });
  const volumeText = h('span', { class: 'sound-volume-text num' });
  volume.addEventListener('input', () => {
    setVolume(Number(volume.value) / 100);
    refresh();
  });
  // Give the focus back, so the keyboard shortcuts work again right away
  volume.addEventListener('change', () => volume.blur());
  volume.addEventListener('pointerup', () => volume.blur());

  const status = h('div', { class: 'sound-status' });
  const testButtons = SOUND_NAMES.map((name) => {
    const b = h('button', { class: 'btn sound-test-btn', dataset: { sound: name }, onClick: () => {
      if (!playSound(name)) refresh();
    } }, name);
    return { name, b };
  });

  const el = h(
    'section',
    { class: 'panel panel-sound' },
    h('h2', { class: 'panel-title label' }, 'Sound'),
    h('div', { class: 'sound-row' }, muteBtn, volume, volumeText),
    status,
    h('div', { class: 'sound-test-label label' }, 'Sound test'),
    h('div', { class: 'sound-test' }, testButtons.map((t) => t.b)),
  );

  function refresh() {
    const s = soundState();
    setText(muteBtn, s.muted ? 'Sound off – click to turn on' : 'Sound on');
    muteBtn.classList.toggle('is-muted', s.muted);
    setText(volumeText, `${Math.round(s.volume * 100)} %`);
    for (const t of testButtons) {
      const ok = s.loaded.includes(t.name);
      t.b.disabled = !ok || s.muted;
      t.b.title = ok ? `Play "${t.name}"` : `sounds/${t.name}.wav is missing`;
    }
    const missing = SOUND_NAMES.filter((n) => !s.loaded.includes(n));
    let text = `${s.loaded.length} sounds loaded – played by this window only.`;
    if (missing.length) text += ` Missing: ${missing.join(', ')}.`;
    if (s.blocked) text = 'Click anywhere in this window once – the browser only allows sound after a click.';
    setText(status, text);
    status.classList.toggle('is-warning', s.blocked || missing.length > 0);
  }

  refresh();
  setInterval(refresh, 1500);
  return { el, refresh };
}
