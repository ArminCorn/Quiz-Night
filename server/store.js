// State + undo history + saving to disk.
//
// After every change, data/state.json is written atomically (first to a temp
// file, then renamed). The game state survives reloads, window crashes and
// server restarts. The undo history is saved too, so undo also works after a
// restart.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ActionError, createInitialState, STATE_VERSION } from './engine.js';

const HISTORY_LIMIT = 100;

export function createStore({ dataDir, engine, config }) {
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, 'state.json');

  let state;
  let history = []; // [{ label, state }] – state BEFORE the respective action
  let restored = false;

  load();

  function load() {
    if (existsSync(file)) {
      try {
        const saved = JSON.parse(readFileSync(file, 'utf8'));
        if (!saved?.state?.phase || !saved.state.teams) throw new Error('unknown format');
        if (saved.state.version !== STATE_VERSION) throw new Error(`old version ${saved.state.version ?? 1}`);
        state = engine.sanitize(saved.state);
        history = Array.isArray(saved.history) ? saved.history.slice(-HISTORY_LIMIT) : [];
        restored = true;
        return;
      } catch (err) {
        const broken = join(dataDir, `state.unusable-${timestamp()}.json`);
        try {
          copyFileSync(file, broken);
        } catch {}
        console.error(`[state] Saved state not usable (${err.message}). Copy: ${broken}. Starting a new game.`);
      }
    }
    state = createInitialState(config);
    history = [];
    save();
  }

  function save() {
    const tmp = `${file}.tmp`;
    try {
      writeFileSync(tmp, JSON.stringify({ savedAt: new Date().toISOString(), state, history }));
      renameSync(tmp, file);
    } catch (err) {
      console.error(`[state] Saving failed: ${err.message}`);
    }
  }

  /**
   * Runs an action.
   * Returns: { changed, effects, animate }
   * Throws ActionError for invalid actions.
   */
  function dispatch(action) {
    if (action.scope === 'core' && action.name === 'undo') return undo();
    if (action.scope === 'core' && action.name === 'newGame') return newGame();

    const result = engine.dispatch(state, action);
    if (!result.changed) return { changed: false, effects: result.effects, animate: true };

    history.push({ label: result.label ?? action.name, state });
    if (history.length > HISTORY_LIMIT) history.shift();
    state = result.state;
    save();
    return { changed: true, effects: result.effects, animate: true };
  }

  function undo() {
    const entry = history.pop();
    if (!entry) throw new ActionError('Nothing to undo.');
    state = engine.sanitize(entry.state);
    save();
    return { changed: true, effects: [], animate: false, undone: entry.label };
  }

  function newGame() {
    // Keep the old state as a backup, keep the team names.
    if (existsSync(file)) {
      try {
        copyFileSync(file, join(dataDir, `state.backup-${timestamp()}.json`));
      } catch {}
    }
    state = createInitialState({ teams: state.teams });
    history = [];
    save();
    return { changed: true, effects: [], animate: false };
  }

  return {
    dispatch,
    get state() {
      return state;
    },
    get restored() {
      return restored;
    },
    undoInfo() {
      const last = history.at(-1);
      return last ? { label: last.label, count: history.length } : null;
    },
  };
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
