// Small, pure math and geometry helpers shared by the whole game.
// Nothing in this file touches the DOM, so it is covered directly by unit tests.

export const PI = Math.PI;
export const TAU = Math.PI * 2;
export const hyp = Math.hypot;

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const pick = (a) => a[(Math.random() * a.length) | 0];

/** Signed shortest difference between two angles, in [-PI, PI). */
export const angDiff = (a, b) => ((((a - b + PI) % TAU) + TAU) % TAU) - PI;

/** Hermite smoothstep of x between edges a and b. */
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Seeded PRNG (mulberry32). Returns a function producing floats in [0, 1). */
export function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** HSL (h in degrees, s and l in percent) to an [r, g, b] array of 0-255 integers. */
export const hslRgb = (h, s, l) => {
  s /= 100;
  l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return [f(0), f(8), f(4)];
};

/**
 * Distance along a unit ray (ox, oy) + t * (dx, dy) to the first point on a circle.
 * Returns 0 when the ray starts inside the circle and Infinity when it misses.
 */
export function rayCircle(ox, oy, dx, dy, cx, cy, r) {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = fx * dx + fy * dy;
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const q = Math.sqrt(disc);
  const t1 = -b - q;
  const t2 = -b + q;
  return t1 > 0 ? t1 : t2 > 0 && c < 0 ? 0 : Infinity;
}

/** True when the segment (x1, y1)-(x2, y2) passes within r of the point (cx, cy). */
export function segHit(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy || 1;
  const t = clamp(((cx - x1) * dx + (cy - y1) * dy) / l2, 0, 1);
  return hyp(x1 + dx * t - cx, y1 + dy * t - cy) < r;
}

/**
 * Time for a bullet of speed bs fired from the origin to meet a target at relative
 * position (rx, ry) moving with relative velocity (rvx, rvy). Falls back to the
 * straight-line travel time when no positive intercept exists.
 */
export function interceptTime(rx, ry, rvx, rvy, bs) {
  const a = rvx * rvx + rvy * rvy - bs * bs;
  const b = 2 * (rx * rvx + ry * rvy);
  const c = rx * rx + ry * ry;
  let t = null;
  if (Math.abs(a) < 1e-6) t = b < 0 ? -c / b : null;
  else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const q = Math.sqrt(disc);
      const t1 = (-b - q) / (2 * a);
      const t2 = (-b + q) / (2 * a);
      t = Math.min(t1, t2) > 0 ? Math.min(t1, t2) : Math.max(t1, t2);
    }
  }
  if (!(t > 0)) t = Math.sqrt(c) / bs;
  return t;
}
