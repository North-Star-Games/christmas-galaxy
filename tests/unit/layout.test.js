import { describe, it, expect } from 'vitest';
import * as R from '../../src/game/rules.js';
import {
  layoutGenerators,
  layoutBodies,
  wardPattern,
  GEN_R,
  BUBBLE_R,
  WARD_R,
  GAP,
  SIBLING_GAP,
  FIELD_GAP,
} from '../../src/game/layout.js';
import { mulberry, TAU, hyp } from '../../src/lib/math.js';

const ROCKET = 28; // the rocket's width

/** One bauble's generators as the engine draws them (src/main.js makeStation). */
function station(L, i, u, reach) {
  const rr = mulberry(L * 31 + i * 7 + Math.round(u * 1000) + reach);
  const fieldR = R.fieldRadius(R.baubleRadius(L, u)),
    n = R.generatorCount(L, i),
    { distVar, angVar } = R.generatorSpread(L),
    guarded = R.guardedCount(L, i),
    off = rr() * TAU;
  const gens = [];
  for (let k = 0; k < n; k++)
    gens.push({
      ang: off + (k / n) * TAU + ((rr() - 0.5) * angVar * (TAU / n)) / 1.6,
      frac: rr() * distVar,
      rot: rr() * TAU,
      wards: k < guarded ? wardPattern(R.WARDS_PER_GENERATOR, rr) : [],
    });
  return { fieldR, gens, lay: layoutGenerators({ fieldR, reach, spread: distVar, gens, seed: L * 100 + i }) };
}

// reach: how far the rocket can fly from a bauble; about 490 to 620 on a phone, more on bigger screens
const cases = [];
for (const reach of [480, 560, 640, 800, 1100])
  for (let L = 1; L <= R.TREE_SLOTS; L++)
    for (let i = 0; i < R.baubleCount(L); i++) for (const u of [0, 0.5, 0.9999]) cases.push([L, i, u, reach]);

describe('generator layout', () => {
  it('never lets generators, shield generators and the force field touch, and leaves room to fly between them', () => {
    for (const [L, i, u, reach] of cases) {
      const { fieldR, lay } = station(L, i, u, reach);
      expect(lay.ok, `level ${L} bauble ${i} reach ${reach}`).toBe(true);
      const bodies = layoutBodies(lay);
      for (const a of bodies) {
        expect(hyp(a.x, a.y) - a.r - fieldR).toBeGreaterThanOrEqual(FIELD_GAP - 1e-6);
        expect(hyp(a.x, a.y) + a.r).toBeLessThanOrEqual(lay.outer + GEN_R + 1e-6);
        for (const b of bodies) {
          if (a === b) continue;
          const gap = hyp(a.x - b.x, a.y - b.y) - a.r - b.r;
          if (a.group !== b.group) expect(gap).toBeGreaterThanOrEqual(GAP - 1e-6);
          else if (a.r === WARD_R && b.r === WARD_R) expect(gap).toBeGreaterThanOrEqual(SIBLING_GAP - 1e-6);
          else expect(gap).toBeGreaterThan(ROCKET); // a shield generator and its own generator
        }
      }
    }
  });

  it('keeps everything within reach of the rocket on real screens', () => {
    for (const [L, i, u, reach] of cases) {
      const { fieldR, lay } = station(L, i, u, reach);
      // the layout only moves outward (beyond the rocket's reach) when the room around the field is very tight
      if (reach - fieldR >= 320) expect(lay.outer, `level ${L} bauble ${i} reach ${reach}`).toBe(reach - 60);
    }
  });

  it('gives protected generators three unevenly spaced shield generators', () => {
    const { lay } = station(30, 0, 0.5, 640);
    const guarded = lay.gens.filter((g) => g.wards.length);
    expect(guarded).toHaveLength(5);
    for (const g of guarded) {
      expect(g.wards).toHaveLength(3);
      const hx = Math.cos(g.ang) * g.orbitR,
        hy = Math.sin(g.ang) * g.orbitR;
      const ds = g.wards.map((w) => hyp(Math.cos(w.ang) * w.orbitR - hx, Math.sin(w.ang) * w.orbitR - hy));
      for (const d of ds) expect(d).toBeGreaterThanOrEqual(BUBBLE_R + WARD_R + ROCKET);
    }
    const pat = wardPattern(3, mulberry(5)),
      steps = pat.map((w, k) => (pat[(k + 1) % 3].off - w.off + TAU) % TAU);
    expect(new Set(steps.map((s) => s.toFixed(3))).size).toBe(3); // not evenly spaced
  });

  it('is deterministic', () => {
    expect(station(22, 2, 0.3, 600).lay).toEqual(station(22, 2, 0.3, 600).lay);
  });
});
