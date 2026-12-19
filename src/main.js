// Bauble rescue: the game engine (state, input, simulation, rendering and UI).
// Pure helpers, rules, palettes, audio and storage live in their own modules;
// see docs/ARCHITECTURE.md for the map.
import {
  PI,
  TAU,
  hyp,
  rand,
  clamp,
  lerp,
  pick,
  angDiff,
  sstep,
  mulberry,
  rayCircle,
  segHit,
  interceptTime,
} from './lib/math.js';
import { fbm } from './lib/noise.js';
import { paintSky } from './lib/sky.js';
import { COL, SKIES, skyFor, NEB_PAL, baubleLook, lastLook, crystalFor, tridentFor } from './game/palettes.js';
import {
  TREE_SLOTS,
  TREE_ROWS,
  bomberHp,
  droneHp,
  dartHp,
  STARTING_CONTINUES,
  STARTING_NOVAS,
  HIT_INVINCIBILITY,
  GENERATOR_SCORE,
  WARD_SCORE,
  WARDS_PER_GENERATOR,
  baubleCount,
  addsBauble,
  isRowEnd,
  checkpointAfter,
  earnsNova,
  gainNovas,
  maxNovas,
  maxShield,
  gainShield,
  shieldAfterHit,
  baubleScore,
  baubleRadius,
  fieldRadius,
  generatorCount,
  generatorHp,
  generatorSpread,
  guardedCount,
  wardHp,
  enemyCap,
  fringePoint,
  fringeInset,
  enemySkill,
  dartSpeed,
  droneSpeed,
  dartChargeSpeed,
  spawnInterval,
  baubleCountdown,
  baubleSpawnInterval,
  formatCountdown,
  enemyFireRate,
  droneAccel,
  dartAccel,
  OUT_OF_VIEW_GAPS,
  spawnIntervalMult,
  SPAWN_FAR_SHARE,
  droneShotSpeed,
  bomberShotSpeed,
  bomberSpread,
  BOMBER_FIRST_SHOT,
  inFireRange,
  spawnableEnemies,
  assistedAim,
} from './game/rules.js';
import { createStore } from './game/storage.js';
import { GEN_R, BUBBLE_R, WARD_R, layoutGenerators, wardPattern } from './game/layout.js';
import { initAudio, watchAudioLifecycle, audioInfo, SFX, music, isMuted, setMuted, setThrust } from './audio.js';
import { registerServiceWorker } from './pwa.js';

const store = createStore();
const { loadCheckpoint, saveCheckpoint, saveRun, loadRun } = store;
const $ = (id) => document.getElementById(id);
const cv = $('c'),
  g = cv.getContext('2d');
const mk = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
};
const FONT = 'Fredoka, "Trebuchet MS", sans-serif';

// ---------- screen ----------
let W = 0,
  H = 0,
  DPR = 1,
  BASE = 1,
  U = 1,
  Z = 1;
let nebula = null;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth;
  H = innerHeight;
  cv.width = Math.round(W * DPR);
  cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
  BASE = Math.min(Math.sqrt((W * H) / 620000), Math.min(W, H) / 540);
  U = clamp(Math.min(W, H) / 430, 0.85, 1.35);
  rebuildNebulaSoon();
  try {
    for (const st of stations) fitStation(st);
  } catch (e) {} // stations may not exist yet on the first call
}

// ---------- sprites ----------
const GC = {};
function glow(c) {
  const k = c.join(',');
  if (GC[k]) return GC[k];
  const s = mk(64, 64),
    x = s.getContext('2d'),
    gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.18, `rgba(${k},.9)`);
  gr.addColorStop(0.5, `rgba(${k},.28)`);
  gr.addColorStop(1, `rgba(${k},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  return (GC[k] = s);
}
const dg = (spr, x, y, r) => g.drawImage(spr, x - r, y - r, r * 2, r * 2);

let sky = SKIES[0];
function setSky(L) {
  sky = skyFor(L);
  if (W) buildNebula();
}
function buildNebula() {
  // the sky is painted in floating point and dithered once (src/lib/sky.js): canvas gradients left a visible grid
  const w = Math.max(2, Math.ceil(W)),
    h = Math.max(2, Math.ceil(H));
  nebula = mk(w, h);
  nebula.getContext('2d').putImageData(new ImageData(paintSky(w, h, sky, 7 + SKIES.indexOf(sky) * 31), w, h), 0, 0);
}
// window drags fire many resize events: show the old sky stretched and repaint once the size settles
let nebulaT = 0;
function rebuildNebulaSoon() {
  if (!nebula) return buildNebula();
  clearTimeout(nebulaT);
  nebulaT = setTimeout(buildNebula, 150);
}

// Christmas ball sprite
function makeBall(hue, pat, R = 200) {
  const pad = 24,
    w = 2 * R + 2 * pad,
    h = 2 * R + 2 * pad + 0.5 * R;
  const c = mk(w, h),
    x = c.getContext('2d'),
    cx = w / 2,
    cy = h - pad - R;
  const L = `hsl(${hue},95%,80%)`,
    M = `hsl(${hue},88%,52%)`,
    D = `hsl(${hue},90%,15%)`;
  x.save();
  x.beginPath();
  x.arc(cx, cy, R, 0, TAU);
  x.clip();
  let gr = x.createRadialGradient(cx - 0.35 * R, cy - 0.4 * R, R * 0.05, cx, cy, R * 1.05);
  gr.addColorStop(0, L);
  gr.addColorStop(0.5, M);
  gr.addColorStop(1, D);
  x.fillStyle = gr;
  x.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  const tilt = 0.32,
    ct = Math.cos(tilt),
    stt = Math.sin(tilt);
  const P3 = (lat, lon) => {
    const X = Math.sin(lon) * Math.cos(lat),
      Y = Math.sin(lat),
      Zs = Math.cos(lon) * Math.cos(lat);
    return [cx + R * X, cy - R * (Y * ct - Zs * stt), Y * stt + Zs * ct];
  };
  const line = (fn, n, lw, col) => {
    x.strokeStyle = col;
    x.lineWidth = lw;
    x.lineCap = 'round';
    x.beginPath();
    let pen = false;
    for (let i = 0; i <= n; i++) {
      const [sx, sy, z] = fn(i / n);
      if (z > -0.05) {
        pen ? x.lineTo(sx, sy) : x.moveTo(sx, sy);
        pen = true;
      } else pen = false;
    }
    x.stroke();
  };
  const gold = '#ffe07a',
    white = 'rgba(255,255,255,.92)';
  if (pat === 'bands') {
    for (const lat of [0.42, -0.42]) {
      line((t) => P3(lat, -PI + t * TAU), 160, 0.1 * R, gold);
      line((t) => P3(lat, -PI + t * TAU), 160, 0.025 * R, '#fff3c4');
    }
    line(
      (t) => {
        const lon = -PI + t * TAU;
        const tri = Math.abs((((((lon * 8) / PI) % 2) + 2) % 2) - 1) * 2 - 1;
        return P3(tri * 0.2, lon);
      },
      400,
      0.045 * R,
      white,
    );
    for (let k = 0; k < 16; k++) {
      const lon = -PI + ((k + 0.5) / 16) * TAU,
        [sx, sy, z] = P3((k % 2 ? 0.2 : -0.2) * 0.1, lon);
      if (z > 0.05) {
        x.fillStyle = gold;
        x.beginPath();
        x.arc(sx, sy, 0.035 * R * Math.sqrt(z), 0, TAU);
        x.fill();
      }
    }
  } else if (pat === 'dots') {
    for (let la = -4; la <= 4; la++)
      for (let lo = 0; lo < 14; lo++) {
        const lat = la * 0.33,
          lon = ((lo + (la % 2) * 0.5) / 14) * TAU;
        const [sx, sy, z] = P3(lat, lon);
        if (z > 0.05) {
          x.fillStyle = (la + lo) % 3 ? white : gold;
          x.beginPath();
          x.arc(sx, sy, 0.05 * R * Math.sqrt(z) * (1 - Math.abs(la) * 0.08), 0, TAU);
          x.fill();
        }
      }
  } else if (pat === 'snow') {
    for (let k = 0; k < 26; k++) {
      const lat = Math.asin(rand(-0.85, 0.85)),
        lon = rand(0, TAU),
        [sx, sy, z] = P3(lat, lon);
      if (z < 0.1) continue;
      const s = R * rand(0.06, 0.11) * Math.sqrt(z);
      x.strokeStyle = white;
      x.lineWidth = s * 0.18;
      x.lineCap = 'round';
      x.beginPath();
      for (let a = 0; a < 6; a++) {
        const ca = Math.cos((a * PI) / 3),
          sa = Math.sin((a * PI) / 3);
        x.moveTo(sx, sy);
        x.lineTo(sx + ca * s, sy + sa * s);
        const bx = sx + ca * s * 0.6,
          by = sy + sa * s * 0.6;
        for (const d of [0.6, -0.6]) {
          x.moveTo(bx, by);
          x.lineTo(bx + Math.cos((a * PI) / 3 + d) * s * 0.35, by + Math.sin((a * PI) / 3 + d) * s * 0.35);
        }
      }
      x.stroke();
    }
    line((t) => P3(-0.55, -PI + t * TAU), 160, 0.07 * R, gold);
  } else {
    // stripes
    for (let k = 0; k < 10; k++)
      line(
        (t) => {
          const lat = -PI / 2 + t * PI;
          return P3(lat, (k / 10) * TAU + lat * 1.3);
        },
        120,
        0.11 * R,
        k % 2 ? white : gold,
      );
  }
  gr = x.createRadialGradient(cx - 0.2 * R, cy - 0.25 * R, R * 0.45, cx, cy, R * 1.12);
  gr.addColorStop(0, 'rgba(10,0,40,0)');
  gr.addColorStop(1, 'rgba(10,0,40,.6)');
  x.fillStyle = gr;
  x.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  x.save();
  x.translate(cx - 0.4 * R, cy - 0.45 * R);
  x.rotate(-0.65);
  x.scale(1, 0.55);
  gr = x.createRadialGradient(0, 0, 0, 0, 0, 0.32 * R);
  gr.addColorStop(0, 'rgba(255,255,255,.9)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.beginPath();
  x.arc(0, 0, 0.32 * R, 0, TAU);
  x.fill();
  x.restore();
  x.fillStyle = 'rgba(255,255,255,.95)';
  x.beginPath();
  x.arc(cx - 0.46 * R, cy - 0.5 * R, 0.05 * R, 0, TAU);
  x.fill();
  x.strokeStyle = 'rgba(255,255,255,.3)';
  x.lineWidth = 0.05 * R;
  x.beginPath();
  x.arc(cx, cy, 0.92 * R, 0.15, 1.45);
  x.stroke();
  x.restore();
  // cap + hook
  const cw = 0.42 * R,
    ch = 0.24 * R,
    top = cy - R - 0.15 * R;
  x.strokeStyle = '#e9c45c';
  x.lineWidth = 0.04 * R;
  x.beginPath();
  x.arc(cx, top - 0.08 * R, 0.1 * R, 0, TAU);
  x.stroke();
  gr = x.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0);
  gr.addColorStop(0, '#7a5a12');
  gr.addColorStop(0.35, '#fff0b0');
  gr.addColorStop(0.6, '#d6a33a');
  gr.addColorStop(1, '#5e430c');
  x.fillStyle = gr;
  x.beginPath();
  x.moveTo(cx - cw / 2, top + 0.04 * R);
  x.quadraticCurveTo(cx - cw / 2, top, cx - cw / 2 + 0.04 * R, top);
  x.lineTo(cx + cw / 2 - 0.04 * R, top);
  x.quadraticCurveTo(cx + cw / 2, top, cx + cw / 2, top + 0.04 * R);
  x.lineTo(cx + cw / 2, top + ch);
  x.quadraticCurveTo(cx, top + ch + 0.06 * R, cx - cw / 2, top + ch);
  x.closePath();
  x.fill();
  x.strokeStyle = 'rgba(70,45,5,.45)';
  x.lineWidth = 0.012 * R;
  for (let i = 1; i < 8; i++) {
    const xx = cx - cw / 2 + (cw * i) / 8;
    x.beginPath();
    x.moveTo(xx, top + 0.02 * R);
    x.lineTo(xx, top + ch + 0.02 * R);
    x.stroke();
  }
  return { c, cx, cy, R, w, h };
}

function makeHex() {
  const s = 512,
    c = mk(s, s),
    x = c.getContext('2d'),
    r = 20,
    hw = Math.sqrt(3) * r;
  x.strokeStyle = 'rgba(190,245,255,1)';
  x.lineWidth = 2;
  for (let row = -1; row < s / (1.5 * r) + 1; row++)
    for (let col = -1; col < s / hw + 1; col++) {
      const px = col * hw + (row % 2 ? hw / 2 : 0),
        py = row * 1.5 * r;
      x.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = PI / 6 + (k * PI) / 3;
        x.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
      }
      x.closePath();
      x.stroke();
    }
  x.globalCompositeOperation = 'destination-in';
  const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(0,0,0,.15)');
  gr.addColorStop(0.75, 'rgba(0,0,0,.45)');
  gr.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = gr;
  x.fillRect(0, 0, s, s);
  return c;
}
const HEX = makeHex();

function makeFarPlanet(hue, ring) {
  // planets are solid: nothing behind one shows through it. A ring is opaque too and is split along its own long
  // axis, so its far half passes behind the planet and its near half in front of it, whatever the tilt
  const c = mk(200, 200),
    x = c.getContext('2d'),
    cx = 100,
    cy = 100,
    r = 50;
  const ringArc = (from, to) => {
    x.strokeStyle = `hsl(${hue + 40},90%,80%)`;
    x.lineWidth = 7;
    x.beginPath();
    x.ellipse(cx, cy, r * 1.8, r * 0.45, -0.35, from, to);
    x.stroke();
  };
  if (ring) ringArc(0, TAU);
  const gr = x.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  gr.addColorStop(0, `hsl(${hue},90%,82%)`);
  gr.addColorStop(0.6, `hsl(${hue},70%,55%)`);
  gr.addColorStop(1, `hsl(${hue + 20},70%,25%)`);
  x.fillStyle = gr;
  x.beginPath();
  x.arc(cx, cy, r, 0, TAU);
  x.fill();
  if (ring) ringArc(0, PI); // the near half, below the ring's long axis
  return c;
}

// distant wonders for the background: black holes, supernovas, nebulae (pulsars are drawn live)
// ---- procedural textures (Perlin noise, fractal sums, domain warping) for realistic deep-space objects ----
const NEB_CACHE = [],
  BH_CACHE = [];
function nebulaSprite(v) {
  if (NEB_CACHE[v]) return NEB_CACHE[v];
  const N = 384,
    c = mk(N, N),
    x = c.getContext('2d'),
    img = x.createImageData(N, N),
    d = img.data,
    [cA, cB, cG, cD] = NEB_PAL[v],
    o = v * 17.3;
  for (let py = 0; py < N; py++)
    for (let px = 0; px < N; px++) {
      const u = (px / N - 0.5) * 2,
        w = (py / N - 0.5) * 2;
      // domain-warped turbulence for the gas
      const qx = fbm(u * 1.3 + o, w * 1.3, 4),
        qy = fbm(u * 1.3 + 5.2 + o, w * 1.3 + 1.3, 4);
      const base = fbm(u * 1.6 + 2.4 * qx + o, w * 1.6 + 2.4 * qy, 6);
      const fil = 1 - Math.abs(fbm(u * 2.3 + qx * 2.8 + 21 + o, w * 2.3 + qy * 2.8, 6)) * 2.2; // bright wispy filaments
      const n2 = fbm(u * 3.2 + qy * 2 + 9 + o, w * 3.2 + qx * 2, 4);
      const rad = Math.hypot(u, w * 1.1) + 0.6 * fbm(u * 1.8 + 31 + o, w * 1.8 + 7, 4);
      const mask = Math.pow(sstep(1.0, 0.12, rad), 1.3);
      const dens = Math.pow(sstep(-0.5, 0.42, base), 1.25) * mask;
      const I = dens * (0.6 + 1.0 * sstep(0.35, 1.0, fil));
      // broad, soft dark dust clouds in front of the glowing gas
      const dust =
        sstep(0.04, 0.32, fbm(u * 1.5 + 70 + qx * 0.8 + o, w * 1.5 + qy * 0.8, 5)) * sstep(1.05, 0.35, rad) * 0.8;
      const t = clamp(qx * 1.5 + 0.5, 0, 1),
        gmix = clamp(n2 * 1.2 + 0.2, 0, 1) * 0.35,
        hi = clamp((I - 0.75) * 0.9, 0, 0.55),
        lum = 0.5 + 0.55 * Math.min(I, 1.2);
      let r = cB[0] + (cA[0] - cB[0]) * t,
        g2 = cB[1] + (cA[1] - cB[1]) * t,
        b = cB[2] + (cA[2] - cB[2]) * t;
      r += (cG[0] - r) * gmix;
      g2 += (cG[1] - g2) * gmix;
      b += (cG[2] - b) * gmix;
      r = Math.min(255, r * lum);
      g2 = Math.min(255, g2 * lum);
      b = Math.min(255, b * lum);
      r += (cG[0] - r) * hi;
      g2 += (cG[1] - g2) * hi;
      b += (cG[2] - b) * hi;
      r += (cD[0] - r) * dust;
      g2 += (cD[1] - g2) * dust;
      b += (cD[2] - b) * dust;
      const a = clamp(1 - Math.exp(-I * 1.7) + dust * 0.45 * mask, 0, 0.97);
      const i = (py * N + px) * 4;
      d[i] = r;
      d[i + 1] = g2;
      d[i + 2] = b;
      d[i + 3] = a * 255;
    }
  x.putImageData(img, 0, 0);
  // young stars embedded in the gas
  x.globalCompositeOperation = 'lighter';
  const rr = mulberry(500 + v);
  for (let i = 0; i < 26; i++) {
    const sx = N * (0.2 + rr() * 0.6),
      sy = N * (0.2 + rr() * 0.6),
      s2 = rr() < 0.15 ? 9 : 2 + rr() * 3;
    x.globalAlpha = 0.9;
    x.drawImage(glow([255, 245, 230]), sx - s2, sy - s2, s2 * 2, s2 * 2);
  }
  x.globalAlpha = 1;
  return (NEB_CACHE[v] = c);
}
// black hole: shadow, thin photon ring, Doppler-beamed accretion disk and its gravitationally lensed far side
function blackHoleSprite(v) {
  if (BH_CACHE[v]) return BH_CACHE[v];
  const N = 384,
    c = mk(N, N),
    x = c.getContext('2d'),
    img = x.createImageData(N, N),
    d = img.data,
    cx = N / 2,
    rs = N * 0.072,
    edge = N / 2 / rs;
  const tilt = v ? -0.22 : 0.18,
    ct = Math.cos(tilt),
    st = Math.sin(tilt),
    inc = 0.17,
    o = v * 40;
  const emis = (r, ax, ay) => {
    if (r < 1.5 || r > 6) return 0;
    const prof = sstep(1.5, 2.1, r) * (1 - sstep(3, 6, r)) * Math.pow(2.2 / r, 1.6);
    const turb = 0.55 + 0.6 * (fbm(r * 2.6 + o, (ax * 0.7 + ay * 0.3) * 1.3, 4) + 0.35 * fbm(ax * 3 + o, ay * 3, 3));
    return prof * clamp(turb, 0.15, 1.4);
  };
  const temp = (I) => {
    // blackbody-ish ramp: deep red, orange, yellow, white
    const t = clamp(I, 0, 2.2);
    if (t < 0.5) return [120 + 250 * t, 25 + 90 * t, 5];
    if (t < 1.1) {
      const k = (t - 0.5) / 0.6;
      return [245 + 10 * k, 70 + 120 * k, 10 + 70 * k];
    }
    const k = clamp((t - 1.1) / 1.1, 0, 1);
    return [255, 190 + 60 * k, 80 + 170 * k];
  };
  for (let py = 0; py < N; py++)
    for (let px = 0; px < N; px++) {
      const X0 = (px - cx) / rs,
        Y0 = (py - cx) / rs,
        X = X0 * ct + Y0 * st,
        Y = -X0 * st + Y0 * ct,
        rho = Math.hypot(X, Y);
      // primary image of the disk (thin and nearly edge on)
      const yd = Y / inc,
        rd = Math.hypot(X, yd),
        dop = 1 - (0.6 * X) / Math.max(rd, 0.001);
      const prim = emis(rd, X / Math.max(rd, 1e-3), yd / Math.max(rd, 1e-3)) * dop * 1.4;
      // lensed far side: a thick arch over the shadow and a thin band under it
      let lens = 0;
      if (rho > 1.0 && rho < 3.2) {
        if (Y < 0) lens = emis(rho * 1.75, X / rho, -1) * (0.55 + 0.45 * (-Y / rho)) * (1 - (0.5 * X) / rho) * 1.15;
        else lens = emis(rho * 2.6, X / rho, 1) * 0.55 * sstep(1.7, 1.05, rho) * (1 - (0.5 * X) / rho);
      }
      const ring =
        rho > 0.98 ? Math.exp(-(((rho - 1.03) / 0.03) ** 2)) * 1.6 + Math.exp(-(((rho - 1.12) / 0.09) ** 2)) * 0.25 : 0;
      const halo = rho > 1 ? 0.18 * Math.exp(-(rho - 1) / 1.3) : 0;
      let back = rho < 1 ? 0 : lens + ring + (Y < 0 ? prim : 0) + halo;
      const front = Y >= 0 ? prim : 0;
      const fade = sstep(edge * 0.98, edge * 0.7, Math.hypot(X0, Y0));
      const I = (back + front) * fade;
      const i = (py * N + px) * 4;
      if (rho < 1 && front < 0.02) {
        d[i] = d[i + 1] = d[i + 2] = 0;
        d[i + 3] = 255;
        continue;
      }
      const [r, g2, b] = temp(I);
      const a = rho < 1 ? 1 : clamp(I * 1.25, 0, 1);
      const shade = rho < 1 ? clamp(front * 1.6, 0, 1) : 1;
      d[i] = r * shade;
      d[i + 1] = g2 * shade;
      d[i + 2] = b * shade;
      d[i + 3] = a * 255;
    }
  x.putImageData(img, 0, 0);
  return (BH_CACHE[v] = c);
}
function makeDeco(kind, hue) {
  const c = mk(256, 256),
    x = c.getContext('2d'),
    m = 128;
  const rg = (r0, r1, stops) => {
    const gr = x.createRadialGradient(m, m, r0, m, m, r1);
    stops.forEach(([o, col]) => gr.addColorStop(o, col));
    return gr;
  };
  if (kind === 'blackhole') return blackHoleSprite(hue % 2);
  if (kind === 'nebula') return nebulaSprite(hue % 4);
  if (kind === 'supernova') {
    x.fillStyle = rg(0, 128, [
      [0, 'rgba(255,255,255,1)'],
      [0.12, `hsla(${hue},100%,85%,.9)`],
      [0.45, `hsla(${hue + 40},90%,60%,.25)`],
      [1, 'rgba(0,0,0,0)'],
    ]);
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = `hsla(${hue + 160},90%,70%,.55)`;
    x.lineWidth = 6;
    x.beginPath();
    x.arc(m, m, 88, 0, TAU);
    x.stroke();
    x.strokeStyle = `hsla(${hue},90%,75%,.3)`;
    x.lineWidth = 14;
    x.beginPath();
    x.arc(m, m, 100, 0, TAU);
    x.stroke();
    x.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 4; i++) {
      x.save();
      x.translate(m, m);
      x.rotate((i * PI) / 4);
      x.beginPath();
      x.moveTo(-120, 0);
      x.lineTo(0, -3);
      x.lineTo(120, 0);
      x.lineTo(0, 3);
      x.fill();
      x.restore();
    }
  }
  return c;
}
function drawDeco(d) {
  const sx = W / 2 + (d.x - cam.x * d.f) * BASE,
    sy = H / 2 + (d.y - cam.y * d.f) * BASE,
    r = d.r * BASE * 2 * (d.kind === 'nebula' ? 2.4 : d.kind === 'blackhole' ? 2.1 * Math.max(1, 40 / d.r) : 1);
  if (sx < -r * 2 || sx > W + r * 2 || sy < -r * 2 || sy > H + r * 2) return;
  const t = G.t + d.ph;
  if (d.kind === 'pulsar') {
    g.globalCompositeOperation = 'lighter';
    g.save();
    g.translate(sx, sy);
    g.rotate(t * 2.2);
    const L2 = r * 2.4,
      gr = g.createLinearGradient(0, 0, L2, 0);
    gr.addColorStop(0, 'rgba(170,230,255,.75)');
    gr.addColorStop(1, 'rgba(170,230,255,0)');
    g.fillStyle = gr;
    for (const s2 of [1, -1]) {
      g.save();
      g.scale(s2, 1);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(L2, -r * 0.18);
      g.lineTo(L2, r * 0.18);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.restore();
    g.globalAlpha = 0.7 + 0.3 * Math.sin(t * 13);
    dg(glow([150, 220, 255]), sx, sy, r * 0.55);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    return;
  }
  const pulse = d.kind === 'supernova' ? 1 + 0.06 * Math.sin(t * 2) : 1;
  g.globalAlpha = d.kind === 'nebula' ? 0.9 : d.kind === 'blackhole' ? 1 : 0.8;
  if (d.kind === 'supernova') g.globalCompositeOperation = 'lighter';
  g.drawImage(d.spr, sx - r * pulse, sy - r * pulse, r * 2 * pulse, r * 2 * pulse);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

// ---------- state ----------
const G = {
  state: 'menu',
  paused: false,
  level: 1,
  score: 0,
  score0: 0,
  continues: 3,
  bombs: 3,
  bombs0: 3,
  freedTotal: 0,
  freed0: 0,
  t: 0,
  phase: 'fight',
  phaseT: 0,
  si: 0,
  kills: 0,
  levelT: 0,
  banner: null,
};
const best = store.loadBest();
const P = {
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  a: 0,
  aimA: 0,
  th: 0,
  r: 14,
  shield: maxShield(1),
  maxShield: maxShield(1),
  inv: 0,
  fireT: 0,
  dead: false,
  respawnT: 0,
  gun: 0,
  regenT: 0,
};
let stations = [],
  exitGate = null,
  FAR = [],
  DECO = [],
  enemies = [],
  eb = [],
  pb = [],
  parts = [],
  pickups = [];
const cam = { x: 0, y: 0, z: 1 };
let shake = 0,
  tr = null;

function buildLevel(L) {
  const rr = mulberry(L * 977 + 13);
  const nb = baubleCount(L);
  stations = [];
  let x = 0,
    y = 0;
  for (let i = 0; i < nb; i++) {
    const st = makeStation(x, y, i, L, rr);
    stations.push(st);
    x += Math.max(2400, st.arena + 1500) + rr() * 500;
    y += (rr() - 0.5) * 1100;
  }
  exitGate = { x, y, r: 70, a: 0 };
  // background layers, each spread over the stretch of sky it will scroll through (parallax factor f)
  const layer = (f, gap, make) => {
    const span = x * f + 2600,
      n = Math.round(span / gap),
      out = [];
    for (let i = 0; i < n; i++) {
      const o = make(i);
      o.f = f;
      const k = (i + rr()) / n;
      o.x = -1300 + k * span;
      o.y = (rr() - 0.5) * 1400 + k * y * f;
      out.push(o);
    }
    return out;
  };
  FAR = layer(0.42, 210, () => ({ r: 14 + rr() * 50, spr: makeFarPlanet((rr() * 360) | 0, rr() < 0.4) }));
  const kinds = ['blackhole', 'supernova', 'pulsar', 'nebula'];
  DECO = layer(0.2, 180, (i) => {
    const kind = kinds[(i + L) % 4];
    return {
      kind,
      r: 18 + rr() * 46,
      ph: rr() * TAU,
      spr: kind === 'pulsar' ? null : makeDeco(kind, (rr() * 360) | 0),
    };
  });
}
function makeStation(x, y, i, L, rr) {
  // baubles get more varied in size, and generators more uneven in distance and angle, as levels go up
  const ballR = baubleRadius(L, rr()),
    fieldR = fieldRadius(ballR);
  const ng = generatorCount(L, i),
    hp = generatorHp(L),
    { distVar, angVar } = generatorSpread(L);
  const gens = [],
    off = rr() * TAU,
    dir = rr() < 0.5 ? 1 : -1;
  for (let k = 0; k < ng; k++)
    gens.push({
      want: off + (k / ng) * TAU + ((rr() - 0.5) * angVar * (TAU / ng)) / 1.6,
      ang0: 0,
      ang: 0,
      frac: rr() * distVar,
      orbitR: 0,
      x: 0,
      y: 0,
      hp,
      max: hp,
      hitT: 0,
      bubT: 0,
      ft: 2 + rr() * 3,
      spin: rr() * TAU,
      dir,
      wards: [],
    });
  // from the second tree row up, some generators hide behind a bubble powered by three small shield generators
  const guarded = gens
    .map((gn) => [rr(), gn])
    .sort((a, b) => a[0] - b[0])
    .slice(0, guardedCount(L, i))
    .map((q) => q[1]);
  const wards = [],
    whp = wardHp(L),
    tri = tridentFor(L, i);
  for (const gn of guarded) {
    gn.rot = rr() * TAU;
    gn.pattern = wardPattern(WARDS_PER_GENERATOR, rr);
    for (let k = 0; k < WARDS_PER_GENERATOR; k++) {
      const w = {
        host: gn,
        ang0: 0,
        ang: 0,
        orbitR: 0,
        x: 0,
        y: 0,
        hp: whp,
        max: whp,
        hitT: 0,
        spin: rr() * TAU,
        c: tri,
      };
      gn.wards.push(w);
      wards.push(w);
    }
  }
  const look = baubleLook(L, i),
    hue = look.hue,
    crys = crystalFor(L, i);
  for (const gn of gens) gn.c = crys;
  return fitStation({
    seed: (rr() * 2 ** 31) | 0,
    rot: 0,
    wards,
    distVar,
    crys,
    x,
    y,
    ballR,
    fieldR,
    arena: 0,
    gens,
    total: ng,
    freed: false,
    freeT: 0,
    fieldHit: 0,
    hue,
    sprite: makeBall(hue, look.pat),
    spawnT: 2.5,
    // 10 s (level 1) to 5 s (level 30) per generator, main and shield generators alike; when it runs out, enemies come twice as often here
    clock: baubleCountdown(L, i),
    clock0: baubleCountdown(L, i),
    timeUp: false,
    bob: rr() * TAU,
  });
}
// fit the flight area to the screen at the fixed zoom: the rocket may only go as far as keeps a slice of the bauble
// in view, so generators are placed within the reach of the tightest direction (they orbit), and the arena is the widest reach
function fitStation(s) {
  s.arena = 4000;
  let lo = 1e9,
    hi = 0;
  if (W > 0)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU,
        r = maxReach(s, Math.cos(a), Math.sin(a));
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
  else {
    lo = 520;
    hi = 900;
  }
  // generators (and their shield generators) stay reachable and on screen with the rocket next to them, never touch
  // each other or the field, and leave room to fly between them; see src/game/layout.js
  const lay = layoutGenerators({
    fieldR: s.fieldR,
    reach: lo,
    spread: s.distVar,
    seed: s.seed,
    gens: s.gens.map((gn) => ({ ang: gn.want, frac: gn.frac, rot: gn.rot, wards: gn.pattern || [] })),
  });
  s.layout = { ok: lay.ok, outer: lay.outer, reach: lo };
  s.gens.forEach((gn, i) => {
    const q = lay.gens[i];
    gn.ang0 = q.ang;
    gn.orbitR = q.orbitR;
    gn.wards.forEach((w, k) => {
      w.ang0 = q.wards[k].ang;
      w.orbitR = q.wards[k].orbitR;
    });
  });
  placeGens(s);
  const far = Math.max(...s.gens.map((q) => q.orbitR), ...s.wards.map((q) => q.orbitR));
  s.arena = Math.max(hi, s.fieldR + 300, far + 120);
  return s;
}
// generators and shield generators turn around their bauble together, like one wheel
function placeGens(s) {
  for (const q of s.gens.concat(s.wards)) {
    q.ang = q.ang0 + s.rot;
    q.x = s.x + Math.cos(q.ang) * q.orbitR;
    q.y = s.y + Math.sin(q.ang) * q.orbitR;
  }
}
/** A generator is protected while any of its shield generators stands. */
const guardedGen = (gn) => gn.wards.some((w) => w.hp > 0);
/** Collision and cover radius of a standing generator. */
const genR = (gn) => (guardedGen(gn) ? BUBBLE_R : GEN_R);
const liveWards = (s) => s.wards.filter((w) => w.hp > 0 && w.host.hp > 0);
const ST = () => stations[G.si];

function startLevel(L, shield = maxShield(L)) {
  P.maxShield = maxShield(L); // the caps follow the tree section (shield 3, 4 or 6; novas 1, 2 or 3)
  G.shield0 = shield = clamp(shield | 0, 1, P.maxShield);
  G.bombs = Math.min(G.bombs, maxNovas(L));
  G.bombs0 = G.bombs;
  G.freed0 = G.freedTotal;
  nova = null;
  saveRun({ level: L, continues: G.continues, score: G.score, shield, bombs: G.bombs, freed: G.freedTotal });
  G.level = L;
  G.si = 0;
  G.phase = 'fight';
  G.phaseT = 0;
  G.kills = 0;
  G.levelT = 0;
  G.score0 = G.score;
  setSky(L);
  buildLevel(L);
  enemies = [];
  eb = [];
  pb = [];
  parts = [];
  pickups = [];
  const s = ST();
  Object.assign(P, {
    x: s.x - s.fieldR - 260,
    y: s.y + 40,
    vx: 0,
    vy: 0,
    a: 0,
    aimA: 0,
    th: 0,
    shield,
    inv: 2,
    dead: false,
    fireT: 0,
    weapon: null,
    laserOn: false,
  });
  cam.x = P.x * 0.5 + s.x * 0.5;
  cam.y = s.y;
  cam.z = 1;
  tr = null;
  setBanner(
    `Level ${L}`,
    stations.length > 1
      ? `Free ${stations.length} baubles: destroy the force field generators`
      : 'Destroy the force field generators',
  );
  G.state = 'play';
  G.paused = false;
  showOv(null);
  document.body.classList.add('playing');
  $('hud').classList.add('on');
}
function setBanner(title, sub, life = 3) {
  G.banner = { title, sub, t: 0, life };
}

// ---------- input ----------
const JR = 64;
const input = {
  mode: 'mouse',
  mx: null,
  my: null,
  mouseDown: false,
  keys: {},
  fireKey: false,
  joy: { id: null, bx: 0, by: 0, x: 0, y: 0 },
  aim: { id: null, bx: 0, by: 0, x: 0, y: 0 },
};
function setMode(m) {
  if (input.mode === m) return;
  input.mode = m;
  document.body.classList.toggle('mouse', m === 'mouse');
}
cv.addEventListener(
  'pointerdown',
  (e) => {
    e.preventDefault();
    if (e.pointerType === 'mouse') {
      setMode('mouse');
      input.mx = e.clientX;
      input.my = e.clientY;
      if (e.button === 0) input.mouseDown = true;
      return;
    }
    setMode('touch');
    try {
      cv.setPointerCapture(e.pointerId);
    } catch (er) {}
    const nb = novaBtn();
    if (G.state === 'play' && hyp(e.clientX - nb.x, e.clientY - nb.y) < nb.r + 12) {
      fireNova();
      return;
    }
    if (e.clientX < W * 0.5) {
      if (input.joy.id === null) {
        const j = input.joy;
        j.id = e.pointerId;
        j.bx = clamp(e.clientX, JR + 14, W * 0.5 - JR);
        j.by = clamp(e.clientY, JR + 70, H - JR - 14);
        j.x = e.clientX;
        j.y = e.clientY;
      }
    } else if (input.aim.id === null) {
      const j = input.aim;
      j.id = e.pointerId;
      j.bx = clamp(e.clientX, W * 0.5 + JR, W - JR - 14);
      j.by = clamp(e.clientY, JR + 70, H - JR - 14);
      j.x = e.clientX;
      j.y = e.clientY;
    }
  },
  { passive: false },
);
cv.addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType === 'mouse') {
      setMode('mouse');
      input.mx = e.clientX;
      input.my = e.clientY;
      return;
    }
    if (e.pointerId === input.joy.id) {
      input.joy.x = e.clientX;
      input.joy.y = e.clientY;
    }
    if (e.pointerId === input.aim.id) {
      input.aim.x = e.clientX;
      input.aim.y = e.clientY;
    }
  },
  { passive: false },
);
// sticks remember where they were last used and rest there
function stickHome(j) {
  j.hx = j.bx;
  j.hy = j.by;
  store.saveSticks([input.joy.hx, input.joy.hy], [input.aim.hx, input.aim.hy]);
}
{
  const h = store.loadSticks();
  if (h) {
    [input.joy.hx, input.joy.hy] = h.joy;
    [input.aim.hx, input.aim.hy] = h.aim;
  }
}
function restPos(j, gx, gy, left) {
  if (j.hx == null || j.hy == null) return [gx, gy];
  return [
    left ? clamp(j.hx, JR + 14, W * 0.5 - JR) : clamp(j.hx, W * 0.5 + JR, W - JR - 14),
    clamp(j.hy, JR + 70, H - JR - 14),
  ];
}
const up = (e) => {
  if (e.pointerType === 'mouse') {
    if (e.button === 0 || e.type !== 'pointerup') input.mouseDown = false;
    return;
  }
  if (e.pointerId === input.joy.id) {
    input.joy.id = null;
    stickHome(input.joy);
  }
  if (e.pointerId === input.aim.id) {
    input.aim.id = null;
    stickHome(input.aim);
  }
};
cv.addEventListener('pointerup', up);
cv.addEventListener('pointercancel', up);
cv.addEventListener('lostpointercapture', up);
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) input.mouseDown = false;
});
cv.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.target === cv) e.preventDefault();
  },
  { passive: false },
);
const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
window.addEventListener('keydown', (e) => {
  const k = e.code;
  if (MOVE_KEYS.includes(k)) {
    input.keys[k] = true;
    if (G.state === 'play') e.preventDefault();
    setMode('mouse');
  }
  if (k === 'KeyJ' || (k === 'Enter' && G.state === 'play' && !G.paused)) input.fireKey = true;
  if (k === 'Space') {
    if (G.state === 'play') e.preventDefault();
    if (!e.repeat) fireNova();
  }
  if ((k === 'KeyP' || k === 'Escape') && G.state === 'play') togglePause();
  if (k === 'KeyM') toggleMute();
});
window.addEventListener('keyup', (e) => {
  const k = e.code;
  if (MOVE_KEYS.includes(k)) input.keys[k] = false;
  if (k === 'KeyJ' || k === 'Enter') input.fireKey = false;
});
window.addEventListener('blur', () => {
  input.keys = {};
  input.mouseDown = input.fireKey = false;
  input.joy.id = input.aim.id = null;
  if (G.state === 'play' && !G.paused) togglePause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && G.state === 'play' && !G.paused) togglePause();
});

// ---------- UI ----------
function showOv(id) {
  for (const o of ['menu', 'pause', 'over', 'win']) $(o).classList.toggle('on', o === id);
}
function togglePause() {
  if (G.state !== 'play') return;
  G.paused = !G.paused;
  if (G.paused) {
    $('pauseSub').textContent = `Level ${G.level} · Score ${G.score}`;
    showOv('pause');
  } else showOv(null);
  input.joy.id = input.aim.id = null;
  input.mouseDown = false;
}
function toggleMute() {
  setMuted(!isMuted());
  store.saveMuted(isMuted());
  $('muteBtn').style.opacity = isMuted() ? 0.45 : 1;
}
setMuted(store.loadMuted());
watchAudioLifecycle();
$('muteBtn').style.opacity = isMuted() ? 0.45 : 1;
function toMenu() {
  G.state = 'menu';
  G.paused = false;
  document.body.classList.remove('playing');
  $('hud').classList.remove('on');
  refreshMenu();
  showOv('menu');
}
function refreshMenu() {
  const r = loadRun(),
    cp = loadCheckpoint();
  $('playBtn').textContent = !r
    ? 'Play level 1'
    : r.pending
      ? `Continue level ${r.level} (${r.continues} left)`
      : `Resume level ${r.level}`;
  // with no run in progress and a checkpoint unlocked, the main button starts from the checkpoint
  if (!r && cp > 1) $('playBtn').textContent = `New game from level ${cp} (checkpoint)`;
  $('cpBtn').textContent = `New game from level ${cp} (checkpoint)`;
  $('cpBtn').style.display = r && cp > 1 ? '' : 'none';
  $('lvl1Btn').textContent = 'New game from level 1';
  $('lvl1Btn').style.display = r || cp > 1 ? '' : 'none';
  $('bestTxt').textContent = best.score > 0 ? `Best score ${best.score}` : '';
}
const go = () => {
  const r = loadRun();
  if (!r) {
    newGame(loadCheckpoint());
    return;
  }
  initAudio();
  G.level = r.level;
  G.continues = r.continues | 0;
  G.score = r.score | 0;
  G.score0 = G.score;
  P.shield = r.shield;
  G.bombs = G.bombs0 = r.bombs ?? STARTING_NOVAS;
  G.freedTotal = G.freed0 = r.freed ?? r.level - 1;
  if (r.pending) useContinue();
  else startLevel(r.level, r.shield);
};
$('playBtn').onclick = go;
$('lvl1Btn').onclick = () => newGame(1);
$('cpBtn').onclick = () => newGame(loadCheckpoint());
$('restartCpBtn').onclick = () => newGame(loadCheckpoint());
$('resumeBtn').onclick = () => togglePause();
$('restartBtn').onclick = () => {
  G.score = G.score0;
  G.bombs = G.bombs0;
  G.freedTotal = G.freed0;
  startLevel(G.level, G.shield0);
};
$('menuBtn').onclick = toMenu;
$('overMenuBtn').onclick = toMenu;
$('contBtn').onclick = useContinue;
$('restart1Btn').onclick = () => newGame(1);
$('nextBtn').onclick = () => {
  initAudio();
  startLevel(G.level + 1, P.shield);
}; // shield carries over
$('replayBtn').onclick = () => {
  if (G.level >= TREE_SLOTS) {
    newGame(1);
    return;
  }
  initAudio();
  G.score = G.score0;
  G.bombs = G.bombs0;
  G.freedTotal = G.freed0;
  startLevel(G.level, G.shield0);
};
$('pauseBtn').onclick = () => togglePause();
$('muteBtn').onclick = () => {
  initAudio();
  toggleMute();
};
$('fsBtn').onclick = () => {
  const d = document,
    el = d.documentElement;
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else {
      const r = el.requestFullscreen || el.webkitRequestFullscreen;
      if (r) {
        const p = r.call(el);
        if (p && p.catch) p.catch(() => {});
      }
    }
  } catch (e) {}
};
if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen))
  $('fsBtn').style.display = 'none';
refreshMenu();

// ---------- spawning ----------
function addPart(o) {
  if (parts.length < 900) parts.push(o);
}
function sparks(x, y, n, col, sp = 260, size = 10, life = 0.6) {
  const spr = glow(col);
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU),
      v = rand(0.2, 1) * sp;
    addPart({
      k: 0,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: rand(0.5, 1) * life,
      max: life,
      s: rand(0.5, 1.2) * size,
      spr,
    });
  }
}
function confetti(x, y, n, sp = 300) {
  const cols = ['#ff3b5c', '#ffcf4a', '#5ce1ff', '#7dff9e', '#c18cff', '#ffffff'];
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU),
      v = rand(0.3, 1) * sp;
    addPart({
      k: 1,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: rand(0.8, 1.6),
      max: 1.6,
      s: rand(4, 8),
      rot: rand(0, TAU),
      vr: rand(-10, 10),
      c: pick(cols),
    });
  }
}
function ring(x, y, r0, r1, col, life = 0.5, lw = 6) {
  addPart({ k: 2, x, y, r0, r1, life, max: life, c: col, lw });
}
function popText(x, y, txt, col = '#ffe48a') {
  addPart({ k: 3, x, y, vx: 0, vy: -50, life: 1, max: 1, txt, c: col });
}
function explode(x, y, size, col) {
  sparks(x, y, 10 + size * 0.8, col, 120 + size * 8, 8 + size * 0.25, 0.7);
  sparks(x, y, 6, COL.white, 90 + size * 4, 6, 0.4);
  ring(x, y, size * 0.4, size * 2.6, `rgba(${col},1)`, 0.45, 5);
  shake = Math.max(shake, size * 0.25);
}

function spawnPoint(s, rad) {
  let best = null,
    bd = -1;
  for (let i = 0; i < 10; i++) {
    const a = rand(0, TAU),
      x = s.x + Math.cos(a) * rad,
      y = s.y + Math.sin(a) * rad;
    const sx = (x - cam.x) * Z + W / 2,
      sy = (y - cam.y) * Z + H / 2;
    const off = Math.max(-sx, sx - W, -sy, sy - H);
    const dp = hyp(x - P.x, y - P.y);
    if (off > 40 && dp > 380) return { x, y };
    if (dp > bd) {
      bd = dp;
      best = { x, y };
    }
  }
  return best;
}
// a spot in the player's view, near the edge of the screen and as far from the rocket as it gets, clear of cover
function viewSpawnPoint(s, taken = []) {
  const inset = fringeInset(W, H),
    obs = obstacles(),
    t0 = Math.random(),
    N = 48;
  const cands = [];
  for (let i = 0; i < N; i++) {
    const q = fringePoint(t0 + i / N, W, H, inset),
      x = cam.x + (q.x - W / 2) / Z,
      y = cam.y + (q.y - H / 2) / Z;
    if (obs.some((o) => hyp(x - o[0], y - o[1]) < o[2] + 40)) continue;
    if (hyp(x - s.x, y - s.y) > s.arena - 30) continue;
    // enemies arriving together keep apart
    if (taken.some((t) => hyp(x - t.x, y - t.y) < 220)) continue;
    cands.push({ x, y, d: hyp(x - P.x, y - P.y) });
  }
  if (!cands.length) return spawnPoint(s, s.arena + 60);
  const far = Math.max(...cands.map((c) => c.d)),
    p = pick(cands.filter((c) => c.d >= far * SPAWN_FAR_SHARE));
  lastViewSpawn = { sx: (p.x - cam.x) * Z + W / 2, sy: (p.y - cam.y) * Z + H / 2, W, H, inset, d: p.d * Z };
  return p;
}
let lastViewSpawn = null;
function spawnEnemy(type, s, at) {
  const p = at || spawnPoint(s, s.arena + 60);
  const L = G.level,
    e = {
      type,
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      a: 0,
      face: Math.atan2(s.y - p.y, s.x - p.x),
      th: 0,
      hit: 0,
      t: rand(0, 10),
      st: 0,
      mode: 'seek',
    };
  if (type === 'drone')
    Object.assign(e, {
      r: 17,
      hp: droneHp(L),
      spd: 130,
      acc: droneAccel(L),
      turn: 5,
      pref: rand(220, 330),
      orb: pick([-1, 1]),
      ft: rand(1.5, 2.6),
      score: 100,
    });
  if (type === 'dart')
    Object.assign(e, { r: 15, hp: dartHp(L), spd: enemyMax(), acc: dartAccel(L), turn: 6, ft: 0, score: 150 });
  if (type === 'bomber')
    Object.assign(e, {
      r: 27,
      hp: bomberHp(L),
      spd: 80,
      acc: 140,
      turn: 2,
      pref: rand(360, 430),
      ft: BOMBER_FIRST_SHOT,
      score: 400,
      orb: pick([-1, 1]),
    });
  enemies.push(e);
  sparks(e.x, e.y, 10, COL.violet, 140, 9, 0.5);
  ring(e.x, e.y, e.r * 3, e.r * 0.8, `rgba(${COL.violet},1)`, 0.4, 4);
}

// ---------- update ----------
// what regular shots may be pulled toward: enemies, and in a fight the shield generators and unprotected generators
function aimTargets() {
  const t = [];
  for (const e of enemies) if (e.hp > 0 && e.dieT === undefined) t.push(e);
  const s = ST();
  if (s && G.phase === 'fight') {
    for (const gn of s.gens) if (gn.hp > 0 && !guardedGen(gn)) t.push({ x: gn.x, y: gn.y, r: GEN_R });
    for (const w of liveWards(s)) t.push({ x: w.x, y: w.y, r: WARD_R });
  }
  return t;
}
function shootPlayer(off = 0, o = {}) {
  const ca0 = Math.cos(P.aimA),
    sa0 = Math.sin(P.aimA);
  if (!off) P.gun = -P.gun || 1;
  const ox = P.x + ca0 * 22 - sa0 * 5 * P.gun,
    oy = P.y + sa0 * 22 + ca0 * 5 * P.gun;
  const life = o.life || 0.85;
  let a = P.aimA + off;
  const v = (o.speed || 980) + Math.max(0, P.vx * Math.cos(a) + P.vy * Math.sin(a));
  // regular shots get a slight aim assist toward the target nearest their line
  if (!o.kind) a = assistedAim(ox, oy, a, v, v * life, aimTargets());
  const ca = Math.cos(a),
    sa = Math.sin(a);
  pb.push({
    x: ox,
    y: oy,
    vx: ca * v,
    vy: sa * v,
    life,
    dmg: o.dmg || 1,
    kind: o.kind || 'shot',
    tgt: null,
    rt: 0,
  });
  if (o.kind === 'homing') SFX.missile();
  else SFX.shoot();
}
// ---------- weapon power-ups: laser, homing missiles, spread shot (a hit costs the power-up instead of a shield point) ----------
const WEAPONS = {
  laser: { name: 'Laser', col: [120, 235, 255], css: '#8eecff' },
  homing: { name: 'Homing missiles', col: [255, 150, 60], css: '#ffad66' },
  spread: { name: 'Spread shot', col: [150, 255, 110], css: '#a6ff80' },
};
function spawnPowerup(s) {
  const kinds = Object.keys(WEAPONS).filter((k) => k !== P.weapon),
    w = pick(kinds);
  let best = null;
  for (let i = 0; i < 30 && !best; i++) {
    const a = rand(0, TAU),
      ux = Math.cos(a),
      uy = Math.sin(a),
      far = Math.min(s.arena, maxReach(s, ux, uy)) - 70,
      near = s.fieldR + 90;
    if (far <= near) continue;
    const d = rand(near, far),
      x = s.x + ux * d,
      y = s.y + uy * d;
    if (s.gens.some((gn) => gn.hp > 0 && hyp(gn.x - x, gn.y - y) < genR(gn) + 58)) continue;
    if (liveWards(s).some((w) => hyp(w.x - x, w.y - y) < WARD_R + 58)) continue;
    best = { x, y };
  }
  if (!best) best = { x: s.x - s.fieldR - 120, y: s.y };
  pickups.push({ k: 'weapon', w, x: best.x, y: best.y, vx: 0, vy: 0, life: 1e9, t: 0 });
  sparks(best.x, best.y, 16, WEAPONS[w].col, 160, 10, 0.5);
  popText(best.x, best.y - 40, WEAPONS[w].name, WEAPONS[w].css);
}
function takeWeapon(w) {
  P.weapon = w;
  SFX.gift();
  popText(P.x, P.y - 40, WEAPONS[w].name + '!', WEAPONS[w].css);
  ring(P.x, P.y, 20, 90, `rgba(${WEAPONS[w].col},1)`, 0.5, 5);
}
function loseWeapon() {
  if (!P.weapon) return;
  popText(P.x, P.y - 48, WEAPONS[P.weapon].name + ' lost', '#ff8a9c');
  P.weapon = null;
  P.laserOn = false;
}
// distance along a ray to a circle, or Infinity
const LASER_LEN = 950,
  LASER_DPS = 16;
// the laser is one continuous scorching beam: it burns the first thing in its path for as long as it is held on it
function laserTick(dt) {
  const s = ST(),
    dx = Math.cos(P.aimA),
    dy = Math.sin(P.aimA),
    ox = P.x + dx * 20,
    oy = P.y + dy * 20;
  let t = LASER_LEN,
    hit = null;
  if (s && G.phase !== 'transit') {
    const tf = rayCircle(ox, oy, dx, dy, s.x, s.y, s.freed ? s.ballR : s.fieldR);
    if (tf < t) {
      t = tf;
      hit = { k: 'field' };
    }
    if (G.phase === 'fight') {
      for (const gn of s.gens)
        if (gn.hp > 0) {
          const tg = rayCircle(ox, oy, dx, dy, gn.x, gn.y, genR(gn));
          if (tg < t) {
            t = tg;
            hit = { k: guardedGen(gn) ? 'bubble' : 'gen', o: gn };
          }
        }
      for (const w of liveWards(s)) {
        const tw = rayCircle(ox, oy, dx, dy, w.x, w.y, WARD_R);
        if (tw < t) {
          t = tw;
          hit = { k: 'ward', o: w };
        }
      }
    }
  }
  for (const e of enemies)
    if (e.hp > 0 && e.dieT === undefined) {
      const te = rayCircle(ox, oy, dx, dy, e.x, e.y, e.r + 4);
      if (te < t) {
        t = te;
        hit = { k: 'enemy', o: e };
      }
    }
  P.laserOn = true;
  P.lx0 = ox;
  P.ly0 = oy;
  P.lx1 = ox + dx * t;
  P.ly1 = oy + dy * t;
  P.lHit = !!hit;
  const dmg = LASER_DPS * dt;
  if (hit && hit.k === 'enemy') {
    hit.o.hp -= dmg;
    hit.o.hit = 0.05;
  }
  if (hit && (hit.k === 'gen' || hit.k === 'ward')) {
    const o = hit.o;
    o.hp -= dmg;
    o.hitT = 0.06;
    P.lScore = (P.lScore || 0) + dmg * 10;
    if (P.lScore >= 10) {
      G.score += 10;
      P.lScore -= 10;
    }
    if (o.hp <= 0) (hit.k === 'gen' ? killGen : killWard)(s, o);
  }
  if (hit && hit.k === 'bubble') hit.o.bubT = 0.15;
  if (hit && hit.k === 'field' && !s.freed) s.fieldHit = Math.max(s.fieldHit, 0.15);
  if (hit && Math.random() < dt * 40)
    sparks(
      P.lx1,
      P.ly1,
      2,
      hit.k === 'gen' || hit.k === 'bubble'
        ? hit.o.c.glow
        : hit.k === 'ward'
          ? hit.o.c.glow
          : hit.k === 'field'
            ? COL.cyan
            : WEAPONS.laser.col,
      220,
      8,
      0.25,
    );
  SFX.laser();
}
// homing missiles pick the nearest enemy ahead (or a generator when no enemies are about) and steer to it
function homeMissile(b, dt) {
  b.rt -= dt;
  if (b.rt <= 0 || !b.tgt || b.tgt.hp <= 0) {
    b.rt = 0.2;
    b.tgt = null;
    const sp = hyp(b.vx, b.vy) || 1,
      hx = b.vx / sp,
      hy = b.vy / sp;
    let bd = 1e9;
    const consider = (o) => {
      const dx = o.x - b.x,
        dy = o.y - b.y,
        d = hyp(dx, dy);
      if (d > 1000 || (dx * hx + dy * hy) / (d || 1) < -0.2) return;
      if (d < bd) {
        bd = d;
        b.tgt = o;
      }
    };
    for (const e of enemies) if (e.hp > 0 && e.dieT === undefined) consider(e);
    const s = ST();
    if (!b.tgt && s && G.phase === 'fight') {
      for (const gn of s.gens) if (gn.hp > 0 && !guardedGen(gn)) consider(gn);
      for (const w of liveWards(s)) consider(w);
    }
  }
  const sp = Math.min(900, hyp(b.vx, b.vy) + 600 * dt);
  let a = Math.atan2(b.vy, b.vx);
  if (b.tgt) {
    const want = Math.atan2(b.tgt.y - b.y, b.tgt.x - b.x);
    let da = ((((want - a + PI) % TAU) + TAU) % TAU) - PI;
    a += clamp(da, -6.5 * dt, 6.5 * dt);
  }
  b.vx = Math.cos(a) * sp;
  b.vy = Math.sin(a) * sp;
  if (Math.random() < dt * 30)
    addPart({
      k: 0,
      x: b.x,
      y: b.y,
      vx: -b.vx * 0.1,
      vy: -b.vy * 0.1,
      life: 0.3,
      max: 0.3,
      s: rand(5, 9),
      spr: glow(COL.orange),
    });
}
function enemyShot(x, y, a, sp, col, r = 7, svx = 0, svy = 0) {
  eb.push({ x, y, vx: Math.cos(a) * sp + svx, vy: Math.sin(a) * sp + svy, r, col, life: 5, spr: glow(col) });
}
// 0 on level 1, 1 from level 8: how sharp the enemies are
// fast enemies stay well below the rocket's 420: about midway between the bomber (80) and you
const enemyMax = () => dartSpeed(G.level);
// followers (drones) are the slower chasers; darts are the quick ones
const droneMax = () => droneSpeed(G.level);
const skill = () => enemySkill(G.level);
// Aim where the rocket will be: solve the intercept of a bullet (which inherits the shooter's velocity) with the rocket's drift.
function aimAt(sx, sy, svx, svy, bs, noErr) {
  const rx = P.x - sx,
    ry = P.y - sy,
    rvx = P.vx - svx,
    rvy = P.vy - svy;
  const t = interceptTime(rx, ry, rvx, rvy, bs);
  const k = skill(),
    lead = 0.5 + 0.5 * k,
    err = noErr ? 0 : (0.19 - 0.16 * k) * (Math.random() * 2 - 1);
  return Math.atan2(ry + rvy * t * lead, rx + rvx * t * lead) + err;
}
// enemies only open fire when you can see them
// the bauble (or its force field) and the generators are solid cover for everyone
function obstacles() {
  const s = ST();
  if (!s || G.phase === 'transit' || G.phase === 'exit' || G.phase === 'done') return [];
  const o = [[s.x, s.y, s.freed ? s.ballR : s.fieldR, false]];
  for (const gn of s.gens) if (gn.hp > 0) o.push([gn.x, gn.y, genR(gn), true]);
  for (const w of liveWards(s)) o.push([w.x, w.y, WARD_R, true]);
  return o;
}
const blocked = (x1, y1, x2, y2) => obstacles().some((o) => segHit(x1, y1, x2, y2, o[0], o[1], o[2] + 4));
const onScreen = (x, y, m = 30) => {
  const sx = (x - cam.x) * Z + W / 2,
    sy = (y - cam.y) * Z + H / 2;
  return sx > m && sx < W - m && sy > m && sy < H - m;
};

function hurtPlayer(n, fromX, fromY) {
  if (P.inv > 0 || P.dead || G.phase === 'done') return;
  P.shield = shieldAfterHit(P.shield, n, !!P.weapon); // a power-up takes the hit and is lost; otherwise the shield does
  P.inv = HIT_INVINCIBILITY;
  P.regenT = 0;
  shake = Math.max(shake, 10);
  loseWeapon();
  const d = hyp(P.x - fromX, P.y - fromY) || 1;
  P.x += ((P.x - fromX) / d) * 26;
  P.y += ((P.y - fromY) / d) * 26;
  sparks(P.x, P.y, 24, COL.red, 280, 12, 0.6);
  // big, unmistakable hit marker: red shockwave rings that follow the rocket, plus a red flash at the screen edges
  addPart({ k: 4, x: P.x, y: P.y, r0: 16, r1: 120, life: 0.6, max: 0.6, lw: 14 });
  addPart({ k: 4, x: P.x, y: P.y, r0: 10, r1: 75, life: 0.45, max: 0.45, lw: 8 });
  G.hurtT = 0.45;
  SFX.hurt();
  if (P.shield <= 0) killPlayer();
}
function killPlayer() {
  P.dead = true;
  P.respawnT = 2.2;
  P.shield = 0;
  explode(P.x, P.y, 40, COL.orange);
  confetti(P.x, P.y, 30, 260);
  shake = 22;
  SFX.die();
}
// a destroyed rocket is not respawned: one rocket per attempt
function respawn() {
  gameOver();
}
// one rocket per attempt; a destroyed rocket is game over, with 3 continues for the whole game
function gameOver() {
  G.state = 'over';
  document.body.classList.remove('playing');
  $('hud').classList.remove('on');
  const n = G.continues,
    cp = loadCheckpoint();
  $('restartCpBtn').style.display = cp > 1 ? '' : 'none';
  $('restartCpBtn').textContent = `Restart from level ${cp} (checkpoint)`;
  $('overStats').innerHTML =
    `<div><b>${G.level}</b>Level</div><div><b>${G.score}</b>Score</div><div><b>${n}</b>Continues left</div>`;
  if (n > 0) {
    $('overTitle').textContent = 'Rocket destroyed';
    $('overSub').textContent =
      `Continuing restarts level ${G.level} with a full shield. You have ${n} continue${n > 1 ? 's' : ''} left for this whole game.`;
    $('contBtn').style.display = '';
    $('contBtn').textContent = `Continue (${n} left)`;
    $('restart1Btn').className = 'ghost';
    $('restartCpBtn').className = 'ghost';
    saveRun({
      level: G.level,
      continues: n,
      score: G.score0,
      shield: maxShield(G.level),
      bombs: G.bombs0,
      freed: G.freed0,
      pending: true,
    });
  } else {
    $('overTitle').textContent = 'Game over';
    $('overSub').textContent =
      cp > 1
        ? `No continues left. Start a new game from your checkpoint at level ${cp}, or from level 1.`
        : 'No continues left. The baubles need you from level 1 again.';
    $('contBtn').style.display = 'none';
    $('restart1Btn').className = cp > 1 ? 'ghost' : 'alt';
    $('restartCpBtn').className = 'alt';
    saveRun(null);
  }
  saveBest();
  showOv('over');
}
function useContinue() {
  if (G.continues <= 0) {
    newGame(loadCheckpoint());
    return;
  }
  initAudio();
  G.continues--;
  G.score = G.score0;
  G.bombs = G.bombs0;
  G.freedTotal = G.freed0;
  startLevel(G.level, maxShield(G.level));
}
function newGame(from = 1) {
  initAudio();
  G.continues = STARTING_CONTINUES;
  G.score = 0;
  G.bombs = STARTING_NOVAS;
  G.freedTotal = 0;
  startLevel(clamp(from | 0, 1, TREE_SLOTS));
}
// permanent checkpoints: finishing a whole row of the Christmas tree lets every new game start at the next row's first level
function saveBest() {
  best.score = Math.max(best.score | 0, G.score);
  store.saveBest(best);
}

function updatePlayer(dt) {
  if (P.dead) {
    P.respawnT -= dt;
    if (P.respawnT <= 0) respawn();
    return;
  }
  let ta = P.a,
    th = 0;
  if (input.mode === 'touch') {
    const j = input.joy;
    if (j.id !== null) {
      const dx = j.x - j.bx,
        dy = j.y - j.by,
        d = hyp(dx, dy);
      if (d > 6) ta = Math.atan2(dy, dx);
      th = clamp((d / JR - 0.12) / 0.88, 0, 1);
    }
  } else if (input.mode === 'pad') {
    // gamepad left stick: direction and speed, like the touch stick
    if (pad.mm > 0) {
      ta = Math.atan2(pad.my, pad.mx);
      th = pad.mm;
    }
  } else {
    // keyboard: W A S D / arrows move directly in eight directions at full speed
    const K = input.keys,
      mx = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0),
      my = (K.KeyS || K.ArrowDown ? 1 : 0) - (K.KeyW || K.ArrowUp ? 1 : 0);
    if (mx || my) {
      ta = Math.atan2(my, mx);
      th = 1;
    }
  }
  const tr = 18 * dt;
  P.a += clamp(angDiff(ta, P.a), -tr, tr);
  P.th = lerp(P.th, th, 1 - Math.exp(-dt * 25));
  // no inertia: the rocket moves exactly where it points, at a speed set by the engine power
  const ca = Math.cos(P.a),
    sa = Math.sin(P.a),
    spd = 420 * P.th;
  P.vx = ca * spd;
  P.vy = sa * spd;
  P.x += P.vx * dt;
  P.y += P.vy * dt;
  if (P.th > 0.04) {
    const n = P.th * 90 * dt + Math.random();
    for (let i = 0; i < n - 1; i++) {
      const a = P.a + PI + rand(-0.25, 0.25),
        v = rand(160, 320) * (0.5 + P.th);
      addPart({
        k: 0,
        x: P.x - ca * 18,
        y: P.y - sa * 18,
        vx: P.vx * 0.4 + Math.cos(a) * v,
        vy: P.vy * 0.4 + Math.sin(a) * v,
        life: rand(0.2, 0.4),
        max: 0.4,
        s: rand(6, 11) * (0.6 + P.th * 0.6),
        spr: glow(Math.random() < 0.5 ? COL.orange : COL.gold),
      });
    }
  }
  P.fireT -= dt;
  // touch: the right stick aims independently; elsewhere shots go where the rocket faces
  if (input.mode === 'touch') {
    const k = input.aim;
    if (k.id !== null && hyp(k.x - k.bx, k.y - k.by) > 10) P.aimA = Math.atan2(k.y - k.by, k.x - k.bx);
  } else if (input.mode === 'pad') {
    if (pad.am > 0.3) P.aimA = Math.atan2(pad.ay, pad.ax); // right stick aims; it keeps the last direction when released
  } else if (input.mx !== null) {
    // mouse aims independently of movement
    const wx = (input.mx - W / 2) / Z + cam.x,
      wy = (input.my - H / 2) / Z + cam.y;
    if (hyp(wx - P.x, wy - P.y) > 4) P.aimA = Math.atan2(wy - P.y, wx - P.x);
  } else P.aimA = P.a;
  const firing =
    input.mode === 'touch' ? input.aim.id !== null : input.mode === 'pad' ? pad.fire : input.mouseDown || input.fireKey;
  P.laserOn = false;
  if (P.weapon === 'laser') {
    if (firing) laserTick(dt);
  } else if (firing && P.fireT <= 0) {
    if (P.weapon === 'spread') {
      P.fireT = 0.14;
      for (const o of [-0.3, -0.15, 0, 0.15, 0.3]) shootPlayer(o, { kind: 'spread', dmg: 0.4, life: 0.6 });
    } else if (P.weapon === 'homing') {
      P.fireT = 0.26;
      shootPlayer(0, { kind: 'homing', dmg: 3, life: 2.4, speed: 640 });
    } else {
      P.fireT = 0.105;
      shootPlayer();
    }
  }
  P.inv -= dt;
}

function collidePlayer(dt) {
  if (P.dead) return;
  const s = ST();
  if (s && (G.phase === 'fight' || G.phase === 'freeing' || G.phase === 'done')) {
    // field or ball
    const rr = (s.freed ? s.ballR : s.fieldR) + P.r;
    let dx = P.x - s.x,
      dy = P.y - s.y,
      d = hyp(dx, dy) || 1;
    if (d < rr) {
      const nx = dx / d,
        ny = dy / d;
      P.x = s.x + nx * rr;
      P.y = s.y + ny * rr;
      const vn = P.vx * nx + P.vy * ny;
      if (vn < 0) {
        P.vx -= 1.7 * vn * nx;
        P.vy -= 1.7 * vn * ny;
      }
      if (!s.freed) {
        s.fieldHit = 0.4;
        if (Math.abs(vn) > 60) {
          SFX.field();
          sparks(P.x - nx * P.r, P.y - ny * P.r, 8, COL.cyan, 160, 9, 0.4);
        }
      }
    }
    // arena
    const A = Math.min(s.arena, maxReach(s, dx / (d || 1), dy / (d || 1)));
    if (d > A) {
      P.x = s.x + (dx / d) * A;
      P.y = s.y + (dy / d) * A;
    }
    const bodies = s.gens
      .filter((gn) => gn.hp > 0)
      .map((gn) => [gn, genR(gn) - 2])
      .concat(liveWards(s).map((w) => [w, WARD_R]));
    for (const [gn, br] of bodies) {
      dx = P.x - gn.x;
      dy = P.y - gn.y;
      d = hyp(dx, dy) || 1;
      if (d < br + P.r) {
        const nx = dx / d,
          ny = dy / d;
        P.x = gn.x + nx * (br + P.r);
        P.y = gn.y + ny * (br + P.r);
        const vn = P.vx * nx + P.vy * ny;
        if (vn < 0) {
          P.vx -= 1.6 * vn * nx;
          P.vy -= 1.6 * vn * ny;
        }
      }
    }
  }
}

function updateStation(s, dt) {
  s.fieldHit = Math.max(0, s.fieldHit - dt);
  s.bob += dt;
  s.rot += dt * 0.07 * (s.gens[0]?.dir || 1);
  for (const gn of s.gens) {
    gn.spin += dt * 1.6;
    gn.hitT = Math.max(0, gn.hitT - dt);
    gn.bubT = Math.max(0, gn.bubT - dt);
    // generators only power the field; they never shoot
  }
  for (const w of s.wards) {
    w.spin += dt * 2.2;
    w.hitT = Math.max(0, w.hitT - dt);
  }
  placeGens(s);
  if (G.phase !== 'fight' || P.dead || s !== ST()) return;
  // one weapon power-up per bauble, appearing at a random moment and a random reachable spot
  if (!s.puDone) {
    if (s.puT === undefined) s.puT = rand(5, 16);
    s.puT -= dt;
    if (s.puT <= 0) {
      s.puDone = true;
      spawnPowerup(s);
    }
  }
  // the bauble's countdown: once it runs out, its base spawn interval halves until the bauble is freed (the menu
  // shows level 1 behind it, where nothing counts down)
  const playing = G.state === 'play';
  if (playing && !s.timeUp) {
    const before = Math.ceil(s.clock);
    s.clock = Math.max(0, s.clock - dt);
    if (s.clock <= 0) {
      s.timeUp = true;
      s.bomberDue = true;
      setBanner("Time's up!", 'Enemies now come twice as fast', 2.4);
      SFX.timeUp();
    } else if (s.clock <= 10 && Math.ceil(s.clock) < before) SFX.tick();
  }
  // ...and one bomber warps in at the fringe of the view right away, whatever else is around (the cap and the
  // one-bomber limit do not hold it back). A star nova in progress would wipe it, so it comes as soon as that ends
  if (playing && s.bomberDue && !nova) {
    s.bomberDue = false;
    spawnEnemy(
      'bomber',
      s,
      viewSpawnPoint(
        s,
        enemies.filter((e) => e.hp > 0),
      ),
    );
  }
  const done = s.total - s.gens.filter((q) => q.hp > 0).length;
  // one spawn clock. Enemies arrive one at a time, and the wait for the next grows with the enemies alive now
  // (1x with none, 1.5x with one, 2x with two...); while the rocket carries homing missiles the clock runs two
  // intervals from the moment the cap is not full and then tops up at once
  if (s.gapRoll === undefined) s.gapRoll = rand(0.8, 1.2);
  const interval = spawnInterval(G.level) * s.gapRoll,
    base = baubleSpawnInterval(G.level, s.timeUp) * s.gapRoll,
    topUp = P.weapon === 'homing',
    cap = enemyCap(G.level);
  // an enemy that stays out of view for a whole interval (OUT_OF_VIEW_GAPS, never halved by the countdown) leaves
  // quietly and counts as missing
  for (const e of enemies) {
    if (e.hp <= 0 || e.dieT !== undefined) continue;
    if (onScreen(e.x, e.y, -e.r)) e.offT = 0;
    else if ((e.offT = (e.offT || 0) + dt) >= interval * OUT_OF_VIEW_GAPS) {
      e.hp = 0;
      e.gone = true;
    }
  }
  const live = enemies.filter((e) => e.hp > 0),
    gap = base * spawnIntervalMult(P.weapon, live.length);
  // picking up or losing a weapon, an enemy arriving or leaving, or the countdown running out, mid-wait keeps the
  // time already waited
  if (s.spawnGap !== undefined && s.spawnGap !== gap) s.spawnT = Math.max(0, s.spawnT + gap - s.spawnGap);
  s.spawnGap = gap;
  // while the cap is full the clock waits, so the next arrival comes a full gap after the cap stops being full
  if (live.length >= cap) {
    s.spawnT = gap;
    return;
  }
  s.spawnT -= dt;
  if (s.spawnT <= 0 && !nova) {
    let bombers = live.filter((e) => e.type === 'bomber').length,
      drones = live.filter((e) => e.type === 'drone').length;
    const placed = [];
    for (let n = live.length; n < (topUp ? cap : live.length + 1); n++) {
      const type = pick(spawnableEnemies(G.level, done, bombers, drones));
      if (type === 'bomber') bombers++;
      if (type === 'drone') drones++;
      const at = viewSpawnPoint(s, placed);
      placed.push(at);
      spawnEnemy(type, s, at);
    }
    // the next wait counts the enemies alive now
    s.gapRoll = rand(0.8, 1.2);
    s.spawnT = s.spawnGap =
      baubleSpawnInterval(G.level, s.timeUp) * s.gapRoll * spawnIntervalMult(P.weapon, live.length + placed.length);
  }
}

function updateEnemies(dt) {
  const s = ST(),
    L = G.level,
    rateMul = enemyFireRate(L);
  for (const e of enemies) {
    e.t += dt;
    e.hit = Math.max(0, e.hit - dt);
    if (e.dieT !== undefined) {
      e.dieT -= dt;
      if (e.dieT <= 0) {
        e.hp = 0;
        e.silent = true;
      }
      continue;
    }
    const tx = P.dead ? (s ? s.x : cam.x) : P.x,
      ty = P.dead ? (s ? s.y : cam.y) : P.y;
    let dx = tx - e.x,
      dy = ty - e.y,
      d = hyp(dx, dy) || 1;
    const nx = dx / d,
      ny = dy / d;
    let wx = 0,
      wy = 0,
      faceTo = null,
      burn = 0,
      coast = false;
    if (e.type === 'drone' || e.type === 'bomber') {
      // take up a firing position: at preferred range from where the rocket is heading, circling to flank it
      const look = 0.4 + 0.5 * skill(),
        px = tx + (P.dead ? 0 : P.vx * look),
        py = ty + (P.dead ? 0 : P.vy * look);
      let ox = e.x - px,
        oy = e.y - py;
      const od = hyp(ox, oy) || 1;
      ox /= od;
      oy /= od;
      // no clear line of fire? swing wider around the cover, and try the other way if that takes too long
      const los = !P.dead && !blocked(e.x, e.y, P.x, P.y);
      if (!los) {
        e.blockT = (e.blockT || 0) + dt;
        if (e.blockT > 2.5) {
          e.orb = -e.orb;
          e.blockT = 0;
        }
      } else e.blockT = 0;
      const rot = e.orb * (los ? 0.45 : 1.1),
        cr = Math.cos(rot),
        sr = Math.sin(rot);
      const qx = px + (ox * cr - oy * sr) * e.pref,
        qy = py + (ox * sr + oy * cr) * e.pref;
      let vx = (qx - e.x) * 1.4,
        vy = (qy - e.y) * 1.4;
      const vm = hyp(vx, vy);
      if (vm > e.spd) {
        vx *= e.spd / vm;
        vy *= e.spd / vm;
      }
      const match = P.dead ? 0 : 0.35 + 0.4 * skill();
      wx = vx + P.vx * match;
      wy = vy + P.vy * match;
      if (los && Math.random() < dt * 0.12) e.orb = -e.orb;
      e.a = Math.atan2(ny, nx);
      e.ft -= dt;
      // a bomber counts as in view as soon as its centre is (it arrives at the fringe of the view, 30 px in at least)
      const bomber = e.type === 'bomber';
      if (los && inFireRange(e.type, d) && onScreen(e.x, e.y, bomber ? 0 : 30)) {
        if (e.type === 'drone' && e.ft <= 0) {
          const bs = droneShotSpeed(L),
            burst = L >= 8 ? 3 : L >= 4 ? 2 : 1;
          e.ft = rand(2.2, 3.2) / rateMul;
          for (let i = 0; i < burst; i++)
            setTimeout(() => {
              if (e.hp <= 0 || P.dead || G.paused || G.state !== 'play') return;
              const a = aimAt(e.x, e.y, e.vx, e.vy, bs);
              enemyShot(e.x + Math.cos(a) * 18, e.y + Math.sin(a) * 18, a, bs, COL.pink, 7, e.vx, e.vy);
              SFX.eshot();
            }, i * 160);
        }
        if (e.type === 'bomber' && e.ft <= 0) {
          e.ft = rand(2.8, 3.6) / rateMul;
          const bs = bomberShotSpeed(L),
            a = aimAt(e.x, e.y, e.vx, e.vy, bs, true),
            n = bomberSpread(L);
          for (let i = 0; i < n; i++) enemyShot(e.x, e.y, a + (i - (n - 1) / 2) * 0.2, bs, COL.orange, 9, e.vx, e.vy);
          SFX.eshot();
          e.fired = true;
        }
        // regaining a line of fire gives the rocket a moment before the next shot, but never before a bomber's first
      } else if (e.ft < 0.4 && (!bomber || e.fired)) e.ft = 0.4;
    } else if (e.type === 'dart') {
      if (e.mode === 'seek') {
        wx = nx * e.spd;
        wy = ny * e.spd;
        if (d < 340 && !P.dead && onScreen(e.x, e.y) && !blocked(e.x, e.y, P.x, P.y)) {
          e.mode = 'aim';
          e.st = Math.max(0.45, 0.8 - L * 0.04);
        }
      } else if (e.mode === 'aim') {
        faceTo = P.dead ? Math.atan2(ny, nx) : aimAt(e.x, e.y, 0, 0, dartChargeSpeed(L), true);
        e.st -= dt;
        if (e.st <= 0) {
          e.mode = 'dash';
          e.st = 0.45;
          SFX.dash();
        }
      } else if (e.mode === 'dash') {
        burn = dartChargeSpeed(L);
        e.st -= dt;
        if (Math.random() < 0.7)
          addPart({ k: 0, x: e.x, y: e.y, vx: 0, vy: 0, life: 0.3, max: 0.3, s: 12, spr: glow(COL.lime) });
        if (e.st <= 0) {
          e.mode = 'cool';
          e.st = 1.1;
        }
      } else {
        coast = true;
        e.st -= dt;
        if (e.st <= 0) e.mode = 'seek';
      }
      e.a = e.face;
    }
    // no inertia: enemies move straight at the speed they want, just like the rocket
    if (burn) {
      e.th = 1;
      e.vx = Math.cos(e.face) * burn;
      e.vy = Math.sin(e.face) * burn;
    } else if (coast) {
      e.th = 0;
      e.vx = e.vy = 0;
    } else {
      const wm = hyp(wx, wy),
        cap = e.type === 'bomber' ? e.spd * 1.3 : e.type === 'drone' ? droneMax() : enemyMax();
      if (wm > cap) {
        wx *= cap / wm;
        wy *= cap / wm;
      }
      e.vx = wx;
      e.vy = wy;
      const want = faceTo !== null ? faceTo : wm > 5 ? Math.atan2(wy, wx) : e.face;
      e.face += clamp(angDiff(want, e.face), -e.turn * 2 * dt, e.turn * 2 * dt);
      e.th = faceTo !== null ? 0 : clamp(wm / e.spd, 0, 1);
    }
    const esp = hyp(e.vx, e.vy);
    if (esp > 700) {
      e.vx *= 700 / esp;
      e.vy *= 700 / esp;
    }
    // a charging dart that runs into cover crashes
    if (e.type === 'dart' && e.mode === 'dash')
      for (const o of obstacles())
        if (hyp(e.x - o[0], e.y - o[1]) < o[2] + e.r) {
          e.hp = 0;
          e.crashed = true;
          sparks(e.x, e.y, 12, COL.cyan, 200, 10, 0.4);
          break;
        }
    if (s && G.phase !== 'transit')
      for (const gn of [...s.gens, ...s.wards]) {
        if (gn.hp <= 0 || (gn.host && gn.host.hp <= 0)) continue;
        const gx = e.x - gn.x,
          gy = e.y - gn.y,
          gd = hyp(gx, gy) || 1,
          gl = (gn.host ? WARD_R : genR(gn)) + e.r + 8;
        if (gd < gl) {
          e.x = gn.x + (gx / gd) * gl;
          e.y = gn.y + (gy / gd) * gl;
        }
      }
    // avoid field / ball
    if (s && G.phase !== 'transit') {
      const bx = e.x - s.x,
        by = e.y - s.y,
        bd = hyp(bx, by) || 1,
        lim = (s.freed ? s.ballR : s.fieldR) + e.r + 25;
      if (bd < lim) {
        const ux = bx / bd,
          uy = by / bd,
          vn = e.vx * ux + e.vy * uy;
        e.x = s.x + ux * lim;
        e.y = s.y + uy * lim;
        if (vn < 0) {
          e.vx -= 1.5 * vn * ux;
          e.vy -= 1.5 * vn * uy;
        }
      }
      if (bd > s.arena + 200) {
        e.vx -= (bx / bd) * 200 * dt;
        e.vy -= (by / bd) * 200 * dt;
      }
    }
    // separation
    for (const o of enemies) {
      if (o === e) continue;
      const sx = e.x - o.x,
        sy = e.y - o.y,
        sd = hyp(sx, sy);
      if (sd > 0 && sd < e.r + o.r + 10) {
        e.vx += (sx / sd) * 300 * dt;
        e.vy += (sy / sd) * 300 * dt;
      }
    }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    // body contact
    if (!P.dead && e.hp > 0 && hyp(P.x - e.x, P.y - e.y) < e.r + P.r) {
      if (e.type === 'dart') {
        hurtPlayer(1, e.x, e.y);
        e.hp = 0;
      } else {
        hurtPlayer(1, e.x, e.y);
        const dd = hyp(e.x - P.x, e.y - P.y) || 1;
        e.x += ((e.x - P.x) / dd) * 20;
        e.y += ((e.y - P.y) / dd) * 20;
      }
    }
  }
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.hp > 0) continue;
    if (e.gone) {
      // an enemy the player escaped from just leaves, quietly and off screen
      enemies[i] = enemies[enemies.length - 1];
      enemies.pop();
      continue;
    }
    const col = e.type === 'drone' ? COL.violet : e.type === 'dart' ? COL.lime : COL.orange;
    explode(e.x, e.y, e.r * 1.4, col);
    confetti(e.x, e.y, e.type === 'bomber' ? 26 : 12, 220);
    if (!e.silent) {
      G.score += e.score;
      G.kills++;
      popText(e.x, e.y - 20, '+' + e.score);
    }
    e.type === 'bomber' ? SFX.big() : SFX.boom();
    enemies[i] = enemies[enemies.length - 1];
    enemies.pop();
  }
}

function updateBullets(dt) {
  const s = ST();
  for (let i = pb.length - 1; i >= 0; i--) {
    const b = pb[i];
    if (b.kind === 'homing') homeMissile(b, dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    let dead = b.life <= 0;
    if (!dead && s && G.phase !== 'transit') {
      const d = hyp(b.x - s.x, b.y - s.y);
      if (!s.freed && d < s.fieldR) {
        dead = true;
        s.fieldHit = 0.35;
        sparks(b.x, b.y, 4, COL.cyan, 120, 8, 0.3);
      } else if (s.freed && d < s.ballR) {
        dead = true;
        sparks(b.x, b.y, 3, COL.gold, 100, 7, 0.3);
      }
      if (!dead && G.phase === 'fight')
        for (const w of s.wards) {
          if (w.hp > 0 && w.host.hp > 0 && hyp(b.x - w.x, b.y - w.y) < WARD_R + 2) {
            dead = true;
            w.hp -= b.dmg;
            w.hitT = 0.12;
            sparks(b.x, b.y, 4, w.c.glow, 140, 7, 0.3);
            SFX.hit();
            G.score += 10;
            if (w.hp <= 0) killWard(s, w);
            break;
          }
        }
      if (!dead && G.phase === 'fight')
        for (const gn of s.gens) {
          if (gn.hp > 0 && guardedGen(gn) && hyp(b.x - gn.x, b.y - gn.y) < BUBBLE_R) {
            // the shield bubble takes the shot: knock out its shield generators first
            dead = true;
            gn.bubT = 0.25;
            sparks(b.x, b.y, 4, gn.c.glow, 120, 7, 0.3);
            break;
          }
          if (gn.hp > 0 && hyp(b.x - gn.x, b.y - gn.y) < GEN_R) {
            dead = true;
            gn.hp -= b.dmg;
            gn.hitT = 0.12;
            sparks(b.x, b.y, 5, gn.c.glow, 160, 8, 0.3);
            SFX.hit();
            G.score += 10;
            if (gn.hp <= 0) killGen(s, gn);
            break;
          }
        }
    }
    if (!dead)
      for (const e of enemies) {
        if (e.hp > 0 && e.dieT === undefined && hyp(b.x - e.x, b.y - e.y) < e.r + 5) {
          dead = true;
          e.hp -= b.dmg;
          e.hit = 0.1;
          e.vx += b.vx * 0.04;
          e.vy += b.vy * 0.04;
          sparks(b.x, b.y, 4, COL.gold, 140, 8, 0.3);
          SFX.hit();
          break;
        }
      }
    if (dead) {
      pb[i] = pb[pb.length - 1];
      pb.pop();
    }
  }
  for (let i = eb.length - 1; i >= 0; i--) {
    const b = eb[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    let dead = b.life <= 0;
    if (!dead && !P.dead && hyp(b.x - P.x, b.y - P.y) < b.r + P.r - 3) {
      dead = true;
      if (P.inv <= 0) hurtPlayer(1, b.x - b.vx, b.y - b.vy);
      else sparks(b.x, b.y, 4, b.col, 100, 7, 0.3);
    }
    if (!dead)
      for (const o of obstacles())
        if (hyp(b.x - o[0], b.y - o[1]) < o[2] + b.r * 0.5) {
          dead = true;
          sparks(b.x, b.y, 4, o[3] ? ST().crys.glow : COL.cyan, 110, 8, 0.3);
          if (!o[3] && !ST().freed) ST().fieldHit = Math.max(ST().fieldHit, 0.2);
          break;
        }
    if (dead) {
      eb[i] = eb[eb.length - 1];
      eb.pop();
    }
  }
}
function killWard(s, w) {
  w.hp = 0;
  explode(w.x, w.y, 30, w.c.glow);
  sparks(w.x, w.y, 14, COL.white, 220, 8, 0.5);
  SFX.boom();
  shake = Math.max(shake, 8);
  G.score += WARD_SCORE;
  popText(w.x, w.y - 22, '+' + WARD_SCORE, w.c.txt);
  const gn = w.host;
  if (!guardedGen(gn)) {
    ring(gn.x, gn.y, BUBBLE_R, BUBBLE_R * 2.4, `rgba(${gn.c.core},1)`, 0.6, 5);
    sparks(gn.x, gn.y, 24, gn.c.glow, 260, 9, 0.5);
    SFX.field();
    setBanner('Shield down!', 'That generator can be destroyed now', 1.6);
    // bringing a bubble down earns one shield point
    if (!P.dead) {
      P.shield = gainShield(P.shield, 1, P.maxShield);
      popText(P.x, P.y - 30, 'Shield +1', '#9dffbf');
    }
  }
}
function killGen(s, gn) {
  for (const w of gn.wards) w.hp = 0;
  explode(gn.x, gn.y, 60, gn.c.glow);
  confetti(gn.x, gn.y, 40, 320);
  SFX.big();
  shake = 18;
  G.score += GENERATOR_SCORE;
  popText(gn.x, gn.y - 30, '+' + GENERATOR_SCORE, gn.c.txt);
  const left = s.gens.filter((q) => q.hp > 0).length;
  if (left === 0) freeBall(s);
  else setBanner(`${left} generator${left > 1 ? 's' : ''} left`, '', 1.6);
}
function freeBall(s) {
  pickups = pickups.filter((p) => p.k !== 'weapon'); // an untaken power-up stays with its bauble
  s.freed = true;
  s.freeT = 0;
  G.phase = 'freeing';
  G.phaseT = 0;
  G.freedTotal++;
  if (earnsNova(G.freedTotal) && G.bombs < maxNovas(G.level)) {
    G.bombs = gainNovas(G.bombs, 1, maxNovas(G.level));
    popText(P.x, P.y - 80, 'Star nova +1', '#ffe48a');
  }
  for (let i = 0; i < 90; i++) {
    const a = rand(0, TAU),
      x = s.x + Math.cos(a) * s.fieldR,
      y = s.y + Math.sin(a) * s.fieldR,
      v = rand(120, 420);
    addPart({
      k: 0,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: rand(0.6, 1.3),
      max: 1.3,
      s: rand(8, 16),
      spr: glow(Math.random() < 0.7 ? COL.cyan : COL.white),
    });
  }
  ring(s.x, s.y, s.fieldR, s.fieldR * 3, 'rgba(160,240,255,1)', 0.9, 10);
  ring(s.x, s.y, s.ballR, s.ballR * 2.2, 'rgba(255,225,130,1)', 1.2, 6);
  confetti(s.x, s.y - s.ballR, 80, 420);
  enemies.forEach((e, i) => {
    e.dieT = 0.25 + i * 0.12;
  });
  for (const b of eb) sparks(b.x, b.y, 2, COL.gold, 60, 8, 0.4);
  eb = [];
  P.shield = gainShield(P.shield, 1, P.maxShield);
  P.inv = Math.max(P.inv, 3);
  popText(P.x, P.y - 30, 'Shield +1', '#9dffbf');
  G.score += baubleScore(G.level);
  popText(s.x, s.y - s.ballR - 50, '+' + baubleScore(G.level), '#fff1a8');
  setBanner(
    'Bauble freed!',
    G.si < stations.length - 1
      ? 'Hold on, the starwind is taking you to the next one'
      : 'That was the last one. Level complete!',
    3.2,
  );
  SFX.chime();
  shake = 14;
}

function updatePickups(dt) {
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    p.t += dt;
    p.life -= dt;
    const f = Math.exp(-2.2 * dt);
    p.vx *= f;
    p.vy *= f;
    if (!P.dead) {
      const dx = P.x - p.x,
        dy = P.y - p.y,
        d = hyp(dx, dy) || 1;
      const mag = p.k === 'bit' ? 190 : 0; // weapon power-ups stay put until you fly into them
      if (d < mag) {
        const pull = (1 - d / mag) * 2400 + 200;
        p.vx += (dx / d) * pull * dt;
        p.vy += (dy / d) * pull * dt;
      }
      if (d < P.r + (p.k === 'weapon' ? 26 : 12)) {
        if (p.k === 'bit') {
          G.score += 10;
          SFX.pick();
          sparks(p.x, p.y, 3, p.c, 80, 7, 0.3);
        } else if (p.k === 'weapon') {
          takeWeapon(p.w);
          confetti(p.x, p.y, 16, 200);
        }
        p.life = 0;
      }
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0) {
      pickups[i] = pickups[pickups.length - 1];
      pickups.pop();
    }
  }
}

function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) {
      parts[i] = parts[parts.length - 1];
      parts.pop();
      continue;
    }
    if (p.k === 0 || p.k === 1 || p.k === 3) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const f = Math.exp(-(p.k === 1 ? 1.6 : 2.4) * dt);
      p.vx *= f;
      p.vy *= f;
    }
    if (p.k === 1) {
      p.rot += p.vr * dt;
      p.vy += 40 * dt;
    }
  }
}

// how deep (world units) the bauble must reach into the view so the visible cap covers ~5% of the screen
const sliceWant = (R, hw, hh) => Math.min(0.04 * 4 * hw * hh, 0.25 * PI * R * R);
const CAM_MG = 70;
// how far from the bauble centre the rocket may fly in direction (ux,uy) so the camera can still show
// both the rocket and the bauble slice at the fixed zoom
function maxReach(s, ux, uy) {
  const [hw, hh] = viewHalf(1),
    R = s.ballR,
    want = sliceWant(R, hw, hh);
  const ok = (D) => {
    let lo = 0,
      hi = 1;
    if (visArea(-ux * D, -uy * D, R, hw, hh) < want) {
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if (visArea(-ux * D * (1 - m), -uy * D * (1 - m), R, hw, hh) < want) lo = m;
        else hi = m;
      }
    } else hi = 0;
    return Math.abs(ux * D * hi) <= hw - CAM_MG && Math.abs(uy * D * hi) <= hh - CAM_MG;
  };
  if (ok(s.arena)) return s.arena;
  let lo = 0,
    hi = s.arena;
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (ok(m)) lo = m;
    else hi = m;
  }
  return lo;
}
// area of a circle (centre cx,cy relative to the view centre) that lies inside the view rectangle
function visArea(cx, cy, R, hw, hh) {
  const x0 = Math.max(cx - R, -hw),
    x1 = Math.min(cx + R, hw);
  if (x1 <= x0) return 0;
  const n = 32,
    dx = (x1 - x0) / n;
  let A = 0;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * dx,
      h = Math.sqrt(Math.max(0, R * R - (x - cx) ** 2));
    A += Math.max(0, Math.min(cy + h, hh) - Math.max(cy - h, -hh)) * dx;
  }
  return A;
}
function viewHalf(z) {
  const ZZ = BASE * z;
  return [W / 2 / ZZ, H / 2 / ZZ];
}

function updateCamera(dt) {
  const s = ST();
  if (G.phase === 'fight' || G.phase === 'freeing' || G.phase === 'done') {
    // free camera that follows the rocket; the only rule is that a slice of the bauble (~5% of the screen) always stays in view
    const px = P.dead ? cam.x : P.x,
      py = P.dead ? cam.y : P.y,
      R = s.ballR;
    cam.z = lerp(cam.z, 1, 1 - Math.exp(-dt * 3)); // constant zoom
    const [hw, hh] = viewHalf(cam.z);
    let tx = px,
      ty = py;
    // pull the view toward the bauble just enough that its visible part covers the wanted share of the screen
    const want = sliceWant(R, hw, hh);
    if (visArea(s.x - tx, s.y - ty, R, hw, hh) < want) {
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 14; i++) {
        const m = (lo + hi) / 2;
        if (visArea((s.x - tx) * (1 - m), (s.y - ty) * (1 - m), R, hw, hh) < want) lo = m;
        else hi = m;
      }
      tx += (s.x - tx) * hi;
      ty += (s.y - ty) * hi;
    }
    if (G.phase !== 'fight') {
      tx = lerp(tx, s.x, 0.5);
      ty = lerp(ty, s.y, 0.5);
    }
    // the rocket itself always stays on screen, even on narrow screens
    const mg = CAM_MG;
    tx = clamp(tx, px - hw + mg, px + hw - mg);
    ty = clamp(ty, py - hh + mg, py + hh - mg);
    const f = 1 - Math.exp(-dt * 5);
    cam.x = lerp(cam.x, tx, f);
    cam.y = lerp(cam.y, ty, f);
  } else if (G.phase === 'transit') {
    cam.z = lerp(cam.z, 1, 1 - Math.exp(-dt * 2));
    tr.v = Math.min(tr.v + 160 * dt, 340, Math.sqrt(2 * 160 * Math.max(0, tr.len - tr.s)) + 25);
    tr.s = Math.min(tr.len, tr.s + tr.v * dt);
    const tx = tr.fx + tr.ux * tr.s,
      ty = tr.fy + tr.uy * tr.s;
    cam.x = tx;
    cam.y = ty;
    if (tr.s >= tr.len) arrive();
  } else {
    cam.z = lerp(cam.z, 1, 1 - Math.exp(-dt * 2));
    cam.x = lerp(cam.x, exitGate.x, 1 - Math.exp(-dt * 3));
    cam.y = lerp(cam.y, exitGate.y, 1 - Math.exp(-dt * 3));
  }
  Z = BASE * cam.z;
}

function constrainToView(push) {
  if (P.dead) return;
  const [hw, hh] = viewHalf(cam.z),
    mg = 40;
  if (push && tr) {
    const ux = tr.ux,
      uy = tr.uy,
      rx = P.x - cam.x,
      ry = P.y - cam.y;
    const u = rx * ux + ry * uy,
      ext = hw * Math.abs(ux) + hh * Math.abs(uy),
      minU = -ext * 0.85 + mg;
    if (u < minU) {
      P.x += ux * (minU - u);
      P.y += uy * (minU - u);
      const vu = P.vx * ux + P.vy * uy;
      if (vu < tr.v) {
        P.vx += ux * (tr.v - vu);
        P.vy += uy * (tr.v - vu);
      }
    }
  }
  const rx = P.x - cam.x,
    ry = P.y - cam.y;
  if (rx < -hw + mg) {
    P.x = cam.x - hw + mg;
    if (P.vx < 0) P.vx *= -0.3;
  }
  if (rx > hw - mg) {
    P.x = cam.x + hw - mg;
    if (P.vx > 0) P.vx *= -0.3;
  }
  if (ry < -hh + mg) {
    P.y = cam.y - hh + mg;
    if (P.vy < 0) P.vy *= -0.3;
  }
  if (ry > hh - mg) {
    P.y = cam.y + hh - mg;
    if (P.vy > 0) P.vy *= -0.3;
  }
}

function startTransit() {
  const last = G.si >= stations.length - 1,
    to = last ? exitGate : stations[G.si + 1];
  const dx = to.x - cam.x,
    dy = to.y - cam.y,
    len = hyp(dx, dy) || 1;
  tr = { fx: cam.x, fy: cam.y, ux: dx / len, uy: dy / len, len, s: 0, v: 0, last };
  G.phase = 'transit';
  G.phaseT = 0;
}
function arrive() {
  if (tr.last) {
    G.phase = 'exit';
    G.phaseT = 0;
    setBanner('Fly into the star gate!', '', 2.5);
  } else {
    G.si++;
    G.phase = 'fight';
    G.phaseT = 0;
    const s = ST();
    s.spawnT = 1.5;
    setBanner(`Bauble ${G.si + 1} of ${stations.length}`, 'Destroy the force field generators', 2.8);
  }
  tr = null;
}
function levelDone() {
  G.phase = 'done';
  G.phaseT = 0;
  SFX.gate();
  const ls = ST();
  confetti(ls.x, ls.y - ls.ballR, 120, 500);
  ring(ls.x, ls.y, ls.ballR, ls.ballR * 4, 'rgba(255,230,140,1)', 1, 10);
  P.shield = gainShield(P.shield, 1, P.maxShield); // one extra shield point for finishing the level
  popText(P.x, P.y - 55, 'Level bonus: shield +1', '#9dffbf');
  best.level = Math.max(best.level | 0, G.level + 1);
  saveBest();
  if (isRowEnd(G.level)) saveCheckpoint(checkpointAfter(G.level));
  saveRun({
    level: G.level + 1,
    continues: G.continues,
    score: G.score,
    shield: P.shield,
    bombs: G.bombs,
    freed: G.freedTotal,
  });
}
// after each level: zoom out to the Christmas tree galaxy and restore this level's bauble in its slot
function showWin() {
  G.state = 'tree';
  G.treeT = 0;
  G.treeCard = false;
  G.treeLit = false;
  treeParts = [];
  document.body.classList.remove('playing');
  $('hud').classList.remove('on');
  TREE = null;
}
function showWinCard() {
  G.treeCard = true;
  G.state = 'win';
  const n = stations.length;
  $('winTitle').textContent = `Level ${G.level} cleared!`;
  $('winSub').textContent = n > 1 ? `All ${n} baubles shine again.` : 'The bauble shines again.';
  const tm = Math.round(G.levelT);
  $('winStats').innerHTML =
    `<div><b>${G.score}</b>Score</div><div><b>${G.kills}</b>Enemies</div><div><b>${P.shield}/${P.maxShield}</b>Shield</div><div><b>${Math.floor(tm / 60)}:${String(tm % 60).padStart(2, '0')}</b>Time</div>`;
  const nl = G.level + 1;
  $('nextBtn').textContent = `Level ${nl}` + (addsBauble(nl) ? ' · one more bauble' : '');
  const filled = Math.min(TREE_SLOTS, G.level),
    final = G.level >= TREE_SLOTS;
  $('winSub').textContent = `${filled} of ${TREE_SLOTS} baubles restored in the Christmas galaxy.`;
  if (isRowEnd(G.level))
    $('winSub').textContent += ` Tree row complete! Checkpoint saved: new games can now start at level ${G.level + 1}.`;
  $('nextBtn').style.display = final ? 'none' : '';
  $('replayBtn').textContent = final ? 'Play again from level 1' : 'Replay';
  $('replayBtn').className = final ? '' : 'ghost';
  if (final) {
    $('winTitle').textContent = 'The Christmas galaxy is saved!';
    $('winSub').textContent = `All ${TREE_SLOTS} baubles shine again on the tree. Merry Christmas!`;
    best.saved = true;
    saveBest();
    saveRun(null);
  }
  const o = $('win');
  o.classList.toggle('side', W / H > 1.1);
  o.classList.toggle('under', W / H <= 1.1);
  showOv('win');
}

function update(dt) {
  G.t += dt;
  if (G.banner) {
    G.banner.t += dt;
    if (G.banner.t > G.banner.life) G.banner = null;
  }
  if (G.state === 'tree' || (G.state === 'win' && G.treeCard)) {
    updateTree(dt);
    return;
  }
  if (G.state !== 'play' || G.paused) {
    if (G.state === 'menu') {
      const s = stations[0];
      cam.x = s.x + Math.cos(G.t * 0.1) * 260;
      cam.y = s.y + Math.sin(G.t * 0.13) * 140;
      cam.z = 1;
      Z = BASE;
      stations.forEach((st) => updateStation(st, dt));
      updateParts(dt);
    }
    return;
  }
  G.levelT += dt;
  G.phaseT += dt;
  updatePlayer(dt);
  stations.forEach((st) => updateStation(st, dt));
  updateNova(dt);
  updateEnemies(dt);
  updateBullets(dt);
  collidePlayer(dt);
  updatePickups(dt);
  updateParts(dt);
  updateCamera(dt);
  if (G.phase === 'transit') {
    constrainToView(true);
    if (Math.random() < dt * 30) {
      const [hw, hh] = viewHalf(cam.z),
        u = tr ? tr : { ux: 1, uy: 0 };
      const ext = hw * Math.abs(u.ux) + hh * Math.abs(u.uy),
        side = rand(-1, 1) * (hw * Math.abs(u.uy) + hh * Math.abs(u.ux));
      addPart({
        k: 0,
        x: cam.x - u.ux * ext * 0.9 - u.uy * side,
        y: cam.y - u.uy * ext * 0.9 + u.ux * side,
        vx: u.ux * 500,
        vy: u.uy * 500,
        life: 0.8,
        max: 0.8,
        s: rand(6, 12),
        spr: glow(pick([COL.gold, COL.cyan, COL.pink])),
      });
    }
  }
  if (G.phase === 'exit') constrainToView(false);
  // the level ends as soon as the last bauble is freed; otherwise the starwind carries you to the next one
  if (G.phase === 'freeing' && G.phaseT > 3.2) {
    if (G.si >= stations.length - 1) levelDone();
    else startTransit();
  }
  if (G.phase === 'exit' && !P.dead && hyp(P.x - exitGate.x, P.y - exitGate.y) < exitGate.r + 10) levelDone();
  if (G.phase === 'done' && G.phaseT > 1.4) showWin();
  setThrust(P.dead || G.paused ? 0 : P.th);
  shake = Math.max(0, shake - dt * 40);
  G.hurtT = Math.max(0, (G.hurtT || 0) - dt);
  G.flashT = Math.max(0, (G.flashT || 0) - dt);
}

// ---------- draw ----------
function worldT() {
  const sx = shake > 0 ? rand(-shake, shake) * 0.5 : 0,
    sy = shake > 0 ? rand(-shake, shake) * 0.5 : 0;
  g.setTransform(DPR * Z, 0, 0, DPR * Z, DPR * (W / 2 - cam.x * Z + sx), DPR * (H / 2 - cam.y * Z + sy));
}
const STARS = [];
for (let i = 0; i < 300; i++) {
  const l = i < 170 ? 0 : i < 260 ? 1 : 2;
  STARS.push({
    u: Math.random(),
    v: Math.random(),
    f: [0.02, 0.045, 0.08][l],
    s: [1, 1.6, 2.4][l] * rand(0.7, 1.3),
    ph: rand(0, TAU),
    sp: rand(0.8, 3),
    l,
    c: pick(['#ffffff', '#fff0c0', '#d0e4ff', '#ffd6f2']),
  });
}
function drawBackground() {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.drawImage(nebula, 0, 0, W, H);
  const T = Math.max(W, H) + 60;
  for (const s of STARS) {
    const x = ((((s.u * T - cam.x * BASE * s.f) % T) + T) % T) - 30,
      y = ((((s.v * T - cam.y * BASE * s.f) % T) + T) % T) - 30;
    if (x > W + 10 || y > H + 10) continue;
    const a = 0.45 + 0.55 * Math.sin(G.t * s.sp + s.ph);
    g.globalAlpha = a;
    g.fillStyle = s.c;
    if (s.l === 2) {
      g.globalCompositeOperation = 'lighter';
      dg(glow(COL.white), x, y, 7 * a + 2);
      g.fillRect(x - 6 * a, y - 0.5, 12 * a, 1);
      g.fillRect(x - 0.5, y - 6 * a, 1, 12 * a);
      g.globalCompositeOperation = 'source-over';
    } else g.fillRect(x, y, s.s, s.s);
  }
  g.globalAlpha = 1;
  for (const d of DECO) drawDeco(d);
  for (const p of FAR) {
    const sx = W / 2 + (p.x - cam.x * p.f) * BASE,
      sy = H / 2 + (p.y - cam.y * p.f) * BASE,
      r = p.r * BASE * 2;
    if (sx < -r || sx > W + r || sy < -r || sy > H + r) continue;
    g.drawImage(p.spr, sx - r, sy - r, r * 2, r * 2);
  }
}

function drawStation(s) {
  const t = G.t;
  const by = s.y + (s.freed ? Math.sin(s.bob * 1.2) * 6 : 0);
  if (s.freed) {
    g.globalCompositeOperation = 'lighter';
    const k = Math.min(1, s.freeT / 1.5);
    g.globalAlpha = 0.55 * k;
    dg(glow([255, 210, 120]), s.x, by, s.ballR * 2.6);
    g.save();
    g.translate(s.x, by);
    g.rotate(t * 0.15);
    g.fillStyle = 'rgba(255,235,170,.10)';
    for (let i = 0; i < 12; i++) {
      g.rotate(TAU / 12);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(s.ballR * 3.2, -s.ballR * 0.18);
      g.lineTo(s.ballR * 3.2, s.ballR * 0.18);
      g.fill();
    }
    g.restore();
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    s.freeT += 1 / 60;
  }
  // tether line + ball
  const sp = s.sprite,
    sc = s.ballR / sp.R;
  g.drawImage(sp.c, s.x - sp.cx * sc, by - sp.cy * sc, sp.w * sc, sp.h * sc);
  if (!s.freed) {
    g.fillStyle = 'rgba(25,10,70,.42)';
    g.beginPath();
    g.arc(s.x, s.y, s.ballR + 1, 0, TAU);
    g.fill();
  } else {
    // orbiting sparkles
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const a = t * 0.8 + (i * TAU) / 8,
        r = s.ballR * 1.3;
      dg(glow(COL.gold), s.x + Math.cos(a) * r, by + Math.sin(a) * r * 0.45, 10 + 4 * Math.sin(t * 3 + i));
    }
    g.globalCompositeOperation = 'source-over';
  }
  if (!s.freed) {
    const alive = s.gens.filter((q) => q.hp > 0).length,
      str = alive / s.total;
    const r = s.fieldR * (1 + 0.012 * Math.sin(t * 3)),
      hit = s.fieldHit;
    g.globalCompositeOperation = 'lighter';
    const gr = g.createRadialGradient(s.x, s.y, r * 0.55, s.x, s.y, r);
    gr.addColorStop(0, 'rgba(90,200,255,0)');
    gr.addColorStop(0.8, `rgba(120,200,255,${0.08 + 0.1 * str})`);
    gr.addColorStop(1, `rgba(220,120,255,${0.25 + 0.25 * str + hit})`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(s.x, s.y, r, 0, TAU);
    g.fill();
    g.save();
    g.beginPath();
    g.arc(s.x, s.y, r, 0, TAU);
    g.clip();
    g.globalAlpha = (0.18 + 0.22 * str + hit) * (0.85 + 0.15 * Math.sin(t * 5));
    g.translate(s.x, s.y);
    g.rotate(t * 0.05);
    g.drawImage(HEX, -r * 1.05, -r * 1.05, r * 2.1, r * 2.1);
    g.restore();
    g.globalAlpha = 1;
    g.strokeStyle = `rgba(170,240,255,${0.35 + 0.4 * str + hit})`;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(s.x, s.y, r, 0, TAU);
    g.stroke();
    g.strokeStyle = `rgba(255,140,240,${0.12 + 0.1 * str})`;
    g.lineWidth = 12;
    g.beginPath();
    g.arc(s.x, s.y, r + 3, t * 0.7, t * 0.7 + PI * 0.6);
    g.stroke();
    g.beginPath();
    g.arc(s.x, s.y, r + 3, t * 0.7 + PI, t * 0.7 + PI * 1.6);
    g.stroke();
    // beams
    for (const gn of s.gens) {
      if (gn.hp <= 0) continue;
      const dx = s.x - gn.x,
        dy = s.y - gn.y,
        d = hyp(dx, dy),
        ux = dx / d,
        uy = dy / d,
        len = d - r;
      g.beginPath();
      for (let i = 0; i <= 12; i++) {
        const f = i / 12,
          o = i > 0 && i < 12 ? Math.sin(t * 22 + i * 1.7 + gn.ang * 9) * 4 : 0;
        g.lineTo(gn.x + ux * len * f - uy * o, gn.y + uy * len * f + ux * o);
      }
      g.strokeStyle = `rgba(${gn.c.beam},.28)`;
      g.lineWidth = 11;
      g.stroke();
      g.strokeStyle = `rgba(${gn.c.core},.9)`;
      g.lineWidth = 2.5;
      g.stroke();
      dg(glow(gn.c.glow), gn.x + ux * len, gn.y + uy * len, 18);
    }
    // shield generators feed the bubble around their generator with thin pulsing links
    for (const w of liveWards(s)) {
      const gn = w.host,
        dx = gn.x - w.x,
        dy = gn.y - w.y,
        d = hyp(dx, dy),
        ux = dx / d,
        uy = dy / d,
        x0 = w.x + ux * (WARD_R + 4),
        y0 = w.y + uy * (WARD_R + 4),
        len = d - WARD_R - 4 - BUBBLE_R;
      g.strokeStyle = `rgba(${w.c.beam},.22)`;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x0 + ux * len, y0 + uy * len);
      g.stroke();
      g.setLineDash([6, 9]);
      g.lineDashOffset = -t * 60;
      g.strokeStyle = `rgba(${w.c.core},.85)`;
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
      dg(glow(w.c.glow), x0 + ux * len, y0 + uy * len, 12);
    }
    g.globalCompositeOperation = 'source-over';
    drawCountdown(s);
  }
  for (const gn of s.gens) if (gn.hp > 0) drawGen(gn);
  for (const w of liveWards(s)) drawWard(w);
}
// colour of a bauble's countdown: calm, then pulsing orange in its last 10 s, red once time is up
function countdownStyle(s) {
  const pulse = 0.5 + 0.5 * Math.sin(G.t * 8);
  if (s.timeUp) return { col: '#ff4d6a', a: 0.7 + 0.3 * pulse, k: 1 + 0.06 * pulse };
  if (s.clock <= 10) return { col: '#ffb24a', a: 0.85 + 0.15 * pulse, k: 1 + 0.04 * pulse };
  return { col: '#fff6e6', a: 0.9, k: 1 };
}
// the countdown sits on the trapped bauble itself; only the bauble being fought at counts down
function drawCountdown(s) {
  const st = countdownStyle(s),
    fs = clamp(s.ballR * 0.42, 26, 76) * st.k;
  g.save();
  g.globalAlpha = (s === ST() ? 1 : 0.6) * st.a;
  g.font = `800 ${fs}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(4, fs * 0.14);
  g.strokeStyle = 'rgba(25,10,60,.85)';
  const txt = formatCountdown(s.clock);
  g.strokeText(txt, s.x, s.y);
  g.fillStyle = st.col;
  g.fillText(txt, s.x, s.y);
  if (s.timeUp) {
    const f2 = fs * 0.34;
    g.font = `700 ${f2}px ${FONT}`;
    g.lineWidth = Math.max(3, f2 * 0.2);
    g.strokeText('enemies ×2', s.x, s.y + fs * 0.72);
    g.fillText('enemies ×2', s.x, s.y + fs * 0.72);
  }
  g.restore();
}
// the bubble a generator hides behind while any of its shield generators stands
function drawBubble(gn) {
  const t = G.t,
    C = gn.c,
    hit = gn.bubT,
    r = BUBBLE_R * (1 + 0.03 * Math.sin(t * 4 + gn.spin));
  g.save();
  g.globalCompositeOperation = 'lighter';
  const gr = g.createRadialGradient(0, 0, r * 0.4, 0, 0, r);
  gr.addColorStop(0, `rgba(${C.beam},0)`);
  gr.addColorStop(0.75, `rgba(${C.beam},${0.07 + hit})`);
  gr.addColorStop(1, `rgba(${C.core},${0.3 + hit * 2})`);
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fill();
  g.save();
  g.clip();
  g.globalAlpha = Math.min(1, 0.28 + hit * 2);
  g.rotate(-t * 0.3);
  g.drawImage(HEX, 0, 0, 150, 150, -r * 1.1, -r * 1.1, r * 2.2, r * 2.2); // a corner of the pattern: bigger cells
  g.restore();
  g.strokeStyle = `rgba(${C.core},${0.55 + hit * 2})`;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.stroke();
  g.strokeStyle = `rgba(${C.beam},.5)`;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, 0, r + 3, -t * 1.4, -t * 1.4 + PI * 0.5);
  g.stroke();
  g.restore();
}
// a shield generator: a metal trident head, like a piece of space gear, with glowing circuit traces; it points its
// prongs at the bubble it powers
const TRIDENT_HALF = [
  [-6, 0],
  [-6, -6],
  [-3, -13],
  [2, -16],
  [14, -15.5],
  [16, -18.5],
  [23, -12.5],
  [13, -10.5],
  [6.5, -9],
  [7, -3.2],
  [17, -3.2],
  [16, -6.5],
  [29, 0],
];
const TRIDENT = TRIDENT_HALF.concat(
  TRIDENT_HALF.slice(1, -1)
    .reverse()
    .map(([x, y]) => [x, -y]),
);
const tracePath = (pts) => {
  g.beginPath();
  pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
};
function drawWard(w) {
  const t = G.t,
    C = w.c,
    flash = w.hitT > 0,
    a = Math.atan2(w.host.y - w.y, w.host.x - w.x) + Math.sin(t * 1.3 + w.spin) * 0.1;
  g.save();
  g.translate(w.x, w.y);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.55;
  dg(glow(C.glow), 0, 0, 30 + 4 * Math.sin(t * 5 + w.spin));
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.rotate(a);
  g.scale(0.95, 0.95);
  g.translate(-3, 0);
  // engine pod at the back, with a flickering thruster
  g.globalCompositeOperation = 'lighter';
  dg(glow(C.glow), -22, 0, 14 + 3 * Math.sin(t * 23 + w.spin));
  g.globalCompositeOperation = 'source-over';
  const pod = g.createLinearGradient(0, -6, 0, 6);
  pod.addColorStop(0, flash ? '#fff' : C.lt);
  pod.addColorStop(0.45, flash ? '#fff' : C.md);
  pod.addColorStop(1, C.dk);
  g.fillStyle = pod;
  g.beginPath();
  g.moveTo(-5, -5.5);
  g.lineTo(-17, -5.5);
  g.quadraticCurveTo(-22, -5.5, -22, 0);
  g.quadraticCurveTo(-22, 5.5, -17, 5.5);
  g.lineTo(-5, 5.5);
  g.closePath();
  g.fill();
  g.strokeStyle = C.edge;
  g.lineWidth = 1.2;
  g.stroke();
  g.fillStyle = C.edge;
  g.fillRect(-15, -5.5, 1.6, 11);
  g.fillRect(-11, -5.5, 1.6, 11);
  // the head: a shaded metal body for a slightly 3D look
  const body = g.createLinearGradient(0, -20, 0, 20);
  body.addColorStop(0, flash ? '#fff' : C.lt);
  body.addColorStop(0.35, flash ? '#fff' : C.md);
  body.addColorStop(0.62, C.md);
  body.addColorStop(1, C.dk);
  tracePath(TRIDENT);
  g.closePath();
  g.fillStyle = body;
  g.fill();
  g.save();
  g.clip();
  // gloss along the upper edge and a dark lower bevel
  g.fillStyle = 'rgba(255,255,255,.28)';
  g.fillRect(-8, -21, 40, 6);
  g.fillStyle = 'rgba(0,0,20,.25)';
  g.fillRect(-8, 13, 40, 8);
  // panel seams
  g.strokeStyle = 'rgba(0,0,20,.45)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, -15);
  g.lineTo(0, 15);
  g.stroke();
  // circuit traces with nodes, pulsing
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.65 + 0.35 * Math.sin(t * 6 + w.spin);
  g.strokeStyle = C.circ;
  g.fillStyle = C.circ;
  g.lineWidth = 1.2;
  for (const sy of [1, -1]) {
    tracePath([
      [-4, 0],
      [3, sy * 5],
      [6, sy * 12],
      [17, sy * 12.5],
    ]);
    g.stroke();
    tracePath([
      [-3, sy * 9],
      [2, sy * 13],
    ]);
    g.stroke();
    for (const [x, y] of [
      [6, sy * 12],
      [17, sy * 12.5],
      [2, sy * 13],
    ]) {
      g.beginPath();
      g.arc(x, y, 1.4, 0, TAU);
      g.fill();
    }
  }
  tracePath([
    [-4, 0],
    [22, 0],
  ]);
  g.stroke();
  g.globalAlpha = 1;
  // a spark of power running up the centre trace to the tip
  const k = (t * 1.6 + w.spin) % 1;
  dg(glow(C.glow), -4 + k * 26, 0, 7);
  g.globalCompositeOperation = 'source-over';
  g.restore();
  tracePath(TRIDENT);
  g.closePath();
  g.strokeStyle = C.edge;
  g.lineWidth = 1.4;
  g.stroke();
  // glowing core where the prongs meet
  g.globalCompositeOperation = 'lighter';
  dg(glow(C.glow), -2, 0, 12 + 2 * Math.sin(t * 8 + w.spin));
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(-2, 0, 2.6, 0, TAU);
  g.fill();
  g.restore();
  // hp arc
  g.save();
  g.translate(w.x, w.y);
  g.strokeStyle = 'rgba(0,0,0,.35)';
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(0, 0, 30, 0, TAU);
  g.stroke();
  g.strokeStyle = `hsl(${(120 * w.hp) / w.max},90%,60%)`;
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(0, 0, 30, -PI / 2, -PI / 2 + (TAU * w.hp) / w.max);
  g.stroke();
  g.restore();
}
function drawGen(gn) {
  const t = G.t,
    flash = gn.hitT > 0;
  g.save();
  g.translate(gn.x, gn.y);
  g.globalCompositeOperation = 'lighter';
  const C = gn.c;
  dg(glow(C.glow), 0, 0, 48 + 6 * Math.sin(t * 4));
  g.globalCompositeOperation = 'source-over';
  // back ring half
  const ringF = (front) => {
    g.save();
    g.rotate(0.4);
    g.strokeStyle = front ? C.ring[0] : C.ring[1];
    g.lineWidth = 3.5;
    g.beginPath();
    g.ellipse(0, 0, 40, 12, 0, front ? 0 : PI, front ? PI : TAU);
    g.stroke();
    g.restore();
  };
  ringF(false);
  g.rotate(Math.sin(gn.spin * 0.6) * 0.15);
  const gr = g.createLinearGradient(-18, -30, 18, 30);
  gr.addColorStop(0, flash ? '#fff' : C.lt);
  gr.addColorStop(0.45, flash ? '#fff' : C.md);
  gr.addColorStop(1, C.dk);
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, -34);
  g.lineTo(18, -6);
  g.lineTo(11, 26);
  g.lineTo(0, 32);
  g.lineTo(-11, 26);
  g.lineTo(-18, -6);
  g.closePath();
  g.fill();
  g.strokeStyle = C.edge;
  g.lineWidth = 1.5;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.beginPath();
  g.moveTo(0, -34);
  g.lineTo(-18, -6);
  g.lineTo(-4, -2);
  g.closePath();
  g.fill();
  g.globalCompositeOperation = 'lighter';
  dg(glow(COL.white), 0, -2, 10 + 3 * Math.sin(t * 8));
  g.globalCompositeOperation = 'source-over';
  g.rotate(-Math.sin(gn.spin * 0.6) * 0.15);
  ringF(true);
  if (guardedGen(gn)) drawBubble(gn);
  // hp arc
  g.strokeStyle = 'rgba(0,0,0,.35)';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, 50, -PI / 2, PI * 1.5);
  g.stroke();
  g.strokeStyle = `hsl(${(120 * gn.hp) / gn.max},90%,60%)`;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, 0, 50, -PI / 2, -PI / 2 + (TAU * gn.hp) / gn.max);
  g.stroke();
  g.restore();
}
function drawPlayer() {
  if (P.dead) return;
  if (P.inv > 0 && Math.floor(P.inv * 12) % 2 === 0 && G.phase !== 'done') g.globalAlpha = 0.45;
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= 0.35;
  dg(glow(COL.cyan), P.x, P.y, 34);
  g.globalAlpha = P.inv > 0 && Math.floor(P.inv * 12) % 2 === 0 && G.phase !== 'done' ? 0.45 : 1;
  g.globalCompositeOperation = 'source-over';
  {
    const on =
      input.mode === 'touch'
        ? input.aim.id !== null
        : input.mode === 'pad'
          ? pad.fire
          : input.mouseDown || input.fireKey;
    g.save();
    g.translate(P.x, P.y);
    g.rotate(P.aimA);
    g.fillStyle = on ? 'rgba(255,120,150,.95)' : 'rgba(255,255,255,.35)';
    for (let i = 0; i < 3; i++) {
      const x0 = 32 + i * 11;
      g.beginPath();
      g.moveTo(x0 + 7, 0);
      g.lineTo(x0, -5);
      g.lineTo(x0 + 2, 0);
      g.lineTo(x0, 5);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
  g.save();
  g.translate(P.x, P.y);
  g.rotate(P.a);
  if (P.th > 0.03) {
    const L = 12 + 34 * P.th * (0.8 + 0.4 * Math.random());
    g.globalCompositeOperation = 'lighter';
    dg(glow(COL.orange), -20, 0, 14 + 14 * P.th);
    const gr = g.createLinearGradient(-14, 0, -14 - L, 0);
    gr.addColorStop(0, 'rgba(255,255,220,1)');
    gr.addColorStop(0.4, 'rgba(255,190,60,.9)');
    gr.addColorStop(1, 'rgba(255,60,40,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(-15, -6);
    g.quadraticCurveTo(-15 - L * 0.5, -6, -15 - L, 0);
    g.quadraticCurveTo(-15 - L * 0.5, 6, -15, 6);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  g.fillStyle = '#e8213b';
  g.beginPath();
  g.moveTo(-6, -8);
  g.lineTo(-20, -18);
  g.lineTo(-17, -6);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(-6, 8);
  g.lineTo(-20, 18);
  g.lineTo(-17, 6);
  g.closePath();
  g.fill();
  g.fillStyle = '#9aa0b8';
  g.fillRect(-18, -5, 5, 10);
  g.save();
  g.beginPath();
  g.moveTo(-15, -9);
  g.quadraticCurveTo(8, -13, 25, 0);
  g.quadraticCurveTo(8, 13, -15, 9);
  g.closePath();
  const bg = g.createLinearGradient(0, -12, 0, 12);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.6, '#e4e6f4');
  bg.addColorStop(1, '#a9acc8');
  g.fillStyle = bg;
  g.fill();
  g.clip();
  g.fillStyle = '#e8213b';
  g.fillRect(13, -14, 14, 28);
  g.fillRect(-8, -14, 4, 28);
  g.restore();
  g.fillStyle = '#ffd04a';
  g.beginPath();
  g.arc(4, 0, 6, 0, TAU);
  g.fill();
  const wg = g.createRadialGradient(2, -2, 0.5, 4, 0, 5);
  wg.addColorStop(0, '#d8f6ff');
  wg.addColorStop(1, '#2a7bd8');
  g.fillStyle = wg;
  g.beginPath();
  g.arc(4, 0, 4.5, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.beginPath();
  g.arc(2.6, -1.6, 1.3, 0, TAU);
  g.fill();
  g.restore();
  g.globalAlpha = 1;
}
function drawEnemy(e) {
  const t = e.t,
    flash = e.hit > 0;
  g.save();
  g.translate(e.x, e.y);
  if (e.dieT !== undefined) {
    g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 40);
  }
  if (e.th > 0.05) {
    const back = e.type === 'bomber' ? 30 : e.type === 'dart' ? 12 : 19,
      fc = e.type === 'dart' ? COL.lime : e.type === 'bomber' ? COL.orange : COL.cyan;
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++)
      dg(
        glow(fc),
        -Math.cos(e.face) * (back + i * 7 * e.th),
        -Math.sin(e.face) * (back + i * 7 * e.th),
        (9 - i * 2) * (0.6 + e.th) * (0.85 + 0.3 * Math.random()),
      );
    g.globalCompositeOperation = 'source-over';
  }
  if (e.type === 'drone') {
    g.globalCompositeOperation = 'lighter';
    dg(glow(COL.violet), 0, 0, 34);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#ffcf4a';
    g.save();
    g.rotate(t * 2);
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6);
      g.beginPath();
      g.moveTo(14, -4);
      g.lineTo(23, 0);
      g.lineTo(14, 4);
      g.fill();
    }
    g.restore();
    const gr = g.createRadialGradient(-5, -6, 2, 0, 0, 17);
    gr.addColorStop(0, flash ? '#fff' : '#c79bff');
    gr.addColorStop(1, flash ? '#fff' : '#43108a');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 16, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(0, 0, 7.5, 0, TAU);
    g.fill();
    const charge = e.ft < 0.35;
    g.fillStyle = charge ? '#ff2d6f' : '#2a0a4a';
    g.beginPath();
    g.arc(Math.cos(e.a) * 3.5, Math.sin(e.a) * 3.5, 3.8, 0, TAU);
    g.fill();
    if (charge) {
      g.globalCompositeOperation = 'lighter';
      dg(glow(COL.pink), Math.cos(e.a) * 18, Math.sin(e.a) * 18, 14);
      g.globalCompositeOperation = 'source-over';
    }
  } else if (e.type === 'dart') {
    g.rotate(e.a);
    const aim = e.mode === 'aim';
    g.globalCompositeOperation = 'lighter';
    dg(glow(aim ? COL.red : COL.lime), 0, 0, aim ? 38 : 28);
    g.globalCompositeOperation = 'source-over';
    const gr = g.createLinearGradient(-14, 0, 22, 0);
    gr.addColorStop(0, '#0b6b4a');
    gr.addColorStop(1, flash || (aim && Math.sin(t * 40) > 0) ? '#ffffff' : '#7dffb0');
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(22, 0);
    g.lineTo(-12, -14);
    g.lineTo(-5, 0);
    g.lineTo(-12, 14);
    g.closePath();
    g.fill();
    g.strokeStyle = '#d9ffe8';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = '#ff3b5c';
    g.beginPath();
    g.arc(5, 0, 3.5, 0, TAU);
    g.fill();
  } else {
    g.globalCompositeOperation = 'lighter';
    dg(glow(COL.orange), 0, 0, 52 + 4 * Math.sin(t * 5));
    g.globalCompositeOperation = 'source-over';
    g.rotate(t * 0.4);
    const gr = g.createRadialGradient(-8, -10, 3, 0, 0, 28);
    gr.addColorStop(0, flash ? '#fff' : '#6c5a86');
    gr.addColorStop(1, flash ? '#fff' : '#120c1f');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 26, 0, TAU);
    g.fill();
    g.strokeStyle = `rgba(255,${150 + 60 * Math.sin(t * 6)},60,.95)`;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-18, -8);
    g.lineTo(-6, -2);
    g.lineTo(-10, 10);
    g.moveTo(-6, -2);
    g.lineTo(8, -12);
    g.lineTo(14, -2);
    g.moveTo(8, 6);
    g.lineTo(18, 12);
    g.moveTo(2, 4);
    g.lineTo(8, 6);
    g.lineTo(4, 18);
    g.stroke();
    g.fillStyle = '#ffb347';
    for (let i = 0; i < 3; i++) {
      const a = (i * TAU) / 3;
      g.beginPath();
      g.arc(Math.cos(a) * 27, Math.sin(a) * 27, 5, 0, TAU);
      g.fill();
    }
  }
  g.restore();
}
function drawPickup(p) {
  const blink = p.life < 2 && Math.floor(p.life * 8) % 2 === 0;
  if (blink) return;
  if (p.k === 'bit') {
    g.globalCompositeOperation = 'lighter';
    dg(glow(p.c), p.x, p.y, 12);
    g.globalCompositeOperation = 'source-over';
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.t * 3);
    g.fillStyle = `rgb(${p.c})`;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 2.5 : 6,
        a = (i * PI) / 5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
    g.restore();
  } else if (p.k === 'weapon') {
    const W0 = WEAPONS[p.w],
      c = W0.col,
      y = p.y + Math.sin(p.t * 3) * 4;
    g.globalCompositeOperation = 'lighter';
    dg(glow(c), p.x, y, 46 + 6 * Math.sin(p.t * 5));
    g.globalCompositeOperation = 'source-over';
    g.save();
    g.translate(p.x, y);
    g.fillStyle = 'rgba(20,10,50,.75)';
    g.beginPath();
    g.arc(0, 0, 20, 0, TAU);
    g.fill();
    g.strokeStyle = W0.css;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 20, 0, TAU);
    g.stroke();
    g.save();
    g.rotate(p.t * 1.5);
    g.setLineDash([6, 7]);
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 27, 0, TAU);
    g.stroke();
    g.restore();
    g.strokeStyle = '#fff';
    g.fillStyle = '#fff';
    g.lineWidth = 3;
    g.lineCap = 'round';
    if (p.w === 'laser') {
      g.beginPath();
      g.moveTo(-11, 7);
      g.lineTo(11, -7);
      g.stroke();
      g.fillStyle = W0.css;
      g.beginPath();
      g.arc(11, -7, 4, 0, TAU);
      g.fill();
    } else if (p.w === 'spread') {
      for (const a of [-0.55, 0, 0.55]) {
        g.beginPath();
        g.moveTo(-9, 0);
        g.lineTo(-9 + Math.cos(a) * 20, Math.sin(a) * 20);
        g.stroke();
      }
    } else {
      g.beginPath();
      g.moveTo(12, 0);
      g.lineTo(2, -5);
      g.lineTo(-9, -5);
      g.lineTo(-9, 5);
      g.lineTo(2, 5);
      g.closePath();
      g.fill();
      g.fillStyle = W0.css;
      g.beginPath();
      g.moveTo(-9, 0);
      g.lineTo(-15, -6);
      g.lineTo(-15, 6);
      g.closePath();
      g.fill();
    }
    g.restore();
    g.lineCap = 'butt';
  } else {
    g.globalCompositeOperation = 'lighter';
    dg(glow(COL.green), p.x, p.y, 30);
    g.globalCompositeOperation = 'source-over';
    g.save();
    g.translate(p.x, p.y + Math.sin(p.t * 4) * 3);
    g.rotate(Math.sin(p.t * 2) * 0.2);
    g.fillStyle = '#2bd46e';
    g.fillRect(-11, -9, 22, 19);
    g.fillStyle = '#ff3b5c';
    g.fillRect(-2.5, -9, 5, 19);
    g.fillRect(-11, -2, 22, 5);
    g.fillStyle = '#ff3b5c';
    g.beginPath();
    g.ellipse(-5, -12, 5, 3, -0.5, 0, TAU);
    g.ellipse(5, -12, 5, 3, 0.5, 0, TAU);
    g.fill();
    g.restore();
  }
}
function drawBullets() {
  g.globalCompositeOperation = 'lighter';
  for (const b of eb) {
    dg(b.spr, b.x, b.y, b.r * 2.4);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(b.x, b.y, b.r * 0.45, 0, TAU);
    g.fill();
  }
  g.strokeStyle = 'rgba(255,240,170,.95)';
  g.lineWidth = 4;
  g.lineCap = 'round';
  const gs = glow(COL.gold),
    gsp = glow(WEAPONS.spread.col),
    gh = glow(COL.orange);
  for (const b of pb) {
    if (b.kind === 'homing') continue;
    g.strokeStyle = b.kind === 'spread' ? 'rgba(200,255,170,.95)' : 'rgba(255,240,170,.95)';
    g.beginPath();
    g.moveTo(b.x, b.y);
    g.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022);
    g.stroke();
    dg(b.kind === 'spread' ? gsp : gs, b.x, b.y, 12);
  }
  for (const b of pb) if (b.kind === 'homing') dg(gh, b.x, b.y, 18);
  g.globalCompositeOperation = 'source-over';
  for (const b of pb)
    if (b.kind === 'homing') {
      g.save();
      g.translate(b.x, b.y);
      g.rotate(Math.atan2(b.vy, b.vx));
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(9, 0);
      g.lineTo(3, -3.5);
      g.lineTo(-7, -3.5);
      g.lineTo(-7, 3.5);
      g.lineTo(3, 3.5);
      g.closePath();
      g.fill();
      g.fillStyle = '#ff5a3c';
      g.beginPath();
      g.moveTo(-4, 0);
      g.lineTo(-10, -6);
      g.lineTo(-10, 6);
      g.closePath();
      g.fill();
      g.restore();
    }
  // continuous scorching laser beam
  if (P.laserOn && !P.dead) {
    const fl = 0.85 + 0.15 * Math.sin(G.t * 60),
      x0 = P.lx0,
      y0 = P.ly0,
      x1 = P.lx1,
      y1 = P.ly1;
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    g.strokeStyle = `rgba(60,170,255,${0.22 * fl})`;
    g.lineWidth = 26 + 4 * Math.sin(G.t * 37);
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = `rgba(110,225,255,${0.55 * fl})`;
    g.lineWidth = 11;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    dg(glow(WEAPONS.laser.col), x0, y0, 22);
    if (P.lHit) {
      dg(glow([255, 240, 200]), x1, y1, 34 + 10 * Math.random());
      dg(glow(COL.orange), x1, y1, 22 + 8 * Math.random());
    }
    g.lineCap = 'butt';
    g.globalCompositeOperation = 'source-over';
  }
}
function drawParts() {
  for (const p of parts)
    if (p.k === 1) {
      g.globalAlpha = Math.min(1, p.life * 1.5);
      g.fillStyle = p.c;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      g.restore();
    }
  for (const p of parts)
    if (p.k === 4) {
      const f = p.life / p.max,
        r = lerp(p.r1, p.r0, f * f),
        x = P.dead ? p.x : P.x,
        y = P.dead ? p.y : P.y;
      g.globalAlpha = f * 0.25;
      g.fillStyle = '#ff2040';
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      g.globalAlpha = Math.min(1, f * 1.6);
      g.strokeStyle = '#ff2848';
      g.lineWidth = p.lw * f + 2;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.stroke();
      g.strokeStyle = '#ffd0d8';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, r - p.lw * f * 0.5, 0, TAU);
      g.stroke();
    }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'lighter';
  for (const p of parts) {
    const f = p.life / p.max;
    if (p.k === 0) {
      g.globalAlpha = Math.min(1, f * 1.4);
      dg(p.spr, p.x, p.y, p.s * (0.4 + 0.6 * f));
    } else if (p.k === 2) {
      g.globalAlpha = f;
      g.strokeStyle = p.c;
      g.lineWidth = p.lw * f + 1;
      g.beginPath();
      g.arc(p.x, p.y, lerp(p.r1, p.r0, f), 0, TAU);
      g.stroke();
    }
  }
  g.globalCompositeOperation = 'source-over';
  g.font = `700 20px ${FONT}`;
  g.textAlign = 'center';
  for (const p of parts)
    if (p.k === 3) {
      g.globalAlpha = Math.min(1, p.life * 2);
      g.fillStyle = p.c;
      g.fillText(p.txt, p.x, p.y);
    }
  g.globalAlpha = 1;
}
function drawArenaEdge() {
  const s = ST();
  if (!s || P.dead || (G.phase !== 'fight' && G.phase !== 'freeing')) return;
  const d = hyp(P.x - s.x, P.y - s.y),
    near = clamp((d - s.arena + 260) / 260, 0, 1);
  if (near <= 0) return;
  g.strokeStyle = `rgba(140,230,255,${0.35 * near})`;
  g.lineWidth = 3;
  g.setLineDash([14, 18]);
  g.lineDashOffset = -G.t * 30;
  g.beginPath();
  g.arc(s.x, s.y, s.arena, 0, TAU);
  g.stroke();
  g.setLineDash([]);
}

function drawHUD() {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const s = ST(),
    u = U;
  const top = 14 + (window.visualViewport ? 0 : 0);
  // shields as small baubles
  for (let i = 0; i < P.maxShield; i++) {
    const x = 22 * u + i * 24 * u,
      y = top + 14 * u,
      on = i < P.shield;
    g.fillStyle = on ? '#ff3b5c' : 'rgba(255,255,255,.15)';
    g.beginPath();
    g.arc(x, y, 8.5 * u, 0, TAU);
    g.fill();
    if (on) {
      g.fillStyle = 'rgba(255,255,255,.7)';
      g.beginPath();
      g.arc(x - 3 * u, y - 3 * u, 2.4 * u, 0, TAU);
      g.fill();
    }
    g.fillStyle = on ? '#ffcf4a' : 'rgba(255,255,255,.2)';
    g.fillRect(x - 3 * u, y - 12 * u, 6 * u, 4 * u);
  }
  g.font = `600 ${15 * u}px ${FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff6e6';
  g.fillText(`Continues ${G.continues}   Score ${G.score}`, 14 * u, top + 40 * u);
  g.fillText('Novas', 14 * u, top + 64 * u);
  for (let i = 0; i < Math.min(G.bombs, 8); i++) drawStarIcon(66 * u + i * 20 * u, top + 64 * u, 8 * u, '#ffcf4a');
  if (P.weapon) {
    g.fillStyle = WEAPONS[P.weapon].css;
    g.fillText(WEAPONS[P.weapon].name, 14 * u, top + 86 * u);
  }
  if (G.bombs > 8) g.fillText('+' + (G.bombs - 8), 66 * u + 8 * 20 * u, top + 64 * u);
  // center: level + generators
  g.textAlign = 'center';
  const cxm = W / 2;
  g.font = `700 ${16 * u}px ${FONT}`;
  g.fillStyle = '#ffcf4a';
  const label = stations.length > 1 ? `Level ${G.level} · Bauble ${G.si + 1}/${stations.length}` : `Level ${G.level}`;
  g.fillText(label, cxm, top + 12 * u);
  if (s && G.phase === 'fight') {
    const n = s.total,
      sp = 20 * u;
    for (let i = 0; i < n; i++) {
      const x = cxm - ((n - 1) * sp) / 2 + i * sp,
        y = top + 34 * u,
        alive = s.gens[i].hp > 0;
      g.fillStyle = alive ? s.crys.txt : 'rgba(255,255,255,.2)';
      g.beginPath();
      g.moveTo(x, y - 8 * u);
      g.lineTo(x + 6 * u, y);
      g.lineTo(x, y + 8 * u);
      g.lineTo(x - 6 * u, y);
      g.closePath();
      g.fill();
      // a dot under it for each shield generator still protecting it
      const ws = s.gens[i].wards.filter((w) => w.hp > 0);
      g.fillStyle = ws[0]?.c.txt || '#fff';
      ws.forEach((_, k) => {
        g.beginPath();
        g.arc(x + (k - (ws.length - 1) / 2) * 5.5 * u, y + 13 * u, 2 * u, 0, TAU);
        g.fill();
      });
    }
  }
  // the bauble's countdown, also on the bauble itself
  if (s && G.phase === 'fight' && !s.freed) {
    const st = countdownStyle(s);
    g.save();
    g.globalAlpha = st.a;
    g.font = `700 ${15 * u}px ${FONT}`;
    g.fillStyle = st.col;
    g.fillText(
      s.timeUp ? `Time's up · enemies ×2` : `Time ${formatCountdown(s.clock)}`,
      cxm,
      top + (s.wards.length ? 64 : 56) * u,
    );
    g.restore();
  }
  // offscreen arrows: everything that can be destroyed now
  if (s && G.phase === 'fight') {
    for (const gn of s.gens) if (gn.hp > 0 && !guardedGen(gn)) arrowTo(gn.x, gn.y, gn.c.txt);
    for (const w of liveWards(s)) arrowTo(w.x, w.y, w.c.txt);
  }
  if (G.phase === 'exit') arrowTo(exitGate.x, exitGate.y, '#ffcf4a');
  for (const p of pickups) if (p.k === 'weapon') arrowTo(p.x, p.y, WEAPONS[p.w].css);
  // banner
  if (G.banner) {
    const b = G.banner,
      a = Math.min(1, b.t * 4, (b.life - b.t) * 2),
      sc = 1 + 0.25 * Math.max(0, 1 - b.t * 5);
    g.save();
    g.globalAlpha = a;
    g.translate(W / 2, H * 0.3);
    g.scale(sc, sc);
    g.font = `700 ${Math.min(48, 30 * u + W * 0.012)}px ${FONT}`;
    g.textBaseline = 'middle';
    g.fillStyle = '#b3412a';
    g.fillText(b.title, 0, 3);
    g.fillStyle = '#ffcf4a';
    g.fillText(b.title, 0, 0);
    if (b.sub) {
      g.font = `600 ${15 * u}px ${FONT}`;
      g.fillStyle = '#f1e9ff';
      g.fillText(b.sub, 0, 34 * u);
    }
    g.restore();
  }
  if (G.flashT > 0) {
    g.fillStyle = `rgba(255,250,230,${G.flashT * 2})`;
    g.fillRect(0, 0, W, H);
  }
  if (input.mode === 'touch') {
    const b = novaBtn(),
      on = G.bombs > 0 && !nova;
    g.globalAlpha = 0.4; // the button itself is always see-through; only the count badge turns solid when a nova is ready
    const ng = g.createRadialGradient(b.x - 8, b.y - 10, 3, b.x, b.y, b.r);
    ng.addColorStop(0, '#fff3c0');
    ng.addColorStop(1, '#e08a10');
    g.fillStyle = ng;
    g.beginPath();
    g.arc(b.x, b.y, b.r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.7)';
    g.lineWidth = 2;
    g.stroke();
    drawStarIcon(b.x, b.y, b.r * 0.55, '#ffffff');
    g.globalAlpha = on ? 1 : 0.4;
    g.fillStyle = '#c4122f';
    g.beginPath();
    g.arc(b.x + b.r * 0.72, b.y - b.r * 0.72, 11, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `700 13px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(G.bombs), b.x + b.r * 0.72, b.y - b.r * 0.72 + 1);
    g.globalAlpha = 1;
    g.textAlign = 'left';
  }
  // red flash at the screen edges when hit
  if (G.hurtT > 0) {
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(255,30,60,0)');
    vg.addColorStop(1, `rgba(255,30,60,${(0.55 * G.hurtT) / 0.45})`);
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }
  // controls
  if (input.mode === 'touch') {
    drawStick(input.joy, 30 + JR + 20, H - JR - 40, 'Hold to steer', '#fffbe8', '#ffb52e', '#ffcf4a', P.th);
    drawStick(
      input.aim,
      ...AIM_GHOST(),
      'Hold to shoot',
      '#ffd0d8',
      '#e0213f',
      '#ff6d86',
      input.aim.id !== null ? 1 : 0,
    );
  } else if (input.mode === 'mouse' && input.mx !== null && G.state === 'play' && !G.paused) {
    const x = input.mx,
      y = input.my;
    g.strokeStyle = 'rgba(255,240,200,.9)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, y, 10, 0, TAU);
    g.stroke();
    g.beginPath();
    g.moveTo(x - 16, y);
    g.lineTo(x - 6, y);
    g.moveTo(x + 6, y);
    g.lineTo(x + 16, y);
    g.moveTo(x, y - 16);
    g.lineTo(x, y - 6);
    g.moveTo(x, y + 6);
    g.lineTo(x, y + 16);
    g.stroke();
  }
}
function drawStick(j, gx, gy, label, c0, c1, ringCol, ringVal) {
  const on = j.id !== null,
    [rx, ry] = restPos(j, gx, gy, j === input.joy),
    bx = on ? j.bx : rx,
    by = on ? j.by : ry;
  g.globalAlpha = on ? 1 : 0.4;
  g.fillStyle = 'rgba(255,255,255,.08)';
  g.strokeStyle = 'rgba(255,255,255,.35)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(bx, by, JR, 0, TAU);
  g.fill();
  g.stroke();
  let kx = bx,
    ky = by;
  if (on) {
    const dx = j.x - j.bx,
      dy = j.y - j.by,
      d = hyp(dx, dy),
      m = Math.min(d, JR);
    if (d > 0) {
      kx = bx + (dx / d) * m;
      ky = by + (dy / d) * m;
    }
    if (ringVal > 0) {
      g.strokeStyle = ringCol;
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(bx, by, JR + 7, -PI / 2, -PI / 2 + TAU * ringVal);
      g.stroke();
    }
  }
  const kg = g.createRadialGradient(kx - 6, ky - 6, 2, kx, ky, 28);
  kg.addColorStop(0, c0);
  kg.addColorStop(1, c1);
  g.fillStyle = kg;
  g.beginPath();
  g.arc(kx, ky, 26, 0, TAU);
  g.fill();
  if (!on) {
    g.font = `600 13px ${FONT}`;
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.fillText(label, bx, by - JR - 14);
  }
  g.globalAlpha = 1;
}
function arrowTo(wx, wy, col) {
  const sx = (wx - cam.x) * Z + W / 2,
    sy = (wy - cam.y) * Z + H / 2,
    m = 28;
  if (sx > m && sx < W - m && sy > m + 50 && sy < H - m) return;
  const cx = W / 2,
    cy = H / 2,
    dx = sx - cx,
    dy = sy - cy;
  const k = Math.min((W / 2 - m) / Math.abs(dx || 1e-6), (H / 2 - m - 26) / Math.abs(dy || 1e-6));
  const ax = cx + dx * k,
    ay = cy + dy * k,
    a = Math.atan2(dy, dx);
  g.save();
  g.translate(ax, ay);
  g.rotate(a);
  g.fillStyle = col;
  g.globalAlpha = 0.75 + 0.25 * Math.sin(G.t * 6);
  g.beginPath();
  g.moveTo(14, 0);
  g.lineTo(-8, -10);
  g.lineTo(-4, 0);
  g.lineTo(-8, 10);
  g.closePath();
  g.fill();
  g.restore();
  g.globalAlpha = 1;
}

// ---------- Christmas tree galaxy ----------
let TREE = null,
  treeParts = [];
const ROW_V = [0.93, 0.79, 0.65, 0.5, 0.35, 0.2];
const TIERS = [
  [0, 0.4, 0.03, 0.2],
  [0.28, 0.7, 0.08, 0.3],
  [0.56, 1, 0.12, 0.4],
];
function halfW(v) {
  let w = 0;
  for (const [a, b, w0, w1] of TIERS) if (v >= a && v <= b) w = Math.max(w, w0 + ((v - a) / (b - a)) * (w1 - w0));
  return w;
}
function buildTree() {
  const side = W / H > 1.1;
  const area = side ? { x: 0, y: 0, w: W - Math.min(400, W * 0.4) - 16, h: H } : { x: 0, y: 0, w: W, h: H * 0.64 };
  const Th = Math.min(area.h * 0.8, (area.w * 0.9) / 0.8),
    cx = area.x + area.w / 2,
    apex = area.y + (area.h - Th * 1.08) / 2 + Th * 0.06;
  const P2 = (u, v) => [cx + u * Th, apex + v * Th];
  const c = mk(W, H),
    x = c.getContext('2d');
  x.drawImage(nebula, 0, 0, W, H);
  x.fillStyle = 'rgba(5,2,20,.45)';
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'lighter';
  const rr = mulberry(2512);
  // tree silhouette: three glowing green tiers and a warm trunk
  const soft = (c3) => {
    const k = mk(64, 64),
      q = k.getContext('2d'),
      gr = q.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${c3},.9)`);
    gr.addColorStop(1, `rgba(${c3},0)`);
    q.fillStyle = gr;
    q.fillRect(0, 0, 64, 64);
    return k;
  };
  x.globalCompositeOperation = 'source-over';
  const [tx0, ty0] = P2(-0.035, 1),
    [tx1, ty1] = P2(0.035, 1.075);
  let gr = x.createLinearGradient(0, ty0, 0, ty1);
  gr.addColorStop(0, 'rgba(160,80,30,.75)');
  gr.addColorStop(1, 'rgba(90,40,20,.4)');
  x.fillStyle = gr;
  x.fillRect(tx0, ty0 - 4, tx1 - tx0, ty1 - ty0);
  for (let ti = TIERS.length - 1; ti >= 0; ti--) {
    const [ta, tb, w0, w1] = TIERS[ti],
      [ax, ay] = P2(-w0, ta),
      [bx, by] = P2(-w1, tb),
      [cx2] = P2(w1, tb),
      [dx] = P2(w0, ta),
      [mx, my] = P2(0, tb + 0.035);
    x.beginPath();
    x.moveTo(ax, ay);
    x.lineTo(dx, ay);
    x.lineTo(cx2, by);
    x.quadraticCurveTo(mx, my, bx, by);
    x.closePath();
    gr = x.createLinearGradient(0, ay, 0, by);
    gr.addColorStop(0, 'rgba(40,150,110,.55)');
    gr.addColorStop(1, 'rgba(10,80,70,.6)');
    x.fillStyle = gr;
    x.fill();
    x.strokeStyle = 'rgba(140,255,190,.35)';
    x.lineWidth = 3;
    x.stroke();
  }
  x.globalCompositeOperation = 'lighter';
  const greens = [
    [40, 200, 120],
    [30, 170, 150],
    [90, 230, 140],
    [20, 130, 120],
  ].map(soft);
  for (let i = 0; i < 220; i++) {
    const v = rr(),
      hw = halfW(v),
      u = (rr() * 2 - 1) * hw * 0.85,
      [px, py] = P2(u, v),
      r = Th * (0.03 + rr() * 0.05);
    x.globalAlpha = 0.12;
    x.drawImage(greens[(rr() * 4) | 0], px - r, py - r, r * 2, r * 2);
  }
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'source-over';
  const stars = [];
  for (let i = 0; i < 700; i++) {
    // stars denser at the edges of each tier
    const v = rr(),
      hw = halfW(v),
      u = (rr() < 0.5 ? -1 : 1) * hw * Math.sqrt(rr()),
      [px, py] = P2(u, v);
    stars.push({
      x: px,
      y: py,
      s: 0.8 + rr() * 1.8,
      ph: rr() * TAU,
      sp: 1 + rr() * 3,
      c: rr() < 0.75 ? '#b8ffd8' : rr() < 0.5 ? '#ffffff' : '#ffd6f2',
    });
  }
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 40; i++) {
      // golden garlands
      const f = i / 39,
        v = 0.25 + k * 0.19 + f * 0.13,
        hw = halfW(v),
        [px, py] = P2((f * 2 - 1) * hw * 0.92, v);
      stars.push({ x: px, y: py, s: 1.6, ph: i * 0.5, sp: 3, c: '#ffd86b', gold: true });
    }
  const slots = [];
  const r = Th * 0.04;
  TREE_ROWS.forEach((n, ri) => {
    const v = ROW_V[ri],
      hw = halfW(v) * 0.82;
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : -hw + (2 * hw * i) / (n - 1),
        [px, py] = P2(u, v);
      slots.push({ x: px, y: py });
    }
  });
  const sprites = {};
  TREE = { W, H, c, stars, slots, r, apex: P2(0, -0.03), Th, sprites };
}
function treeSprite(L) {
  const k = lastLook(L),
    key = k.hue + k.pat;
  return TREE.sprites[key] || (TREE.sprites[key] = makeBall(k.hue, k.pat, 64));
}
function updateTree(dt) {
  G.treeT += dt;
  for (let i = treeParts.length - 1; i >= 0; i--) {
    const p = treeParts[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
    if (p.life <= 0) treeParts.splice(i, 1);
  }
  if (!TREE || TREE.W !== W || TREE.H !== H) return;
  const idx = Math.min(TREE_SLOTS, G.level) - 1,
    sl = TREE.slots[idx],
    final = G.level >= TREE_SLOTS;
  if (!G.treeLit && G.treeT > 0.9) {
    G.treeLit = true;
    SFX.chime();
    for (let i = 0; i < 40; i++) {
      const a = rand(0, TAU),
        v = rand(40, 220);
      treeParts.push({
        x: sl.x,
        y: sl.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: rand(0.6, 1.4),
        max: 1.4,
        s: rand(6, 14),
        c: pick([COL.gold, COL.white, COL.pink, COL.cyan]),
      });
    }
    if (final) setTimeout(() => SFX.gate(), 1500);
  }
  if (final && G.treeT > 2.6 && Math.random() < dt * 30) {
    const a = rand(0, TAU),
      v = rand(60, 300);
    treeParts.push({
      x: TREE.apex[0],
      y: TREE.apex[1],
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: rand(0.8, 1.6),
      max: 1.6,
      s: rand(6, 12),
      c: pick([COL.gold, COL.white, COL.red, COL.green]),
    });
  }
  if (!G.treeCard && G.treeT > (final ? 3.6 : 2.6)) showWinCard();
}
function drawTreeStar(x, y, R, lit) {
  g.save();
  g.translate(x, y);
  if (lit) {
    g.globalCompositeOperation = 'lighter';
    dg(glow([255, 210, 100]), 0, 0, R * 4 + Math.sin(G.t * 3) * R * 0.4);
    g.globalCompositeOperation = 'source-over';
  }
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? R * 0.42 : R,
      a = -PI / 2 + (i * PI) / 5;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  if (lit) {
    g.fillStyle = '#ffd34a';
    g.fill();
    g.strokeStyle = '#fff3b8';
    g.lineWidth = 2;
    g.stroke();
  } else {
    g.strokeStyle = 'rgba(255,220,140,.45)';
    g.lineWidth = 2;
    g.setLineDash([4, 5]);
    g.stroke();
    g.setLineDash([]);
  }
  g.restore();
}
function drawTree() {
  if (!TREE || TREE.W !== W || TREE.H !== H) buildTree();
  const T = TREE,
    t = G.treeT,
    filled = Math.min(TREE_SLOTS, G.level),
    idx = filled - 1,
    sl = T.slots[idx],
    final = G.level >= TREE_SLOTS;
  // zoom out from the freshly restored bauble to the whole tree
  const k = clamp((t - 0.2) / 2, 0, 1),
    e = 1 - (1 - k) ** 3,
    z = 1 + 3.2 * (1 - e);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = '#07031a';
  g.fillRect(0, 0, W, H);
  const ox = W / 2 - lerp(sl.x, W / 2, e) * z,
    oy = H / 2 - lerp(sl.y, H / 2, e) * z;
  g.setTransform(DPR * z, 0, 0, DPR * z, DPR * ox, DPR * oy);
  g.drawImage(T.c, 0, 0, W, H);
  for (const s of T.stars) {
    const a = 0.45 + 0.55 * Math.sin(G.t * s.sp + s.ph);
    g.globalAlpha = s.gold ? 0.6 + 0.4 * a : a;
    g.fillStyle = s.c;
    g.fillRect(s.x, s.y, s.s, s.s);
  }
  g.globalAlpha = 1;
  drawTreeStar(T.apex[0], T.apex[1], T.r * 1.5, final && t > 2.4);
  const lit = G.treeLit;
  T.slots.forEach((p, i) => {
    if (i < idx || (i === idx && lit)) {
      const spr = treeSprite(i + 1),
        sc = T.r / spr.R,
        pop = i === idx ? 1 + 0.35 * Math.max(0, 1 - (t - 0.9) * 3) : 1;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.5;
      dg(glow([255, 220, 150]), p.x, p.y, T.r * 2.2 * pop);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      const s2 = sc * pop;
      g.drawImage(spr.c, p.x - spr.cx * s2, p.y - spr.cy * s2, spr.w * s2, spr.h * s2);
    } else if (i === idx) {
      const spr = treeSprite(i + 1),
        sc = T.r / spr.R;
      g.globalAlpha = 0.55;
      g.drawImage(spr.c, p.x - spr.cx * sc, p.y - spr.cy * sc, spr.w * sc, spr.h * sc);
      g.globalAlpha = 0.5;
      g.fillStyle = '#140a30';
      g.beginPath();
      g.arc(p.x, p.y, T.r, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
    } else {
      g.strokeStyle = 'rgba(255,255,255,.28)';
      g.lineWidth = 1.5;
      g.setLineDash([3, 4]);
      g.beginPath();
      g.arc(p.x, p.y, T.r * 0.8, 0, TAU);
      g.stroke();
      g.setLineDash([]);
    }
  });
  g.globalCompositeOperation = 'lighter';
  for (const p of treeParts) {
    g.globalAlpha = Math.min(1, (p.life / p.max) * 1.5);
    dg(glow(p.c), p.x, p.y, p.s);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (e > 0.7) {
    g.globalAlpha = (e - 0.7) / 0.3;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.font = `700 ${18 * U}px ${FONT}`;
    g.fillStyle = '#ffcf4a';
    const cxT = W / H > 1.1 ? (W - Math.min(400, W * 0.4) - 16) / 2 : W / 2;
    g.fillText(final ? 'The Christmas galaxy is saved!' : `Christmas galaxy · ${filled} of ${TREE_SLOTS}`, cxT, 14 * U);
    g.globalAlpha = 1;
  }
}
function draw() {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (G.state === 'tree' || (G.state === 'win' && G.treeCard)) {
    drawTree();
    return;
  }
  drawBackground();
  worldT();
  drawArenaEdge();
  for (const s of stations) {
    if (Math.abs(s.x - cam.x) < W / Z + 600 && Math.abs(s.y - cam.y) < H / Z + 600) drawStation(s);
  }
  for (const p of pickups) drawPickup(p);
  for (const e of enemies) drawEnemy(e);
  drawBullets();
  drawNova();
  if (G.state === 'play' || G.state === 'win') drawPlayer();
  drawParts();
  if (G.state === 'play') drawHUD();
}

// ---------- loop ----------
let last = performance.now();
// ---------- star nova: limited special weapon ----------
let nova = null;
const NOVA_TIME = 1.2;
// the nova button always sits just above the right (aim) stick, wherever that stick currently is
const AIM_GHOST = () => [W - JR - 50, H - JR - 40];
function novaBtn() {
  const k = input.aim,
    [gx, gy] = restPos(k, ...AIM_GHOST(), false),
    bx = k.id !== null ? k.bx : gx,
    by = k.id !== null ? k.by : gy;
  return { x: clamp(bx, 44, W - 44), y: Math.max(76, by - JR - 84), r: 32 };
}
function drawStarIcon(x, y, R, col) {
  g.fillStyle = col;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? R * 0.42 : R,
      a = -PI / 2 + (i * PI) / 5;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
}
function fireNova() {
  if (G.state !== 'play' || G.paused || P.dead || nova || G.bombs <= 0 || G.phase === 'done') return;
  G.bombs--;
  nova = { x: P.x, y: P.y, r: 0, t: 0 };
  P.inv = Math.max(P.inv, HIT_INVINCIBILITY); // same protection as after a hit, from the very first moment
  shake = 28;
  G.flashT = 0.22;
  SFX.nova();
  sparks(P.x, P.y, 40, COL.gold, 500, 16, 0.8);
  confetti(P.x, P.y, 40, 500);
}
function updateNova(dt) {
  if (!nova) return;
  nova.t += dt;
  nova.r += (1500 + nova.t * 1500) * dt;
  // everything the wave touches is wiped
  for (const e of enemies) if (e.hp > 0 && hyp(e.x - nova.x, e.y - nova.y) < nova.r + e.r) e.hp = 0;
  for (let i = eb.length - 1; i >= 0; i--) {
    const b = eb[i];
    if (hyp(b.x - nova.x, b.y - nova.y) < nova.r) {
      sparks(b.x, b.y, 2, COL.gold, 80, 8, 0.3);
      eb[i] = eb[eb.length - 1];
      eb.pop();
    }
  }
  if (nova.t >= NOVA_TIME) {
    for (const e of enemies) e.hp = 0;
    eb = [];
    nova = null;
  } // and whatever it didn't reach is destroyed anyway
}
function drawNova() {
  if (!nova) return;
  const f = 1 - nova.t / NOVA_TIME,
    r = nova.r;
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.12 * f;
  g.fillStyle = '#fff4d0';
  g.beginPath();
  g.arc(nova.x, nova.y, r, 0, TAU);
  g.fill();
  g.globalAlpha = 0.35 * f;
  g.strokeStyle = '#ffd36a';
  g.lineWidth = 70;
  g.beginPath();
  g.arc(nova.x, nova.y, Math.max(1, r - 20), 0, TAU);
  g.stroke();
  g.globalAlpha = 0.7 * f;
  g.strokeStyle = '#9fe8ff';
  g.lineWidth = 22;
  g.beginPath();
  g.arc(nova.x, nova.y, r, 0, TAU);
  g.stroke();
  g.globalAlpha = f;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(nova.x, nova.y, r, 0, TAU);
  g.stroke();
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}
// ---------- gamepad ----------
const pad = { mx: 0, my: 0, mm: 0, ax: 0, ay: 0, am: 0, fire: false, prev: {} };
function pollPad() {
  let gp = null;
  try {
    for (const q of navigator.getGamepads ? navigator.getGamepads() : [])
      if (q && q.connected) {
        gp = q;
        break;
      }
  } catch (e) {}
  if (!gp) {
    pad.mm = pad.am = 0;
    pad.fire = false;
    return;
  }
  const dz = (x, y, d) => {
    const m = hyp(x, y);
    if (m < d) return [0, 0, 0];
    const k = Math.min(1, (m - d) / (1 - d));
    return [(x / m) * k, (y / m) * k, k];
  };
  [pad.mx, pad.my, pad.mm] = dz(gp.axes[0] || 0, gp.axes[1] || 0, 0.18);
  [pad.ax, pad.ay, pad.am] = dz(gp.axes[2] || 0, gp.axes[3] || 0, 0.25);
  const b = (i) => {
    const q = gp.buttons[i];
    return !!q && (q.pressed || q.value > 0.4);
  };
  const edge = (i) => {
    const now = b(i),
      was = pad.prev[i];
    pad.prev[i] = now;
    return now && !was;
  };
  const ov = document.querySelector('.ov.on');
  pad.fire = pad.am > 0.35 || b(7) || b(5) || (!ov && b(0));
  if (pad.mm > 0 || pad.am > 0 || gp.buttons.some((q) => q && q.pressed)) setMode('pad');
  if (edge(9) && G.state === 'play') togglePause();
  if (edge(1)) fireNova();
  if (edge(0) && ov) {
    const btn = [...ov.querySelectorAll('button')].find((x) => x.offsetParent !== null);
    if (btn) btn.click();
  }
}
window.addEventListener('gamepadconnected', () => setMode('pad'));
function frame(now) {
  pollPad();
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.05) dt = 0.05;
  if (dt > 0) {
    const steps = dt > 0.025 ? 2 : 1;
    for (let i = 0; i < steps; i++) update(dt / steps);
  }
  music(G.state === 'play' && !G.paused);
  draw();
  requestAnimationFrame(frame);
}
function start(data) {
  window.addEventListener('resize', resize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();
  buildLevel(1);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {});
  requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
}
window.__bauble = {
  decoFind: () => {
    const want = G.level === 2 ? 'blackhole' : 'nebula',
      d = DECO.find((q) => q.kind === want);
    if (!d) return null;
    P.x = cam.x = d.x / d.f;
    P.y = cam.y = d.y / d.f;
    P.inv = 99;
    return [want, Math.round(d.x), Math.round(d.y)];
  },
  decoTest: (k, h) => makeDeco(k, h).toDataURL(),
  bgInfo: () => ({
    far: FAR.length,
    deco: DECO.length,
    fx: FAR.slice(0, 5).map((p) => [Math.round(p.x), Math.round(p.y), p.f]),
    cam: [Math.round(cam.x), Math.round(cam.y)],
    BASE,
  }),
  spawnTest: (t, at) => spawnEnemy(t, ST(), at || { x: P.x + rand(-500, 500), y: P.y + rand(-300, 300) }),
  ebCount: () => eb.length,
  view: () => ({ W, H }),
  get Z() {
    return Z;
  },
  get lastViewSpawn() {
    return lastViewSpawn;
  },
  enemyShotTest: (x, y, a, sp) => enemyShot(x, y, a, sp, COL.pink, 7),
  G,
  P,
  get stations() {
    return stations;
  },
  get enemies() {
    return enemies;
  },
  input,
  startLevel,
  audioInfo,
  cam,
  killGen,
  killWard,
  shootPlayer,
  get pb() {
    return pb;
  },
  get pickups() {
    return pickups;
  },
  takeWeapon,
  spawnPowerup,
};
start();
registerServiceWorker();
