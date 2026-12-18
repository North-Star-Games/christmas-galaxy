// Everything the game keeps between visits, in localStorage. Every access is
// wrapped so private browsing (or a full or missing store) never breaks the game.
import { clamp } from '../lib/math.js';
import { TREE_SLOTS } from './rules.js';

export const KEYS = {
  best: 'bauble-best', // { level, score, saved }
  run: 'bauble-run', // the run in progress, so a reload can't refill continues
  checkpoint: 'bauble-checkpoint', // first level of the first unfinished tree row
  sticks: 'bauble-sticks', // where the touch sticks rest
  muted: 'bauble-muted',
};

const defaultBackend = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

/** Creates the store over any Storage-like backend (getItem, setItem, removeItem). */
export function createStore(backend = defaultBackend()) {
  const get = (k) => {
    try {
      return backend ? backend.getItem(k) : null;
    } catch {
      return null;
    }
  };
  const set = (k, v) => {
    try {
      if (!backend) return;
      if (v === null) backend.removeItem(k);
      else backend.setItem(k, v);
    } catch {
      // storage full or blocked: the game goes on without saving
    }
  };
  const getJSON = (k, fallback) => {
    try {
      const v = JSON.parse(get(k) ?? 'null');
      return v ?? fallback;
    } catch {
      return fallback;
    }
  };

  const store = {
    loadCheckpoint() {
      return clamp(parseInt(get(KEYS.checkpoint) || '1', 10) || 1, 1, TREE_SLOTS);
    },
    /** Checkpoints only ever move forward. */
    saveCheckpoint(L) {
      if (L > store.loadCheckpoint()) set(KEYS.checkpoint, String(L));
    },
    loadRun() {
      const r = getJSON(KEYS.run, null);
      return r && r.level >= 1 ? r : null;
    },
    /** Pass null to clear the run. */
    saveRun(r) {
      set(KEYS.run, r ? JSON.stringify(r) : null);
    },
    loadBest() {
      const b = getJSON(KEYS.best, {});
      return Object.assign({ level: 1, score: 0 }, typeof b === 'object' ? b : {});
    },
    saveBest(best) {
      set(KEYS.best, JSON.stringify(best));
    },
    loadSticks() {
      const h = getJSON(KEYS.sticks, null);
      return h && Array.isArray(h.joy) && Array.isArray(h.aim) ? h : null;
    },
    saveSticks(joy, aim) {
      set(KEYS.sticks, JSON.stringify({ joy, aim }));
    },
    loadMuted() {
      return get(KEYS.muted) === '1';
    },
    saveMuted(m) {
      set(KEYS.muted, m ? '1' : '0');
    },
  };
  return store;
}
