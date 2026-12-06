// Procedural score and ambience with WebAudio: no audio files, nothing to license, tiny download.
import type { SetId } from '../../engine/types';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let ambience: { gain: GainNode; stop: () => void } | null = null;
let current: SetId | null = null;
let muted = (() => { try { return localStorage.getItem('naanime.muted') === '1'; } catch { return false; } })();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem('naanime.muted', m ? '1' : '0'); } catch { /* storage off */ }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.2);
}

/** Must run inside a user gesture (a tap) — browsers block audio until then. */
export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function noiseBuffer(c: AudioContext, brown: boolean) {
  const len = c.sampleRate * 4, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
  return b;
}

const SETS: Record<SetId, { brown: boolean; filter: number; q: number; level: number; lfo: number; drone: number[]; tick?: boolean }> = {
  gatehouse: { brown: true, filter: 520, q: 0.7, level: 0.55, lfo: 0.12, drone: [73.42, 110, 146.83] },   // wind + sea, D minor
  harbour: { brown: true, filter: 380, q: 0.9, level: 0.5, lfo: 0.09, drone: [65.41, 98, 155.56] },       // fog, C minor
  clockshop: { brown: true, filter: 220, q: 1.2, level: 0.28, lfo: 0.05, drone: [61.74, 92.5, 123.47], tick: true },
  sky: { brown: false, filter: 1400, q: 0.5, level: 0.22, lfo: 0.3, drone: [82.41, 123.47, 185] },       // rushing air, E
  margin: { brown: false, filter: 3000, q: 0.3, level: 0.1, lfo: 0.0, drone: [55, 58.27] },                // static, dissonant
};

export function playAmbience(set: SetId) {
  if (!ctx || !master || current === set) return;
  current = set;
  const c = ctx, s = SETS[set], now = c.currentTime;
  if (ambience) { const old = ambience; old.gain.gain.setTargetAtTime(0, now, 0.6); setTimeout(old.stop, 3000); }
  const gain = c.createGain(); gain.gain.value = 0; gain.connect(master);
  gain.gain.setTargetAtTime(1, now, 1.2);
  const nodes: AudioScheduledSourceNode[] = [];

  const src = c.createBufferSource(); src.buffer = noiseBuffer(c, s.brown); src.loop = true;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = s.filter; f.Q.value = s.q;
  const ng = c.createGain(); ng.gain.value = s.level;
  src.connect(f).connect(ng).connect(gain); src.start(); nodes.push(src);
  if (s.lfo) { // swells, like waves or gusts
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = s.lfo; lg.gain.value = s.level * 0.6;
    lfo.connect(lg).connect(ng.gain); lfo.start(); nodes.push(lfo);
  }
  for (const [i, hz] of s.drone.entries()) { // slow pad
    const o = c.createOscillator(), og = c.createGain(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = hz; o.detune.value = (i - 1) * 6;
    og.gain.value = 0.045 / (i + 1); o.connect(og).connect(gain); o.start(); nodes.push(o);
  }
  let timer: number | undefined;
  if (s.tick) timer = window.setInterval(() => click(0.05, 2400), 1000);
  ambience = { gain, stop: () => { nodes.forEach(n => { try { n.stop(); } catch { /* already stopped */ } }); if (timer) clearInterval(timer); gain.disconnect(); } };
}

function click(vol: number, hz: number) {
  if (!ctx || !master) return;
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.frequency.value = hz; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.06);
}

function tone(freqs: number[], dur: number, vol: number, type: OscillatorType = 'sine') {
  if (!ctx || !master) return;
  const t = ctx.currentTime;
  freqs.forEach((hz, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = type; o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t + i * 0.06); g.gain.exponentialRampToValueAtTime(vol, t + i * 0.06 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.06 + dur);
    o.connect(g).connect(master!); o.start(t + i * 0.06); o.stop(t + i * 0.06 + dur + 0.05);
  });
}

export const sfx = {
  choicesAppear: () => tone([587.33, 880], 1.2, 0.05),
  choose: () => tone([440, 659.25], 0.9, 0.06, 'triangle'),
  heartbeat: () => { tone([55], 0.18, 0.25); setTimeout(() => tone([50], 0.2, 0.18), 180); },
  remember: () => tone([392, 523.25, 783.99], 1.6, 0.04),
  power: () => tone([220, 330, 440, 660], 1.4, 0.05, 'sawtooth'),
  titleHit: () => tone([73.42, 110, 146.83, 220], 3.2, 0.06),
};

// first-person sounds
export const sfx3d = {
  step: () => { if (!ctx || !master) return; const c = ctx, t = c.currentTime, n = c.createBufferSource(); n.buffer = noiseBuffer(c, true); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; const g = c.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); n.connect(f).connect(g).connect(master); n.start(t, Math.random() * 2); n.stop(t + 0.13); },
  shoot: () => tone([660, 990], 0.25, 0.04, 'triangle'),
  hit: () => tone([110, 70], 0.35, 0.12, 'sawtooth'),
  kill: () => { tone([300, 200, 120], 0.6, 0.06, 'square'); },
  freeze: () => tone([880, 660, 440, 330], 1.6, 0.05),
  violet: () => tone([392, 466.16, 587.33, 783.99], 1.4, 0.05, 'sawtooth'),
  gravity: () => tone([55, 82.4, 110], 1.0, 0.18, 'sawtooth'),
  fold: () => tone([1200, 600, 300], 0.4, 0.06, 'sine'),
  clue: () => tone([523.25, 659.25, 783.99, 1046.5], 1.2, 0.04),
};
