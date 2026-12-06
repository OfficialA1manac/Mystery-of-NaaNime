// Redactors: things that erase stories, built from the objects stories are kept in. Each one is real 3D
// geometry with PBR materials, casts shadows, animates by itself, and dies by bursting into paper.
//   Typist   — an empty white coat full of TV static; a typewriter for a head, a coiled phone cord for a neck,
//              fountain-pen nibs for fingers that drip ink.
//   Censor   — a floating stack of chained hardcover books; the top one opens like a jaw full of redacted
//              pages; a camera lens for an eye; a padlock swinging underneath.
//   Shredder — a paper shredder walking on four articulated desk-lamp legs, cutter rollers spinning in its
//              mouth, shredded strips hanging out, its power cord for a tail.
// Local +z is the front. Root origin is the monster's centre (`baseY` above the floor).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { surfaces } from './materials';

export type MonsterKind = 'typist' | 'censor' | 'shredder';
export interface MonsterState { speed: number; alert: number }
export interface Monster {
  kind: MonsterKind; root: THREE.Group; eye: THREE.Object3D; baseY: number; speed: number;
  update(t: number, dt: number, s: MonsterState): void;
  /** 'hit' = red flash, 'frozen' = time-stopped blue, null = normal. */
  flash(mode: 'hit' | 'frozen' | null): void;
  /** p in 0..1: collapse and burst into paper. */
  die(p: number, dt: number): void;
}

/** A curve from a function, for coils and springs. */
class FnCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private fn: (t: number, out: THREE.Vector3) => THREE.Vector3) { super(); }
  getPoint(t: number, out = new THREE.Vector3()) { return this.fn(t, out); }
}

// ---- shared textures -------------------------------------------------------------------------------
function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const el = document.createElement('canvas'); el.width = w; el.height = h; draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let paperT: THREE.Texture | null = null, pagesT: THREE.Texture | null = null, stickerT: THREE.Texture | null = null;
/** A typed page with lines blacked out. */
const paper = () => paperT ??= canvasTex(256, 320, c => {
  c.fillStyle = '#efe8d6'; c.fillRect(0, 0, 256, 320);
  const g = c.createRadialGradient(180, 240, 10, 180, 240, 140); g.addColorStop(0, 'rgba(150,110,50,.18)'); g.addColorStop(1, 'rgba(150,110,50,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 320);
  for (let y = 26; y < 300; y += 13) {
    let x = 22;
    while (x < 230) { const w = 8 + Math.random() * 30; c.fillStyle = 'rgba(40,36,32,.55)'; c.fillRect(x, y, Math.min(w, 232 - x), 4); x += w + 5; }
    if (Math.random() < 0.45) { const x0 = 18 + Math.random() * 90; c.fillStyle = '#0b0b0d'; c.fillRect(x0, y - 3, 60 + Math.random() * 120, 10); }
  }
});
/** The cut edge of a page block. */
const pages = () => pagesT ??= canvasTex(64, 64, c => { c.fillStyle = '#e4dcc4'; c.fillRect(0, 0, 64, 64); for (let y = 0; y < 64; y += 2) { c.fillStyle = `rgba(120,100,70,${0.15 + Math.random() * 0.2})`; c.fillRect(0, y, 64, 1); } });
const sticker = () => stickerT ??= canvasTex(256, 96, c => {
  c.fillStyle = '#f2c230'; c.fillRect(0, 0, 256, 96); c.fillStyle = '#111';
  for (let x = -96; x < 256; x += 24) { c.beginPath(); c.moveTo(x, 96); c.lineTo(x + 12, 96); c.lineTo(x + 108, 0); c.lineTo(x + 96, 0); c.fill(); }
  c.fillStyle = '#f2c230'; c.fillRect(10, 18, 236, 60); c.fillStyle = '#111'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center';
  c.fillText('KEEP HANDS', 128, 46); c.font = 'bold 20px sans-serif'; c.fillText('OUT OF FEED', 128, 70);
});
/** Shared animated TV static (the inside of the Typist's coat). Advanced by tickMonsters. */
const staticEl = document.createElement('canvas'); staticEl.width = staticEl.height = 64;
const staticCtx = staticEl.getContext('2d')!, staticImg = staticCtx.createImageData(64, 64);
export const staticTex = new THREE.CanvasTexture(staticEl);
staticTex.colorSpace = THREE.SRGBColorSpace; staticTex.magFilter = THREE.NearestFilter;
let staticT = 0;
export function tickMonsters(t: number) {
  if (t - staticT < 0.06) return; staticT = t;
  const d = staticImg.data;
  for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 255 * (0.6 + 0.4 * Math.sin(i * 0.002 + t * 9)); d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  staticCtx.putImageData(staticImg, 0, 0); staticTex.needsUpdate = true;
}

// ---- kit: materials that flash/fade together, paper burst on death --------------------------------------
const RB = (w: number, h: number, d: number, r = 0.015) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const RED = new THREE.Color(0xff2a2a), BLUE = new THREE.Color(0x6fb6ff);

class Kit {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  private mats: { m: THREE.MeshStandardMaterial; e: THREE.Color; ei: number }[] = [];
  private burst: { mesh: THREE.InstancedMesh; vel: THREE.Vector3[]; pos: THREE.Vector3[]; rot: THREE.Euler[] } | null = null;
  private faded = false;
  constructor() { this.root.add(this.body); }
  mat<T extends THREE.MeshStandardMaterial>(m: T) { this.mats.push({ m, e: m.emissive.clone(), ei: m.emissiveIntensity }); return m; }
  std(p: THREE.MeshStandardMaterialParameters) { return this.mat(new THREE.MeshStandardMaterial(p)); }
  phys(p: THREE.MeshPhysicalMaterialParameters) { return this.mat(new THREE.MeshPhysicalMaterial(p)); }
  add(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
  }
  flash(mode: 'hit' | 'frozen' | null) {
    for (const { m, e, ei } of this.mats) {
      if (mode === 'hit') { m.emissive.copy(RED); m.emissiveIntensity = 0.8; }
      else if (mode === 'frozen') { m.emissive.copy(BLUE); m.emissiveIntensity = 0.35; }
      else { m.emissive.copy(e); m.emissiveIntensity = ei; }
    }
  }
  shadows() { this.body.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }
  die(p: number, dt: number, floorY: number) {
    if (!this.burst) {
      // the body bursts into the pages it was made of
      const n = 34, mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.17), new THREE.MeshStandardMaterial({ map: paper(), side: THREE.DoubleSide, roughness: 0.95, transparent: true }), n);
      const vel: THREE.Vector3[] = [], pos: THREE.Vector3[] = [], rot: THREE.Euler[] = [];
      for (let i = 0; i < n; i++) {
        pos.push(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 1.0, (Math.random() - 0.5) * 0.5));
        vel.push(new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3));
        rot.push(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      }
      mesh.frustumCulled = false; mesh.castShadow = true;
      this.root.add(mesh); this.burst = { mesh, vel, pos, rot };
    }
    if (!this.faded) { this.faded = true; for (const { m } of this.mats) m.transparent = true; }
    this.body.scale.set(1 + p * 0.25, Math.max(0.02, 1 - p * 1.6), 1 + p * 0.25);
    this.body.rotation.z = p * 0.4;
    for (const { m } of this.mats) m.opacity = Math.max(0, 1 - p * 1.8);
    const b = this.burst, mx = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < b.pos.length; i++) {
      const v = b.vel[i]; v.y -= dt * 2.2; v.multiplyScalar(1 - dt * 1.6);            // paper floats: heavy drag
      b.pos[i].addScaledVector(v, dt); if (b.pos[i].y < floorY) { b.pos[i].y = floorY; v.set(0, 0, 0); }
      b.rot[i].x += dt * 5 * (i % 2 ? 1 : -1); b.rot[i].y += dt * 3;
      b.mesh.setMatrixAt(i, mx.compose(b.pos[i], q.setFromEuler(b.rot[i]), one));
    }
    b.mesh.instanceMatrix.needsUpdate = true;
    (b.mesh.material as THREE.MeshStandardMaterial).opacity = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
  }
}


// ---- Typist ------------------------------------------------------------------------------------------
function typist(): Monster {
  const k = new Kit(), F = -0.95, cloth = surfaces.cloth();
  const coatM = k.phys({ color: 0xe4dfd2, roughness: 0.92, sheen: 0.7, sheenRoughness: 0.7, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide });
  // the coat: a lathe left open at the front, hem torn
  const prof = [[0.02, 1.6], [0.14, 1.58], [0.25, 1.52], [0.28, 1.38], [0.25, 1.12], [0.27, 0.88], [0.33, 0.5], [0.41, 0.16], [0.46, 0]].map(([r, y]) => new THREE.Vector2(r, y + F));
  const coatG = new THREE.LatheGeometry(prof, 36, 0.24, Math.PI * 2 - 0.48);
  const cp = coatG.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) {
    const y = cp.getY(i) - F, col = Math.floor(i / prof.length);
    if (y < 0.4) cp.setY(i, cp.getY(i) - ((col * 7919) % 13) / 13 * 0.16 * (0.4 - y) / 0.4);   // tattered hem
    if (y < 0.9) { const a = Math.atan2(cp.getX(i), cp.getZ(i)); cp.setX(i, cp.getX(i) + Math.sin(a * 5) * 0.012); cp.setZ(i, cp.getZ(i) + Math.cos(a * 5) * 0.012); } // folds
  }
  coatG.computeVertexNormals();
  const coat = k.add(k.body, coatG, coatM);
  // inside the coat there is no one: just static
  const voidM = new THREE.MeshBasicMaterial({ map: staticTex, color: 0x9aa3ad, side: THREE.DoubleSide });
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 1.35, 20, 1, true), voidM); inner.position.y = F + 0.78; k.body.add(inner);
  // lapels + buttons
  for (const s of [-1, 1]) {
    const lap = k.add(k.body, RB(0.09, 0.42, 0.02, 0.008), coatM, s * 0.1, F + 1.32, 0.24); lap.rotation.set(-0.12, 0, s * 0.32);
  }
  const btnM = k.std({ color: 0x2a2622, roughness: 0.4 });
  for (let i = 0; i < 3; i++) k.add(k.body, new THREE.CylinderGeometry(0.014, 0.014, 0.01, 12), btnM, 0.2, F + 1.15 - i * 0.2, 0.27 + i * 0.02).rotation.x = Math.PI / 2;
  // neck: a coiled telephone cord
  const coil = new FnCurve((t, out) => out.set(Math.cos(t * 50) * 0.03, F + 1.56 + t * 0.2, Math.sin(t * 50) * 0.03 + t * 0.04));
  k.add(k.body, new THREE.TubeGeometry(coil, 160, 0.008, 6), k.std({ color: 0x15171a, roughness: 0.35 }));
  // head: a 1950s typewriter
  const head = new THREE.Group(); head.position.set(0, F + 1.82, 0.03); k.body.add(head);
  const enamel = k.std({ color: 0x1e2a24, roughness: 0.28, metalness: 0.45 });
  const chrome = k.std({ color: 0xd8dde3, roughness: 0.15, metalness: 1 });
  k.add(head, RB(0.46, 0.13, 0.34, 0.04), enamel);
  const deck = new THREE.Group(); deck.position.set(0, 0.05, 0.12); deck.rotation.x = 0.42; head.add(deck);
  k.add(deck, RB(0.44, 0.03, 0.17, 0.012), enamel);
  const keyG = new THREE.CylinderGeometry(0.017, 0.017, 0.012, 14), stemG = new THREE.CylinderGeometry(0.004, 0.004, 0.04, 6);
  const keyM = k.std({ color: 0xf1ead6, roughness: 0.35, emissive: 0x000000 }), rimM = chrome;
  const rows = [10, 10, 9, 8], nKeys = rows.reduce((a, b) => a + b, 0);
  const keys = new THREE.InstancedMesh(keyG, keyM, nKeys), stems = new THREE.InstancedMesh(stemG, rimM, nKeys);
  const kmx = new THREE.Matrix4(); let ki = 0;
  rows.forEach((n, r) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.04 + (r % 2) * 0.01, z = 0.06 - r * 0.04; kmx.makeTranslation(x, 0.045, z); keys.setMatrixAt(ki, kmx); kmx.makeTranslation(x, 0.025, z); stems.setMatrixAt(ki++, kmx); } });
  deck.add(keys, stems);
  const spacebar = k.add(deck, RB(0.24, 0.012, 0.025, 0.005), keyM, 0, 0.04, 0.1);
  // the carriage slides as it types: platen roller, knobs, return lever, and the page
  const carriage = new THREE.Group(); carriage.position.set(0, 0.1, -0.08); head.add(carriage);
  const platen = k.add(carriage, new THREE.CylinderGeometry(0.038, 0.038, 0.5, 24), k.std({ color: 0x111111, roughness: 0.55 })); platen.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) { const kn = k.add(carriage, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 20), chrome, s * 0.27, 0, 0); kn.rotation.z = Math.PI / 2; }
  const lever = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.26, 0.02, 0.02), new THREE.Vector3(-0.3, 0.06, 0.08), new THREE.Vector3(-0.28, 0.08, 0.16)]);
  k.add(carriage, new THREE.TubeGeometry(lever, 12, 0.007, 6), chrome);
  const pageG = new THREE.PlaneGeometry(0.27, 0.36, 1, 10); pageG.translate(0, 0.18, 0);
  const pp = pageG.attributes.position as THREE.BufferAttribute; for (let i = 0; i < pp.count; i++) { const y = pp.getY(i); pp.setZ(i, -0.25 * (y / 0.36) ** 2); }
  pageG.computeVertexNormals();
  const page = k.add(carriage, pageG, k.std({ map: paper(), roughness: 0.95, side: THREE.DoubleSide }), 0, 0.02, -0.03); page.rotation.x = -0.15;
  // typebars fanned in a half-circle: the mouth
  const barG = new THREE.BoxGeometry(0.006, 0.004, 0.11); barG.translate(0, 0, 0.055);
  const bars = new THREE.InstancedMesh(barG, chrome, 17), bmx = new THREE.Matrix4(), bq = new THREE.Quaternion(), bs = new THREE.Vector3(1, 1, 1), bp = new THREE.Vector3();
  for (let i = 0; i < 17; i++) { const a = (i / 16 - 0.5) * 2.4; bp.set(Math.sin(a) * 0.11, 0.05, 0.02 + Math.cos(a) * 0.11 * 0.3); bars.setMatrixAt(i, bmx.compose(bp, bq.setFromEuler(new THREE.Euler(-0.5, a + Math.PI, 0)), bs)); }
  head.add(bars);
  const eye = new THREE.Object3D(); eye.position.set(0, 0.13, 0.0); head.add(eye);
  // arms: limp sleeves ending in fountain-pen nibs that drip ink
  const gold = k.std({ color: 0xc8a046, roughness: 0.22, metalness: 1 });
  const inkM = k.phys({ color: 0x050508, roughness: 0.05, clearcoat: 1 });
  const nibG = new THREE.ConeGeometry(0.026, 0.2, 4); nibG.rotateX(Math.PI); nibG.scale(1, 1, 0.35);
  const arms: THREE.Group[] = [], drips: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(s * 0.27, F + 1.46, 0); k.body.add(arm); arms.push(arm);
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.07, -0.42, 0.04), new THREE.Vector3(s * 0.05, -0.82, 0.12)]);
    k.add(arm, new THREE.TubeGeometry(c, 20, 0.055, 10), coatM);
    const cuff = k.add(arm, new THREE.CylinderGeometry(0.062, 0.058, 0.06, 12), coatM, s * 0.05, -0.82, 0.12); cuff.rotation.x = 0.25;
    for (let j = 0; j < 3; j++) {
      const nib = k.add(arm, nibG, gold, s * 0.05 + (j - 1) * 0.03, -0.95, 0.12 + (j - 1) * 0.015); nib.rotation.z = (j - 1) * 0.22;
      const drip = k.add(arm, new THREE.SphereGeometry(0.012, 10, 8), inkM, nib.position.x, -1.06, nib.position.z); drip.scale.set(1, 1.6, 1); drips.push(drip);
    }
  }
  k.shadows(); inner.castShadow = false;
  let typed = 0;
  return {
    kind: 'typist', root: k.root, eye, baseY: 0.95, speed: 1.35,
    update(t, dt, s) {
      const walk = Math.min(1, s.speed / 1.4);
      coat.rotation.y = Math.sin(t * 1.3) * 0.03; coat.scale.x = 1 + Math.sin(t * 2.1) * 0.015;
      inner.scale.set(1 + Math.sin(t * 23) * 0.04 * (1 + s.alert), 1, 1 + Math.cos(t * 17) * 0.04);
      arms.forEach((a, i) => { a.rotation.x = Math.sin(t * (2 + walk * 5) + i * Math.PI) * (0.08 + walk * 0.35); a.rotation.z = (i ? -1 : 1) * (0.05 + s.alert * 0.25); });
      // types faster the more it knows you're there; the carriage steps and dings back
      typed += dt * (1.5 + s.alert * 9);
      const step = Math.floor(typed) % 24; carriage.position.x = 0.07 - step * 0.006;
      head.rotation.z = Math.sin(t * 0.9) * 0.08 + (step === 0 ? Math.sin(t * 40) * 0.05 : 0);
      head.rotation.x = -0.12 + s.alert * 0.2; head.position.y = F + 1.82 + Math.sin(t * 3) * 0.01;
      spacebar.position.y = 0.04 - (Math.floor(typed * 3) % 2) * 0.004;
      drips.forEach((d, i) => { const ph = (t * 0.6 + i * 0.37) % 1; d.position.y = -1.06 - ph * ph * 0.8; d.scale.setScalar(ph < 0.95 ? 1 : 0); });
    },
    flash: m => k.flash(m), die: (p, dt) => k.die(p, dt, -0.92),
  };
}

// ---- Censor ------------------------------------------------------------------------------------------
function censor(): Monster {
  const k = new Kit(), cloth = surfaces.cloth();
  const pageM = k.std({ map: pages(), roughness: 0.9 });
  const gilt = k.std({ color: 0xc9a24a, roughness: 0.3, metalness: 1 });
  const book = (w: number, th: number, d: number, color: number) => {
    const g = new THREE.Group(), cov = k.std({ color, map: cloth.map, normalMap: cloth.normalMap, roughness: 0.8 });
    k.add(g, RB(w, 0.018, d, 0.006), cov, 0, -th / 2 + 0.009, 0); k.add(g, RB(w, 0.018, d, 0.006), cov, 0, th / 2 - 0.009, 0);
    k.add(g, RB(0.022, th, d, 0.01), cov, -w / 2 + 0.008, 0, 0);                            // spine
    k.add(g, new THREE.BoxGeometry(w - 0.03, th - 0.03, d - 0.02), pageM, 0.008, 0, 0);
    for (const y of [-th / 3, th / 3]) k.add(g, new THREE.BoxGeometry(0.024, 0.008, d * 0.98), gilt, -w / 2 + 0.006, y, 0);
    return g;
  };
  const stack = new THREE.Group(); k.body.add(stack);
  const specs: [number, number, number, number][] = [[0.52, 0.1, 0.38, 0x5a1a18], [0.46, 0.08, 0.34, 0x1a2a4a], [0.5, 0.11, 0.36, 0x23361f], [0.44, 0.07, 0.33, 0x4a3420]];
  let y = -0.32; const layers: THREE.Group[] = [];
  for (const [w, th, d, c] of specs) { const b = book(w, th, d, c); y += th / 2; b.position.y = y; y += th / 2 + 0.005; b.rotation.y = (Math.random() - 0.5) * 0.5; b.rotation.y += Math.PI / 2; stack.add(b); layers.push(b); }
  // the jaw: an open book on top, pages fanning, a red ribbon marker for a tongue
  const jaw = new THREE.Group(); jaw.position.y = y + 0.02; k.body.add(jaw);
  const jw = 0.5, jd = 0.36, cov = k.std({ color: 0x2a0d0c, map: cloth.map, normalMap: cloth.normalMap, roughness: 0.75 });
  k.add(jaw, RB(jd, 0.018, jw, 0.006), cov); k.add(jaw, new THREE.BoxGeometry(jd - 0.02, 0.04, jw - 0.03), pageM, 0, 0.028, 0);
  const lid = new THREE.Group(); lid.position.set(0, 0.01, -jw / 2); jaw.add(lid);
  k.add(lid, RB(jd, 0.018, jw, 0.006), cov, 0, 0, jw / 2); k.add(lid, new THREE.BoxGeometry(jd - 0.02, 0.04, jw - 0.03), pageM, 0, -0.022, jw / 2);
  const leafG = new THREE.PlaneGeometry(jd - 0.04, jw - 0.04); leafG.rotateX(-Math.PI / 2); leafG.translate(0, 0, (jw - 0.04) / 2);
  const leafM = k.std({ map: paper(), roughness: 0.95, side: THREE.DoubleSide });
  const leaves: THREE.Mesh[] = []; for (let i = 0; i < 6; i++) { const l = k.add(lid, leafG, leafM, 0, -0.04, 0.0); leaves.push(l); }
  const ribbon = k.add(jaw, new THREE.PlaneGeometry(0.03, 0.34, 1, 6), k.phys({ color: 0x9a0d16, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0xff6070), side: THREE.DoubleSide }), 0, -0.14, jw / 2 + 0.01);
  // a camera lens for an eye, set into the spine-out front of the stack
  const lens = new THREE.Group(); lens.position.set(0, -0.1, 0.29); k.body.add(lens);
  const black = k.std({ color: 0x0c0d10, roughness: 0.4, metalness: 0.6 }), chrome = k.std({ color: 0xcfd5dc, roughness: 0.18, metalness: 1 });
  k.add(lens, new THREE.CylinderGeometry(0.085, 0.095, 0.1, 32), black).rotation.x = Math.PI / 2;
  for (const z of [0.02, 0.05]) { k.add(lens, new THREE.TorusGeometry(0.088, 0.006, 8, 32), chrome, 0, 0, z); }
  const grip = k.add(lens, new THREE.CylinderGeometry(0.092, 0.092, 0.03, 32, 1, true), k.std({ color: 0x1a1a1a, roughness: 0.9 }), 0, 0, -0.02); grip.rotation.x = Math.PI / 2;
  const glass = k.add(lens, new THREE.SphereGeometry(0.075, 32, 16, 0, Math.PI * 2, 0, 0.7), k.phys({ color: 0x0b1424, roughness: 0.04, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.6 }), 0, 0, 0.03);
  glass.rotation.x = Math.PI / 2;
  const iris = k.add(lens, new THREE.TorusGeometry(0.03, 0.009, 8, 24), k.std({ color: 0x220000, emissive: 0xff2020, emissiveIntensity: 0.4 }), 0, 0, 0.075);
  const eye = new THREE.Object3D(); eye.position.set(0, 0, 0.12); lens.add(eye);
  // chains wrapped around the stack, and a padlock swinging below
  const iron = k.std({ color: 0x3d3a36, roughness: 0.45, metalness: 0.9 });
  const linkG = new THREE.TorusGeometry(0.026, 0.008, 6, 14);
  const chainN = 30, chains = new THREE.InstancedMesh(linkG, iron, chainN * 2), cm = new THREE.Matrix4(), cq = new THREE.Quaternion(), cs = new THREE.Vector3(1, 1.4, 1), cv = new THREE.Vector3();
  for (let c = 0; c < 2; c++) for (let i = 0; i < chainN; i++) {
    const a = (i / chainN) * Math.PI * 2, tilt = c ? 0.5 : -0.5;
    cv.set(Math.cos(a) * 0.33, -0.12 + Math.sin(a) * Math.sin(tilt) * 0.3, Math.sin(a) * 0.29);
    chains.setMatrixAt(c * chainN + i, cm.compose(cv, cq.setFromEuler(new THREE.Euler(i % 2 ? Math.PI / 2 : 0, -a, tilt)), cs));
  }
  stack.add(chains);
  const hang = new THREE.Group(); hang.position.y = -0.33; k.body.add(hang);
  for (let i = 0; i < 4; i++) { const l = k.add(hang, linkG, iron, 0, -0.04 - i * 0.05, 0); l.rotation.y = i % 2 ? Math.PI / 2 : 0; l.scale.set(1, 1.4, 1); }
  k.add(hang, RB(0.1, 0.085, 0.04, 0.012), k.std({ color: 0xa88a3a, roughness: 0.3, metalness: 1 }), 0, -0.3, 0);
  k.add(hang, new THREE.TorusGeometry(0.035, 0.009, 8, 20, Math.PI), chrome, 0, -0.255, 0);
  // loose pages orbiting it
  const loose: THREE.Mesh[] = []; const lg = new THREE.PlaneGeometry(0.15, 0.2);
  for (let i = 0; i < 8; i++) loose.push(k.add(k.body, lg, leafM));
  k.shadows();
  return {
    kind: 'censor', root: k.root, eye, baseY: 1.25, speed: 1.0,
    update(t, _dt, s) {
      layers.forEach((l, i) => { l.rotation.y += Math.sin(t * 0.7 + i) * 0.002; l.position.x = Math.sin(t * 1.1 + i) * 0.012; });
      k.body.position.y = Math.sin(t * 1.6) * 0.07; k.body.rotation.z = Math.sin(t * 0.8) * 0.05;
      const open = 0.25 + (0.35 + s.alert * 0.5) * (0.5 + 0.5 * Math.sin(t * (1.5 + s.alert * 5)));
      lid.rotation.x = -open;
      leaves.forEach((l, i) => { l.rotation.x = open * (i / 6) * (0.9 + 0.1 * Math.sin(t * 7 + i)); });
      ribbon.rotation.x = 0.2 + Math.sin(t * 2.4) * 0.25; ribbon.position.z = jw / 2 + 0.02;
      hang.rotation.z = Math.sin(t * 1.9) * 0.35; hang.rotation.x = Math.sin(t * 1.3) * 0.2;
      iris.scale.setScalar(1 - s.alert * 0.4 + Math.sin(t * 4) * 0.05);
      loose.forEach((p, i) => { const a = t * (0.5 + s.alert) + i * 0.785; p.position.set(Math.cos(a) * 0.55, Math.sin(t * 1.3 + i) * 0.3, Math.sin(a) * 0.55); p.rotation.set(Math.sin(t * 3 + i), a, Math.cos(t * 2 + i) * 0.6); });
    },
    flash: m => k.flash(m), die: (p, dt) => k.die(p, dt, -1.22),
  };
}

// ---- Shredder ----------------------------------------------------------------------------------------
function shredder(): Monster {
  const k = new Kit(), F = -0.7, br = surfaces.brushed();
  const steel = k.std({ color: 0x4a4f56, map: br.map, normalMap: br.normalMap, roughnessMap: br.roughnessMap, metalness: 0.85, roughness: 0.6 });
  const plastic = k.std({ color: 0x141518, roughness: 0.25, metalness: 0.1 });
  const chrome = k.std({ color: 0xd0d6dd, roughness: 0.18, metalness: 1 });
  // the bin is the chest, the cutter head is the face
  k.add(k.body, RB(0.46, 0.38, 0.72, 0.05), steel, 0, 0, -0.04);
  const vents = k.std({ color: 0x0a0a0a, roughness: 0.6 });
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.add(k.body, RB(0.006, 0.018, 0.22, 0.004), vents, s * 0.232, 0.08 - i * 0.04, -0.12);
  const stk = k.add(k.body, new THREE.PlaneGeometry(0.3, 0.11), k.std({ map: sticker(), roughness: 0.6 }), 0.233, -0.1, 0.12); stk.rotation.y = Math.PI / 2;
  const head = new THREE.Group(); head.position.set(0, 0.17, 0.32); k.body.add(head);
  k.add(head, RB(0.5, 0.16, 0.26, 0.04), plastic);
  k.add(head, new THREE.BoxGeometry(0.38, 0.035, 0.05), k.std({ color: 0x000000, roughness: 1 }), 0, -0.01, 0.12);        // the feed slot
  // twin cutter rollers in the slot: discs of hardened steel
  const disc = new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12); disc.rotateZ(Math.PI / 2);
  const rollers: THREE.InstancedMesh[] = [];
  for (const yy of [0.006, -0.026]) {
    const r = new THREE.InstancedMesh(disc, chrome, 16), m = new THREE.Matrix4();
    for (let i = 0; i < 16; i++) r.setMatrixAt(i, m.makeTranslation(-0.17 + i * 0.0227, 0, 0));
    const g = new THREE.Group(); g.position.set(0, yy, 0.1); g.add(r); head.add(g); rollers.push(r);
  }
  const led = k.add(head, new THREE.SphereGeometry(0.014, 12, 8), k.std({ color: 0x220000, emissive: 0xff1a1a, emissiveIntensity: 2 }), 0.18, 0.085, 0.06);
  const eye = new THREE.Object3D(); eye.position.set(0, 0.03, 0.16); head.add(eye);
  const sw = k.add(head, RB(0.06, 0.02, 0.04, 0.006), k.std({ color: 0x2a2a2a, roughness: 0.5 }), -0.16, 0.085, 0.04);
  // shredded strips hanging out of its mouth
  const stripM = k.std({ map: paper(), roughness: 0.95, side: THREE.DoubleSide });
  const strips: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) { const g = new THREE.PlaneGeometry(0.03, 0.18 + Math.random() * 0.14); g.translate(0, -g.parameters.height / 2, 0); const s = k.add(head, g, stripM, -0.15 + i * 0.037, -0.015, 0.13); strips.push(s); }
  // four articulated desk-lamp legs, a lamp shade for each foot
  const lampM = k.std({ color: 0x1d3a2e, roughness: 0.35, metalness: 0.5 }), bulbM = k.std({ color: 0xffe2b0, emissive: 0xffb860, emissiveIntensity: 1.6 });
  const rodG = new THREE.CylinderGeometry(0.008, 0.008, 1, 8); rodG.translate(0, -0.5, 0);
  const spring = new FnCurve((t, o) => o.set(Math.cos(t * 60) * 0.012, -t * 0.22, Math.sin(t * 60) * 0.012));
  const springG = new THREE.TubeGeometry(spring, 120, 0.003, 4);
  const legs: { hip: THREE.Group; knee: THREE.Group; ph: number }[] = [];
  const L1 = 0.3, L2 = 0.34;
  for (const [x, z, ph] of [[-0.21, 0.24, 0], [0.21, 0.24, Math.PI], [-0.21, -0.3, Math.PI], [0.21, -0.3, 0]] as const) {
    const hip = new THREE.Group(); hip.position.set(x, -0.14, z); k.body.add(hip);
    k.add(hip, new THREE.CylinderGeometry(0.03, 0.03, 0.05, 16), chrome).rotation.z = Math.PI / 2;
    for (const dx of [-0.018, 0.018]) { const r = k.add(hip, rodG, lampM, dx, 0, 0); r.scale.y = L1; }
    k.add(hip, springG, chrome, 0, -0.04, 0.02);
    const knee = new THREE.Group(); knee.position.y = -L1; hip.add(knee);
    k.add(knee, new THREE.CylinderGeometry(0.022, 0.022, 0.06, 14), chrome).rotation.z = Math.PI / 2;
    for (const dx of [-0.018, 0.018]) { const r = k.add(knee, rodG, lampM, dx, 0, 0); r.scale.y = L2; }
    const foot = new THREE.Group(); foot.position.y = -L2; knee.add(foot);
    k.add(foot, new THREE.ConeGeometry(0.07, 0.08, 20, 1, true), lampM, 0, -0.02, 0).material.side = THREE.DoubleSide;
    k.add(foot, new THREE.SphereGeometry(0.025, 12, 8), bulbM, 0, -0.04, 0);
    legs.push({ hip, knee, ph });
  }
  // the tail: its power cord, plug still on the end
  const tail = new THREE.Group(); tail.position.set(0, -0.05, -0.4); k.body.add(tail);
  const cord = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, 0.12, -0.18), new THREE.Vector3(-0.06, 0.2, -0.36), new THREE.Vector3(0.02, 0.1, -0.5)]);
  k.add(tail, new THREE.TubeGeometry(cord, 40, 0.012, 8), k.std({ color: 0x0d0d0f, roughness: 0.5 }));
  const plug = new THREE.Group(); plug.position.set(0.02, 0.1, -0.52); tail.add(plug);
  k.add(plug, RB(0.05, 0.035, 0.07, 0.01), k.std({ color: 0xe8e6e0, roughness: 0.4 }));
  for (const dx of [-0.012, 0.012]) k.add(plug, new THREE.BoxGeometry(0.004, 0.016, 0.04), chrome, dx, 0, -0.05);
  k.shadows();
  let gait = 0;
  return {
    kind: 'shredder', root: k.root, eye, baseY: -F, speed: 2.1,
    update(t, dt, s) {
      const walk = Math.min(1, s.speed / 1.6); gait += dt * (2 + walk * 9);
      legs.forEach(l => { const p = gait + l.ph; l.hip.rotation.x = 0.55 + Math.sin(p) * (0.1 + walk * 0.45); l.knee.rotation.x = -1.1 + Math.max(0, Math.cos(p)) * (0.15 + walk * 0.5); });
      k.body.position.y = Math.abs(Math.sin(gait)) * 0.025 * walk;
      k.body.rotation.z = Math.sin(gait) * 0.03 * walk;
      rollers.forEach((r, i) => { r.parent!.rotation.x += dt * (4 + s.alert * 30) * (i ? -1 : 1); });
      strips.forEach((st, i) => { st.rotation.x = Math.sin(t * 5 + i) * 0.25 * (0.4 + walk); st.rotation.z = Math.sin(t * 3 + i * 2) * 0.1; });
      tail.rotation.y = Math.sin(t * 2.2) * (0.35 + s.alert * 0.4); tail.rotation.x = Math.sin(t * 1.4) * 0.1;
      head.rotation.x = Math.sin(t * 1.8) * 0.05 + s.alert * 0.12;
      led.scale.setScalar(s.alert > 0.5 ? (Math.sin(t * 20) > 0 ? 1.4 : 0.6) : 1);
      sw.rotation.y = 0;
    },
    flash: m => k.flash(m), die: (p, dt) => k.die(p, dt, -0.68),
  };
}

export const MONSTERS: Record<MonsterKind, () => Monster> = { typist, censor, shredder };
export const MONSTER_ORDER: MonsterKind[] = ['typist', 'shredder', 'censor'];
