// Game engine: applies actions to the central game state.
//
// The state is a plain JSON object. Every action works on a copy (draft).
// If nothing changes, the action counts as a no-op and is not added to the
// undo history.
//
// Phases of the evening:
//   lobby   → overview with the overall standings
//   intro   → intro screen of a game
//   play    → the game is running (game points visible)
//   summary → game winner, then standings: global points move into the total
//
// Independent of the phase, the half-time break can be switched on
// (state.halfTime). The TV then shows the break screen; Space ends it and
// everything continues exactly where it was.
//
// The final screen (state.finale): after the standings of the last game,
// Space opens it (WINNER + team, or IT'S A TIE!). The host can also open and
// close it at any time with a button. While it is on, Space does nothing.

export const TEAMS = ['A', 'B'];
const MAX_TEAM_NAME = 30;
export const STATE_VERSION = 2;

export class ActionError extends Error {}

export function createInitialState({ teams }) {
  return {
    version: STATE_VERSION,
    teams: { A: teams.A, B: teams.B },
    phase: 'lobby',
    current: null,
    done: [],
    formatPoints: { A: 0, B: 0 },
    totalPoints: { A: 0, B: 0 },
    summary: null,
    formatState: null,
    introRules: [],
    halfTime: false,
    finale: false,
    buzzer: closedBuzzer(),
  };
}

/** Buzzer: who may buzz (open) and who buzzed first (winner). */
export function closedBuzzer() {
  return { open: { A: false, B: false }, winner: null };
}

/**
 * Global points at the end of a game: the team with more game points wins the
 * game and gets the game's global points, the loser 0. On a tie both teams
 * get them. (config.json → "globalPoints": { "<game id>": n })
 * A game without an entry gives `fallback` (its game number).
 */
export function formatAward(formatId, formatPoints, globalPoints = {}, fallback = 1) {
  const value = Number.isInteger(globalPoints[formatId]) ? globalPoints[formatId] : fallback;
  const { A, B } = formatPoints;
  const winner = A > B ? 'A' : B > A ? 'B' : null;
  return {
    winner,
    add: { A: winner === 'B' ? 0 : value, B: winner === 'A' ? 0 : value },
  };
}

export function createEngine(registry, { globalPoints = {}, halfTimeAfterGame = null } = {}) {
  const nextPlayable = (state) =>
    registry.order.find((f) => f.playable && !state.done.includes(f.id)) ?? null;
  const gameNumber = (id) => registry.order.findIndex((f) => f.id === id) + 1;

  // Interface that games get in init() and in their actions.
  function makeApi(draft, fx) {
    return {
      teams: { ...draft.teams },
      addPoints(team, amount = 1) {
        assertTeam(team);
        assertInt(amount, 'Points');
        draft.formatPoints[team] += amount;
      },
      // sound('reveal') or sound('roundEnd', { delay: 900 }) – delay in ms (played by the host window)
      sound(name, { delay = 0 } = {}) {
        if (typeof name !== 'string' || !name) return;
        const ms = Number.isFinite(delay) ? Math.min(10000, Math.max(0, Math.round(delay))) : 0;
        fx.effects.push(ms ? { sound: name, delay: ms } : { sound: name });
      },
      endFormat() {
        fx.endFormat = true;
      },
      label(text) {
        fx.label = String(text);
      },
      fail(message) {
        throw new ActionError(message);
      },
      // Validate host input (e.g. typed in from paper cards).
      // Always use these before text or numbers go into the state.
      cleanText(value, { max = 200, label = 'Text', allowEmpty = false } = {}) {
        return cleanText(value, { max, label, allowEmpty });
      },
      cleanInt(value, { min = 0, max = 1000, label = 'Number' } = {}) {
        return cleanInt(value, { min, max, label });
      },
      // Buzzer control. The first valid buzz automatically locks everything
      // and calls the game's onBuzz(state, team, api).
      buzzer: {
        /** Open, e.g. open(['A', 'B']) or open(['B']). Clears the last buzz. */
        open(teams = TEAMS) {
          for (const t of teams) assertTeam(t);
          draft.buzzer = { open: { A: teams.includes('A'), B: teams.includes('B') }, winner: null };
        },
        /** Lock all. Whoever buzzed last stays visible. */
        lock() {
          draft.buzzer.open = { A: false, B: false };
        },
        /** Lock all and forget the last buzz. */
        reset() {
          draft.buzzer = closedBuzzer();
        },
        /** Current state: { open: { A, B }, winner } */
        get state() {
          return structuredClone(draft.buzzer);
        },
      },
    };
  }

  function startFormat(draft, id, fx) {
    const entry = registry.get(id);
    if (!entry) throw new ActionError(`Unknown game: ${id}`);
    if (!entry.playable) throw new ActionError(`${entry.name} is not built yet.`);
    const mod = registry.module(id);
    draft.current = id;
    draft.phase = 'intro';
    draft.buzzer = closedBuzzer();
    draft.formatPoints = { A: 0, B: 0 };
    draft.summary = null;
    draft.formatState = null;
    const content = registry.loadContent(id);
    draft.formatState = mod.init(content, makeApi(draft, fx)) ?? {};
    // Two short rule lines for the intro screen (from the game's content file)
    draft.introRules = Array.isArray(content?.introRules)
      ? content.introRules.filter((r) => typeof r === 'string' && r.trim()).slice(0, 2).map((r) => r.trim())
      : [];
    fx.effects.push({ sound: 'formatIntro' });
    fx.label = `${entry.name} started`;
  }

  function endFormat(draft, fx) {
    if (draft.phase !== 'play' && draft.phase !== 'intro') {
      throw new ActionError('No game is running.');
    }
    const id = draft.current;
    if (!draft.done.includes(id)) draft.done.push(id);
    draft.phase = 'summary';
    draft.buzzer = closedBuzzer();
    const award = formatAward(id, draft.formatPoints, globalPoints, gameNumber(id));
    draft.summary = {
      formatId: id,
      formatPoints: { ...draft.formatPoints },
      winner: award.winner, // 'A' | 'B' | null (tie)
      before: { ...draft.totalPoints },
      add: award.add, // global points
      step: 'result', // 'result' = game winner screen, 'standings' = standings
      applied: false,
    };
    fx.label = `${registry.get(id)?.name ?? id} finished`;
  }

  const FINALE_ON = 'The final screen is on – close it first (button "Close final screen" at the top).';

  function openFinale(draft, fx) {
    draft.finale = true;
    draft.halfTime = false;
    fx.effects.push({ sound: 'finale' });
    fx.label = 'Final screen opened';
  }

  function runFormatAction(draft, name, payload, fx) {
    if (draft.finale) throw new ActionError(FINALE_ON);
    if (draft.halfTime) throw new ActionError('The half-time break is on – end it first (Space).');
    if (draft.phase !== 'play') throw new ActionError('The game is not running.');
    const mod = registry.module(draft.current);
    const action = mod?.actions?.[name];
    if (typeof action !== 'function') throw new ActionError(`Unknown action: ${name}`);
    const result = action(draft.formatState, payload ?? {}, makeApi(draft, fx));
    if (result !== undefined) draft.formatState = result;
    if (!fx.label) fx.label = name;
    if (fx.endFormat) endFormat(draft, fx);
  }

  const core = {
    // Space bar: the next step, whatever it is.
    next(draft, payload, fx) {
      if (draft.finale) throw new ActionError(FINALE_ON);
      if (draft.halfTime) {
        draft.halfTime = false;
        fx.label = 'Half-time break ended';
        return;
      }
      switch (draft.phase) {
        case 'lobby': {
          const next = nextPlayable(draft);
          // All games played: Space (again) opens the final screen
          if (!next) return openFinale(draft, fx);
          return startFormat(draft, next.id, fx);
        }
        case 'intro':
          draft.phase = 'play';
          fx.label = 'Intro finished';
          return;
        case 'play': {
          const mod = registry.module(draft.current);
          if (typeof mod?.actions?.next !== 'function') {
            throw new ActionError('This game has no "next step".');
          }
          return runFormatAction(draft, 'next', payload, fx);
        }
        case 'summary':
          if (draft.summary.step === 'result') {
            draft.summary.step = 'standings';
            fx.label = 'Standings shown';
          } else if (!draft.summary.applied) {
            for (const t of TEAMS) draft.totalPoints[t] += draft.summary.add[t];
            draft.summary.applied = true;
            fx.effects.push({ sound: 'scoreUpdate' });
            fx.label = 'Global points added';
          } else {
            // After the game set in halfTimeAfterGame, the half-time break follows
            const breakNow = halfTimeAfterGame != null && gameNumber(draft.summary.formatId) === halfTimeAfterGame;
            draft.phase = 'lobby';
            draft.current = null;
            draft.formatState = null;
            draft.formatPoints = { A: 0, B: 0 };
            draft.summary = null;
            draft.introRules = [];
            draft.buzzer = closedBuzzer();
            draft.halfTime = breakNow;
            fx.label = breakNow ? 'Half-time break' : 'Back to overview';
            // After the standings of the last game: the final screen
            if (!breakNow && !nextPlayable(draft)) openFinale(draft, fx);
          }
          return;
      }
    },

    startFormat(draft, payload, fx) {
      if (draft.finale) throw new ActionError(FINALE_ON);
      if (draft.halfTime) throw new ActionError('The half-time break is on – end it first (Space).');
      if (draft.phase !== 'lobby') throw new ActionError('Games can only be started from the overview.');
      startFormat(draft, String(payload.id ?? ''), fx);
    },

    endFormat(draft, payload, fx) {
      endFormat(draft, fx);
    },

    // Buzzer pressed (gamepad, keyboard substitute or manually by the host).
    // Not open → silently ignore (no change, no undo entry).
    buzz(draft, payload, fx) {
      const { team } = payload;
      assertTeam(team);
      if (draft.finale || draft.halfTime || draft.phase !== 'play' || !draft.buzzer?.open?.[team]) return;
      draft.buzzer = { open: { A: false, B: false }, winner: team };
      fx.effects.push({ sound: 'buzz' }, { buzz: team });
      fx.label = `Buzz: ${draft.teams[team]}${payload.source === 'manual' ? ' (manual)' : ''}`;
      const mod = registry.module(draft.current);
      if (typeof mod?.onBuzz === 'function') {
        const result = mod.onBuzz(draft.formatState, team, makeApi(draft, fx));
        if (result !== undefined) draft.formatState = result;
        if (fx.endFormat) endFormat(draft, fx);
      }
    },

    adjustPoints(draft, payload, fx) {
      const { team, delta } = payload;
      const scope = payload.scope === 'total' ? 'total' : 'format';
      assertTeam(team);
      assertInt(delta, 'Correction');
      if (delta === 0 || Math.abs(delta) > 100) throw new ActionError('Invalid correction.');
      if (scope === 'format') {
        if (draft.phase !== 'play' && draft.phase !== 'intro') {
          throw new ActionError('Game points only exist while a game is running.');
        }
        draft.formatPoints[team] += delta;
      } else {
        draft.totalPoints[team] += delta;
        // During the summary, shift the starting values too so the animation is right.
        if (draft.summary && !draft.summary.applied) draft.summary.before[team] += delta;
      }
      const amount = `${delta > 0 ? '+' : '−'}${Math.abs(delta)}`;
      fx.label = scope === 'total'
        ? `Total points ${amount} for ${draft.teams[team]}`
        : `${amount} for ${draft.teams[team]}`;
    },

    // Half-time break on/off (button in the host view, any time)
    toggleHalfTime(draft, payload, fx) {
      if (draft.finale) throw new ActionError(FINALE_ON);
      draft.halfTime = typeof payload.on === 'boolean' ? payload.on : !draft.halfTime;
      fx.label = draft.halfTime ? 'Half-time break started' : 'Half-time break ended';
    },

    // Final screen on/off (button in the host view, any time)
    toggleFinale(draft, payload, fx) {
      const on = typeof payload.on === 'boolean' ? payload.on : !draft.finale;
      if (on === Boolean(draft.finale)) return;
      if (on) return openFinale(draft, fx);
      draft.finale = false;
      fx.label = 'Final screen closed';
    },

    setTeams(draft, payload, fx) {
      for (const t of TEAMS) {
        if (payload[t] == null) continue;
        const name = String(payload[t]).trim().slice(0, MAX_TEAM_NAME);
        if (!name) throw new ActionError('Team names must not be empty.');
        draft.teams[t] = name;
      }
      fx.label = 'Team names changed';
    },
  };

  /**
   * Runs an action. Returns { state, effects, label, changed }.
   * Throws ActionError for invalid actions (state stays unchanged).
   */
  function dispatch(state, { scope, name, payload }) {
    const before = JSON.stringify(state);
    const draft = structuredClone(state);
    const fx = { effects: [], label: null, endFormat: false };
    const safePayload = payload && typeof payload === 'object' ? payload : {};

    if (scope === 'core') {
      const fn = Object.hasOwn(core, name) ? core[name] : null;
      if (!fn) throw new ActionError(`Unknown action: ${name}`);
      fn(draft, safePayload, fx);
    } else if (scope === 'format') {
      runFormatAction(draft, String(name), safePayload, fx);
    } else {
      throw new ActionError(`Unknown scope: ${scope}`);
    }

    const changed = JSON.stringify(draft) !== before;
    return { state: draft, effects: fx.effects, label: fx.label, changed };
  }

  /** Builds the view for a role (screen | host). */
  function view(state, role) {
    const entry = state.current ? registry.get(state.current) : null;
    const mod = state.current ? registry.module(state.current) : null;
    const idx = entry ? registry.order.findIndex((f) => f.id === entry.id) : -1;
    const next = nextPlayable(state);

    let format = null;
    if (mod && state.formatState) {
      format = typeof mod.view === 'function' ? mod.view(state.formatState, role) : state.formatState;
    }

    return {
      phase: state.phase,
      teams: state.teams,
      formatPoints: state.formatPoints,
      totalPoints: state.totalPoints,
      summary: state.summary
        ? { ...state.summary, formatName: registry.get(state.summary.formatId)?.name ?? state.summary.formatId }
        : null,
      current: entry
        ? { id: entry.id, name: entry.name, color: entry.color, number: idx + 1, count: registry.order.length, rules: state.introRules ?? [] }
        : null,
      chapters: registry.order.map((f, i) => ({
        id: f.id,
        name: f.name,
        color: f.color,
        number: i + 1,
        playable: f.playable,
        done: state.done.includes(f.id),
        active: f.id === state.current,
      })),
      next: next ? { id: next.id, name: next.name, color: next.color, number: gameNumber(next.id) } : null,
      halfTime: Boolean(state.halfTime),
      finale: Boolean(state.finale),
      halfTimeAfter: halfTimeAfterGame,
      buzzer: state.buzzer ?? closedBuzzer(),
      format,
    };
  }

  /** Repairs a loaded state, e.g. if a game was removed. */
  function sanitize(state) {
    if (state.current && !registry.get(state.current)?.playable) {
      console.warn(`[state] Game "${state.current}" is no longer available – back to the overview.`);
      state.phase = 'lobby';
      state.current = null;
      state.formatState = null;
      state.summary = null;
      state.formatPoints = { A: 0, B: 0 };
    }
    state.done = state.done.filter((id) => registry.get(id));
    if (!state.buzzer || state.phase !== 'play') state.buzzer = closedBuzzer();
    state.halfTime = state.halfTime === true;
    state.finale = state.finale === true;
    if (!Array.isArray(state.introRules)) state.introRules = [];
    return state;
  }

  return { dispatch, view, sanitize };
}

function assertTeam(team) {
  if (!TEAMS.includes(team)) throw new ActionError(`Unknown team: ${team}`);
}

function assertInt(value, what) {
  if (!Number.isInteger(value)) throw new ActionError(`${what} must be a whole number.`);
}

/** Text from an input form: trimmed, whitespace collapsed, length limited. */
export function cleanText(value, { max = 200, label = 'Text', allowEmpty = false } = {}) {
  if (typeof value !== 'string') throw new ActionError(`${label}: please enter text.`);
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text && !allowEmpty) throw new ActionError(`${label} must not be empty.`);
  if (text.length > max) throw new ActionError(`${label} is too long (max. ${max} characters).`);
  return text;
}

/** Whole number from an input form (number or text like "3"), with bounds. */
export function cleanInt(value, { min = 0, max = 1000, label = 'Number' } = {}) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(n)) throw new ActionError(`${label}: please enter a whole number.`);
  if (n < min || n > max) throw new ActionError(`${label} must be between ${min} and ${max}.`);
  return n;
}
