import { describe, it, expect } from 'vitest';
import {
  angDiff,
  clamp,
  lerp,
  sstep,
  mulberry,
  hslRgb,
  rayCircle,
  segHit,
  interceptTime,
  PI,
} from '../../src/lib/math.js';

describe('math helpers', () => {
  it('clamps and interpolates', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(sstep(0, 1, 0.5)).toBe(0.5);
    expect(sstep(0, 1, 2)).toBe(1);
  });

  it('gives the shortest signed angle difference', () => {
    expect(angDiff(0.1, -0.1)).toBeCloseTo(0.2);
    expect(angDiff(PI - 0.1, -PI + 0.1)).toBeCloseTo(-0.2);
    for (let a = -10; a < 10; a += 0.7) {
      const d = angDiff(a, 1);
      expect(d).toBeGreaterThanOrEqual(-PI);
      expect(d).toBeLessThan(PI);
    }
  });

  it('makes a repeatable seeded random sequence in [0, 1)', () => {
    const a = mulberry(42),
      b = mulberry(42),
      c = mulberry(43);
    const sa = Array.from({ length: 100 }, a);
    expect(Array.from({ length: 100 }, b)).toEqual(sa);
    expect(c()).not.toBe(sa[0]);
    for (const v of sa) expect(v >= 0 && v < 1).toBe(true);
  });

  it('converts HSL to RGB', () => {
    expect(hslRgb(0, 100, 50)).toEqual([255, 0, 0]);
    expect(hslRgb(120, 100, 50)).toEqual([0, 255, 0]);
    expect(hslRgb(240, 100, 50)).toEqual([0, 0, 255]);
    expect(hslRgb(0, 0, 100)).toEqual([255, 255, 255]);
  });

  it('intersects rays with circles', () => {
    expect(rayCircle(0, 0, 1, 0, 10, 0, 2)).toBeCloseTo(8);
    expect(rayCircle(0, 0, -1, 0, 10, 0, 2)).toBe(Infinity);
    expect(rayCircle(0, 0, 0, 1, 10, 0, 2)).toBe(Infinity);
    expect(rayCircle(10, 0, 1, 0, 10, 0, 2)).toBe(0); // starting inside
  });

  it('detects segments passing near a point (line of sight)', () => {
    expect(segHit(0, 0, 10, 0, 5, 1, 2)).toBe(true);
    expect(segHit(0, 0, 10, 0, 5, 3, 2)).toBe(false);
    expect(segHit(0, 0, 10, 0, 13, 0, 2)).toBe(false);
  });

  it('solves the intercept time for leading shots', () => {
    expect(interceptTime(100, 0, 0, 0, 100)).toBeCloseTo(1); // still target
    // target moving away at 50 with a 100 bullet: closes 50 per second
    expect(interceptTime(100, 0, 50, 0, 100)).toBeCloseTo(2);
    // crossing target: bullet path and target meet at the same point and time
    const t = interceptTime(300, 0, 0, 200, 400);
    expect(Math.hypot(300, 200 * t)).toBeCloseTo(400 * t);
    // target faster than the bullet and fleeing: falls back to straight-line time
    expect(interceptTime(100, 0, 500, 0, 100)).toBeCloseTo(1);
  });
});
