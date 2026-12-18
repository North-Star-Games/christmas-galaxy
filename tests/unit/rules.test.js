import { describe, it, expect } from 'vitest';
import * as R from '../../src/game/rules.js';

const levels = Array.from({ length: R.TREE_SLOTS }, (_, i) => i + 1);

describe('progression', () => {
  it('has 30 levels on a tree of rows 8, 7, 6, 5, 3 and the topper', () => {
    expect(R.TREE_SLOTS).toBe(30);
    expect(R.TREE_ROWS).toEqual([8, 7, 6, 5, 3, 1]);
    expect(R.TREE_ROWS.reduce((a, b) => a + b)).toBe(R.TREE_SLOTS);
  });

  it('saves checkpoints after each completed tree row', () => {
    expect(R.ROW_ENDS).toEqual([8, 15, 21, 26, 29]);
    expect(levels.filter(R.isRowEnd)).toEqual([8, 15, 21, 26, 29]);
    expect(R.checkpointAfter(8)).toBe(9);
    expect(R.checkpointAfter(29)).toBe(30);
    expect(R.checkpointAfter(30)).toBeNull();
    expect(R.checkpointAfter(7)).toBeNull();
  });

  it('adds one bauble with every tree row', () => {
    expect(levels.map(R.rowOf)).toEqual(R.TREE_ROWS.flatMap((n, row) => Array(n).fill(row)));
    expect([1, 8, 9, 15, 16, 21, 22, 26, 27, 29, 30].map(R.baubleCount)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
    expect(levels.filter(R.addsBauble)).toEqual([9, 16, 22, 27, 30]);
  });

  it('starts with 3 continues, 3 star novas and a 6-point shield', () => {
    expect(R.STARTING_CONTINUES).toBe(3);
    expect(R.STARTING_NOVAS).toBe(3);
    expect(R.MAX_SHIELD).toBe(6);
    expect(R.HIT_INVINCIBILITY).toBe(1.1);
  });

  it('earns a star nova for every third bauble freed in the game', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(R.earnsNova)).toEqual([false, false, true, false, false, true, true]);
    expect(R.earnsNova(0)).toBe(false);
  });

  it('gains shield points up to the maximum only', () => {
    expect(R.gainShield(3)).toBe(4);
    expect(R.gainShield(6)).toBe(6);
    expect(R.gainShield(5, 2)).toBe(6);
  });

  it('takes a hit on the power-up when the rocket carries one, otherwise on the shield', () => {
    expect(R.shieldAfterHit(4)).toBe(3);
    expect(R.shieldAfterHit(4, 1, false)).toBe(3);
    expect(R.shieldAfterHit(4, 1, true)).toBe(4);
    expect(R.shieldAfterHit(1, 1, true)).toBe(1);
  });

  it('scores baubles by level', () => {
    expect(R.baubleScore(1)).toBe(1000);
    expect(R.baubleScore(12)).toBe(12000);
    expect(R.GENERATOR_SCORE).toBe(500);
  });
});

describe('level layout', () => {
  it('keeps bauble radius within 55 to 230 and varies more with the level', () => {
    for (const L of levels)
      for (const u of [0, 0.25, 0.5, 0.75, 0.9999]) {
        const r = R.baubleRadius(L, u);
        expect(r).toBeGreaterThanOrEqual(55);
        expect(r).toBeLessThanOrEqual(230);
      }
    expect(R.baubleRadius(1, 0.5)).toBeCloseTo(110);
    const spread = (L) => R.baubleRadius(L, 0.9999) - R.baubleRadius(L, 0);
    expect(spread(10)).toBeGreaterThan(spread(1));
    expect(R.sizeVariation(30)).toBe(0.72);
  });

  it('puts the force field outside the bauble', () => {
    for (const r of [55, 110, 230]) expect(R.fieldRadius(r)).toBeGreaterThan(r + 50);
  });

  it('uses 3 generators on the bottom tree row and one more on each row above', () => {
    const rows = [1, 8, 9, 15, 16, 21, 22, 26, 27, 29, 30].map((L) => R.generatorCount(L, 0));
    expect(rows).toEqual([3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8]);
    for (const L of levels)
      for (let i = 0; i < R.baubleCount(L); i++) expect(R.generatorCount(L, i)).toBe(R.generatorCount(L, 0));
  });

  it('spreads generators wider with the level, up to a cap', () => {
    expect(R.generatorSpread(1).distVar).toBe(130);
    expect(R.generatorSpread(1).angVar).toBeCloseTo(0.4);
    expect(R.generatorSpread(30)).toEqual({ distVar: 560, angVar: 1.1 });
    expect(R.generatorHp(1)).toBe(11);
  });

  it('protects one generator per bauble from the second tree row, and one more on each row above', () => {
    const rows = [1, 9, 16, 22, 27, 30].map((L) => R.guardedCount(L, 0));
    expect(rows).toEqual([0, 1, 2, 3, 4, 5]);
    for (const L of levels)
      for (let i = 0; i < R.baubleCount(L); i++) {
        expect(R.guardedCount(L, i)).toBe(R.guardedCount(L, 0)); // the same for every bauble of a level
        expect(R.guardedCount(L, i)).toBeLessThanOrEqual(R.generatorCount(L, i));
      }
    expect(R.WARDS_PER_GENERATOR).toBe(3);
  });

  it('makes shield generators weaker than the generators they protect', () => {
    expect(R.wardHp(9)).toBe(11);
    for (const L of levels) expect(R.wardHp(L)).toBeLessThan(R.generatorHp(L));
    expect(R.WARD_SCORE).toBeLessThan(R.GENERATOR_SCORE);
  });
});

describe('hit points', () => {
  it('stop growing after level 13', () => {
    expect(R.HP_LEVEL_CAP).toBe(13);
    for (const hp of [R.generatorHp, R.wardHp, R.bomberHp, R.droneHp, R.dartHp]) {
      for (let L = 2; L <= R.HP_LEVEL_CAP; L++) expect(hp(L)).toBeGreaterThanOrEqual(hp(L - 1));
      for (let L = R.HP_LEVEL_CAP + 1; L <= R.TREE_SLOTS; L++) expect(hp(L)).toBe(hp(R.HP_LEVEL_CAP));
    }
    expect(R.generatorHp(13)).toBe(35);
    expect(R.generatorHp(30)).toBe(35);
    expect(R.wardHp(30)).toBe(14);
  });
});

describe('enemies', () => {
  it('caps enemies alive at 1 on levels 1-4, then +1 every four levels up to 4 on level 13', () => {
    expect([1, 4, 5, 8, 9, 10, 12, 13, 14, 29, 30].map(R.enemyCap)).toEqual([1, 1, 2, 2, 3, 3, 3, 4, 4, 4, 4]);
    for (let L = R.SPAWN_LEVEL_CAP + 1; L <= R.TREE_SLOTS; L++) expect(R.enemyCap(L)).toBe(4);
  });

  it('keeps every bomber limit within the enemy cap', () => {
    for (const L of levels) expect(R.maxBombers(L)).toBeLessThanOrEqual(R.enemyCap(L));
  });

  it('ramps skill from 0 on level 1 to 1 from level 9', () => {
    expect(R.enemySkill(1)).toBe(0);
    expect(R.enemySkill(5)).toBe(0.5);
    expect(R.enemySkill(9)).toBe(1);
    expect(R.enemySkill(30)).toBe(1);
  });

  it('keeps enemies slower than the rocket (420) except the dart charge', () => {
    for (const L of levels) {
      expect(R.droneSpeed(L)).toBeLessThan(R.dartSpeed(L));
      expect(R.dartSpeed(L)).toBeLessThan(420);
      expect(R.dartChargeSpeed(L)).toBeGreaterThan(420);
    }
    expect(R.droneSpeed(1)).toBe(175);
    expect(R.dartSpeed(1)).toBe(250);
    expect(R.dartChargeSpeed(0)).toBe(630);
  });

  it('caps the dart dash at 810 from level 9', () => {
    expect(R.dartChargeSpeed(1)).toBe(650);
    expect(R.dartChargeSpeed(8)).toBe(790);
    expect(R.dartChargeSpeed(9)).toBe(810);
    for (const L of levels) expect(R.dartChargeSpeed(L)).toBeLessThanOrEqual(810);
    expect(R.dartChargeSpeed(30)).toBe(810);
  });

  it('spawns faster as difficulty rises, from 3.9 seconds on the same ramp as before', () => {
    expect(R.spawnInterval(1)).toBeCloseTo(3.9);
    expect(R.spawnInterval(0)).toBe(3.9);
    expect(R.spawnInterval(100)).toBe(1.1);
    expect(R.spawnDifficulty(3, 1, 2)).toBeCloseTo(4.9);
    expect(R.SPAWN_RAMP_DIFFICULTY).toBeCloseTo(37.7);
    expect(R.MAX_SPAWN_DIFFICULTY).toBeCloseTo(15.5);
    expect(R.spawnInterval(10)).toBeLessThan(R.spawnInterval(9));
  });

  it('stops spawning faster after level 13', () => {
    expect(R.SPAWN_LEVEL_CAP).toBe(13);
    const hardest = (L) => {
      const b = R.baubleCount(L) - 1;
      return R.spawnInterval(R.spawnDifficulty(L, b, R.generatorCount(L, b) - 1));
    };
    expect(R.spawnInterval(R.spawnDifficulty(1, 0, 0))).toBeCloseTo(3.9);
    for (let L = 2; L <= R.SPAWN_LEVEL_CAP; L++) expect(hardest(L)).toBeLessThan(hardest(L - 1));
    expect(hardest(13)).toBeCloseTo(2.79, 2);
    expect(R.spawnInterval(R.spawnDifficulty(13, 0, 0))).toBeCloseTo(2.98, 2);
    // every moment of levels 14-30 spawns like the same moment of level 13, and never faster than its hardest
    for (let L = R.SPAWN_LEVEL_CAP + 1; L <= R.TREE_SLOTS; L++) {
      expect(R.spawnDifficulty(L, 0, 0)).toBe(R.spawnDifficulty(13, 0, 0));
      expect(R.spawnDifficulty(L, 1, 3)).toBe(R.spawnDifficulty(13, 1, 3));
      for (let b = 0; b < R.baubleCount(L); b++) {
        for (let g = 0; g < R.generatorCount(L, b); g++) {
          expect(R.spawnDifficulty(L, b, g)).toBeLessThanOrEqual(R.MAX_SPAWN_DIFFICULTY);
        }
      }
      expect(hardest(L)).toBeCloseTo(hardest(13));
    }
  });

  it('unlocks darts on level 2 and bombers on level 3', () => {
    expect(new Set(R.spawnableEnemies(1, 0, 0))).toEqual(new Set(['drone']));
    expect(new Set(R.spawnableEnemies(1, 1, 0))).toEqual(new Set(['drone', 'dart']));
    expect(new Set(R.spawnableEnemies(3, 0, 0))).toEqual(new Set(['drone', 'dart', 'bomber']));
    expect(R.spawnableEnemies(3, 0, 1)).not.toContain('bomber'); // one bomber at a time in the bottom tier
    expect(R.spawnableEnemies(15, 0, 1)).not.toContain('bomber');
  });

  it('gives bombers 10 + L hit points, up to level 13', () => {
    expect(R.bomberHp(1)).toBe(11);
    expect(R.bomberHp(13)).toBe(23);
    expect(R.bomberHp(30)).toBe(23);
  });

  it('gives drones and darts one more hit point every four levels, up to level 13', () => {
    expect([1, 4, 8, 12, 13, 30].map(R.droneHp)).toEqual([3, 4, 5, 6, 6, 6]);
    expect([1, 4, 8, 12, 13, 30].map(R.dartHp)).toEqual([2, 3, 4, 5, 5, 5]);
  });

  it('allows 1 bomber in the bottom tree tier, 2 in the middle and 3 in the top', () => {
    for (let L = 1; L <= R.TREE_SLOTS; L++) {
      const want = L <= 15 ? 1 : L <= 26 ? 2 : 3;
      expect(R.maxBombers(L)).toBe(want);
      expect(R.spawnableEnemies(L, 9, want - 1)).toContain('bomber');
      expect(R.spawnableEnemies(L, 9, want)).not.toContain('bomber');
    }
  });
});
