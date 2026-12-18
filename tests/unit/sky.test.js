import { describe, it, expect } from 'vitest';
import { paintSky, skyLayout } from '../../src/lib/sky.js';
import { SKIES } from '../../src/game/palettes.js';

const W = 240,
  H = 180;
const at = (px, x, y, ch) => px[(y * W + x) * 4 + ch];

describe('sky painting', () => {
  it('paints an opaque, deterministic picture', () => {
    const a = paintSky(W, H, SKIES[0], 7);
    expect(a.length).toBe(W * H * 4);
    for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255);
    expect(paintSky(W, H, SKIES[0], 7)).toEqual(a);
    expect(paintSky(W, H, SKIES[0], 38)).not.toEqual(a);
  });

  it('lays out 16 glows and a band inside the sky', () => {
    const { glows, band } = skyLayout(W, H, SKIES[1], 7);
    expect(glows).toHaveLength(16);
    for (const g of glows) {
      expect(g.cx).toBeGreaterThanOrEqual(0);
      expect(g.cx).toBeLessThan(W);
      expect(g.a).toBeGreaterThan(0.05);
      expect(g.a).toBeLessThan(0.21);
    }
    expect(band.c).toHaveLength(3);
  });

  it('only adds light on top of the base gradient', () => {
    const px = paintSky(W, H, SKIES[0], 7);
    const base = [1, 3, 5].map((i) => parseInt(SKIES[0].base[0].slice(i, i + 2), 16));
    for (let ch = 0; ch < 3; ch++) expect(at(px, 0, 0, ch)).toBeGreaterThanOrEqual(base[ch] - 1);
  });

  it('has fine random grain and no repeating pixel pattern', () => {
    for (const sky of SKIES.slice(0, 3)) {
      const px = paintSky(W, H, sky, 11);
      // residual against the four neighbours, averaged per position in a 4 x 4 tile:
      // an ordered dither grid shows up as tile positions that are consistently brighter or darker
      const sum = new Float64Array(16),
        cnt = new Float64Array(16);
      let big = 0;
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++)
          for (let ch = 0; ch < 3; ch++) {
            const r =
              at(px, x, y, ch) -
              (at(px, x - 1, y, ch) + at(px, x + 1, y, ch) + at(px, x, y - 1, ch) + at(px, x, y + 1, ch)) / 4;
            sum[(y % 4) * 4 + (x % 4)] += r;
            cnt[(y % 4) * 4 + (x % 4)]++;
            if (Math.abs(r) > 2.5) big++;
          }
      for (let k = 0; k < 16; k++) expect(Math.abs(sum[k] / cnt[k])).toBeLessThan(0.1);
      expect(big / (W * H * 3)).toBeLessThan(0.01);
    }
  });
});
