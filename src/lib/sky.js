// The soft coloured sky behind everything: a three-colour diagonal gradient, 16 additive colour glows and a faint
// milky band. Painted once per level or screen size, in floating point, then dithered once with fine random grain.
//
// Painting it with canvas gradients instead leaves a visible grid: the browser dithers every gradient with the same
// ordered pattern, and 17 additive layers stack that pattern up coherently. Pure, so it is unit tested.
import { mulberry } from './math.js';

const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** The glows and band of a sky, in pixels of a w x h picture. Same layout as the original canvas version. */
export function skyLayout(w, h, sky, seed) {
  const rr = mulberry(seed),
    M = Math.max(w, h),
    glows = [];
  for (let i = 0; i < 16; i++) {
    const cx = rr() * w,
      cy = rr() * h,
      r = (0.18 + rr() * 0.45) * M,
      c = sky.cols[(rr() * sky.cols.length) | 0],
      a = 0.06 + rr() * 0.14;
    glows.push({ cx, cy, r, c, a });
  }
  return {
    glows,
    band: { cx: w / 2, cy: h / 2, R: M * 0.7, rot: -0.45, sy: 0.22, a: 0.13, c: sky.band.split(',').map(Number) },
  };
}

/**
 * Paints the sky into a new RGBA byte array of w x h pixels (fully opaque).
 * `seed` places the glows; `grainSeed` drives the dither grain. The smooth colour field is worked out in floating
 * point on a grid `step` pixels apart (nothing in it is finer than a tenth of the screen), then blended up to every
 * pixel and dithered once.
 */
export function paintSky(w, h, sky, seed, grainSeed = 1, step = 2) {
  const fw = Math.ceil(w / step) + 1,
    fh = Math.ceil(h / step) + 1,
    f = new Float32Array(fw * fh * 3),
    { glows, band } = skyLayout(w, h, sky, seed);
  // base: linear gradient from (0, 0) to (0.3 w, h) with stops at 0, 0.5 and 1
  const [c0, c1, c2] = sky.base.map(hexRgb),
    vx = 0.3 * w,
    vy = h,
    vv = vx * vx + vy * vy;
  for (let j = 0; j < fh; j++)
    for (let i = 0; i < fw; i++) {
      let t = (i * step * vx + j * step * vy) / vv;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const lo = t < 0.5,
        A = lo ? c0 : c1,
        B = lo ? c1 : c2,
        k = lo ? t * 2 : t * 2 - 1,
        o = (j * fw + i) * 3;
      f[o] = A[0] + (B[0] - A[0]) * k;
      f[o + 1] = A[1] + (B[1] - A[1]) * k;
      f[o + 2] = A[2] + (B[2] - A[2]) * k;
    }
  // additive glows: alpha a at the centre, 0.35 a at 0.6 r, 0 at r
  for (const { cx, cy, r, c, a } of glows) {
    const i0 = Math.max(0, Math.floor((cx - r) / step)),
      i1 = Math.min(fw, Math.ceil((cx + r) / step) + 1),
      j0 = Math.max(0, Math.floor((cy - r) / step)),
      j1 = Math.min(fh, Math.ceil((cy + r) / step) + 1),
      ir = 1 / r;
    for (let j = j0; j < j1; j++) {
      const dy = j * step - cy;
      for (let i = i0; i < i1; i++) {
        const dx = i * step - cx,
          t = Math.sqrt(dx * dx + dy * dy) * ir;
        if (t >= 1) continue;
        const al = t < 0.6 ? a * (1 - (0.65 * t) / 0.6) : a * 0.35 * ((1 - t) / 0.4),
          o = (j * fw + i) * 3;
        f[o] += c[0] * al;
        f[o + 1] += c[1] * al;
        f[o + 2] += c[2] * al;
      }
    }
  }
  // milky band: a radial gradient squashed to sy and turned by rot, also additive
  {
    const { cx, cy, R, rot, sy, a, c } = band,
      cs = Math.cos(-rot),
      sn = Math.sin(-rot),
      iR = 1 / R;
    for (let j = 0; j < fh; j++) {
      const dy = j * step - cy;
      for (let i = 0; i < fw; i++) {
        const dx = i * step - cx,
          lx = dx * cs - dy * sn,
          ly = (dx * sn + dy * cs) / sy,
          t = Math.sqrt(lx * lx + ly * ly) * iR;
        if (t >= 1) continue;
        const al = a * (1 - t),
          o = (j * fw + i) * 3;
        f[o] += c[0] * al;
        f[o + 1] += c[1] * al;
        f[o + 2] += c[2] * al;
      }
    }
  }
  // triangular random grain of about +-1 level, from a table read at a random offset on each row
  const G = 1 << 15,
    grain = new Float32Array(G),
    rr = mulberry(grainSeed);
  for (let k = 0; k < G; k++) grain[k] = rr() + rr() - 1;
  // blend the grid up to every pixel, add the grain once and round (the byte array rounds and clamps)
  const out = new Uint8ClampedArray(w * h * 4),
    xi = new Int32Array(w),
    xf = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / step;
    xi[x] = Math.floor(u);
    xf[x] = u - xi[x];
  }
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / step,
      j = Math.floor(v),
      fy = v - j,
      r0 = j * fw * 3,
      r1 = r0 + fw * 3;
    let g = (rr() * (G - 3 * w)) | 0;
    for (let x = 0, o = y * w * 4; x < w; x++, o += 4, g += 3) {
      const a = r0 + xi[x] * 3,
        b = r1 + xi[x] * 3,
        fx = xf[x],
        w01 = (1 - fx) * fy,
        w11 = fx * fy,
        w00 = 1 - fx - w01,
        w10 = fx - w11;
      out[o] = f[a] * w00 + f[a + 3] * w10 + f[b] * w01 + f[b + 3] * w11 + grain[g];
      out[o + 1] = f[a + 1] * w00 + f[a + 4] * w10 + f[b + 1] * w01 + f[b + 4] * w11 + grain[g + 1];
      out[o + 2] = f[a + 2] * w00 + f[a + 5] * w10 + f[b + 2] * w01 + f[b + 5] * w11 + grain[g + 2];
      out[o + 3] = 255;
    }
  }
  return out;
}
