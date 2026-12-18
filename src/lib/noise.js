// Seeded 2D Perlin noise and fractal Brownian motion, used to paint the
// realistic nebula and black hole textures in the background.
import { mulberry } from './math.js';

const PERM = new Uint8Array(512);
{
  const r = mulberry(99);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}

const grad = (h, a, b) => {
  switch (h & 7) {
    case 0:
      return a + b;
    case 1:
      return -a + b;
    case 2:
      return a - b;
    case 3:
      return -a - b;
    case 4:
      return a;
    case 5:
      return -a;
    case 6:
      return b;
    default:
      return -b;
  }
};

/** Classic 2D Perlin noise, roughly in [-1, 1]. Zero on every integer lattice point. */
export function perlin(x, y) {
  let X = Math.floor(x);
  let Y = Math.floor(y);
  x -= X;
  y -= Y;
  X &= 255;
  Y &= 255;
  const u = x * x * x * (x * (x * 6 - 15) + 10);
  const v = y * y * y * (y * (y * 6 - 15) + 10);
  const A = PERM[X] + Y;
  const B = PERM[X + 1] + Y;
  const l1 = grad(PERM[A], x, y) + u * (grad(PERM[B], x - 1, y) - grad(PERM[A], x, y));
  const l2 = grad(PERM[A + 1], x, y - 1) + u * (grad(PERM[B + 1], x - 1, y - 1) - grad(PERM[A + 1], x, y - 1));
  return l1 + v * (l2 - l1);
}

/** Fractal sum of o octaves of Perlin noise. */
export function fbm(x, y, o = 5) {
  let sum = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < o; i++) {
    sum += a * perlin(x * f, y * f);
    f *= 2.03;
    a *= 0.5;
  }
  return sum;
}
