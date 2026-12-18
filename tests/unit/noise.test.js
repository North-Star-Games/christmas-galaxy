import { describe, it, expect } from 'vitest';
import { perlin, fbm } from '../../src/lib/noise.js';

describe('procedural noise', () => {
  it('is zero on lattice points and bounded elsewhere', () => {
    expect(perlin(3, 7)).toBe(0);
    for (let i = 0; i < 500; i++) {
      const v = perlin(i * 0.137, i * 0.291);
      expect(Math.abs(v)).toBeLessThanOrEqual(1.5);
    }
  });

  it('is deterministic and continuous', () => {
    expect(perlin(1.3, 2.7)).toBe(perlin(1.3, 2.7));
    expect(Math.abs(perlin(1.3, 2.7) - perlin(1.3001, 2.7))).toBeLessThan(0.01);
  });

  it('sums octaves in fbm', () => {
    expect(fbm(0.5, 0.5, 1)).toBeCloseTo(0.5 * perlin(0.5, 0.5));
    expect(Math.abs(fbm(0.42, 1.7))).toBeLessThan(1.5);
  });
});
