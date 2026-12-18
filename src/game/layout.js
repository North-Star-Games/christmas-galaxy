// Where the generators sit around a bauble: pure geometry, unit tested in tests/unit/layout.test.js.
// A bauble's generators and their shield generators all orbit the bauble together, as one rigid wheel, so a layout
// with no overlaps when it is made never overlaps later.
import { TAU, hyp, mulberry } from '../lib/math.js';

export const GEN_R = 32; // a force field generator's body (collision and cover)
export const BUBBLE_R = 44; // the shield bubble around a generator that shield generators protect
export const WARD_R = 22; // a shield generator's body (a trident head)
export const WARD_DIST = [100, 128]; // from a shield generator's centre to its generator's centre
export const WARD_SPREAD = 0.9; // radians: how far each shield generator strays from even spacing around its generator
export const GAP = 60; // clear space between two generator groups: room to fly between them (the rocket is 28 wide)
export const SIBLING_GAP = 44; // clear space between shield generators of the same generator
export const FIELD_GAP = 44; // clear space between the force field and any generator
export const BEAM_GAP = 10; // a generator's beam to the field never runs through another generator (looks only)
const TRIES = 300;
const ATTEMPTS = 10;
const SEEDS = 4;

/** Shield generators around one generator, unevenly spaced in angle and distance: [{ off, dist }]. */
export function wardPattern(n, rr) {
  const out = [];
  for (let k = 0; k < n; k++)
    out.push({
      off: (k / n) * TAU + (rr() - 0.5) * WARD_SPREAD,
      dist: WARD_DIST[0] + rr() * (WARD_DIST[1] - WARD_DIST[0]),
    });
  return out;
}

/**
 * Lays out the generators of one bauble.
 *
 * - fieldR: the force field radius.
 * - reach: how far from the bauble's centre the rocket can fly in the tightest direction (it depends on the screen).
 * - spread: the level's spread of generator distances (generatorSpread(L).distVar).
 * - gens: [{ ang, frac, rot, wards: wardPattern(...) }], the wanted angle, distance (0..spread) and the turn of
 *   the shield generators around it.
 * - seed: makes the layout deterministic.
 *
 * Every body keeps FIELD_GAP from the field and GAP from every body of another group, and stays within reach.
 * When the screen is too small for that, the layout moves outward (60 units at a time) rather than overlap.
 * Returns { ok, outer, gens: [{ ang, orbitR, wards: [{ ang, orbitR }] }] }: angles and distances from the bauble's
 * centre, before the orbit turns them.
 */
export function layoutGenerators({ fieldR, reach, spread, gens, seed = 1 }) {
  // the biggest groups first: they are the hardest to fit
  const order = gens.map((_, i) => i).sort((a, b) => gens[b].wards.length - gens[a].wards.length || a - b);
  let res = null;
  for (let attempt = 0; attempt < ATTEMPTS * SEEDS; attempt++) {
    // a few fresh tries at each size before moving outward
    const outer = Math.max(fieldR + GEN_R + FIELD_GAP + 40, reach - 60) + Math.floor(attempt / SEEDS) * 60;
    res = tryLayout(fieldR, outer, spread, gens, order, mulberry(seed + attempt * 7919));
    if (res.ok) break;
  }
  return res;
}

function groupBodies(g, ang, r, rot) {
  const hx = Math.cos(ang) * r,
    hy = Math.sin(ang) * r;
  const bodies = [{ x: hx, y: hy, r: g.wards.length ? BUBBLE_R : GEN_R, host: true }];
  for (const w of g.wards)
    bodies.push({ x: hx + Math.cos(rot + w.off) * w.dist, y: hy + Math.sin(rot + w.off) * w.dist, r: WARD_R });
  return bodies;
}

/** Distance from a body to the straight beam from generator h down to the field. */
function beamDist(b, h, fieldR) {
  const d = hyp(h.x, h.y),
    ux = h.x / d,
    uy = h.y / d,
    t = Math.min(d, Math.max(fieldR, b.x * ux + b.y * uy));
  return hyp(b.x - ux * t, b.y - uy * t) - b.r;
}

/** How much room is left (negative = a rule is broken) for a group's bodies among the ones already placed. */
function slack(bodies, placed, fieldR, outer) {
  let s = Infinity;
  const host = bodies[0];
  for (const b of bodies) {
    const d = hyp(b.x, b.y);
    s = Math.min(s, d - b.r - fieldR - FIELD_GAP, outer + GEN_R - d - b.r);
    if (b !== host) s = Math.min(s, beamDist(b, host, fieldR) - BEAM_GAP);
    for (const p of placed) {
      s = Math.min(s, hyp(b.x - p.x, b.y - p.y) - b.r - p.r - GAP);
      if (p.host) s = Math.min(s, beamDist(b, p, fieldR) - BEAM_GAP);
    }
  }
  for (const p of placed) s = Math.min(s, beamDist(p, host, fieldR) - BEAM_GAP);
  return s;
}

function tryLayout(fieldR, outer, spread, gens, order, rng) {
  const placed = [],
    out = new Array(gens.length);
  let ok = true;
  for (const gi of order) {
    const g = gens[gi],
      inner = fieldR + (g.wards.length ? BUBBLE_R : GEN_R) + FIELD_GAP,
      room = Math.max(0, outer - inner),
      k = spread > 0 ? Math.min(1, room / spread) : 0;
    let best = null,
      bestS = -Infinity;
    for (let t = 0; t < TRIES && bestS < 0; t++) {
      // first the wanted spot, then ever wider around it
      const w = Math.min(1, t / 80),
        ang = t ? g.ang + (rng() - 0.5) * TAU * w : g.ang,
        r = t ? inner + rng() * room : inner + g.frac * k,
        rot = t ? rng() * TAU : g.rot || 0,
        bodies = groupBodies(g, ang, r, rot),
        s = slack(bodies, placed, fieldR, outer);
      if (s > bestS) {
        bestS = s;
        best = { ang, bodies };
      }
    }
    if (bestS < 0) ok = false;
    placed.push(...best.bodies);
    const [h, ...ws] = best.bodies;
    out[gi] = {
      ang: best.ang,
      orbitR: hyp(h.x, h.y),
      wards: ws.map((b) => ({ ang: Math.atan2(b.y, b.x), orbitR: hyp(b.x, b.y) })),
    };
  }
  return { ok, outer, gens: out };
}

/** Every body of a layout as { x, y, r, group }, for checks. */
export function layoutBodies(res) {
  const out = [];
  res.gens.forEach((g, i) => {
    out.push({
      x: Math.cos(g.ang) * g.orbitR,
      y: Math.sin(g.ang) * g.orbitR,
      r: g.wards.length ? BUBBLE_R : GEN_R,
      group: i,
    });
    for (const w of g.wards)
      out.push({ x: Math.cos(w.ang) * w.orbitR, y: Math.sin(w.ang) * w.orbitR, r: WARD_R, group: i });
  });
  return out;
}
