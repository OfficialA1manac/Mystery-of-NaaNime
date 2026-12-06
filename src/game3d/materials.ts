// Procedural PBR surfaces: every surface gets a colour map, a normal map (relief from a height field) and a
// roughness map, so light, shadow and reflections read like real wood, plaster, asphalt, metal and paper.
// All canvases are generated once and cached; nothing here runs per frame.
import * as THREE from 'three';

type Draw = (c: CanvasRenderingContext2D, s: number, rnd: () => number) => void;
export interface Surface { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

const seeded = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function tex(el: HTMLCanvasElement, srgb: boolean) {
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Sobel the luminance of a height canvas into a tangent-space normal map. */
function normalFrom(height: HTMLCanvasElement, strength: number) {
  const s = height.width, src = height.getContext('2d')!.getImageData(0, 0, s, s).data;
  const out = document.createElement('canvas'); out.width = out.height = s;
  const oc = out.getContext('2d')!, img = oc.createImageData(s, s), d = img.data;
  const h = (x: number, y: number) => src[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * strength, dy = (h(x, y + 1) - h(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * s + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  oc.putImageData(img, 0, 0); return out;
}

function make(size: number, seed: number, color: Draw, height: Draw, rough: Draw, strength = 4): Surface {
  const mk = (draw: Draw) => { const el = document.createElement('canvas'); el.width = el.height = size; draw(el.getContext('2d')!, size, seeded(seed)); return el; };
  return { map: tex(mk(color), true), normalMap: tex(normalFrom(mk(height), strength), false), roughnessMap: tex(mk(rough), false) };
}

const grain = (c: CanvasRenderingContext2D, s: number, rnd: () => number, n: number, a: number, light = false) => {
  for (let i = 0; i < n; i++) { const v = light ? 255 : 0; c.fillStyle = `rgba(${v},${v},${v},${rnd() * a})`; c.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 2, 1 + rnd() * 2); }
};

// ---- the surfaces --------------------------------------------------------------------------------------
function planks(c: CanvasRenderingContext2D, s: number, rnd: () => number, base: [number, number, number], rows: number, height: boolean) {
  const ph = s / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * s;
    while (x < s) {
      const w = s * (0.35 + rnd() * 0.5), k = 0.8 + rnd() * 0.35;
      c.fillStyle = height ? `rgb(${150 + rnd() * 40},0,0)` : `rgb(${base[0] * k},${base[1] * k},${base[2] * k})`;
      c.fillRect(x, r * ph, w, ph);
      for (let g = 0; g < 14; g++) {                      // grain lines running along the plank
        const y = r * ph + rnd() * ph, v = height ? 110 + rnd() * 30 : 0;
        c.strokeStyle = height ? `rgba(${v},${v},${v},.5)` : `rgba(20,10,4,${0.08 + rnd() * 0.14})`;
        c.lineWidth = 0.5 + rnd() * 1.5; c.beginPath(); c.moveTo(x, y);
        for (let t = 0; t <= w; t += 16) c.lineTo(x + t, y + Math.sin(t * 0.03 + g) * 2 * rnd());
        c.stroke();
      }
      if (rnd() < 0.3) { const kx = x + rnd() * w, ky = r * ph + ph / 2; c.fillStyle = height ? 'rgba(60,60,60,.7)' : 'rgba(30,14,6,.5)'; c.beginPath(); c.ellipse(kx, ky, 6 + rnd() * 6, 3 + rnd() * 3, 0, 0, 7); c.fill(); }
      c.fillStyle = height ? 'rgb(20,20,20)' : 'rgba(10,5,2,.85)';      // the gap between planks
      c.fillRect(x, r * ph, 2, ph); x += w;
    }
    c.fillStyle = height ? 'rgb(20,20,20)' : 'rgba(10,5,2,.85)'; c.fillRect(0, r * ph, s, 2);
  }
}

const cache = new Map<string, Surface>();
const once = (k: string, f: () => Surface) => { let v = cache.get(k); if (!v) { v = f(); cache.set(k, v); } return v; };

export const surfaces = {
  woodFloor: () => once('woodFloor', () => make(512, 7,
    (c, s, r) => planks(c, s, r, [118, 78, 46], 6, false),
    (c, s, r) => planks(c, s, r, [0, 0, 0], 6, true),
    (c, s, r) => { c.fillStyle = '#9a9a9a'; c.fillRect(0, 0, s, s); grain(c, s, r, 3000, 0.2, true); grain(c, s, r, 2000, 0.25); }, 3)),
  /** Dark weathered board siding (yakisugi), as on old Onomichi shophouses. */
  siding: () => once('siding', () => make(512, 11,
    (c, s, r) => { c.save(); c.translate(s, 0); c.rotate(Math.PI / 2); planks(c, s, r, [58, 44, 34], 10, false); c.restore(); grain(c, s, r, 4000, 0.25); },
    (c, s, r) => { c.save(); c.translate(s, 0); c.rotate(Math.PI / 2); planks(c, s, r, [0, 0, 0], 10, true); c.restore(); },
    (c, s, r) => { c.fillStyle = '#d0d0d0'; c.fillRect(0, 0, s, s); grain(c, s, r, 3000, 0.3); }, 5)),
  plaster: () => once('plaster', () => make(512, 3,
    (c, s, r) => { c.fillStyle = '#b9ab92'; c.fillRect(0, 0, s, s); for (let i = 0; i < 60; i++) { const x = r() * s, y = r() * s, g = c.createRadialGradient(x, y, 0, x, y, 30 + r() * 90); g.addColorStop(0, `rgba(70,55,40,${r() * 0.18})`); g.addColorStop(1, 'rgba(70,55,40,0)'); c.fillStyle = g; c.fillRect(0, 0, s, s); } grain(c, s, r, 9000, 0.12); grain(c, s, r, 6000, 0.1, true);
      for (let i = 0; i < 18; i++) { c.strokeStyle = 'rgba(60,45,30,.35)'; c.lineWidth = 0.7; c.beginPath(); let x = r() * s, y = r() * s; c.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 30; y += r() * 18; c.lineTo(x, y); } c.stroke(); } },
    (c, s, r) => { c.fillStyle = '#808080'; c.fillRect(0, 0, s, s); grain(c, s, r, 20000, 0.35, true); grain(c, s, r, 20000, 0.35); },
    (c, s, r) => { c.fillStyle = '#e0e0e0'; c.fillRect(0, 0, s, s); grain(c, s, r, 4000, 0.2); }, 2)),
  /** Old asphalt with cracks, tar patches and puddles: puddles are dark, smooth and mirror-like. */
  asphalt: () => once('asphalt', () => {
    const puddles: [number, number, number, number][] = [];
    const r0 = seeded(5); for (let i = 0; i < 18; i++) puddles.push([r0() * 512, r0() * 512, 20 + r0() * 60, r0() * 3]);
    const blobs = (c: CanvasRenderingContext2D, col: string) => { c.fillStyle = col; for (const [x, y, r, a] of puddles) { c.beginPath(); c.ellipse(x, y, r, r * 0.55, a, 0, 7); c.fill(); } };
    return make(512, 5,
      (c, s, r) => { c.fillStyle = '#26292c'; c.fillRect(0, 0, s, s); grain(c, s, r, 30000, 0.1, true); grain(c, s, r, 30000, 0.16); for (let i = 0; i < 10; i++) { c.fillStyle = `rgba(10,10,12,${0.2 + r() * 0.3})`; c.fillRect(r() * s, r() * s, 40 + r() * 120, 20 + r() * 50); } blobs(c, 'rgba(8,10,12,.75)'); },
      (c, s, r) => { c.fillStyle = '#909090'; c.fillRect(0, 0, s, s); grain(c, s, r, 50000, 0.6, true); grain(c, s, r, 50000, 0.6); c.strokeStyle = '#303030'; c.lineWidth = 1.5; for (let i = 0; i < 14; i++) { c.beginPath(); let x = r() * s, y = r() * s; c.moveTo(x, y); for (let k = 0; k < 10; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; c.lineTo(x, y); } c.stroke(); } blobs(c, '#7a7a7a'); },
      (c, s, r) => { c.fillStyle = '#c8c8c8'; c.fillRect(0, 0, s, s); grain(c, s, r, 20000, 0.3); blobs(c, '#0c0c0c'); }, 2.5);
  }),
  concrete: () => once('concrete', () => make(512, 9,
    (c, s, r) => { c.fillStyle = '#5d6168'; c.fillRect(0, 0, s, s); grain(c, s, r, 20000, 0.25); grain(c, s, r, 12000, 0.15, true); c.strokeStyle = 'rgba(20,22,26,.8)'; c.lineWidth = 2; for (let k = 0; k <= 4; k++) { c.beginPath(); c.moveTo(k * s / 4, 0); c.lineTo(k * s / 4, s); c.moveTo(0, k * s / 4); c.lineTo(s, k * s / 4); c.stroke(); } },
    (c, s, r) => { c.fillStyle = '#909090'; c.fillRect(0, 0, s, s); grain(c, s, r, 30000, 0.4); grain(c, s, r, 30000, 0.4, true); c.strokeStyle = '#303030'; c.lineWidth = 3; for (let k = 0; k <= 4; k++) { c.beginPath(); c.moveTo(k * s / 4, 0); c.lineTo(k * s / 4, s); c.moveTo(0, k * s / 4); c.lineTo(s, k * s / 4); c.stroke(); } },
    (c, s, r) => { c.fillStyle = '#d8d8d8'; c.fillRect(0, 0, s, s); grain(c, s, r, 10000, 0.25); }, 3)),
  /** Painted steel: chipped paint showing rust underneath. */
  paintedMetal: () => once('paintedMetal', () => {
    const r0 = seeded(13), chips: [number, number, number][] = []; for (let i = 0; i < 70; i++) chips.push([r0() * 256, r0() * 256, 2 + r0() * 7]);
    const dots = (c: CanvasRenderingContext2D, col: string) => { c.fillStyle = col; for (const [x, y, r] of chips) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } };
    return make(256, 13,
      (c, s, r) => { c.fillStyle = '#e6e8ea'; c.fillRect(0, 0, s, s); grain(c, s, r, 3000, 0.08); for (let x = 0; x < s; x += 3) { c.fillStyle = `rgba(120,70,30,${r() * 0.12})`; c.fillRect(x, r() * s, 2, 20 + r() * 80); } dots(c, '#6a3a1e'); },
      (c, s) => { c.fillStyle = '#a0a0a0'; c.fillRect(0, 0, s, s); dots(c, '#606060'); },
      (c, s, r) => { c.fillStyle = '#707070'; c.fillRect(0, 0, s, s); grain(c, s, r, 2000, 0.2); dots(c, '#f0f0f0'); }, 4);
  }),
  /** Brushed steel for machines (the Shredder, lamp arms). */
  brushed: () => once('brushed', () => make(256, 17,
    (c, s, r) => { c.fillStyle = '#8a8d92'; c.fillRect(0, 0, s, s); for (let y = 0; y < s; y++) { c.fillStyle = `rgba(${r() < 0.5 ? 255 : 0},${r() < 0.5 ? 255 : 0},255,${r() * 0.06})`; c.fillRect(0, y, s, 1); } },
    (c, s, r) => { c.fillStyle = '#808080'; c.fillRect(0, 0, s, s); for (let y = 0; y < s; y++) { const v = 110 + r() * 40; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(0, y, s, 1); } },
    (c, s, r) => { c.fillStyle = '#5a5a5a'; c.fillRect(0, 0, s, s); for (let y = 0; y < s; y++) { const v = 60 + r() * 50; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(0, y, s, 1); } }, 1.5)),
  /** Book cloth / coat fabric: a fine woven pattern. */
  cloth: () => once('cloth', () => make(256, 21,
    (c, s, r) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, s, s); for (let y = 0; y < s; y += 2) for (let x = 0; x < s; x += 2) if ((x + y) % 4 === 0) { c.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.05})`; c.fillRect(x, y, 2, 2); } grain(c, s, r, 1500, 0.1); },
    (c, s) => { c.fillStyle = '#808080'; c.fillRect(0, 0, s, s); for (let y = 0; y < s; y += 2) for (let x = 0; x < s; x += 2) { c.fillStyle = (x + y) % 4 ? '#a0a0a0' : '#606060'; c.fillRect(x, y, 2, 2); } },
    (c, s, r) => { c.fillStyle = '#e8e8e8'; c.fillRect(0, 0, s, s); grain(c, s, r, 3000, 0.1); }, 2)),
  grass: () => once('grass', () => make(256, 23,
    (c, s, r) => { c.fillStyle = '#22331f'; c.fillRect(0, 0, s, s); for (let i = 0; i < 2500; i++) { c.strokeStyle = `hsla(${90 + r() * 40},${30 + r() * 30}%,${10 + r() * 20}%,.8)`; c.lineWidth = 1; const x = r() * s, y = r() * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 6, y - 4 - r() * 8); c.stroke(); } },
    (c, s, r) => { c.fillStyle = '#808080'; c.fillRect(0, 0, s, s); grain(c, s, r, 12000, 0.5, true); grain(c, s, r, 12000, 0.5); },
    (c, s) => { c.fillStyle = '#f0f0f0'; c.fillRect(0, 0, s, s); }, 3)),
  /** Glazed kawara roof tiles in overlapping rows. */
  tiles: () => once('tiles', () => {
    const rows = (c: CanvasRenderingContext2D, s: number, rnd: () => number, h: boolean) => {
      for (let y = 0; y < s; y += 32) for (let x = 0; x < s; x += 32) {
        const g = c.createLinearGradient(x, 0, x + 32, 0);
        if (h) { g.addColorStop(0, '#202020'); g.addColorStop(0.5, '#e0e0e0'); g.addColorStop(1, '#202020'); }
        else { const v = 46 + rnd() * 16; g.addColorStop(0, `rgb(${v * 0.5},${v * 0.55},${v * 0.62})`); g.addColorStop(0.45, `rgb(${v * 1.3},${v * 1.4},${v * 1.55})`); g.addColorStop(1, `rgb(${v * 0.45},${v * 0.5},${v * 0.55})`); }
        c.fillStyle = g; c.fillRect(x, y, 32, 32);
        c.fillStyle = h ? '#101010' : 'rgba(0,0,0,.6)'; c.fillRect(x, y + 28, 32, 4);
      }
    };
    return make(256, 31, (c, s, r) => { rows(c, s, r, false); grain(c, s, r, 4000, 0.15); }, (c, s, r) => rows(c, s, r, true),
      (c, s, r) => { c.fillStyle = '#505050'; c.fillRect(0, 0, s, s); grain(c, s, r, 3000, 0.3, true); }, 5);
  }),
  rock: () => once('rock', () => make(256, 29,
    (c, s, r) => { c.fillStyle = '#4c4a46'; c.fillRect(0, 0, s, s); grain(c, s, r, 12000, 0.4); grain(c, s, r, 8000, 0.25, true); for (let i = 0; i < 30; i++) { c.fillStyle = `rgba(${60 + r() * 40},${70 + r() * 30},50,${r() * 0.25})`; c.beginPath(); c.arc(r() * s, r() * s, 4 + r() * 20, 0, 7); c.fill(); } },
    (c, s, r) => { c.fillStyle = '#808080'; c.fillRect(0, 0, s, s); for (let i = 0; i < 400; i++) { const v = r() * 255; c.fillStyle = `rgba(${v},${v},${v},.3)`; c.beginPath(); c.arc(r() * s, r() * s, 2 + r() * 14, 0, 7); c.fill(); } },
    (c, s, r) => { c.fillStyle = '#e0e0e0'; c.fillRect(0, 0, s, s); grain(c, s, r, 4000, 0.3); }, 6)),
};

/** A standard material dressed with a surface, tiled `rx × ry` times. Each call clones the textures' repeat. */
export function pbr(sf: Surface, opts: THREE.MeshStandardMaterialParameters & { repeat?: [number, number]; normal?: number } = {}) {
  const { repeat = [1, 1], normal = 1, ...rest } = opts;
  const rep = (t: THREE.Texture) => { if (repeat[0] === 1 && repeat[1] === 1) return t; const c = t.clone(); c.repeat.set(repeat[0], repeat[1]); c.needsUpdate = true; return c; };
  return new THREE.MeshStandardMaterial({ map: rep(sf.map), normalMap: rep(sf.normalMap), roughnessMap: rep(sf.roughnessMap), normalScale: new THREE.Vector2(normal, normal), roughness: 1, ...rest });
}
