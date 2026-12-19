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

  it('starts with 3 continues, 1 star nova and a 6-point shield', () => {
    expect(R.STARTING_CONTINUES).toBe(3);
    expect(R.STARTING_NOVAS).toBe(1);
    expect(R.MAX_SHIELD).toBe(6);
    expect(R.HIT_INVINCIBILITY).toBe(1.1);
  });

  it('earns a star nova for every bauble freed in the game', () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(R.earnsNova)).toEqual(Array(7).fill(true));
    expect(R.earnsNova(0)).toBe(false);
  });

  it('caps shield points by tree section: 3 on the bottom one, 4 in the middle, 6 at the top', () => {
    const caps = [1, 8, 9, 15, 16, 21, 22, 26, 27, 29, 30];
    expect(caps.map(R.maxShield)).toEqual([3, 3, 3, 3, 4, 4, 4, 4, 6, 6, 6]);
    expect(Math.max(...levels.map(R.maxShield))).toBe(R.MAX_SHIELD);
  });

  it('caps star novas by tree section: 1 on the bottom one, 2 in the middle, 3 at the top', () => {
    const caps = [1, 8, 9, 15, 16, 21, 22, 26, 27, 29, 30];
    expect(caps.map(R.maxNovas)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
    expect(R.STARTING_NOVAS).toBe(R.maxNovas(1));
  });

  it('gains star novas up to the maximum only', () => {
    expect(R.gainNovas(0)).toBe(1);
    expect(R.gainNovas(1)).toBe(1);
    expect(R.gainNovas(1, 1, R.maxNovas(16))).toBe(2);
    expect(R.gainNovas(2, 1, R.maxNovas(16))).toBe(2);
    expect(R.gainNovas(2, 1, R.maxNovas(27))).toBe(3);
    expect(R.gainNovas(3, 1, R.maxNovas(30))).toBe(3);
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
  it('allows as many enemies at once as the tree row: 1 on the first row up to 6 on the top', () => {
    expect([1, 8, 9, 15, 16, 21, 22, 26, 27, 29, 30].map(R.enemyCap)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
    for (const L of levels) expect(R.enemyCap(L)).toBe(R.baubleCount(L));
  });

  it('spawns enemies on the inset edge of the screen', () => {
    const [w, h, m] = [1000, 600, 80];
    expect(R.fringePoint(0, w, h, m)).toEqual({ x: 80, y: 80 });
    // perimeter of the 840 x 440 inset rectangle is 2560
    expect(R.fringePoint(420 / 2560, w, h, m)).toEqual({ x: 500, y: 80 });
    expect(R.fringePoint((840 + 220) / 2560, w, h, m)).toEqual({ x: 920, y: 300 });
    expect(R.fringePoint((840 + 440 + 840) / 2560, w, h, m)).toEqual({ x: 80, y: 520 });
    expect(R.fringePoint(1.25, w, h, m)).toEqual(R.fringePoint(0.25, w, h, m));
    for (let i = 0; i < 100; i++) {
      const p = R.fringePoint(i / 100, w, h, m);
      const edge = Math.min(p.x - m, w - m - p.x, p.y - m, h - m - p.y);
      expect(edge).toBeCloseTo(0);
    }
    expect(R.fringeInset(400, 800)).toBe(30);
    expect(R.fringeInset(1000, 900)).toBe(45);
    expect(R.fringeInset(3000, 2000)).toBe(60);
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

  it('shortens the gap between enemies linearly from 4 s on level 1 to 2 s on level 30', () => {
    expect(R.spawnInterval(1)).toBe(4);
    expect(R.spawnInterval(30)).toBeCloseTo(2);
    // every level is exactly one step shorter than the one before it
    for (let L = 2; L <= R.TREE_SLOTS; L++) {
      expect(R.spawnInterval(L - 1) - R.spawnInterval(L)).toBeCloseTo(2 / 29, 10);
    }
    expect(R.spawnInterval(16)).toBeCloseTo(4 - 30 / 29);
  });

  it('gives every bauble a countdown per generator, main and shield generators alike, of 10 s on level 1 to 5 s on level 30', () => {
    expect(R.COUNTDOWN_PER_GENERATOR_START).toBe(10);
    expect(R.COUNTDOWN_PER_GENERATOR_END).toBe(5);
    expect(R.countdownPerGenerator(1)).toBe(10);
    expect(R.countdownPerGenerator(30)).toBeCloseTo(5, 10);
    // every level is exactly one step shorter than the one before it
    for (let L = 2; L <= R.TREE_SLOTS; L++) {
      expect(R.countdownPerGenerator(L - 1) - R.countdownPerGenerator(L)).toBeCloseTo(5 / 29, 10);
    }
    // 3 generators on row 1; 4 + 1 x 3 on row 2; 5 + 2 x 3; 6 + 3 x 3; 7 + 4 x 3; 8 + 5 x 3 on the topper
    const totals = [1, 8, 9, 15, 16, 22, 27, 30].map((L) => R.baubleCountdown(L, 0));
    [
      30,
      3 * (10 - 35 / 29),
      7 * (10 - 40 / 29),
      7 * (10 - 70 / 29),
      11 * (10 - 75 / 29),
      15 * (10 - 105 / 29),
      19 * (10 - 130 / 29),
      115,
    ].forEach((want, k) => expect(totals[k]).toBeCloseTo(want, 10));
    for (const L of levels)
      for (let i = 0; i < R.baubleCount(L); i++)
        expect(R.baubleCountdown(L, i)).toBeCloseTo(
          R.countdownPerGenerator(L) * (R.generatorCount(L, i) + R.guardedCount(L, i) * R.WARDS_PER_GENERATOR),
          10,
        );
  });

  it('halves the base spawn interval at a bauble once its countdown runs out', () => {
    expect(R.OVERTIME_INTERVAL_MULT).toBe(0.5);
    for (const L of levels) {
      expect(R.baubleSpawnInterval(L)).toBe(R.spawnInterval(L));
      expect(R.baubleSpawnInterval(L, true)).toBeCloseTo(R.spawnInterval(L) / 2, 10);
    }
    expect(R.baubleSpawnInterval(1, true)).toBe(2);
    expect(R.baubleSpawnInterval(30, true)).toBeCloseTo(1);
  });

  it('shows the countdown as m:ss, rounded up', () => {
    expect([230, 70, 30, 10, 9.2, 0.01, 0, -1].map(R.formatCountdown)).toEqual([
      '3:50',
      '1:10',
      '0:30',
      '0:10',
      '0:10',
      '0:01',
      '0:00',
      '0:00',
    ]);
  });

  it('unlocks darts on level 2 and bombers on level 3', () => {
    expect(new Set(R.spawnableEnemies(1, 0))).toEqual(new Set(['drone']));
    expect(new Set(R.spawnableEnemies(1, 1))).toEqual(new Set(['drone', 'dart']));
    expect(new Set(R.spawnableEnemies(1, 2))).toEqual(new Set(['drone', 'dart', 'bomber']));
    expect(new Set(R.spawnableEnemies(3, 0))).toEqual(new Set(['drone', 'dart', 'bomber']));
  });

  it('allows only one bomber and two drones at a time anywhere in the game', () => {
    expect(R.MAX_BOMBERS).toBe(1);
    expect(R.MAX_DRONES).toBe(2);
    for (const L of levels) {
      expect(R.spawnableEnemies(L, 9, 0)).toContain('bomber');
      expect(R.spawnableEnemies(L, 9, 1)).not.toContain('bomber');
      // at most two drones at once; darts have no limit of their own
      expect(R.spawnableEnemies(L, 9, 0, 1)).toContain('drone');
      expect(R.spawnableEnemies(L, 9, 0, 2)).not.toContain('drone');
      expect(R.spawnableEnemies(L, 9, 1, 2)).toEqual(['dart', 'dart']);
    }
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
});

describe('enemy acceleration', () => {
  it('stops growing after level 13', () => {
    expect(R.ACCEL_LEVEL_CAP).toBe(13);
    expect(R.droneAccel(1)).toBe(345);
    expect(R.dartAccel(1)).toBe(435);
    for (const L of [13, 16, 30]) {
      expect(R.droneAccel(L)).toBe(525);
      expect(R.dartAccel(L)).toBe(615);
    }
  });
});

describe('enemy shooting', () => {
  it('stops getting faster after level 13', () => {
    expect(R.FIRE_LEVEL_CAP).toBe(13);
    expect(R.OUT_OF_VIEW_GAPS).toBe(1);
    expect(R.HOMING_INTERVAL_MULT).toBe(2);
    expect(R.SPAWN_MULT_STEP).toBe(0.5);
    // regular shots (aim assist is not homing), laser and spread: 1x for the first enemy, 1.5x the second, 2x the third...
    for (const w of [null, 'laser', 'spread'])
      expect([0, 1, 2, 3, 4, 5].map((n) => R.spawnIntervalMult(w, n))).toEqual([1, 1.5, 2, 2.5, 3, 3.5]);
    // homing missiles: always 2x, however many are alive
    for (const n of [0, 1, 2, 5]) expect(R.spawnIntervalMult('homing', n)).toBe(2);
    expect(R.enemyFireRate(1)).toBeCloseTo(1.07);
    expect(R.enemyFireRate(13)).toBeCloseTo(1.91);
    for (const L of [14, 16, 30]) {
      expect(R.enemyFireRate(L)).toBe(R.enemyFireRate(13));
      expect(R.droneShotSpeed(L)).toBe(365);
      expect(R.bomberShotSpeed(L)).toBe(268);
      expect(R.bomberSpread(L)).toBe(11);
    }
    expect(R.droneShotSpeed(1)).toBe(245);
    expect(R.bomberSpread(1)).toBe(5);
  });

  it('lets bombers fire the moment they are in view, at any distance; drones only within range', () => {
    expect(R.BOMBER_FIRST_SHOT).toBe(0);
    for (const d of [100, 649, 650, 1200, 3000]) expect(R.inFireRange('bomber', d)).toBe(true);
    expect(R.DRONE_FIRE_RANGE).toBe(650);
    expect(R.inFireRange('drone', 649)).toBe(true);
    expect(R.inFireRange('drone', 650)).toBe(false);
  });
});

describe('player aim assist', () => {
  const SPEED = 980,
    RANGE = 833;

  it('is moderate: at most about 8.6 degrees and 60 units beyond the target', () => {
    expect(R.AIM_ASSIST_ANGLE).toBe(0.15);
    expect(R.AIM_ASSIST_MISS).toBe(60);
  });

  it('leaves the aim alone with no target near the line of fire', () => {
    expect(R.assistedAim(0, 0, 0.3, SPEED, RANGE, [])).toBe(0.3);
    // well off the line, behind, or out of range
    const off = [
      { x: 300, y: 200, r: 14 },
      { x: -300, y: 0, r: 14 },
      { x: 1200, y: 0, r: 14 },
    ];
    expect(R.assistedAim(0, 0, 0, SPEED, RANGE, off)).toBe(0);
  });

  it('turns a shot that would just miss onto a still target', () => {
    const a = R.assistedAim(0, 0, 0, SPEED, RANGE, [{ x: 400, y: 30, r: 14 }]);
    expect(a).toBeCloseTo(Math.atan2(30, 400));
  });

  it('never bends a shot more than its angle, even up close', () => {
    // 30 units off at 150 is about 11 degrees: too far to assist
    expect(R.assistedAim(0, 0, 0, SPEED, RANGE, [{ x: 150, y: 30, r: 14 }])).toBe(0);
    // within 8.6 degrees it is assisted
    expect(R.assistedAim(0, 0, 0, SPEED, RANGE, [{ x: 150, y: 20, r: 14 }])).toBeCloseTo(Math.atan2(20, 150));
  });

  it('corrects at most the miss distance far away', () => {
    // 90 units off at 700 is under 8.6 degrees but misses a radius-14 target by more than 60
    expect(R.assistedAim(0, 0, 0, SPEED, RANGE, [{ x: 700, y: 90, r: 14 }])).toBe(0);
    // a big target (a generator) gets more room
    expect(R.assistedAim(0, 0, 0, SPEED, RANGE, [{ x: 700, y: 90, r: 34 }])).toBeCloseTo(Math.atan2(90, 700));
  });

  it('leads a moving target so the shot meets it', () => {
    const t = { x: 400, y: 0, vx: 0, vy: 150, r: 14 };
    const a = R.assistedAim(0, 0, 0.1, SPEED, RANGE, [t]);
    expect(a).toBeGreaterThan(0.14); // the target is dead ahead now but moving, so the shot leads it
    // when the shot reaches x = 400 the target has moved to the same height
    const tt = 400 / Math.cos(a) / SPEED;
    expect(Math.tan(a) * 400).toBeCloseTo(t.vy * tt, 3);
  });

  it('picks the target nearest the line of fire', () => {
    const a = R.assistedAim(0, 0, 0, SPEED, RANGE, [
      { x: 400, y: 30, r: 14 },
      { x: 400, y: -10, r: 14 },
    ]);
    expect(a).toBeCloseTo(Math.atan2(-10, 400));
  });
});
