// Game rules and difficulty curves, as pure functions of the level number.
// The design decisions behind these numbers are recorded in docs/GAME_DESIGN.md;
// tests/unit/rules.test.js pins them so a tweak is always a deliberate change.
import { angDiff, clamp, hyp, interceptTime } from '../lib/math.js';

// ---------- run and progression ----------
export const TREE_SLOTS = 30; // levels in a full game, one tree slot each
export const TREE_ROWS = [8, 7, 6, 5, 3, 1]; // slots per tree row, filled from the bottom up
/** Last level of every tree row except the topper: finishing one saves a permanent checkpoint. */
export const ROW_ENDS = TREE_ROWS.slice(0, -1).reduce((ends, n) => [...ends, (ends.at(-1) ?? 0) + n], []);

export const STARTING_CONTINUES = 3;
export const STARTING_NOVAS = 1; // the first section's nova cap
export const BAUBLES_PER_NOVA = 1;
export const MAX_SHIELD = 6; // the highest per-level cap (maxShield)
export const HIT_INVINCIBILITY = 1.1; // seconds; a star nova grants the same

/** Tree row (0 = bottom) that holds slot L. */
export const rowOf = (L) => ROW_ENDS.filter((end) => L > end).length;

/** The tree is drawn as three green tiers of two rows each: levels 1-15, 16-26 and 27-30. */
export const tierOf = (L) => Math.floor(rowOf(L) / 2);

/** Most shield points the rocket can hold in level L, by tree section: 3 on the bottom one, 4 in the middle, 6 at the top. */
export const SHIELD_CAPS = [3, 4, 6];
export const maxShield = (L) => SHIELD_CAPS[tierOf(L)];
/** Most star novas the rocket can hold in level L, by tree section: 1 on the bottom one, 2 in the middle, 3 at the top. */
export const NOVA_CAPS = [1, 2, 3];
export const maxNovas = (L) => NOVA_CAPS[tierOf(L)];

/** Baubles to free in level L: one on the bottom tree row, one more on each row above it. */
export const baubleCount = (L) => 1 + rowOf(L);

/** True when level L has one more bauble than level L - 1. */
export const addsBauble = (L) => L > 1 && baubleCount(L) > baubleCount(L - 1);

export const isRowEnd = (L) => ROW_ENDS.includes(L);

/** Checkpoint earned by finishing level L (the next row's first level), or null. */
export const checkpointAfter = (L) => (isRowEnd(L) ? L + 1 : null);

/** True when freeing the bauble that brings the game total to freedTotal earns a star nova (every bauble does). */
export const earnsNova = (freedTotal) => freedTotal > 0 && freedTotal % BAUBLES_PER_NOVA === 0;

/** Star novas after gaining n, capped at the maximum. */
export const gainNovas = (novas, n = 1, max = maxNovas(1)) => Math.min(max, novas + n);

/** Shield after gaining n points (freed bauble, level bonus), capped at the maximum. */
export const gainShield = (shield, n = 1, max = MAX_SHIELD) => Math.min(max, shield + n);

/** Shield after a hit worth n points: a carried weapon power-up takes the hit instead (it is lost, the shield is not). */
export const shieldAfterHit = (shield, n = 1, hasWeapon = false) => (hasWeapon ? shield : shield - n);

/** Points for freeing a bauble in level L. */
export const baubleScore = (L) => 1000 * L;
export const GENERATOR_SCORE = 500;

// ---------- player aim ----------
/** Regular shots bend at most this far (radians, about 8.6 degrees) toward a target. */
export const AIM_ASSIST_ANGLE = 0.15;
/** ...and only toward a target they would miss by at most this much (world units) beyond its own radius. */
export const AIM_ASSIST_MISS = 60;

/**
 * Slight aim assist for regular shots. A shot of the given speed and range, fired from (ox, oy) at angle aim, is
 * turned to the lead point of the target closest to its line (targets: { x, y, vx, vy, r }), provided that point is
 * in range and within AIM_ASSIST_ANGLE of the aim and the shot would pass within r + AIM_ASSIST_MISS of it.
 * Otherwise the aim is returned unchanged.
 */
export function assistedAim(ox, oy, aim, speed, range, targets) {
  let best = aim,
    bestErr = Infinity;
  for (const t of targets) {
    const rx = t.x - ox,
      ry = t.y - oy,
      vx = t.vx || 0,
      vy = t.vy || 0,
      tt = interceptTime(rx, ry, vx, vy, speed),
      lx = rx + vx * tt,
      ly = ry + vy * tt,
      d = hyp(lx, ly);
    if (d < 1 || d > range) continue;
    const want = Math.atan2(ly, lx),
      err = Math.abs(angDiff(want, aim));
    if (err > Math.min(AIM_ASSIST_ANGLE, Math.atan2((t.r || 0) + AIM_ASSIST_MISS, d)) || err >= bestErr) continue;
    best = want;
    bestErr = err;
  }
  return best;
}

// ---------- level layout ----------
/** How much bauble sizes vary (log scale): grows with the level. */
export const sizeVariation = (L) => Math.min(0.72, 0.18 + L * 0.065);

/** Bauble radius for level L from a uniform random number u in [0, 1). */
export const baubleRadius = (L, u) => clamp(110 * Math.exp((u * 2 - 1) * sizeVariation(L)), 55, 230);

/** Force field radius around a bauble of radius r. */
export const fieldRadius = (r) => r + 50 + r * 0.12;

/**
 * Generators around bauble i (0-based) of level L: 3 on the bottom tree row and one more on each row above it (8 on
 * the topper), the same for every bauble of a level.
 */
export const generatorCount = (L, i) => 3 + rowOf(L);

/** Hit points grow with the level only up to level 13; from there on every level uses level 13's values. */
export const HP_LEVEL_CAP = 13;
export const hpLevel = (L) => Math.min(L, HP_LEVEL_CAP);

/** Generator hit points: 9 + 2L, so 11 on level 1 and 35 from level 13. */
export const generatorHp = (L) => 9 + hpLevel(L) * 2;

/**
 * Generators around bauble i of level L that shield generators protect: none on the bottom tree row, one on the
 * second row, and one more on each row above it (5 on the topper), never more than the bauble has.
 */
export const guardedCount = (L, i) => Math.min(generatorCount(L, i), rowOf(L));

/** Shield generators around each protected generator; it can only be hurt once all of them are down. */
export const WARDS_PER_GENERATOR = 3;

export const wardHp = (L) => Math.ceil(generatorHp(L) * 0.4);
export const WARD_SCORE = 200;

/** Spread of generator distance beyond the field (world units) and of their angles (fraction of even spacing). */
export const generatorSpread = (L) => ({
  distVar: Math.min(560, 90 + L * 40),
  angVar: Math.min(1.1, 0.35 + L * 0.05),
});

// ---------- enemies ----------
/**
 * Enemies alive at once: the tree row the level sits in, so 1 on levels 1-8, 2 on 9-15, 3 on 16-21, 4 on 22-26,
 * 5 on 27-29 and 6 on level 30. Below the cap they arrive one at a time (all at once with homing missiles; see
 * spawnIntervalMult below), inside the player's view near the edge of the screen.
 */
export const enemyCap = (L) => 1 + rowOf(L);

/** Bombers alive at once: one, anywhere in the game (they are the strongest enemy). */
export const MAX_BOMBERS = 1;

/** Drones alive at once: two at most (S found three "too crazy"); darts have no limit of their own. */
export const MAX_DRONES = 2;

/**
 * A point on the edge of the screen, inset from it: t in [0, 1) walks once around the inset rectangle of a w x h
 * screen. Enemies spawn at such points, so they appear in view but at its fringe, away from the rocket.
 */
export function fringePoint(t, w, h, inset) {
  const iw = Math.max(0, w - 2 * inset),
    ih = Math.max(0, h - 2 * inset),
    per = 2 * (iw + ih) || 1;
  let d = (((t % 1) + 1) % 1) * per;
  if (d < iw) return { x: inset + d, y: inset };
  d -= iw;
  if (d < ih) return { x: w - inset, y: inset + d };
  d -= ih;
  if (d < iw) return { x: w - inset - d, y: h - inset };
  d -= iw;
  return { x: inset, y: h - inset - d };
}

/** How far inside the screen edge enemies appear: 5% of the shorter side, between 30 and 60 pixels. */
export const fringeInset = (w, h) => clamp(Math.min(w, h) * 0.05, 30, 60);

/** Enemies appear at fringe spots at least this share of the farthest spot's distance from the rocket. */
export const SPAWN_FAR_SHARE = 0.9;

/** Enemy sharpness, 0 on level 1 to 1 from level 9: prediction and aim accuracy. */
export const enemySkill = (L) => clamp((L - 1) / 8, 0, 1);

/** Top speeds (the rocket flies at 420). */
export const dartSpeed = (L) => 250 + Math.min(40, (L - 1) * 5);
export const droneSpeed = (L) => 175 + Math.min(30, (L - 1) * 4);
/** Acceleration stops growing after level 13, like hit points: drones 330 + 15 per level (525 from level 13). */
export const ACCEL_LEVEL_CAP = 13;
export const droneAccel = (L) => 330 + Math.min(L, ACCEL_LEVEL_CAP) * 15;
/** Dart acceleration: 420 + 15 per level, 615 from level 13. */
export const dartAccel = (L) => 420 + Math.min(L, ACCEL_LEVEL_CAP) * 15;
/** Dart charge (dash) speed: 650 on level 1, +20 per level, capped at 810 from level 9. */
export const DART_CHARGE_MAX = 810;
export const dartChargeSpeed = (L) => Math.min(DART_CHARGE_MAX, 630 + L * 20);

/**
 * Spawn interval ramp (seconds; S, 2026-12-19): 4 s on level 1, falling linearly with the level to 2 s on level 30
 * (2/29 s shorter each level). Every bauble of a level uses the same interval, and destroying generators does not change
 * it, so it never jumps back up. Arrivals wait it times spawnIntervalMult.
 */
export const SPAWN_INTERVAL_START = 4;
export const SPAWN_INTERVAL_END = 2;

/** Spawn interval (before the random +-20%) on level L: 4 s on level 1, 2 s on level 30. */
export const spawnInterval = (L) =>
  SPAWN_INTERVAL_START -
  ((clamp(L, 1, TREE_SLOTS) - 1) * (SPAWN_INTERVAL_START - SPAWN_INTERVAL_END)) / (TREE_SLOTS - 1);

/**
 * Bauble countdown (S, 2026-12-19): every bauble gets a number of seconds for each of its generators, main and shield
 * generators alike, counted down while the rocket fights at that bauble. The seconds per generator fall linearly with
 * the level, from 10 s on level 1 to 5 s on level 30 (S, 2026-12-19). Once it runs out, that bauble's base spawn
 * interval is halved (OVERTIME_INTERVAL_MULT) until it is freed; the next bauble starts a fresh countdown at the full
 * interval.
 */
export const COUNTDOWN_PER_GENERATOR_START = 10;
export const COUNTDOWN_PER_GENERATOR_END = 5;
export const OVERTIME_INTERVAL_MULT = 0.5;

/** Countdown seconds per generator on level L: 10 s on level 1, 5 s on level 30, linear in between. */
export const countdownPerGenerator = (L) =>
  COUNTDOWN_PER_GENERATOR_START -
  ((clamp(L, 1, TREE_SLOTS) - 1) * (COUNTDOWN_PER_GENERATOR_START - COUNTDOWN_PER_GENERATOR_END)) / (TREE_SLOTS - 1);

/** Seconds on the countdown of bauble i of level L: countdownPerGenerator(L) per main and per shield generator. */
export const baubleCountdown = (L, i) =>
  countdownPerGenerator(L) * (generatorCount(L, i) + guardedCount(L, i) * WARDS_PER_GENERATOR);

/** Base spawn interval at a bauble on level L, halved once its countdown has run out. */
export const baubleSpawnInterval = (L, timeUp = false) => spawnInterval(L) * (timeUp ? OVERTIME_INTERVAL_MULT : 1);

/** Countdown shown as m:ss, rounded up so it reads 0:00 only once time is up. */
export const formatCountdown = (sec) => {
  const s = Math.max(0, Math.ceil(sec - 1e-9));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** An enemy out of view for this fraction of the spawn interval leaves and counts as missing. */
export const OUT_OF_VIEW_GAPS = 1;

/**
 * Normally (regular shots, laser or spread shot; aim assist is not homing) enemies arrive one at a time, and the wait
 * for the next grows with the enemies alive right now (S, 2026-12-19): one interval for the first, 1.5 for the second,
 * 2 for the third and so on (SPAWN_MULT_STEP more per enemy alive), recomputed whenever that count changes. With homing
 * missiles the wait is always HOMING_INTERVAL_MULT intervals and the missing enemies all arrive at once.
 */
export const SPAWN_MULT_STEP = 0.5;
export const HOMING_INTERVAL_MULT = 2;

/** Spawn interval multiplier for the weapon power-up the rocket carries (null for regular shots) and the enemies alive. */
export const spawnIntervalMult = (weapon, alive = 0) =>
  weapon === 'homing' ? HOMING_INTERVAL_MULT : 1 + SPAWN_MULT_STEP * Math.max(0, alive);

/** Enemy shooting stops growing after level 13, like hit points: levels 14-30 shoot like level 13. */
export const FIRE_LEVEL_CAP = 13;
export const fireLevel = (L) => Math.min(L, FIRE_LEVEL_CAP);

/** Enemy fire rate multiplier: 1 + 0.07 per level, so 1.07 on level 1 and 1.91 from level 13. */
export const enemyFireRate = (L) => 1 + fireLevel(L) * 0.07;

/** Drone bullet speed: 235 + 10 per level, 365 from level 13. */
export const droneShotSpeed = (L) => 235 + fireLevel(L) * 10;

/** Bomber bullet speed: 190 + 6 per level, 268 from level 13. */
export const bomberShotSpeed = (L) => 190 + fireLevel(L) * 6;

/** Bullets in a bomber spread: 5 + half the level (rounded down), 11 from level 13. */
export const bomberSpread = (L) => 5 + (fireLevel(L) >> 1);

/**
 * When an enemy in view with a clear line of fire may shoot. Drones wait 1.5 to 2.6 s after arriving and shoot only
 * within DRONE_FIRE_RANGE of the rocket. Bombers fire their first spread the moment they are in view with a clear
 * line, at any distance (S, 2026-12-19: they used to wait 2 to 3 s and come within range first, often 3 to 9 s).
 */
export const DRONE_FIRE_RANGE = 650;
export const BOMBER_FIRST_SHOT = 0;
export const inFireRange = (type, d) => type === 'bomber' || d < DRONE_FIRE_RANGE;

/** Bomber hit points: 10 + L (it was 10 + 2L), so 23 from level 13. */
export const bomberHp = (L) => 10 + hpLevel(L);

/** Drone and dart hit points: one more every four levels, 6 and 5 from level 12. */
export const droneHp = (L) => 3 + (hpLevel(L) >> 2);
export const dartHp = (L) => 2 + (hpLevel(L) >> 2);

/** Weighted list of enemy types that may spawn now (pick one uniformly). */
export function spawnableEnemies(L, generatorsDown, bombersAlive = 0, dronesAlive = 0) {
  const types = dronesAlive < MAX_DRONES ? ['drone', 'drone'] : [];
  if (L >= 2 || generatorsDown >= 1 || !types.length) types.push('dart', 'dart');
  if ((L >= 3 || generatorsDown >= 2) && bombersAlive < MAX_BOMBERS) types.push('bomber');
  return types;
}
