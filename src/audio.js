// Procedural Web Audio: sound effects and the jingle-bell background music.
// Nothing is loaded from files; every sound is synthesised on the fly.
import { pick } from './lib/math.js';

let AC = null,
  master,
  sfxG,
  musG,
  noiseBuf,
  thrustG,
  muted = false;
export function initAudio() {
  if (AC) {
    if (AC.state === 'suspended') AC.resume();
    return;
  }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(AC.destination);
    sfxG = AC.createGain();
    sfxG.gain.value = 0.9;
    sfxG.connect(master);
    musG = AC.createGain();
    musG.gain.value = 0.5;
    musG.connect(master);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = AC.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const bp = AC.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 380;
    bp.Q.value = 0.7;
    thrustG = AC.createGain();
    thrustG.gain.value = 0;
    src.connect(bp);
    bp.connect(thrustG);
    thrustG.connect(sfxG);
    src.start();
    if (AC.state === 'suspended') AC.resume();
  } catch (e) {
    AC = null;
  }
}
function tone(type, f0, f1, dur, vol, delay = 0, dest = sfxG) {
  if (!AC || muted) return;
  const t = AC.currentTime + delay,
    o = AC.createOscillator(),
    gn = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  gn.gain.setValueAtTime(0.0001, t);
  gn.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn);
  gn.connect(dest);
  o.start(t);
  o.stop(t + dur + 0.03);
}
function noise(dur, vol, f0, f1, type = 'lowpass', delay = 0) {
  if (!AC || muted) return;
  const t = AC.currentTime + delay,
    s = AC.createBufferSource(),
    f = AC.createBiquadFilter(),
    gn = AC.createGain();
  s.buffer = noiseBuf;
  f.type = type;
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  gn.gain.setValueAtTime(vol, t);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f);
  f.connect(gn);
  gn.connect(sfxG);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.03);
}
function bell(f, delay, vol, dest = sfxG) {
  tone('sine', f, 0, 1.3, vol, delay, dest);
  tone('sine', f * 2.01, 0, 0.5, vol * 0.3, delay, dest);
  tone('triangle', f * 3, 0, 0.2, vol * 0.1, delay, dest);
}
let lastShotSnd = 0,
  lastLaserSnd = 0;
export const SFX = {
  shoot() {
    const n = performance.now();
    if (n - lastShotSnd < 70) return;
    lastShotSnd = n;
    tone('square', 1250, 560, 0.05, 0.025);
  },
  hit() {
    noise(0.07, 0.1, 3500, 900);
  },
  field() {
    tone('triangle', 240, 700, 0.07, 0.035);
  },
  boom() {
    noise(0.45, 0.3, 1600, 80);
    tone('sine', 150, 40, 0.35, 0.22);
  },
  big() {
    noise(1.1, 0.45, 2400, 60);
    tone('sine', 110, 28, 0.9, 0.32);
  },
  hurt() {
    tone('sawtooth', 380, 80, 0.28, 0.1);
    noise(0.15, 0.15, 2000, 300);
  },
  pick() {
    tone('sine', 1400, 2100, 0.06, 0.04);
  },
  laser() {
    const n = performance.now();
    if (n - lastLaserSnd < 85) return;
    lastLaserSnd = n;
    tone('sawtooth', 150 + Math.random() * 30, 130, 0.1, 0.022);
    noise(0.09, 0.03, 5000, 3000);
  },
  missile() {
    tone('triangle', 500, 1200, 0.12, 0.035);
    noise(0.15, 0.05, 1800, 600);
  },
  gift() {
    [0, 4, 7].forEach((s, i) => tone('triangle', 880 * 2 ** (s / 12), 0, 0.2, 0.06, i * 0.06));
  },
  eshot() {
    tone('sine', 700, 260, 0.13, 0.025);
  },
  dash() {
    tone('sawtooth', 200, 900, 0.18, 0.04);
  },
  chime() {
    [0, 4, 7, 12, 16, 19, 24, 28].forEach((s, i) => bell(523.25 * 2 ** (s / 12), i * 0.085, 0.09));
    noise(1.4, 0.05, 7000, 11000, 'highpass');
  },
  gate() {
    [0, 7, 12, 16, 19, 24].forEach((s, i) => bell(392 * 2 ** (s / 12), i * 0.12, 0.1));
  },
  nova() {
    noise(1.6, 0.5, 4000, 60);
    tone('sine', 220, 30, 1.3, 0.35);
    [0, 7, 12, 19].forEach((s2, i) => bell(392 * 2 ** (s2 / 12), 0.05 + i * 0.04, 0.08));
  },
  die() {
    noise(1.2, 0.4, 3000, 50);
    tone('sawtooth', 300, 30, 1, 0.15);
  },
};
const MUS = { next: 0, step: 0 };
const CHORDS = [
  [0, 4, 7],
  [-3, 0, 4],
  [-7, -3, 0],
  [-5, -1, 2],
];
const ARP = [0, 1, 2, 1, 2, 1, 0, 2];
/** Schedules the next bars of the background music; call every frame. */
export function music(active) {
  if (!AC || muted || !active) return;
  const now = AC.currentTime;
  if (MUS.next < now) MUS.next = now + 0.05;
  while (MUS.next < now + 0.3) {
    const s = MUS.step,
      ch = CHORDS[(s >> 3) % 4],
      d = MUS.next - now,
      root = 261.63;
    const f = (k) => root * 2 ** (k / 12);
    if (s % 8 === 0) tone('sine', f(ch[0] - 24), 0, 1.9, 0.09, d, musG);
    if (s % 8 === 4) tone('sine', f(ch[2] - 24), 0, 0.9, 0.06, d, musG);
    bell(f(ch[ARP[s % 8]] + 12), d, 0.018, musG);
    if (s % 2 === 0 && Math.random() < 0.55) bell(f(pick(ch) + 24 + (Math.random() < 0.3 ? 2 : 0)), d, 0.012, musG);
    MUS.next += 0.25;
    MUS.step++;
  }
}

export const isMuted = () => muted;
export function setMuted(m) {
  muted = !!m;
  if (master) master.gain.value = muted ? 0 : 0.8;
}
/** Engine hum volume from the rocket's thrust (0 to 1). */
export function setThrust(v) {
  if (thrustG) thrustG.gain.setTargetAtTime(v * 0.09, AC.currentTime, 0.05);
}
