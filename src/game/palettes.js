// Colour palettes and per-level looks: sky, baubles, generator crystals, nebulae.
import { hslRgb } from '../lib/math.js';
import { baubleCount } from './rules.js';

/** Glow colours as [r, g, b]. */
export const COL = {
  pink: [255, 80, 190],
  gold: [255, 205, 80],
  cyan: [90, 220, 255],
  violet: [170, 110, 255],
  orange: [255, 140, 50],
  green: [90, 255, 170],
  white: [255, 255, 255],
  red: [255, 70, 90],
  lime: [180, 255, 90],
};

// sky palettes, one per level (cycling): [3 base gradient colours], [glow colours], milky band rgb
export const SKIES = [
  {
    name: 'violet',
    base: ['#0b0630', '#1d0c52', '#071a4a'],
    cols: [
      [150, 60, 230],
      [255, 70, 170],
      [40, 140, 255],
      [50, 210, 200],
      [255, 150, 70],
      [120, 60, 255],
    ],
    band: '255,220,255',
  },
  {
    name: 'ocean',
    base: ['#020c26', '#06284a', '#03303c'],
    cols: [
      [30, 120, 255],
      [40, 200, 230],
      [60, 230, 170],
      [90, 90, 255],
      [20, 160, 200],
    ],
    band: '200,240,255',
  },
  {
    name: 'crimson',
    base: ['#1a030f', '#3a0820', '#200626'],
    cols: [
      [255, 50, 90],
      [255, 110, 60],
      [200, 40, 170],
      [255, 170, 80],
      [150, 30, 120],
    ],
    band: '255,215,200',
  },
  {
    name: 'aurora',
    base: ['#01140f', '#06301f', '#06202e'],
    cols: [
      [40, 230, 130],
      [90, 255, 200],
      [30, 170, 220],
      [160, 255, 90],
      [90, 80, 230],
    ],
    band: '210,255,230',
  },
  {
    name: 'amber',
    base: ['#150a02', '#33170a', '#26080e'],
    cols: [
      [255, 150, 40],
      [255, 90, 60],
      [255, 210, 90],
      [220, 60, 110],
      [180, 110, 40],
    ],
    band: '255,235,190',
  },
  {
    name: 'indigo',
    base: ['#03041c', '#0c1040', '#14082e'],
    cols: [
      [70, 80, 255],
      [40, 200, 255],
      [170, 80, 255],
      [90, 140, 255],
      [255, 90, 200],
    ],
    band: '210,220,255',
  },
  {
    name: 'rose',
    base: ['#1a0518', '#3a0c38', '#24082c'],
    cols: [
      [255, 90, 200],
      [255, 140, 220],
      [190, 80, 255],
      [255, 120, 140],
      [120, 140, 255],
    ],
    band: '255,225,245',
  },
  {
    name: 'ice',
    base: ['#05101c', '#10263a', '#0a1a30'],
    cols: [
      [140, 200, 255],
      [190, 230, 255],
      [90, 160, 230],
      [160, 140, 255],
      [110, 240, 240],
    ],
    band: '235,250,255',
  },
];
export const skyFor = (L) => SKIES[(L - 1) % SKIES.length];

// emission-nebula palettes: [gas A, gas B, glow highlight, dust tint]
export const NEB_PAL = [
  [
    [230, 60, 90],
    [40, 170, 210],
    [255, 200, 140],
    [40, 18, 12],
  ], // hydrogen red + oxygen teal
  [
    [70, 110, 255],
    [160, 90, 255],
    [210, 230, 255],
    [30, 18, 14],
  ], // blue reflection nebula
  [
    [255, 110, 70],
    [255, 70, 160],
    [255, 225, 170],
    [45, 15, 20],
  ], // lagoon-like pink and orange
  [
    [40, 200, 160],
    [150, 60, 220],
    [220, 255, 230],
    [15, 25, 30],
  ], // teal and violet
];

// bauble hues and patterns, cycled per level and bauble
export const HUES = [350, 205, 45, 285, 140, 320, 185, 20];
export const PATS = ['bands', 'snow', 'dots', 'stripes'];
export const baubleLook = (L, i) => ({ hue: HUES[(L + i * 3) % HUES.length], pat: PATS[(L + i) % PATS.length] });
/** Look of the last bauble of level L: the one that fills tree slot L. */
export const lastLook = (L) => baubleLook(L, baubleCount(L) - 1);

// generator crystal colours; each bauble of a level gets a different one
export const CRYS_HUES = [315, 190, 135, 45, 270, 8, 215, 85];
export const crystal = (h) => ({
  hue: h,
  lt: `hsl(${h},100%,86%)`,
  md: `hsl(${h},78%,52%)`,
  dk: `hsl(${(h + 25) % 360},75%,20%)`,
  edge: `hsla(${h},100%,92%,.8)`,
  glow: hslRgb(h, 100, 62),
  beam: hslRgb(h, 100, 60).join(','),
  core: hslRgb(h, 100, 92).join(','),
  ring: h > 25 && h < 75 ? ['#e8eeff', 'rgba(150,160,200,.8)'] : ['#ffd86b', 'rgba(200,150,60,.8)'],
  txt: `hsl(${h},100%,82%)`,
});
export const crystalFor = (L, i) => crystal(CRYS_HUES[(L * 3 + i * 5) % CRYS_HUES.length]);

// shield generator (trident) colours: anodised metal and glowing circuit traces; each bauble of a level gets its own
export const TRIDENT_HUES = [195, 28, 285, 150, 345, 55, 230, 105];
export const trident = (h) => ({
  hue: h,
  lt: `hsl(${h},45%,84%)`,
  md: `hsl(${h},32%,50%)`,
  dk: `hsl(${h},40%,17%)`,
  edge: `hsl(${h},45%,8%)`,
  circ: `hsl(${h},100%,70%)`,
  glow: hslRgb(h, 100, 60),
  beam: hslRgb(h, 100, 60).join(','),
  core: hslRgb(h, 100, 88).join(','),
  txt: `hsl(${h},100%,78%)`,
});
export const tridentFor = (L, i) => trident(TRIDENT_HUES[(L * 5 + i * 3) % TRIDENT_HUES.length]);
