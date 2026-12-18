import { describe, it, expect, beforeEach } from 'vitest';
import { createStore, KEYS } from '../../src/game/storage.js';

class MemoryStorage {
  constructor() {
    this.m = new Map();
  }
  getItem(k) {
    return this.m.has(k) ? this.m.get(k) : null;
  }
  setItem(k, v) {
    this.m.set(k, String(v));
  }
  removeItem(k) {
    this.m.delete(k);
  }
}

describe('saved game', () => {
  let backend, store;
  beforeEach(() => {
    backend = new MemoryStorage();
    store = createStore(backend);
  });

  it('keeps the existing localStorage keys so old saves still load', () => {
    expect(KEYS).toEqual({
      best: 'bauble-best',
      run: 'bauble-run',
      checkpoint: 'bauble-checkpoint',
      sticks: 'bauble-sticks',
      muted: 'bauble-muted',
    });
  });

  it('only moves the checkpoint forward and clamps it to the tree', () => {
    expect(store.loadCheckpoint()).toBe(1);
    store.saveCheckpoint(16);
    store.saveCheckpoint(9);
    expect(store.loadCheckpoint()).toBe(16);
    backend.setItem(KEYS.checkpoint, '99');
    expect(store.loadCheckpoint()).toBe(30);
    backend.setItem(KEYS.checkpoint, 'junk');
    expect(store.loadCheckpoint()).toBe(1);
  });

  it('saves, loads and clears the run in progress', () => {
    const run = { level: 4, continues: 2, score: 1234, shield: 5, bombs: 3, freed: 3 };
    store.saveRun(run);
    expect(store.loadRun()).toEqual(run);
    store.saveRun(null);
    expect(store.loadRun()).toBeNull();
    backend.setItem(KEYS.run, '{broken');
    expect(store.loadRun()).toBeNull();
    backend.setItem(KEYS.run, '{"level":0}');
    expect(store.loadRun()).toBeNull();
  });

  it('merges the best record over defaults', () => {
    expect(store.loadBest()).toEqual({ level: 1, score: 0 });
    store.saveBest({ level: 5, score: 9000, saved: true });
    expect(store.loadBest()).toEqual({ level: 5, score: 9000, saved: true });
  });

  it('remembers stick positions and mute', () => {
    expect(store.loadSticks()).toBeNull();
    store.saveSticks([100, 600], [900, 600]);
    expect(store.loadSticks()).toEqual({ joy: [100, 600], aim: [900, 600] });
    expect(store.loadMuted()).toBe(false);
    store.saveMuted(true);
    expect(store.loadMuted()).toBe(true);
  });

  it('never throws when storage is blocked or missing', () => {
    const blocked = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('full');
      },
      removeItem() {
        throw new Error('denied');
      },
    };
    for (const s of [createStore(blocked), createStore(null)]) {
      expect(() => s.saveRun({ level: 2 })).not.toThrow();
      expect(s.loadRun()).toBeNull();
      expect(s.loadCheckpoint()).toBe(1);
      expect(s.loadBest()).toEqual({ level: 1, score: 0 });
    }
  });
});
