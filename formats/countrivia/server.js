// Countrivia – game logic (runs on the server)
//
// Four clues per country, revealed one after another; they stay visible:
// 1 flag colors, 2 continent, 3 outline, 4 hint. The earlier a team guesses
// correctly, the more game points it gets (values in content.json → "points").
//
// State:
//   countries – playable countries (placeholders already filtered out)
//   warnings  – skipped entries with the reason (host only)
//   index     – current country
//   stage     – current clue: 0 (nothing revealed yet) … 4
//   phase     – 'idle' | 'running' | 'answering' | 'resolved'
//   answering – team that is answering right now (after a buzz)
//   tried     – { A, B }: has already buzzed for THIS clue
//   result    – { team, stage, points } | null (after the reveal)
//   results   – list of all country results
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ASSETS = fileURLToPath(new URL('./assets/', import.meta.url));
const CONTINENTS = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania'];
const DEFAULT_POINTS = [100, 75, 55, 40];
const PLACEHOLDER = /\[(COUNTRY|HINT)\]/;
export const STAGES = ['Flag colors', 'Continent', 'Outline', 'Hint'];

// SVGs are only read when needed and then cached – the game state only stores
// paths so that data/state.json stays small. A changed file (e.g. a country
// generated again while the server runs) is read again.
const svgCache = new Map();
function svg(rel) {
  if (!rel) return null;
  const file = ASSETS + rel;
  if (!existsSync(file)) return null;
  const mtime = statSync(file).mtimeMs;
  const hit = svgCache.get(rel);
  if (hit?.mtime === mtime) return hit.text;
  const text = readFileSync(file, 'utf8');
  svgCache.set(rel, { mtime, text });
  return text;
}
const assetExists = (rel) => typeof rel === 'string' && /^[a-z0-9/_-]+\.svg$/i.test(rel) && !rel.includes('..') && existsSync(ASSETS + rel);

// Lightness (OKLab L) for the neutral order of the color swatches
function lightness(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}

/** Checks a JSON entry. Returns { country } or { problems }. */
function checkEntry(e) {
  const problems = [];
  const name = typeof e?.name === 'string' ? e.name.trim() : '';
  const hint = typeof e?.hint === 'string' ? e.hint.trim() : '';
  if (!name || PLACEHOLDER.test(name)) problems.push('country missing');
  if (!hint || PLACEHOLDER.test(hint)) problems.push('hint missing');
  if (!/^[A-Za-z]{2}$/.test(e?.iso ?? '')) problems.push('ISO code missing');
  if (!CONTINENTS.includes(e?.continent)) problems.push(`continent must be one of ${CONTINENTS.join(', ')}`);
  const colors = Array.isArray(e?.colors) ? e.colors.map((f) => String(f).trim().toUpperCase()) : [];
  if (!colors.length || colors.some((f) => !/^#[0-9A-F]{6}$/.test(f))) problems.push('colors missing or not #RRGGBB values');
  if (!assetExists(e?.flag)) problems.push('flag file missing');
  let outline = e?.outline;
  if (!assetExists(outline)) problems.push('outline file missing');
  else if (e.coreTerritoryOnly === false) {
    const full = outline.replace(/\.svg$/, '-full.svg');
    if (assetExists(full)) outline = full;
  }
  if (problems.length) return { problems };
  return {
    country: {
      iso: e.iso.toUpperCase(),
      name,
      continent: e.continent,
      // neutral order: by lightness, duplicates removed
      colors: [...new Set(colors)].sort((a, b) => lightness(a) - lightness(b)),
      hint,
      outline,
      flag: e.flag,
      example: e.example === true,
    },
  };
}

function validPoints(p) {
  return Array.isArray(p) && p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0) ? p : null;
}

export default {
  init(content, api) {
    const countries = [];
    const warnings = [];
    (Array.isArray(content?.countries) ? content.countries : []).forEach((entry, i) => {
      const { country, problems } = checkEntry(entry);
      if (country) countries.push(country);
      else warnings.push({ nr: i + 1, name: PLACEHOLDER.test(entry?.name ?? '') ? null : entry?.name ?? null, problems });
    });
    const points = validPoints(content?.points);
    if (!points) warnings.push({ nr: null, name: null, problems: ['"points" invalid – using 100, 75, 55, 40'] });
    if (countries.length === 0) {
      api.fail('No playable countries – please fill in formats/countrivia/content.json (npm run country -- DE).');
    }
    return {
      points: points ?? DEFAULT_POINTS,
      countries,
      warnings,
      index: 0,
      stage: 0,
      phase: 'idle',
      answering: null,
      tried: { A: false, B: false },
      result: null,
      results: [],
    };
  },

  actions: {
    // Space: next clue · reveal without a hit · next country · end of game
    next(s, payload, api) {
      if (s.phase === 'answering') api.fail('Judge the answer first: R (right) or F (wrong).');
      if (s.phase === 'resolved') {
        if (s.index + 1 >= s.countries.length) return api.endFormat();
        s.index += 1;
        s.stage = 0;
        s.phase = 'idle';
        s.result = null;
        s.answering = null;
        api.buzzer.reset();
        api.label(`Country ${s.index + 1}`);
        return;
      }
      if (s.stage >= 4) return resolve(s, api, null);
      s.stage += 1;
      s.phase = 'running';
      s.tried = { A: false, B: false };
      api.buzzer.open(['A', 'B']);
      api.label(`Clue ${s.stage} revealed (${STAGES[s.stage - 1]})`);
    },

    // R: answer right
    correct(s, payload, api) {
      if (s.phase !== 'answering') api.fail('Nobody is answering right now.');
      const team = s.answering;
      const points = s.points[s.stage - 1];
      api.addPoints(team, points);
      api.sound('correct');
      resolve(s, api, { team, stage: s.stage, points });
      api.label(`Right: ${api.teams[team]} +${points}`);
    },

    // F: answer wrong – this team is locked out for this clue
    wrong(s, payload, api) {
      if (s.phase !== 'answering') api.fail('Nobody is answering right now.');
      const team = s.answering;
      const other = team === 'A' ? 'B' : 'A';
      s.answering = null;
      s.phase = 'running';
      api.sound('wrong');
      if (s.tried[other]) api.buzzer.reset();
      else api.buzzer.open([other]);
      api.label(`Wrong: ${api.teams[team]}`);
    },

    // Reveal without a hit (any time during a clue)
    resolve(s, payload, api) {
      if (s.phase !== 'running' && s.phase !== 'idle') api.fail(s.phase === 'answering' ? 'Judge the answer first: R or F.' : 'This country has already been revealed.');
      resolve(s, api, null);
    },
  },

  // Content check for the host (all countries at a glance, before the evening).
  // Shows every entry – also incomplete ones, with the reason.
  checkView(content) {
    const entries = Array.isArray(content?.countries) ? content.countries : [];
    return {
      points: validPoints(content?.points) ?? DEFAULT_POINTS,
      countries: entries.map((e, i) => {
        const { country, problems } = checkEntry(e);
        const outline = country?.outline ?? (assetExists(e?.outline) ? e.outline : null);
        return {
          nr: i + 1,
          ok: Boolean(country),
          problems: problems ?? [],
          iso: e?.iso ?? '',
          name: e?.name ?? '',
          continent: e?.continent ?? '',
          colors: country?.colors ?? (Array.isArray(e?.colors) ? e.colors : []),
          hint: e?.hint ?? '',
          coreTerritoryOnly: e?.coreTerritoryOnly !== false,
          flag: assetExists(e?.flag) ? svg(e.flag) : null,
          outline: outline ? svg(outline) : null,
        };
      }),
    };
  },

  // A buzz arrived (the core has already locked all buzzers)
  onBuzz(s, team) {
    if (s.phase !== 'running' || s.tried[team]) return;
    s.tried[team] = true;
    s.answering = team;
    s.phase = 'answering';
  },

  view(s, role) {
    const c = s.countries[s.index];
    const resolved = s.phase === 'resolved';
    const show = (n) => role === 'host' || resolved || s.stage >= n;
    const stages = [
      show(1) ? { colors: c.colors } : null,
      show(2) ? { continent: c.continent } : null,
      show(3) ? { outline: svg(c.outline) } : null,
      show(4) ? { hint: c.hint } : null,
    ];
    const base = {
      countryNr: s.index + 1,
      countryTotal: s.countries.length,
      stage: s.stage,
      phase: s.phase,
      points: s.points,
      answering: s.answering,
      tried: s.tried,
      result: s.result,
      stages,
      // Country name and flag only at the reveal (except for the host)
      name: role === 'host' || resolved ? c.name : null,
      flag: role === 'host' || resolved ? svg(c.flag) : null,
      outline: role === 'host' || resolved ? svg(c.outline) : null,
    };
    if (role !== 'host') return base;
    const next = s.countries[s.index + 1];
    return {
      ...base,
      iso: c.iso,
      example: c.example,
      nextName: next ? `${next.name}${next.example ? ' (example)' : ''}` : null,
      warnings: s.warnings,
      results: s.results,
    };
  },
};

function resolve(s, api, result) {
  s.phase = 'resolved';
  s.answering = null;
  s.result = result;
  s.results.push({ countryNr: s.index + 1, name: s.countries[s.index].name, ...(result ?? { team: null, stage: null, points: 0 }) });
  api.buzzer.reset();
  api.sound('reveal');
  if (!result) api.label(`${s.countries[s.index].name}: revealed without a hit`);
}
