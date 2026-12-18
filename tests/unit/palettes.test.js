import { describe, it, expect } from 'vitest';
import { SKIES, skyFor, baubleLook, lastLook, crystalFor, tridentFor } from '../../src/game/palettes.js';
import { baubleCount } from '../../src/game/rules.js';

describe('per-level looks', () => {
  it('changes the sky every level, cycling through 8 palettes', () => {
    expect(SKIES.map((s) => s.name)).toEqual([
      'violet',
      'ocean',
      'crimson',
      'aurora',
      'amber',
      'indigo',
      'rose',
      'ice',
    ]);
    for (let L = 1; L < 30; L++) expect(skyFor(L)).not.toBe(skyFor(L + 1));
    expect(skyFor(9)).toBe(skyFor(1));
  });

  it('gives every bauble of a level a different generator crystal colour', () => {
    for (let L = 1; L <= 30; L++) {
      const n = Math.min(baubleCount(L), 8);
      const hues = Array.from({ length: n }, (_, i) => crystalFor(L, i).hue);
      expect(new Set(hues).size).toBe(n);
    }
  });

  it('gives every bauble of a level different shield generator colours', () => {
    for (let L = 1; L <= 30; L++) {
      const n = baubleCount(L);
      const hues = Array.from({ length: n }, (_, i) => tridentFor(L, i).hue);
      expect(new Set(hues).size).toBe(n);
    }
  });

  it('fills tree slot L with the last bauble of level L', () => {
    expect(lastLook(1)).toEqual(baubleLook(1, 0));
    expect(lastLook(9)).toEqual(baubleLook(9, 1));
    expect(lastLook(30)).toEqual(baubleLook(30, 5));
  });
});
