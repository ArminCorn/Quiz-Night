// Jam Session – screen view and host controls (runs in the browser)
//
// The website plays no music. The host starts each song on his phone and
// follows along here by key press.
import { fitText, h, replay, setText } from '@core/dom.js';
import './format.css';

const TEAMS = ['A', 'B'];
const BANNER_MS = 2600; // the score bug comes back once the banner is gone
const BARS = 28;

// Covers: built into the page when it starts (npm start) and served locally.
// file name → URL. A missing file simply has no entry → placeholder.
const coverUrls = {};
for (const [path, url] of Object.entries(import.meta.glob('./covers/*.{jpg,jpeg,png,webp}', { eager: true, query: '?url', import: 'default' }))) {
  coverUrls[path.split('/').pop()] = url;
}
const coverUrl = (file) => (file && coverUrls[file]) || null;

const STEPS = [
  ['ready', 'Ready'],
  ['two', '2-point stage'],
  ['one', '1-point stage'],
  ['reveal', 'Reveal'],
  ['year', 'Year'],
  ['result', 'Result'],
];
function stepKey(fv) {
  if (fv.step === 'play') return fv.level === 1 ? 'one' : 'two';
  if (fv.step === 'solved') return fv.level === 1 ? 'one' : 'two';
  return fv.step;
}

const scoreText = (view, score) => `${view.teams.A} +${score.A} · ${view.teams.B} +${score.B}`;

export default {
  buzzer: true,

  lowerThird(fv) {
    return fv ? `Song ${fv.songNr}` : null;
  },

  // The score bug stays hidden while a song is running (start → year)
  hideScore(fv) {
    return Boolean(fv) && ['play', 'solved', 'reveal', 'year'].includes(fv.step);
  },

  // After "Team A +3 · Team B +1" the score bug comes back with the new score
  scoreDelay(fv, prevFv) {
    return prevFv?.step === 'year' && fv?.step === 'result' && prevFv.songNr === fv.songNr ? BANNER_MS : 0;
  },

  nextStep(fv, view) {
    if (!fv) return { label: 'Next step' };
    const last = fv.songNr >= fv.songTotal;
    switch (fv.step) {
      case 'ready':
        return { label: `Start song ${fv.songNr}`, detail: 'Start the song on your phone first. Both buzzers open.' };
      case 'play':
        if (fv.answering) return { label: `${view.teams[fv.answering]} is answering`, detail: 'R = right, F = wrong', disabled: true };
        if (fv.level === 2 && !(fv.locked.A && fv.locked.B)) {
          return { label: '2-point stage running', detail: 'U unlocks the 1-point stage. Give up: "Reveal without a hit".', disabled: true };
        }
        return { label: 'Reveal without a hit', detail: 'Cover, title and artist. Nobody gets points for the song.' };
      case 'solved':
        return { label: 'Reveal the song', detail: 'Cover, title and artist – the year stays hidden.' };
      case 'reveal':
        return { label: 'Show the year', detail: 'Both teams say their guess first.' };
      case 'year':
        return { label: 'Show the song result', detail: 'Year bonus with G / H before that.' };
      case 'result':
        return last
          ? { label: 'End the game → game winner', detail: 'That was the last song. The standings follow.' }
          : { label: `On to song ${fv.songNr + 1}`, detail: fv.next ? `"${fv.next.title}" – ${fv.next.artist}` : null };
      default:
        return { label: 'Next step' };
    }
  },

  shortcuts: [
    { key: 'r', action: 'correct', label: 'Right' },
    { key: 'f', action: 'wrong', label: 'Wrong / only half right' },
    { key: 'u', action: 'unlock', label: 'Unlock the 1-point stage' },
    { key: 'g', action: 'bonus', payload: { team: 'A' }, label: (v) => `Year bonus ${v.teams.A} on/off` },
    { key: 'h', action: 'bonus', payload: { team: 'B' }, label: (v) => `Year bonus ${v.teams.B} on/off` },
    { key: '1', buzz: 'A', label: (v) => `Manual buzz: ${v.teams.A}` },
    { key: '2', buzz: 'B', label: (v) => `Manual buzz: ${v.teams.B}` },
  ],

  mountScreen,
  mountHost,
  mountCheck,
};

/** Cover or neutral test-card placeholder with the song number */
function coverEl(cls, file, nr) {
  const url = coverUrl(file);
  if (url) return h('img', { class: `${cls} jam-cover-img`, src: url, alt: '', decoding: 'async' });
  return h(
    'div',
    { class: `${cls} jam-cover-ph` },
    h('div', { class: 'jam-ph-bars' }, ['#C9C6BD', '#D8C12F', '#3DB2BE', '#44A35A', '#B0479B', '#C9362E', '#2C4BA8'].map((c) => h('span', { style: { background: c } }))),
    h('div', { class: 'jam-ph-nr display num' }, String(nr).padStart(2, '0')),
  );
}

// ================================================================ Screen

function mountScreen(root) {
  // ---- Now playing
  const npKicker = h('div', { class: 'jam-np-kicker label' });
  const npState = h('div', { class: 'jam-np-state display' });
  const eq = h(
    'div',
    { class: 'jam-eq', 'aria-hidden': 'true' },
    Array.from({ length: BARS }, (_, i) => h('span', { class: 'jam-eq-bar', style: { '--d': `${0.62 + ((i * 7) % 11) * 0.07}s`, '--o': `${-((i * 5) % 13) * 0.11}s` } })),
  );
  const nowPlaying = h('div', { class: 'jam-np' }, npKicker, npState, eq);

  // ---- Overlays: who is answering, "Wrong", "got it"
  const answerName = h('span', { class: 'jam-answer-name display' });
  const answerLabel = h('span', { class: 'jam-answer-label label' });
  const answer = h('div', { class: 'jam-answer', hidden: true }, answerName, answerLabel);
  const flash = h('div', { class: 'jam-flash display', 'aria-hidden': 'true' }, 'Wrong');

  // ---- Reveal
  const rvCover = h('div', { class: 'jam-rv-cover' });
  const rvKicker = h('div', { class: 'jam-rv-kicker label' });
  const rvTitle = h('div', { class: 'jam-rv-title display' });
  const rvArtist = h('div', { class: 'jam-rv-artist' });
  const rvYear = h('div', { class: 'jam-rv-year num' });
  const rvYearBox = h('div', { class: 'jam-rv-yearbox' }, h('div', { class: 'jam-rv-yearlabel label' }, 'Released'), rvYear);
  const reveal = h('div', { class: 'jam-reveal', hidden: true }, rvCover, h('div', { class: 'jam-rv-text' }, rvKicker, rvTitle, rvArtist, rvYearBox));

  // ---- "Team A +3 · Team B +1"
  const bannerText = h('span', { class: 'jam-banner-text display' });
  const banner = h('div', { class: 'jam-banner', 'aria-hidden': 'true' }, bannerText);

  const el = h('div', { class: 'jam-screen' }, nowPlaying, answer, flash, reveal, banner);
  root.append(el);

  let coverKey = null;
  const fitTitle = () => fitText(rvTitle, { max: 120, min: 48, maxHeight: 330, step: 4 });
  const fitArtist = () => fitText(rvArtist, { max: 60, min: 30, maxHeight: 150, step: 2 });

  return {
    update(fv, view, { animate, prev }) {
      if (!fv) return;
      const prevFv = prev?.phase === 'play' && prev.current?.id === view.current.id ? prev.format : null;
      const sameSong = prevFv?.songNr === fv.songNr;
      const revealed = ['reveal', 'year', 'result'].includes(fv.step);

      nowPlaying.hidden = revealed;
      reveal.hidden = !revealed;

      // ---- Before the reveal: only "Song 3 · Now playing" – nothing about the song
      if (!revealed) {
        setText(npKicker, `Song ${fv.songNr}`);
        setText(npState, fv.step === 'ready' ? 'Get ready' : 'Now playing');
        nowPlaying.classList.toggle('is-ready', fv.step === 'ready');
        nowPlaying.classList.toggle('is-paused', Boolean(fv.answering) || fv.step === 'solved');
        if (animate && prevFv && fv.step === 'play' && (prevFv.step === 'ready' || !sameSong)) replay(npState, 'is-revealing');

        // Who is answering / who got it
        if (fv.answering || fv.step === 'solved') {
          const team = fv.answering ?? fv.hit?.team;
          setText(answerName, view.teams[team]);
          setText(answerLabel, fv.answering ? 'is answering' : 'got it');
          answer.classList.toggle('is-solved', !fv.answering);
          answer.hidden = false;
          const changed = !prevFv || prevFv.answering !== fv.answering || prevFv.step !== fv.step;
          if (animate && changed) replay(answer, 'is-entering');
        } else {
          answer.hidden = true;
        }
        // "Wrong" briefly
        if (animate && sameSong && prevFv?.answering && !fv.answering && fv.step === 'play') replay(flash, 'is-playing');
        else if (!animate) flash.classList.remove('is-playing');
        banner.classList.remove('is-playing');
        return;
      }

      // ---- Reveal: cover, title, artist – then the year
      answer.hidden = true;
      flash.classList.remove('is-playing');
      const key = `${fv.songNr}|${fv.cover ?? ''}`;
      if (coverKey !== key) {
        coverKey = key;
        rvCover.replaceChildren(coverEl('jam-rv-img', fv.cover, fv.songNr));
      }
      setText(rvKicker, `Song ${fv.songNr}`);
      if (rvTitle.textContent !== fv.title || rvArtist.textContent !== fv.artist) {
        setText(rvTitle, fv.title);
        setText(rvArtist, fv.artist);
        fitTitle();
        fitArtist();
        document.fonts?.ready.then(() => {
          fitTitle();
          fitArtist();
        });
      }
      const yearShown = fv.year != null;
      setText(rvYear, yearShown ? String(fv.year) : '');
      rvYearBox.classList.toggle('is-hidden', !yearShown);

      const justRevealed = animate && prevFv && sameSong && !['reveal', 'year', 'result'].includes(prevFv.step);
      if (justRevealed) {
        replay(rvCover, 'is-rising');
        replay(rvTitle, 'is-revealing');
        replay(rvArtist, 'is-appearing');
      }
      if (animate && sameSong && prevFv?.step === 'reveal' && fv.step === 'year') replay(rvYearBox, 'is-revealing');

      // Song result banner
      const justScored = animate && sameSong && prevFv?.step === 'year' && fv.step === 'result';
      if (justScored && fv.songScore) {
        setText(bannerText, scoreText(view, fv.songScore));
        fitText(bannerText, { max: 96, min: 40 });
        replay(banner, 'is-playing');
      } else if (fv.step !== 'result') {
        banner.classList.remove('is-playing');
      }
    },
  };
}

// ================================================================ Host

function mountHost(root, { send, buzz }) {
  const warn = h('details', { class: 'jam-h-warn' });
  const progress = h('div', { class: 'jam-h-label label' });
  const cover = h('div', { class: 'jam-h-cover' });
  const title = h('div', { class: 'jam-h-title' });
  const artist = h('div', { class: 'jam-h-artist' });
  const year = h('div', { class: 'jam-h-year num' });
  const coverWarn = h('div', { class: 'jam-h-coverwarn' });

  const steps = STEPS.map(([key, label]) => ({ key, el: h('li', { class: 'jam-h-step' }, label) }));
  const stepHint = h('div', { class: 'jam-h-stephint' });

  const buzzState = {};
  for (const team of TEAMS) buzzState[team] = h('div', { class: 'jam-h-buzz' });

  const btnRight = h('button', { class: 'btn btn-big jam-h-right', onClick: () => send('correct') }, 'Right', h('kbd', {}, 'R'));
  const btnWrong = h('button', { class: 'btn btn-big jam-h-wrong', onClick: () => send('wrong') }, 'Wrong', h('kbd', {}, 'F'));
  const btnUnlock = h('button', { class: 'btn', onClick: () => send('unlock') }, 'Unlock 1-point stage', h('kbd', {}, 'U'));
  const btnResolve = h('button', { class: 'btn btn-danger-ghost', onClick: () => send('resolve') }, 'Reveal without a hit');
  const btnBuzzA = h('button', { class: 'btn', onClick: () => buzz('A') });
  const btnBuzzB = h('button', { class: 'btn', onClick: () => buzz('B') });

  const bonusBtn = {};
  bonusBtn.A = h('button', { class: 'btn jam-h-bonus', onClick: () => send('bonus', { team: 'A' }) });
  bonusBtn.B = h('button', { class: 'btn jam-h-bonus', onClick: () => send('bonus', { team: 'B' }) });
  const bonusHint = h('div', { class: 'jam-h-hint' });

  const songScore = h('div', { class: 'jam-h-score' });
  const nextLine = h('div', { class: 'jam-h-next' });
  const results = h('table', { class: 'jam-h-results' });
  const resultsBox = h('div', { class: 'jam-h-block' }, h('div', { class: 'jam-h-label label' }, 'Songs so far'), results);

  root.append(
    warn,
    h('div', { class: 'jam-h-block jam-h-now' }, cover, h('div', { class: 'jam-h-nowtext' }, progress, title, artist, year, coverWarn)),
    h('div', { class: 'jam-h-block' }, h('ol', { class: 'jam-h-steps' }, steps.map((s) => s.el)), stepHint),
    h('div', { class: 'jam-h-block jam-h-buzzrow' }, h('div', { class: 'jam-h-label label' }, 'Buzzers'), buzzState.A, buzzState.B),
    h('div', { class: 'jam-h-buttons' }, btnRight, btnWrong, btnUnlock, btnResolve, btnBuzzA, btnBuzzB),
    h('div', { class: 'jam-h-block' }, h('div', { class: 'jam-h-label label' }, 'Year bonus (±1 year)'), h('div', { class: 'jam-h-bonusrow' }, bonusBtn.A, bonusBtn.B), bonusHint),
    h('div', { class: 'jam-h-block' }, h('div', { class: 'jam-h-label label' }, 'Points'), songScore),
    h('div', { class: 'jam-h-block' }, h('div', { class: 'jam-h-label label' }, 'Up next'), nextLine),
    resultsBox,
  );

  let coverKey = null;

  return {
    update(fv, view) {
      if (!fv) return;
      const T = view.teams;

      // Warnings (skipped songs, missing covers)
      warn.hidden = fv.warnings.length === 0;
      const wkey = JSON.stringify(fv.warnings);
      if (fv.warnings.length && warn._key !== wkey) {
        warn._key = wkey;
        warn.replaceChildren(
          h('summary', {}, `${fv.warnings.length} ${fv.warnings.length === 1 ? 'warning' : 'warnings'} (see "Check content")`),
          h('ul', {}, fv.warnings.map((w) => h('li', {}, `No. ${w.nr}${w.name ? ` (${w.name})` : ''}: ${w.problems.join(', ')}`))),
        );
      }

      // Cheat sheet
      setText(progress, `Song ${fv.songNr} of ${fv.songTotal}`);
      const ckey = `${fv.songNr}|${fv.coverFile}|${fv.coverOk}`;
      if (coverKey !== ckey) {
        coverKey = ckey;
        cover.replaceChildren(coverEl('jam-h-img', fv.coverOk ? fv.coverFile : null, fv.songNr));
      }
      setText(title, fv.title);
      setText(artist, fv.artist);
      setText(year, String(fv.year));
      const missing = !fv.coverOk || !coverUrl(fv.coverFile);
      coverWarn.hidden = !missing;
      setText(coverWarn, missing ? `Cover missing (${fv.coverFile || 'no file name'}) – the TV shows a placeholder.` : '');

      // Steps
      const current = stepKey(fv);
      const idx = STEPS.findIndex(([k]) => k === current);
      steps.forEach((s, i) => {
        s.el.className = `jam-h-step${i === idx ? ' is-current' : i < idx ? ' is-done' : ''}${s.key === 'one' && fv.level === 2 && idx > 2 ? ' is-skipped' : ''}`;
      });
      let hint = '';
      if (fv.step === 'ready') hint = 'Start the song on your phone, then Space.';
      else if (fv.step === 'play' && fv.answering) hint = `${T[fv.answering]} answers – ${fv.level === 2 ? 'title AND artist (2 points)' : 'title OR artist (1 point)'}. R / F.`;
      else if (fv.step === 'play' && fv.locked.A && fv.locked.B) hint = 'Both teams are locked – Space reveals the song.';
      else if (fv.step === 'play' && fv.level === 2) hint = 'Title AND artist = 2 points. After about 20 seconds without a hit: U.';
      else if (fv.step === 'play') hint = 'Title OR artist = 1 point. Give up: Space or "Reveal without a hit".';
      else if (fv.step === 'solved') hint = `${T[fv.hit.team]} got it (+${fv.hit.points}). Space reveals the song.`;
      else if (fv.step === 'reveal') hint = 'Both teams say a year (also locked teams). Then Space.';
      else if (fv.step === 'year') hint = `Year ${fv.year}: bonus for every team within ${fv.year - 1}–${fv.year + 1}. G / H, then Space.`;
      else if (fv.step === 'result') hint = fv.songNr >= fv.songTotal ? 'Last song – Space ends the game.' : 'Space: next song.';
      setText(stepHint, hint);

      // Buzzers
      for (const team of TEAMS) {
        let text = 'closed';
        let cls = '';
        if (fv.answering === team) [text, cls] = ['answering', 'is-answering'];
        else if (fv.locked[team] && ['play', 'solved'].includes(fv.step)) [text, cls] = ['locked for this song', 'is-locked'];
        else if (view.buzzer.open[team]) [text, cls] = ['open', 'is-open'];
        buzzState[team].className = `jam-h-buzz ${cls}`;
        buzzState[team].replaceChildren(h('strong', {}, T[team]), ` ${text}`);
      }

      const playing = fv.step === 'play';
      btnRight.disabled = btnWrong.disabled = !(playing && fv.answering);
      btnUnlock.disabled = !(playing && !fv.answering && fv.level === 2 && !(fv.locked.A && fv.locked.B));
      btnResolve.disabled = !(playing && !fv.answering);
      btnBuzzA.replaceChildren(`Buzz ${T.A}`, h('kbd', {}, '1'));
      btnBuzzB.replaceChildren(`Buzz ${T.B}`, h('kbd', {}, '2'));
      btnBuzzA.disabled = !view.buzzer.open.A;
      btnBuzzB.disabled = !view.buzzer.open.B;

      // Year bonus
      for (const [team, key] of [['A', 'G'], ['B', 'H']]) {
        bonusBtn[team].replaceChildren(`${fv.bonus[team] ? '✓ ' : ''}+1 ${T[team]}`, h('kbd', {}, key));
        bonusBtn[team].classList.toggle('is-on', fv.bonus[team]);
        bonusBtn[team].disabled = fv.step !== 'year';
      }
      setText(bonusHint, fv.step === 'year' ? 'Click again to take it back.' : fv.step === 'result' ? 'Given – Z undoes it if needed.' : 'Available once the year is shown.');

      // Points
      setText(songScore, `This song: ${T.A} +${fv.songScore.A} · ${T.B} +${fv.songScore.B}   ·   Game: ${T.A} ${view.formatPoints.A} : ${view.formatPoints.B} ${T.B}`);
      setText(nextLine, fv.next ? `Song ${fv.songNr + 1}: "${fv.next.title}" – ${fv.next.artist}` : 'No more songs – after this one the game ends.');

      // Songs so far
      resultsBox.hidden = fv.results.length === 0;
      results.replaceChildren(
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Song'), h('th', {}, 'Hit'), h('th', { class: 'num' }, T.A), h('th', { class: 'num' }, T.B)),
        ...fv.results.map((r) =>
          h(
            'tr',
            {},
            h('td', { class: 'num' }, String(r.nr)),
            h('td', {}, `${r.title} – ${r.artist}`),
            h('td', {}, [r.hit ? `${T[r.hit.team]} +${r.hit.points}` : 'none', r.bonus.A || r.bonus.B ? ` · year ${TEAMS.filter((t) => r.bonus[t]).map((t) => T[t]).join(' & ')}` : ''].join('')),
            h('td', { class: 'num' }, `+${r.A}`),
            h('td', { class: 'num' }, `+${r.B}`),
          ),
        ),
      );
    },
  };
}

// ================================================================ Content check (host only)

function mountCheck(root, data) {
  const ok = data.songs.filter((s) => s.ok && s.coverOk && coverUrl(s.cover)).length;
  root.append(
    h('p', { class: 'hint jam-c-summary' }, `${ok} of ${data.songs.length} songs complete (title, artist, year, cover). Order here = order of play.`),
    h(
      'ol',
      { class: 'jam-c-list' },
      data.songs.map((s) => {
        const problems = [...s.problems];
        if (s.coverOk && !coverUrl(s.cover)) problems.push('cover not built yet – restart with npm start');
        return h(
          'li',
          { class: `jam-c-row${problems.length ? ' is-problem' : ''}` },
          h('div', { class: 'jam-c-nr num' }, String(s.nr).padStart(2, '0')),
          coverEl('jam-c-cover', s.coverOk ? s.cover : null, s.nr),
          h(
            'div',
            { class: 'jam-c-main' },
            h('div', { class: 'jam-c-title' }, s.title || '—'),
            h('div', { class: 'jam-c-artist' }, s.artist || '—'),
            h('div', { class: 'jam-c-file label' }, s.cover || 'no cover file'),
            problems.length ? h('div', { class: 'jam-c-problems' }, problems.join(', ')) : null,
          ),
          h('div', { class: 'jam-c-year num' }, s.year ?? '—'),
        );
      }),
    ),
  );
}
