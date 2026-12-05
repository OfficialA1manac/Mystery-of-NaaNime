// Procedural, animated backdrops for each set. Pure canvas 2D: no image assets, runs on any phone.
import type { SetId } from '../../engine/types';

type Ctx = CanvasRenderingContext2D;

// deterministic pseudo-random so layouts don't jump between frames
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function sky(ctx: Ctx, w: number, h: number, top: string, mid: string, bottom: string) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bottom);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}

function stars(ctx: Ctx, w: number, h: number, t: number, n: number, maxY: number) {
  for (let i = 0; i < n; i++) {
    const x = rnd(i) * w, y = rnd(i + 99) * h * maxY, tw = 0.5 + 0.5 * Math.sin(t * (0.6 + rnd(i + 7) * 1.4) + i);
    ctx.fillStyle = `rgba(220,230,255,${0.25 + 0.6 * tw * rnd(i + 3)})`;
    const s = rnd(i + 5) < 0.08 ? 2 : 1;
    ctx.fillRect(x, y, s * (w / 700 + 0.6), s * (w / 700 + 0.6));
  }
}

function glow(ctx: Ctx, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function fog(ctx: Ctx, w: number, h: number, t: number, y0: number, color: string, bands = 4) {
  for (let i = 0; i < bands; i++) {
    const y = h * (y0 + i * 0.07) + Math.sin(t * 0.2 + i) * h * 0.01;
    const off = ((t * (8 + i * 4)) % (w * 2)) - w;
    const g = ctx.createLinearGradient(0, y - h * 0.06, 0, y + h * 0.06);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.save(); ctx.translate(off * 0.2, 0); ctx.fillRect(-w, y - h * 0.06, w * 3, h * 0.12); ctx.restore();
  }
}

function lighthouseBeam(ctx: Ctx, lx: number, ly: number, w: number, h: number, t: number, strength = 1) {
  const a = Math.sin(t * 0.55) * 1.3 + Math.PI; // sweeps left and right across the sea
  const len = w * 1.6, spread = 0.09;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, len);
  g.addColorStop(0, `rgba(170,215,255,${0.55 * strength})`); g.addColorStop(1, 'rgba(170,215,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(lx, ly);
  ctx.lineTo(lx + Math.cos(a - spread) * len, ly + Math.sin(a - spread) * len * 0.25);
  ctx.lineTo(lx + Math.cos(a + spread) * len, ly + Math.sin(a + spread) * len * 0.25);
  ctx.closePath(); ctx.fill();
  // five-point star glint at the lamp
  ctx.translate(lx, ly); ctx.rotate(t * 0.3);
  ctx.fillStyle = `rgba(230,245,255,${0.9 * strength})`;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const r = (i % 2 ? 0.4 : 1) * h * 0.022; const an = (i / 10) * Math.PI * 2 - Math.PI / 2; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); }
  ctx.fill();
  ctx.restore();
  glow(ctx, lx, ly, h * 0.12, `rgba(160,210,255,${0.45 * strength})`);
}

function sea(ctx: Ctx, w: number, h: number, t: number, y0: number) {
  const g = ctx.createLinearGradient(0, h * y0, 0, h);
  g.addColorStop(0, '#0c1a2e'); g.addColorStop(1, '#03070e');
  ctx.fillStyle = g; ctx.fillRect(0, h * y0, w, h * (1 - y0));
  ctx.strokeStyle = 'rgba(140,180,230,0.10)'; ctx.lineWidth = 1;
  for (let i = 0; i < 18; i++) {
    const y = h * y0 + (i * i) * h * 0.0018 + 4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 12) ctx.lineTo(x, y + Math.sin(x * 0.02 + t * (0.6 + i * 0.05) + i) * (1 + i * 0.25));
    ctx.stroke();
  }
}

function gatehouse(ctx: Ctx, w: number, h: number, t: number) {
  sky(ctx, w, h, '#020511', '#0a1730', '#0b1424');
  stars(ctx, w, h, t, 140, 0.6);
  sea(ctx, w, h, t, 0.66);
  // cliffs
  ctx.fillStyle = '#04070d';
  ctx.beginPath(); ctx.moveTo(w * 0.62, h); ctx.lineTo(w * 0.7, h * 0.6); ctx.lineTo(w * 0.86, h * 0.56); ctx.lineTo(w, h * 0.58); ctx.lineTo(w, h); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, h * 0.78); ctx.lineTo(w * 0.18, h * 0.74); ctx.lineTo(w * 0.32, h * 0.86); ctx.lineTo(w * 0.3, h); ctx.lineTo(0, h); ctx.fill();
  // lighthouse
  const lx = w * 0.82, ly = h * 0.3;
  ctx.fillStyle = '#0b111c';
  ctx.beginPath(); ctx.moveTo(lx - w * 0.028, h * 0.57); ctx.lineTo(lx - w * 0.017, ly + h * 0.03); ctx.lineTo(lx + w * 0.017, ly + h * 0.03); ctx.lineTo(lx + w * 0.028, h * 0.57); ctx.fill();
  ctx.fillStyle = '#16202f'; ctx.fillRect(lx - w * 0.024, ly, w * 0.048, h * 0.03);
  lighthouseBeam(ctx, lx, ly + h * 0.012, w, h, t);
  fog(ctx, w, h, t, 0.6, 'rgba(90,120,170,0.10)');
}

function harbour(ctx: Ctx, w: number, h: number, t: number) {
  sky(ctx, w, h, '#05101a', '#0d2230', '#091218');
  stars(ctx, w, h, t, 40, 0.3);
  // distant lighthouse beam passing over the town
  lighthouseBeam(ctx, w * 0.93, h * 0.2, w, h, t, 0.45);
  // buildings
  for (let i = 0; i < 9; i++) {
    const bx = i * w / 8 - w * 0.04, bw = w * (0.1 + rnd(i) * 0.06), bh = h * (0.22 + rnd(i + 20) * 0.2), by = h * 0.72 - bh;
    ctx.fillStyle = i % 2 ? '#081018' : '#0a141d'; ctx.fillRect(bx, by, bw, bh + h * 0.3);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      if (rnd(i * 31 + r * 7 + c) > 0.62) {
        const flick = 0.75 + 0.25 * Math.sin(t * 2 + i + r);
        ctx.fillStyle = `rgba(255,196,120,${0.55 * flick})`;
        ctx.fillRect(bx + bw * (0.18 + c * 0.27), by + bh * (0.12 + r * 0.2), bw * 0.12, bh * 0.08);
      }
    }
  }
  // wet street + lamp reflections
  const g = ctx.createLinearGradient(0, h * 0.72, 0, h);
  g.addColorStop(0, '#0b1720'); g.addColorStop(1, '#04080c');
  ctx.fillStyle = g; ctx.fillRect(0, h * 0.72, w, h * 0.28);
  for (const lx of [0.12, 0.5, 0.88]) {
    const x = w * lx;
    ctx.fillStyle = '#05090d'; ctx.fillRect(x - 2, h * 0.45, 4, h * 0.27);
    glow(ctx, x, h * 0.45, h * 0.11, 'rgba(255,190,110,0.35)');
    ctx.fillStyle = 'rgba(255,200,120,0.9)'; ctx.fillRect(x - 5, h * 0.445, 10, 6);
    for (let k = 0; k < 6; k++) { ctx.fillStyle = `rgba(255,190,110,${0.12 - k * 0.018})`; ctx.fillRect(x - 6 + Math.sin(t * 2 + k) * 3, h * (0.75 + k * 0.035), 12, h * 0.02); }
  }
  fog(ctx, w, h, t, 0.55, 'rgba(120,160,170,0.16)', 5);
}

function clock(ctx: Ctx, x: number, y: number, r: number, t: number, running: boolean, i: number) {
  ctx.fillStyle = '#2a1c12'; ctx.beginPath(); ctx.arc(x, y, r * 1.12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d9c9a6'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3b2a1c'; ctx.lineWidth = Math.max(1, r * 0.04);
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82); ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92); ctx.stroke(); }
  // stopped at 3:12 — unless the scene says the clocks are running again
  const sec = running ? Math.floor(t + i * 0.13) : 0;
  const hand = (a: number, len: number, wd: number) => { ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * len, y - Math.cos(a) * len); ctx.stroke(); };
  ctx.strokeStyle = '#1a120b';
  hand(((3 + 12 / 60) / 12) * Math.PI * 2, r * 0.5, r * 0.08);
  hand((12 / 60) * Math.PI * 2, r * 0.75, r * 0.05);
  ctx.strokeStyle = '#8a2a1e'; hand((sec % 60) / 60 * Math.PI * 2, r * 0.8, Math.max(1, r * 0.02));
}

function clockshop(ctx: Ctx, w: number, h: number, t: number, running: boolean) {
  sky(ctx, w, h, '#120b07', '#1d130c', '#0d0805');
  // moonlit window
  const wx = w * 0.62, wy = h * 0.12, ww = w * 0.2, wh = h * 0.32;
  ctx.fillStyle = '#1c2a3c'; ctx.fillRect(wx, wy, ww, wh);
  ctx.fillStyle = '#0e0905'; ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh); ctx.fillRect(wx, wy + wh / 2 - 2, ww, 4);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const sh = ctx.createLinearGradient(wx, wy, wx - w * 0.2, h);
  sh.addColorStop(0, 'rgba(150,180,230,0.18)'); sh.addColorStop(1, 'rgba(150,180,230,0)');
  ctx.fillStyle = sh; ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + ww, wy); ctx.lineTo(wx + ww - w * 0.15, h); ctx.lineTo(wx - w * 0.3, h); ctx.fill();
  ctx.restore();
  // shelves + clocks
  ctx.fillStyle = '#2b1d12';
  for (const y of [0.5, 0.66]) ctx.fillRect(0, h * y, w * 0.55, h * 0.012);
  const spots: [number, number, number][] = [[0.08, 0.2, 0.06], [0.22, 0.14, 0.045], [0.36, 0.24, 0.07], [0.5, 0.15, 0.04], [0.1, 0.42, 0.04], [0.27, 0.43, 0.05], [0.44, 0.41, 0.035], [0.9, 0.3, 0.05], [0.95, 0.52, 0.035]];
  spots.forEach(([x, y, r], i) => clock(ctx, w * x, h * y, h * r, t, running, i));
  // floor
  const f = ctx.createLinearGradient(0, h * 0.78, 0, h);
  f.addColorStop(0, '#22160d'); f.addColorStop(1, '#0a0604');
  ctx.fillStyle = f; ctx.fillRect(0, h * 0.78, w, h * 0.22);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.moveTo(w * i / 8, h * 0.78); ctx.lineTo(w * (i / 8 - 0.3 + i * 0.07), h); ctx.stroke(); }
  // dust motes in the moonlight
  for (let i = 0; i < 60; i++) {
    const x = (rnd(i) * w + t * 6 * (rnd(i + 4) - 0.5) * 10) % w, y = (rnd(i + 8) * h + t * 4 * rnd(i + 2)) % h;
    ctx.fillStyle = `rgba(230,210,170,${0.15 + 0.2 * Math.sin(t + i)})`; ctx.fillRect(x, y, 1.6, 1.6);
  }
  // vignette warmth
  glow(ctx, w * 0.5, h * 0.7, h * 0.7, 'rgba(255,140,60,0.07)');
}

function skyRise(ctx: Ctx, w: number, h: number, t: number) {
  sky(ctx, w, h, '#03060f', '#0b1a36', '#1a2a4a');
  stars(ctx, w, h, t, 120, 0.7);
  // clouds rushing downward = rising
  for (let i = 0; i < 14; i++) {
    const speed = 40 + rnd(i) * 90, y = ((rnd(i + 3) * h * 1.6 + t * speed) % (h * 1.6)) - h * 0.3;
    const x = rnd(i + 9) * w, s = (0.15 + rnd(i + 1) * 0.25) * w;
    const g = ctx.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, 'rgba(170,190,230,0.22)'); g.addColorStop(1, 'rgba(170,190,230,0)');
    ctx.fillStyle = g; ctx.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // speed lines
  ctx.strokeStyle = 'rgba(200,220,255,0.12)';
  for (let i = 0; i < 26; i++) { const x = rnd(i + 40) * w, y = ((rnd(i + 50) * h + t * 600) % (h * 1.2)) - h * 0.1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + h * 0.12); ctx.stroke(); }
  // the town far below, one street going white
  ctx.fillStyle = 'rgba(255,190,110,0.5)';
  for (let i = 0; i < 70; i++) ctx.fillRect(rnd(i + 60) * w, h * (0.93 + rnd(i + 70) * 0.06), 2, 2);
  ctx.fillStyle = `rgba(245,245,250,${0.5 + 0.2 * Math.sin(t * 3)})`; ctx.fillRect(w * 0.42, h * 0.955, w * 0.2, h * 0.012);
}

let noise: HTMLCanvasElement | null = null;
function margin(ctx: Ctx, w: number, h: number, t: number) {
  sky(ctx, w, h, '#e9ebf0', '#f6f7fa', '#dfe2ea');
  if (!noise) {
    noise = document.createElement('canvas'); noise.width = 160; noise.height = 160;
    const n = noise.getContext('2d')!, d = n.createImageData(160, 160);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 40; }
    n.putImageData(d, 0, 0);
  }
  ctx.save(); ctx.globalAlpha = 0.6;
  const ox = (t * 400) % 160, oy = (t * 230) % 160;
  for (let x = -160; x < w + 160; x += 160) for (let y = -160; y < h + 160; y += 160) ctx.drawImage(noise, x + ox, y + oy);
  ctx.restore();
}

export function drawSet(ctx: Ctx, set: SetId, w: number, h: number, t: number, opts: { running?: boolean } = {}) {
  switch (set) {
    case 'gatehouse': return gatehouse(ctx, w, h, t);
    case 'harbour': return harbour(ctx, w, h, t);
    case 'clockshop': return clockshop(ctx, w, h, t, !!opts.running);
    case 'sky': return skyRise(ctx, w, h, t);
    case 'margin': return margin(ctx, w, h, t);
  }
}
