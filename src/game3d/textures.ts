// Procedural textures (canvas): clock faces, windows, posters, signs, the Redactor silhouette, glows.
import * as THREE from 'three';

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const el = document.createElement('canvas'); el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const glowTexture = (() => {
  let t: THREE.Texture | null = null;
  return () => t ??= canvas(128, 128, c => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
})();

/** A clock face; `hands` lets the caller redraw it when time runs again. */
export function clockFace(size = 256) {
  const el = document.createElement('canvas'); el.width = el.height = size;
  const c = el.getContext('2d')!;
  const tex = new THREE.CanvasTexture(el); tex.colorSpace = THREE.SRGBColorSpace;
  const draw = (sec: number) => {
    const r = size / 2;
    c.clearRect(0, 0, size, size);
    c.fillStyle = '#2a1c12'; c.beginPath(); c.arc(r, r, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#e2d3ae'; c.beginPath(); c.arc(r, r, r * 0.88, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#3b2a1c'; c.lineWidth = size * 0.018;
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; c.beginPath(); c.moveTo(r + Math.cos(a) * r * 0.72, r + Math.sin(a) * r * 0.72); c.lineTo(r + Math.cos(a) * r * 0.82, r + Math.sin(a) * r * 0.82); c.stroke(); }
    const hand = (a: number, len: number, wd: number, col: string) => { c.strokeStyle = col; c.lineWidth = wd; c.lineCap = 'round'; c.beginPath(); c.moveTo(r, r); c.lineTo(r + Math.sin(a) * len, r - Math.cos(a) * len); c.stroke(); };
    hand(((3 + 12 / 60) / 12) * Math.PI * 2, r * 0.45, size * 0.035, '#1a120b');   // 3:12, always
    hand((12 / 60) * Math.PI * 2, r * 0.68, size * 0.024, '#1a120b');
    hand((sec % 60) / 60 * Math.PI * 2, r * 0.74, size * 0.01, '#8a2a1e');
    c.fillStyle = '#1a120b'; c.beginPath(); c.arc(r, r, size * 0.03, 0, Math.PI * 2); c.fill();
    tex.needsUpdate = true;
  };
  draw(0);
  return { tex, draw };
}

export const windowsTexture = (seed: number, cols = 4, rows = 6) => canvas(256, 384, c => {
  c.fillStyle = '#0a1118'; c.fillRect(0, 0, 256, 384);
  const rnd = (i: number) => { const x = Math.sin(i * 91.7 + seed * 13.3) * 43758.5; return x - Math.floor(x); };
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const lit = rnd(r * 7 + k) > 0.55;
    c.fillStyle = lit ? `rgba(255,${180 + Math.floor(rnd(r + k * 3) * 40)},110,${0.6 + rnd(k * 5 + r) * 0.4})` : '#121b25';
    c.fillRect(20 + k * 58, 20 + r * 60, 34, 38);
  }
});

export const posterTexture = () => canvas(256, 360, c => {
  c.fillStyle = '#d8d2bf'; c.fillRect(0, 0, 256, 360);
  c.fillStyle = 'rgba(80,70,50,.25)'; for (let i = 0; i < 40; i++) c.fillRect(Math.random() * 256, Math.random() * 360, 2, 30 + Math.random() * 60); // rain streaks
  c.fillStyle = '#7a1e18'; c.font = 'bold 46px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('MISSING', 128, 62);
  c.fillStyle = '#2a2520'; c.font = '600 20px system-ui, sans-serif'; c.fillText('The Kurogane Family', 128, 96);
  c.fillStyle = '#9a9384'; c.fillRect(28, 116, 200, 150);
  c.fillStyle = '#6e685b'; for (const x of [60, 108, 150, 196]) { c.beginPath(); c.arc(x, 170, 18, 0, Math.PI * 2); c.fill(); c.fillRect(x - 20, 190, 40, 60); }
  c.fillStyle = '#2a2520'; c.font = '16px system-ui, sans-serif'; c.fillText('Daiki · Emi · Rai · Hana', 128, 296); c.fillText('Last seen: Minamisato', 128, 322);
});

export const signTexture = (text: string, sub = '') => canvas(512, 128, c => {
  c.fillStyle = '#20150c'; c.fillRect(0, 0, 512, 128);
  c.strokeStyle = '#a07a3e'; c.lineWidth = 6; c.strokeRect(6, 6, 500, 116);
  c.fillStyle = '#e8c27a'; c.font = 'bold 50px Georgia, serif'; c.textAlign = 'center'; c.fillText(text, 256, 72);
  if (sub) { c.font = '22px Georgia, serif'; c.fillStyle = '#b89a62'; c.fillText(sub, 256, 106); }
});

export const logbookTexture = () => canvas(256, 192, c => {
  c.fillStyle = '#efe6cf'; c.fillRect(0, 0, 256, 192);
  c.strokeStyle = 'rgba(60,80,140,.35)'; for (let y = 24; y < 192; y += 16) { c.beginPath(); c.moveTo(10, y); c.lineTo(246, y); c.stroke(); }
  c.fillStyle = '#23304e'; c.font = 'italic 13px Georgia, serif';
  ['02:41  crossing — cyberpunk, small', '02:58  crossing — fairy tale', '03:05  crossing — mecha, damaged', '03:12  — nothing.', '03:12  …but I felt it.'].forEach((l, i) => c.fillText(l, 14, 38 + i * 16));
});

export const photoTexture = () => canvas(192, 144, c => {
  c.fillStyle = '#f4efe4'; c.fillRect(0, 0, 192, 144);
  const g = c.createLinearGradient(0, 0, 0, 120); g.addColorStop(0, '#c9a77a'); g.addColorStop(1, '#7a5a3a');
  c.fillStyle = g; c.fillRect(10, 10, 172, 104);
  const fig = (x: number, h: number, hair: string) => { c.fillStyle = hair; c.beginPath(); c.arc(x, 112 - h, 10, 0, Math.PI * 2); c.fill(); c.fillStyle = '#3a3048'; c.fillRect(x - 11, 122 - h, 22, h - 10); };
  fig(40, 70, '#2a1d14'); fig(80, 66, '#3a2416'); fig(118, 52, '#1a1410'); fig(150, 40, '#1a1410');
  c.fillStyle = '#5a4a3a'; c.font = 'italic 12px Georgia, serif'; c.fillText('Minamisato, summer', 52, 136);
});

/** The Redactor: a faceless figure in a long white coat, red ink spattered, edges breaking into static. */
export const redactorTexture = () => canvas(512, 1024, c => {
  const W = 512;
  c.clearRect(0, 0, W, 1024);
  const shade = (y0: number, y1: number, a: string, b: string) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
  // legs and shoes under the coat
  c.fillStyle = '#1c1e26'; c.fillRect(200, 840, 40, 150); c.fillRect(272, 840, 40, 150);
  c.fillStyle = '#0c0d12'; c.beginPath(); c.ellipse(218, 995, 34, 14, 0, 0, Math.PI * 2); c.ellipse(294, 995, 34, 14, 0, 0, Math.PI * 2); c.fill();
  // long coat, flared, with a split at the back
  c.fillStyle = shade(230, 900, '#f6f7fa', '#c4c7d2');
  c.beginPath(); c.moveTo(170, 240); c.quadraticCurveTo(256, 215, 342, 240); c.lineTo(372, 560); c.lineTo(420, 900); c.lineTo(276, 900); c.lineTo(256, 700); c.lineTo(236, 900); c.lineTo(92, 900); c.lineTo(140, 560); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(120,125,145,.6)'; c.lineWidth = 3; c.beginPath(); c.moveTo(256, 250); c.lineTo(256, 700); c.stroke();
  // sleeves + gloved hands
  c.fillStyle = shade(240, 620, '#eef0f4', '#bfc3ce');
  c.beginPath(); c.moveTo(170, 250); c.quadraticCurveTo(120, 380, 118, 600); c.lineTo(160, 600); c.quadraticCurveTo(170, 420, 196, 330); c.fill();
  c.beginPath(); c.moveTo(342, 250); c.quadraticCurveTo(392, 380, 394, 600); c.lineTo(352, 600); c.quadraticCurveTo(342, 420, 316, 330); c.fill();
  c.fillStyle = '#16171d'; c.beginPath(); c.arc(138, 614, 20, 0, Math.PI * 2); c.arc(374, 614, 20, 0, Math.PI * 2); c.fill();
  // collar
  c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(200, 230); c.lineTo(256, 300); c.lineTo(312, 230); c.lineTo(290, 205); c.lineTo(222, 205); c.closePath(); c.fill();
  // head, white hair falling past the shoulders, empty ring eyes
  c.fillStyle = '#e9e6e2'; c.beginPath(); c.ellipse(256, 150, 52, 64, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = shade(70, 300, '#ffffff', '#dfe1e8');
  c.beginPath(); c.moveTo(196, 140); c.quadraticCurveTo(200, 70, 256, 70); c.quadraticCurveTo(312, 70, 316, 140); c.lineTo(330, 290); c.lineTo(300, 230); c.lineTo(296, 150); c.lineTo(216, 150); c.lineTo(212, 230); c.lineTo(182, 290); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(206, 120); c.lineTo(230, 165); c.lineTo(246, 118); c.lineTo(266, 168); c.lineTo(282, 118); c.lineTo(306, 160); c.lineTo(310, 110); c.quadraticCurveTo(256, 60, 202, 110); c.fill();
  c.strokeStyle = '#8f96ad'; c.lineWidth = 4; for (const x of [234, 278]) { c.beginPath(); c.arc(x, 172, 9, 0, Math.PI * 2); c.stroke(); }
  // pen-nib sword in the right hand
  c.fillStyle = '#23262f'; c.beginPath(); c.moveTo(368, 600); c.lineTo(382, 600); c.lineTo(404, 920); c.lineTo(375, 975); c.lineTo(346, 920); c.closePath(); c.fill();
  c.strokeStyle = '#9a0f1a'; c.lineWidth = 3; c.beginPath(); c.moveTo(375, 640); c.lineTo(375, 960); c.stroke();
  // red ink spatter
  for (let i = 0; i < 60; i++) { const x = 120 + Math.random() * 280, y = 260 + Math.random() * 620, r = 2 + Math.random() * 9; c.fillStyle = `rgba(${150 + Math.random() * 40},10,22,${0.6 + Math.random() * 0.4})`; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); if (Math.random() < 0.3) c.fillRect(x - 1, y, 2, r * 4); }
  // edges dissolving into static
  for (let i = 0; i < 2200; i++) {
    const y = 210 + Math.random() * 700, t = (y - 240) / 660;
    const edgeL = 140 - Math.max(0, t) * 48, edgeR = 372 + Math.max(0, t) * 48;
    const x = (Math.random() < 0.5 ? edgeL : edgeR) + (Math.random() - 0.5) * 70;
    const v = 190 + Math.random() * 65; c.fillStyle = `rgba(${v},${v},${v + 8},${Math.random() * 0.9})`; c.fillRect(x, y, 4, 4);
  }
});

export const sparkTexture = glowTexture;
