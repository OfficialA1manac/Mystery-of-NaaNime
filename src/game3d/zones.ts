// 3D zones built in code: modelled props, PBR surfaces, shadow-casting key lights, fog; light enough for a phone. Each zone exposes named
// interactables (story actions point at them by id), collision boxes, a start point and an update loop.
import * as THREE from 'three';
import type { ZoneId } from '../engine/types';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clockFace, glowTexture, logbookTexture, photoTexture, posterTexture, signTexture, windowsTexture } from './textures';
import { pbr, surfaces } from './materials';

export interface Interactable { id: string; object: THREE.Object3D; radius: number; base: THREE.Vector3 }
export interface Zone {
  id: ZoneId;
  root: THREE.Group;
  colliders: THREE.Box3[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  start: [number, number, number];                 // x, z, facing (deg; 0 = looking toward -z)
  spots: Record<string, THREE.Vector3>;           // where characters / enemies stand
  interactables: Record<string, Interactable>;
  background: THREE.Color;
  fog: THREE.Fog | THREE.FogExp2;
  /** How strongly the image-based environment lights and reflects (0 = none). */
  envIntensity: number;
  /** `frozen` = time is stopped (Sapphire Gate) — clocks, beams, waves hold still. */
  update(t: number, dt: number, frozen: boolean, running: boolean): void;
}

const std = (color: number | string, rough = 0.85, metal = 0, emissive?: number | string, ei = 1) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...(emissive !== undefined ? { emissive, emissiveIntensity: ei } : {}) });

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, collide?: THREE.Box3[]) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); parent.add(m);
  if (collide) collide.push(new THREE.Box3().setFromObject(m));
  return m;
}

function glowSprite(color: number, size: number, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); return s;
}

function stars(n: number, radius: number) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.9 + 0.1);
    p[i * 3] = Math.sin(ph) * Math.cos(th) * radius; p[i * 3 + 1] = Math.cos(ph) * radius; p[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * radius;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 1.6, sizeAttenuation: false, fog: false }));
}

function sea(size: number, y: number) {
  const g = new THREE.PlaneGeometry(size, size, 120, 120); g.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: 0x0a1a2c, roughness: 0.18, metalness: 0.55 });
  const time = { value: 0 };
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float w1 = sin(position.x * 0.08 + uTime * 0.9) * 0.4, w2 = cos(position.z * 0.06 + uTime * 0.7) * 0.4;
        transformed.y += w1 + w2;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal = normalize(vec3(-0.032 * cos(position.x * 0.08 + uTime * 0.9), 1.0, 0.024 * sin(position.z * 0.06 + uTime * 0.7)));`);
  };
  const m = new THREE.Mesh(g, mat);
  m.position.y = y;
  return { mesh: m, update: (t: number) => { time.value = t; } };
}

/** Rain as GPU-animated streaks: one draw call, no per-frame CPU updates. */
function rain(count: number, area: [number, number, number, number], top = 12) {
  const [x0, x1, z0, z1] = area;
  const pos = new Float32Array(count * 6), seed = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0), y = Math.random() * top;
    pos.set([x, y, z, x - 0.02, y - 0.35, z], i * 6); seed[i * 2] = seed[i * 2 + 1] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uTop: { value: top } },
    vertexShader: `uniform float uTime; uniform float uTop; attribute float seed; varying float vA;
      void main() { vec3 p = position; p.y = mod(p.y - uTime * (9.0 + seed * 4.0), uTop); vA = 0.25 + 0.3 * seed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(0.75, 0.82, 0.9, vA); }',
  });
  const l = new THREE.LineSegments(g, mat);
  l.frustumCulled = false;
  return { mesh: l, update: (t: number) => { mat.uniforms.uTime.value = t; } };
}

/** The lighthouse beam: a long additive cone that sweeps, plus a five-point star flare at the lamp. */
function beam(height: number, len: number) {
  const g = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(len * 0.12, len, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  cone.rotation.z = Math.PI / 2; cone.position.x = len / 2;
  const arm = new THREE.Group(); arm.add(cone); arm.position.y = height; g.add(arm);
  const flare = glowSprite(0xbfe3ff, 6); flare.position.y = height; g.add(flare);
  return { group: g, update: (t: number) => { arm.rotation.y = t * 0.45; flare.material.opacity = 0.7 + 0.3 * Math.sin(t * 3); } };
}

function interact(id: string, object: THREE.Object3D, radius = 0.6): Interactable {
  return { id, object, radius, base: object.position.clone() };
}

// ---------------------------------------------------------------------------------------------------
// ---- modelling helpers ---------------------------------------------------------------------------------
function rbox(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D, collide?: THREE.Box3[], r = 0.02) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)), mat);
  m.position.set(x, y, z); parent.add(m);
  if (collide) collide.push(new THREE.Box3().setFromObject(m));
  return m;
}
function cyl(rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); parent.add(m); return m;
}
function tube(points: [number, number, number][], r: number, mat: THREE.Material, parent: THREE.Object3D, seg = 24) {
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), seg, r, 8), mat); parent.add(m); return m;
}
/** A clock gear: a toothed disc with a hub hole and spokes cut out, extruded. */
function gearGeometry(r: number, teeth: number, thick: number) {
  const sh = new THREE.Shape(), ri = r * 0.86;
  for (let i = 0; i < teeth * 4; i++) { const a = (i / (teeth * 4)) * Math.PI * 2, rr = (i % 4 < 2) ? r : ri; i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  const hub = new THREE.Path(); hub.absarc(0, 0, r * 0.12, 0, Math.PI * 2, true); sh.holes.push(hub);
  for (let k = 0; k < 4; k++) { const a0 = k * Math.PI / 2 + 0.25, a1 = a0 + Math.PI / 2 - 0.5, h = new THREE.Path(); h.absarc(0, 0, r * 0.7, a0, a1, false); h.absarc(0, 0, r * 0.25, a1, a0, true); sh.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.2, bevelSize: thick * 0.2, bevelSegments: 1, curveSegments: 6 });
  g.center(); return g;
}
/** A shadow-casting key light (moon) covering a box of the zone. */
function moonLight(color: number, intensity: number, from: [number, number, number], at: [number, number, number], half: number, size = 2048) {
  const l = new THREE.DirectionalLight(color, intensity);
  l.position.set(...from); l.target.position.set(...at);
  l.castShadow = true; l.shadow.mapSize.set(size, size);
  const c = l.shadow.camera; c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = 1; c.far = 80;
  l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; l.shadow.radius = 3;
  return [l, l.target] as const;
}
function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas'); el.width = w; el.height = h; draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Rows of lit drinks behind a vending machine's window. */
const vendTex = (warm: boolean) => canvasTex(128, 192, c => {
  c.fillStyle = warm ? '#fff6e6' : '#eef6ff'; c.fillRect(0, 0, 128, 192);
  const cols = ['#c8102e', '#1d4ed8', '#f59e0b', '#16a34a', '#7c3aed', '#0f172a', '#e11d48', '#0ea5e9'];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) {
    const x = 8 + i * 19, y = 10 + r * 44; c.fillStyle = cols[(r * 3 + i) % cols.length];
    c.beginPath(); c.roundRect(x, y + 6, 13, 26, 3); c.fill(); c.fillRect(x + 4, y, 5, 8);
    c.fillStyle = '#ddd'; c.fillRect(x, y + 14, 13, 6); c.fillStyle = '#e11'; c.fillRect(x + 3, y + 36, 7, 3);
  }
});
/** A woven rug. */
const rugTex = () => canvasTex(256, 384, c => {
  c.fillStyle = '#5a1e1a'; c.fillRect(0, 0, 256, 384);
  c.strokeStyle = '#c9a25a'; c.lineWidth = 6; c.strokeRect(14, 14, 228, 356); c.lineWidth = 2; c.strokeRect(28, 28, 200, 328);
  for (let i = 0; i < 6; i++) { c.save(); c.translate(128, 192); c.rotate(i * Math.PI / 3); c.fillStyle = i % 2 ? '#1d3a4a' : '#c9a25a'; c.beginPath(); c.ellipse(0, 50, 18, 46, 0, 0, 7); c.fill(); c.restore(); }
  for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`; c.fillRect(Math.random() * 256, Math.random() * 384, 2, 1); }
});
/** Grass blades as one instanced mesh; a vertex shader sways them in the wind. */
function grassField(n: number, area: [number, number, number, number], y: (x: number, z: number) => number, time: { value: number }, skip?: (x: number, z: number) => boolean) {
  const blade = new THREE.PlaneGeometry(0.05, 0.42, 1, 3); blade.translate(0, 0.21, 0);
  const bp = blade.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) { const t = bp.getY(i) / 0.42; bp.setX(i, bp.getX(i) * (1 - t * 0.9)); bp.setZ(i, t * t * 0.08); }
  blade.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x3f5a2e, roughness: 0.9, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = time;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float ph = instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.4;
      float k = position.y * position.y * 3.0;
      transformed.x += (sin(uTime * 1.8 + ph) * 0.06 + sin(uTime * 4.3 + ph * 2.0) * 0.02) * k;
      transformed.z += cos(uTime * 1.5 + ph) * 0.04 * k;
      #endif`);
  };
  const im = new THREE.InstancedMesh(blade, mat, n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  let k = 0;
  for (let i = 0; i < n * 3 && k < n; i++) {
    const x = area[0] + Math.random() * (area[1] - area[0]), z = area[2] + Math.random() * (area[3] - area[2]);
    if (skip?.(x, z)) continue;
    p.set(x, y(x, z), z); q.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3)); s.set(1, 0.6 + Math.random() * 0.9, 1);
    im.setMatrixAt(k, m.compose(p, q, s)); im.setColorAt(k++, c.setHSL(0.22 + Math.random() * 0.08, 0.35 + Math.random() * 0.2, 0.18 + Math.random() * 0.14));
  }
  im.count = k; im.userData.receiveOnly = true;
  return im;
}

// ---------------------------------------------------------------------------------------------------
// The Gatehouse is modelled on Inubosaki Lighthouse, Chiba — a white tower on a sea cliff, Japan's first sunrise.
// Inside the lantern room: a first-order Fresnel lens on a cast-iron pedestal, the keeper's desk, the stair hatch.
function gatehouse(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  const R = 4.6;
  root.add(new THREE.HemisphereLight(0x6a88c0, 0x141822, 0.55));
  root.add(...moonLight(0xb8ccff, 1.5, [-14, 18, -10], [0, 0, 0], 7, 1024));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 64), pbr(surfaces.concrete(), { color: 0x9aa0a8, repeat: [2, 2] })); floor.rotation.x = -Math.PI / 2; root.add(floor);
  const iron = pbr(surfaces.paintedMetal(), { color: 0x3c4552, metalness: 0.6 });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.0, 64, 1, true), iron); wall.position.y = 0.5; (wall.material as THREE.Material).side = THREE.DoubleSide; root.add(wall);
  const sill = new THREE.Mesh(new THREE.TorusGeometry(R, 0.06, 8, 64), iron); sill.rotation.x = Math.PI / 2; sill.position.y = 1.0; root.add(sill);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 2.4, 64, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.06, roughness: 0.03, metalness: 0.1, clearcoat: 1, envMapIntensity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.y = 2.2; root.add(glass);
  // diagonal astragals (Inubosaki's lantern has a diamond lattice), and the frame rings
  const astr = pbr(surfaces.paintedMetal(), { color: 0x20262e, metalness: 0.7 });
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) {
    const a0 = i / 16 * Math.PI * 2, a1 = a0 + s * Math.PI / 8;
    tube([[Math.cos(a0) * R, 1.0, Math.sin(a0) * R], [Math.cos((a0 + a1) / 2) * R * 1.004, 2.2, Math.sin((a0 + a1) / 2) * R * 1.004], [Math.cos(a1) * R, 3.4, Math.sin(a1) * R]], 0.025, astr, root, 8);
  }
  for (const y of [1.0, 3.4]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.05, 8, 64), astr); ring.rotation.x = Math.PI / 2; ring.position.y = y; root.add(ring); }
  // copper dome, gone green, with a vent ball and lightning rod
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R + 0.2, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4f7f72, roughness: 0.55, metalness: 0.65, side: THREE.DoubleSide }));
  dome.scale.y = 0.38; dome.position.y = 3.45; root.add(dome);
  // the outside gallery railing, seen through the glass
  const rail = new THREE.Mesh(new THREE.TorusGeometry(R + 0.9, 0.03, 6, 80), astr); rail.rotation.x = Math.PI / 2; rail.position.y = 1.05; root.add(rail);
  const bal = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.015, 1.05, 6), astr, 72), bm = new THREE.Matrix4();
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; bal.setMatrixAt(i, bm.makeTranslation(Math.cos(a) * (R + 0.9), 0.52, Math.sin(a) * (R + 0.9))); }
  root.add(bal);
  const deck = new THREE.Mesh(new THREE.RingGeometry(R, R + 1.0, 64), iron); deck.rotation.x = -Math.PI / 2; deck.position.y = -0.02; root.add(deck);
  // pedestal (cast iron, lathe-turned) and the Fresnel lens: stacked glass prism rings around the lamp
  const ped = new THREE.Mesh(new THREE.LatheGeometry([[0.0, 0], [0.75, 0], [0.75, 0.08], [0.5, 0.14], [0.42, 0.5], [0.46, 0.75], [0.62, 0.82], [0.62, 0.9], [0, 0.9]].map(([x, y]) => new THREE.Vector2(x, y)), 40), new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.35, metalness: 0.8 }));
  root.add(ped);
  colliders.push(new THREE.Box3(new THREE.Vector3(-0.9, 0, -0.9), new THREE.Vector3(0.9, 3, 0.9)));
  const lens = new THREE.Group(); lens.position.y = 1.55; root.add(lens);
  const brass = new THREE.MeshStandardMaterial({ color: 0xb58a3c, roughness: 0.28, metalness: 1 });
  const prism = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.3, clearcoat: 1, iridescence: 0.5, envMapIntensity: 0.4, emissive: 0x6fb0f0, emissiveIntensity: 0.06, depthWrite: false, side: THREE.DoubleSide });
  for (let i = -6; i <= 6; i++) {
    const y = i * 0.075, r = Math.sqrt(Math.max(0.02, 0.62 * 0.62 - y * y)) + 0.02;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.032, 6, 40), prism); ring.rotation.x = Math.PI / 2; ring.position.y = y; ring.scale.z = 0.6; lens.add(ring);
  }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; tube([[Math.cos(a) * 0.5, -0.5, Math.sin(a) * 0.5], [Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68], [Math.cos(a) * 0.5, 0.5, Math.sin(a) * 0.5]], 0.012, brass, lens, 10); }
  for (const y of [-0.52, 0.52]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 8, 40), brass); r.rotation.x = Math.PI / 2; r.position.y = y; lens.add(r); }
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.3, 32), brass); cap.position.y = 0.67; lens.add(cap);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xbfe0ff, emissiveIntensity: 1.6 })); lamp.scale.setScalar(0.7); lens.add(lamp);
  const lampLight = new THREE.PointLight(0xa8d4ff, 7, 10, 1.5); lampLight.position.y = 1.6; root.add(lampLight);
  const b = beam(1.55, 70); root.add(b.group);
  // keeper's desk: wood, drawers, an open logbook, a photo, a brass desk lamp
  const wood = pbr(surfaces.woodFloor(), { color: 0xa07850, repeat: [0.6, 0.6] });
  const desk = new THREE.Group(); desk.position.set(-3.1, 0, -1.3); root.add(desk);
  rbox(1.45, 0.06, 0.75, wood, 0, 0.8, 0, desk, undefined, 0.015);
  rbox(0.45, 0.72, 0.68, wood, -0.48, 0.4, 0, desk, undefined, 0.01);
  for (let i = 0; i < 3; i++) { rbox(0.4, 0.2, 0.02, wood, -0.48, 0.65 - i * 0.23, 0.345, desk, undefined, 0.005); cyl(0.015, 0.015, 0.06, brass, -0.48, 0.65 - i * 0.23, 0.36, desk).rotation.x = Math.PI / 2; }
  for (const [x, z] of [[0.66, -0.32], [0.66, 0.32]]) cyl(0.025, 0.02, 0.78, wood, x, 0.39, z, desk);
  colliders.push(new THREE.Box3(new THREE.Vector3(-3.85, 0, -1.7), new THREE.Vector3(-2.35, 1, -0.9)));
  const logbook = new THREE.Group(); logbook.position.set(-3.25, 0.84, -1.3); root.add(logbook);
  rbox(0.54, 0.02, 0.38, new THREE.MeshStandardMaterial({ color: 0x3a1a12, roughness: 0.7 }), 0, 0, 0, logbook, undefined, 0.006);
  const log = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), new THREE.MeshStandardMaterial({ map: logbookTexture(), roughness: 0.9 }));
  log.rotation.x = -Math.PI / 2; log.position.y = 0.012; logbook.add(log);
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.2), new THREE.MeshStandardMaterial({ map: photoTexture(), roughness: 0.5 }));
  photo.position.set(-2.7, 0.97, -1.5); photo.rotation.x = -0.35; root.add(photo);
  rbox(0.29, 0.23, 0.02, brass, -2.7, 0.97, -1.512, root, undefined, 0.006).rotation.x = -0.35;
  const dl = new THREE.Group(); dl.position.set(-3.65, 0.83, -1.5); root.add(dl);
  cyl(0.08, 0.09, 0.03, brass, 0, 0.015, 0, dl, 24);
  tube([[0, 0.02, 0], [0.05, 0.3, 0.05], [0.18, 0.42, 0.12]], 0.008, brass, dl, 12);
  const shade = cyl(0.04, 0.1, 0.1, new THREE.MeshStandardMaterial({ color: 0x1d4a33, roughness: 0.3, metalness: 0.5, side: THREE.DoubleSide }), 0.2, 0.38, 0.13, dl, 24); shade.rotation.z = -0.5;
  const deskLamp = new THREE.PointLight(0xffc27a, 1.6, 3); deskLamp.position.set(-3.4, 1.15, -1.35); root.add(deskLamp);
  // stair hatch: a dark opening with an iron railing and warm light from below
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.62, 32), new THREE.MeshBasicMaterial({ color: 0x07080a })); hatch.rotation.x = -Math.PI / 2; hatch.position.set(2.9, 0.005, 2.2); root.add(hatch);
  const railM = new THREE.MeshStandardMaterial({ color: 0x5a6574, roughness: 0.35, metalness: 0.85 });
  const railG = new THREE.Group(); railG.position.set(2.9, 0, 2.2); root.add(railG);
  tube([[-0.62, 0.95, 0], [-0.44, 0.95, -0.44], [0, 0.95, -0.62], [0.44, 0.95, -0.44], [0.62, 0.95, 0]], 0.025, railM, railG, 20);
  for (const a of [Math.PI, Math.PI * 1.25, Math.PI * 1.5, Math.PI * 1.75, 0]) cyl(0.015, 0.015, 0.95, railM, Math.cos(a) * 0.62, 0.475, Math.sin(a) * 0.62, railG, 8);
  const rail2 = new THREE.Object3D(); rail2.position.set(2.9, 0.6, 1.6); root.add(rail2);
  const hatchGlow = glowSprite(0xffb070, 1.4, 0.5); hatchGlow.position.set(2.9, 0.2, 2.2); root.add(hatchGlow);
  const below = new THREE.PointLight(0xffa860, 1.2, 2.5); below.position.set(2.9, -0.3, 2.2); root.add(below);
  // outside: sky, the sea far below, distant town lights, the moon
  root.add(stars(900, 300));
  const s = sea(600, -40); s.mesh.userData.receiveOnly = true; root.add(s.mesh);
  for (let i = 0; i < 60; i++) { const g = glowSprite(0xffb36a, 2 + Math.random() * 2, 0.6); const a = -0.6 + Math.random() * 1.2; g.position.set(Math.sin(a) * 120, -36, -Math.cos(a) * 120); root.add(g); }
  const moon = glowSprite(0xdfe8ff, 40, 0.9); moon.position.set(-80, 70, -160); root.add(moon);
  return {
    id: 'gatehouse', root, colliders, bounds: { minX: -R + 0.5, maxX: R - 0.5, minZ: -R + 0.5, maxZ: R - 0.5 },
    start: [0, 3.2, 0], spots: {}, background: new THREE.Color(0x03060f), fog: new THREE.FogExp2(0x050a16, 0.006),
    envIntensity: 0.35,
    interactables: { lamp: interact('lamp', lens, 0.9), logbook: interact('logbook', logbook, 0.5), photo: interact('photo', photo, 0.4), stairs: interact('stairs', rail2, 0.8) },
    update(t, _dt, frozen) { if (!frozen) { b.update(t); s.update(t); lens.rotation.y = t * 0.45; } lamp.scale.setScalar(1 + 0.04 * Math.sin(t * 2)); hatchGlow.material.opacity = 0.4 + 0.2 * Math.sin(t * 1.3); },
  };
}

// ---------------------------------------------------------------------------------------------------
// Minamisato is modelled on Onomichi, Hiroshima — a real hillside port town on the Seto Inland Sea, with
// temple stairs climbing the slope, narrow shopping lanes, overhead power lines and ferries crossing the strait.
function harbour(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  root.add(new THREE.HemisphereLight(0x5a7a8a, 0x0a1014, 0.5));
  root.add(...moonLight(0x9fb4d8, 0.9, [10, 24, -4], [0, 0, -10], 22));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 60), pbr(surfaces.asphalt(), { repeat: [2, 8], metalness: 0.25, normal: 0.5 }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -12; ground.userData.receiveOnly = true; root.add(ground);
  // sidewalks with granite curbs
  const conc = pbr(surfaces.concrete(), { color: 0x8a8e94, repeat: [1, 14] });
  for (const s of [-1, 1]) { rbox(1.6, 0.14, 60, conc, s * 5.1, 0.07, -12, root, undefined, 0.02); }
  const tiles = pbr(surfaces.tiles(), { repeat: [3, 2], metalness: 0.3, roughness: 0.6 });
  const siding = pbr(surfaces.siding(), { repeat: [2, 2] }), plaster = pbr(surfaces.plaster(), { repeat: [2, 1.5] });
  const nor = [0x1e3a5a, 0x7a2a24, 0x2a4a2a, 0x5a3a6a];
  const lanterns: THREE.Mesh[] = [];
  const lanternM = new THREE.MeshStandardMaterial({ color: 0xb8231c, emissive: 0xff4a24, emissiveIntensity: 1.1, roughness: 0.7 });
  const acM = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.5 });
  const fan = canvasTex(64, 64, c => { c.fillStyle = '#cfcfc8'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#222'; c.beginPath(); c.arc(32, 32, 26, 0, 7); c.fill(); c.strokeStyle = '#aaa'; c.lineWidth = 2; for (let r = 6; r < 26; r += 5) { c.beginPath(); c.arc(32, 32, r, 0, 7); c.stroke(); } });
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) {
    if (side < 0 && i === 3) continue;                                            // the alley where the shrine stairs climb
    const h = 5.2 + ((i * 7 + (side > 0 ? 3 : 0)) % 4) * 0.9, z = 6 - i * 5.4, seed = i * 2 + (side > 0 ? 1 : 0);
    const win = windowsTexture(seed, 3, 4);
    const facade = new THREE.MeshStandardMaterial({ map: win, emissive: 0xffffff, emissiveMap: win, emissiveIntensity: 0.8, roughness: 0.6, metalness: 0.1 });
    const wallM = i % 3 === 1 ? plaster : siding;
    const mats = [wallM, wallM, wallM, wallM, wallM, wallM]; mats[side < 0 ? 0 : 1] = facade;
    const m = new THREE.Mesh(new THREE.BoxGeometry(4, h, 5), mats);
    m.position.set(side * 7.9, h / 2, z); root.add(m); colliders.push(new THREE.Box3().setFromObject(m));
    // gabled kawara roof with a ridge cap
    const roofShape = new THREE.Shape([new THREE.Vector2(-2.4, 0), new THREE.Vector2(0, 1.5), new THREE.Vector2(2.4, 0)]);
    const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 5.3, bevelEnabled: false }), tiles); roof.position.set(side * 7.9, h, z - 2.65); root.add(roof);
    cyl(0.1, 0.1, 5.4, new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.4, metalness: 0.4 }), side * 7.9, h + 1.5, z, root, 10).rotation.x = Math.PI / 2;
    // a tiled hisashi eave over the shopfront, on wooden brackets
    const eave = rbox(1.3, 0.06, 5.2, tiles, side * 5.4, 2.75, z, root, undefined, 0.02); eave.rotation.z = side * 0.3;
    for (const dz of [-2.2, 2.2]) tube([[side * 5.9, 2.3, z + dz], [side * 5.55, 2.55, z + dz], [side * 5.1, 2.62, z + dz]], 0.035, siding, root, 6);
    // noren: two cloth panels with a slit
    for (const dz of [-0.36, 0.36]) {
      const n = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.75, 1, 4), new THREE.MeshPhysicalMaterial({ color: nor[(i + (side > 0 ? 1 : 0)) % nor.length], roughness: 0.9, sheen: 0.5, sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide }));
      n.position.set(side * 5.86, 2.05, z + 0.8 + dz); n.rotation.y = -side * Math.PI / 2; root.add(n);
    }
    // paper lanterns, air-con units, potted plants: the clutter of a real lane
    if ((i + (side > 0 ? 1 : 0)) % 2 === 0) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 12), lanternM); l.scale.y = 1.35; l.position.set(side * 5.6, 2.3, z - 1.2); root.add(l); lanterns.push(l);
      cyl(0.12, 0.12, 0.05, new THREE.MeshStandardMaterial({ color: 0x111111 }), side * 5.6, 2.62, z - 1.2, root); cyl(0.12, 0.12, 0.05, new THREE.MeshStandardMaterial({ color: 0x111111 }), side * 5.6, 1.98, z - 1.2, root);
      const ll = new THREE.PointLight(0xff5a30, 1.2, 3.5); ll.position.set(side * 5.3, 2.3, z - 1.2); root.add(ll);
    }
    if (i % 2 === 1) {
      const ac = rbox(0.28, 0.55, 0.75, acM, side * 5.75, 3.8, z + 1.4, root, undefined, 0.02);
      const g = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshStandardMaterial({ map: fan, roughness: 0.6 })); g.position.set(-side * 0.145, 0, 0); g.rotation.y = -side * Math.PI / 2; ac.add(g);
    }
    if (i % 3 === 2) {
      cyl(0.18, 0.14, 0.32, new THREE.MeshStandardMaterial({ color: 0x8a4a2a, roughness: 0.8 }), side * 4.6, 0.3, z - 1.8, root);
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshStandardMaterial({ color: 0x2a4a22, roughness: 0.9, flatShading: true })); bush.position.set(side * 4.6, 0.68, z - 1.8); root.add(bush);
    }
  }
  // a parked bicycle (mamachari) by the poster
  const bike = new THREE.Group(); bike.position.set(-3.9, 0, -6); bike.rotation.y = 0.1; root.add(bike);
  const bikeM = new THREE.MeshStandardMaterial({ color: 0x7a1820, roughness: 0.35, metalness: 0.6 }), tyre = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.8 }), spokeM = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 1, roughness: 0.2 });
  for (const z of [-0.55, 0.55]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.025, 8, 32), tyre); w.position.set(0, 0.35, z); w.rotation.y = Math.PI / 2; bike.add(w); const sp = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 1, roughness: 0.3, wireframe: true })); sp.position.copy(w.position); sp.rotation.y = Math.PI / 2; bike.add(sp); }
  tube([[0, 0.35, -0.55], [0, 0.55, -0.05], [0, 0.85, 0.35], [0, 0.35, 0.55]], 0.022, bikeM, bike, 16);
  tube([[0, 0.55, -0.05], [0, 0.9, -0.15]], 0.02, bikeM, bike, 4);
  rbox(0.12, 0.05, 0.24, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 }), 0, 0.93, -0.18, bike, undefined, 0.02);
  tube([[0, 0.85, 0.35], [0, 1.0, 0.42], [-0.25, 1.02, 0.36]], 0.012, spokeM, bike, 8); tube([[0, 1.0, 0.42], [0.25, 1.02, 0.36]], 0.012, spokeM, bike, 4);
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.25, 4, 2, 4), new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 1, roughness: 0.3, wireframe: true })); basket.position.set(0, 0.9, 0.62); bike.add(basket);
  // concrete utility poles with crossarms, transformer cans and sagging cables
  const poleM = pbr(surfaces.concrete(), { color: 0x9a9a94, repeat: [0.3, 3] }), darkM = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.5, metalness: 0.6 });
  const poles: [number, number][] = [[-4.4, 4], [4.4, -6], [-4.4, -16], [4.4, -24]];
  for (const [x, z] of poles) {
    cyl(0.12, 0.17, 8, poleM, x, 4, z, root, 14); colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 4, z), new THREE.Vector3(0.36, 8, 0.36)));
    rbox(1.6, 0.1, 0.1, darkM, x, 7, z, root, undefined, 0.02);
    cyl(0.22, 0.22, 0.6, new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.4, metalness: 0.7 }), x - Math.sign(x) * 0.35, 6.2, z, root, 16);
    for (const dx of [-0.6, 0, 0.6]) cyl(0.04, 0.05, 0.12, new THREE.MeshStandardMaterial({ color: 0xd0e0e8, roughness: 0.2 }), x + dx, 7.11, z, root, 8);
  }
  const wireM = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.6 });
  for (let i = 0; i < poles.length - 1; i++) for (const dx of [-0.6, 0, 0.6]) {
    const [x1, z1] = poles[i], [x2, z2] = poles[i + 1];
    const pts = Array.from({ length: 10 }, (_, k): [number, number, number] => { const t = k / 9; return [x1 + dx + (x2 - x1) * t, 7.15 - Math.sin(t * Math.PI) * 0.7, z1 + (z2 - z1) * t]; });
    tube(pts, 0.012, wireM, root, 20).userData.noShadow = false;
  }
  // street lamps: steel pole, curved arm, sodium head
  const lamps: THREE.Sprite[] = [];
  const steel = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.4, metalness: 0.8 });
  for (const [x, z] of [[-4.5, -1], [4.5, -11], [-4.5, -21]]) {
    cyl(0.06, 0.09, 4.3, steel, x, 2.15, z, root, 12); colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 2, z), new THREE.Vector3(0.2, 4, 0.2)));
    const dir = -Math.sign(x);
    tube([[x, 4.2, z], [x + dir * 0.3, 4.5, z], [x + dir * 0.9, 4.45, z]], 0.04, steel, root, 10);
    rbox(0.5, 0.1, 0.22, steel, x + dir * 1.0, 4.4, z, root, undefined, 0.04);
    const head = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshBasicMaterial({ color: 0xffd39a, side: THREE.DoubleSide })); head.rotation.x = Math.PI / 2; head.position.set(x + dir * 1.0, 4.34, z); root.add(head);
    const l = new THREE.SpotLight(0xffb873, 22, 14, 1.05, 0.6, 1.4); l.position.set(x + dir * 1.0, 4.3, z); l.target.position.set(x + dir * 1.6, 0, z); root.add(l, l.target);
    const g = glowSprite(0xffb873, 2.4, 0.65); g.position.set(x + dir * 1.0, 4.3, z); root.add(g); lamps.push(g);
  }
  // glowing vending machines — every Japanese street at night has one
  for (const [x, z, warm] of [[-4.0, 1.2, false], [4.0, -15.5, true]] as const) {
    const vm = new THREE.Group(); vm.position.set(x, 0, z); vm.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; root.add(vm);
    rbox(0.9, 1.85, 0.7, new THREE.MeshStandardMaterial({ color: warm ? 0xc8202a : 0xe8ecf2, roughness: 0.3, metalness: 0.4 }), 0, 0.93, 0, vm, undefined, 0.04);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 1.05), new THREE.MeshBasicMaterial({ map: vendTex(warm) })); front.position.set(0, 1.25, 0.352); vm.add(front);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.07), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, clearcoat: 1, depthWrite: false })); pane.position.set(0, 1.25, 0.36); vm.add(pane);
    rbox(0.5, 0.16, 0.06, new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 }), 0, 0.28, 0.36, vm, undefined, 0.02);
    const vl = new THREE.PointLight(warm ? 0xfff0d8 : 0xe8f4ff, 2.2, 4.5); vl.position.set(0, 1.2, 0.8); vm.add(vl);
    colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 1, z), new THREE.Vector3(0.8, 2, 0.9)));
  }
  // shrine stairs of worn stone climbing the hill, a vermilion torii at the foot
  const torii = new THREE.Group(); torii.position.set(-5.6, 0, -9.5); torii.rotation.y = Math.PI / 2;
  const red = new THREE.MeshStandardMaterial({ color: 0xb8301e, roughness: 0.55 }), blk = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.6 });
  for (const s of [-0.95, 0.95]) { cyl(0.11, 0.13, 3.1, red, s, 1.55, 0, torii, 16); cyl(0.16, 0.16, 0.25, blk, s, 0.12, 0, torii, 16); }
  const kasagi = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.16, 0.26, 12, 1, 1), blk);
  const kp = kasagi.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < kp.count; i++) kp.setY(i, kp.getY(i) + (kp.getX(i) / 1.5) ** 2 * 0.12);
  kasagi.geometry.computeVertexNormals(); kasagi.position.y = 3.15; torii.add(kasagi);
  rbox(2.7, 0.14, 0.2, red, 0, 2.95, 0, torii, undefined, 0.02); rbox(2.3, 0.12, 0.14, red, 0, 2.55, 0, torii, undefined, 0.02);
  root.add(torii);
  const stone = pbr(surfaces.rock(), { color: 0x9a968e, repeat: [1, 0.3] });
  for (let i = 0; i < 16; i++) rbox(2.2, 0.2, 0.42, stone, -6.6 - i * 0.4, 0.1 + i * 0.2, -9.5, root, undefined, 0.04).rotation.y = Math.PI / 2;
  // the hillside behind: houses stepping up the slope, their windows lit
  for (let i = 0; i < 140; i++) {
    const x = -60 + Math.random() * 120, y = 4 + Math.random() * 24, z = -45 - Math.random() * 25;
    const g = glowSprite(Math.random() < 0.8 ? 0xffb36a : 0xcfe4ff, 0.8 + Math.random() * 0.8, 0.8); g.position.set(x, y, z); root.add(g);
  }
  const hill = new THREE.Mesh(new THREE.ConeGeometry(70, 34, 24, 1, true), std(0x0a1210, 1)); hill.position.set(0, 10, -75); hill.userData.noShadow = true; root.add(hill);
  const pag = new THREE.Group(); pag.position.set(-18, 26, -62);
  for (let k = 0; k < 3; k++) { box(3.2 - k * 0.7, 0.3, 3.2 - k * 0.7, std(0x06090b), 0, k * 1.4, 0, pag); box(1.6 - k * 0.3, 1.1, 1.6 - k * 0.3, std(0x0a0e10), 0, k * 1.4 - 0.6, 0, pag); }
  pag.traverse(o => { o.userData.noShadow = true; }); root.add(pag);
  // missing poster, taped to the wall
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.05), new THREE.MeshStandardMaterial({ map: posterTexture(), roughness: 0.85 }));
  poster.position.set(-5.86, 1.6, -3.5); poster.rotation.y = Math.PI / 2; root.add(poster);
  const tape = new THREE.MeshStandardMaterial({ color: 0xe8e0c0, roughness: 0.6, transparent: true, opacity: 0.85 });
  for (const [dy, dz] of [[0.5, -0.35], [0.5, 0.35], [-0.5, -0.35], [-0.5, 0.35]]) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.04), tape); t.position.set(-5.85, 1.6 + dy, -3.5 + dz); t.rotation.set(0, Math.PI / 2, dz * 1.4); root.add(t); }
  // green public phone box: frame, glass, the phone itself
  const booth = new THREE.Group(); booth.position.set(4.0, 0, -12); root.add(booth);
  const boothM = new THREE.MeshStandardMaterial({ color: 0x2a6a4a, roughness: 0.4, metalness: 0.5 });
  for (const [x, z] of [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]]) rbox(0.06, 2.3, 0.06, boothM, x, 1.15, z, booth, undefined, 0.02);
  rbox(1.06, 0.2, 1.06, boothM, 0, 2.38, 0, booth, undefined, 0.03);
  const bGlass = new THREE.MeshPhysicalMaterial({ color: 0xbfe8d0, transparent: true, opacity: 0.16, roughness: 0.05, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.1), bGlass); p.position.set(Math.sin(r) * 0.48, 1.15, Math.cos(r) * 0.48); p.rotation.y = r; booth.add(p); }
  rbox(0.26, 0.36, 0.16, new THREE.MeshStandardMaterial({ color: 0x3a9a4a, roughness: 0.35 }), 0.3, 1.3, 0, booth, undefined, 0.03);
  rbox(0.05, 0.22, 0.06, new THREE.MeshStandardMaterial({ color: 0x1e5a2a, roughness: 0.3 }), 0.3, 1.52, -0.09, booth, undefined, 0.02);
  const bl = new THREE.PointLight(0x9fffc8, 2.2, 4); bl.position.y = 2.1; booth.add(bl);
  colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(4.0, 1, -12), new THREE.Vector3(1, 2, 1)));
  // the clock shop at the end of the lane: timber front, sliding glass door, lit sign
  const shop = new THREE.Group(); shop.position.set(0, 0, -27); root.add(shop);
  rbox(11, 6, 0.4, siding, 0, 3, 0, shop, undefined, 0.03);
  for (const x of [-2.2, 2.2]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), new THREE.MeshStandardMaterial({ map: windowsTexture(x > 0 ? 3 : 4, 2, 2), emissive: 0xffaa55, emissiveIntensity: 0.6 })); w.position.set(x, 1.4, 0.21); shop.add(w); }
  const door = rbox(1.3, 2.3, 0.08, new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa94d, emissiveIntensity: 0.9, roughness: 0.2 }), 0, 1.15, 0.22, shop, undefined, 0.01);
  for (const x of [-0.68, 0, 0.68]) rbox(0.06, 2.4, 0.06, new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.5 }), x, 1.2, 0.27, shop, undefined, 0.01);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: signTexture('Kurogane Clocks', 'repairs · since 1987'), emissive: 0xffffff, emissiveMap: signTexture('Kurogane Clocks', 'repairs · since 1987'), emissiveIntensity: 0.35, roughness: 0.6 }));
  sign.position.set(0, 3.1, 0.23); shop.add(sign);
  const shopGlow = new THREE.PointLight(0xffa04a, 3, 6); shopGlow.position.set(0, 1.4, 1.2); shop.add(shopGlow);
  colliders.push(new THREE.Box3(new THREE.Vector3(-5.5, 0, -27.3), new THREE.Vector3(5.5, 6, -26.6)));
  // sea fog drifting in from the strait
  const fogs: THREE.Sprite[] = [];
  for (let i = 0; i < 22; i++) { const f = glowSprite(0x7f9ca6, 6 + Math.random() * 6, 0.1); f.material.blending = THREE.NormalBlending; f.position.set(-4 + Math.random() * 8, 0.6 + Math.random(), 6 - Math.random() * 32); root.add(f); fogs.push(f); }
  const bm = beam(26, 120); bm.group.position.set(30, 0, -60); root.add(bm.group);
  root.add(stars(300, 300));
  const rn = rain(2600, [-7, 7, -28, 9]); root.add(rn.mesh);
  return {
    id: 'harbour', root, colliders, bounds: { minX: -5.5, maxX: 5.5, minZ: -26.2, maxZ: 8 },
    start: [0, 6, 0], spots: {}, background: new THREE.Color(0x07111a), fog: new THREE.FogExp2(0x0f1e26, 0.04),
    interactables: { poster: interact('poster', poster, 0.6), phone: interact('phone', booth, 0.9), 'shop-door': interact('shop-door', door, 1.0) },
    envIntensity: 0.4,
    update(t, _dt, frozen) {
      if (frozen) return;
      bm.update(t); rn.update(t);
      fogs.forEach((f, i) => { f.position.x += Math.sin(t * 0.2 + i) * 0.004; });
      lamps.forEach((l, i) => { l.material.opacity = 0.6 + 0.1 * Math.sin(t * 6 + i * 2); });
      lanterns.forEach((l, i) => { l.rotation.z = Math.sin(t * 1.3 + i) * 0.06; });
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// Kurogane Clocks: a family watch-repair shop — plank floor, plaster above timber wainscot, ceiling beams,
// clocks of every kind (wall clocks, a grandfather clock), a repairer's bench, a bookshelf, the moonlit window.
function clockshop(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  const W = 10, D = 8, H = 3.6;
  root.add(new THREE.HemisphereLight(0xc09a70, 0x2a1a0e, 0.55));
  const brass = new THREE.MeshStandardMaterial({ color: 0xc09040, roughness: 0.25, metalness: 1 });
  for (const [x, z] of [[-2.2, 0.5], [2.2, 0.5], [0, -2.4]]) {           // pendant lamps: enamel shades on cords
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 4 })); bulb.position.set(x, H - 0.72, z); root.add(bulb);
    cyl(0.006, 0.006, 0.7, new THREE.MeshStandardMaterial({ color: 0x111111 }), x, H - 0.35, z, root, 6);
    const shade = new THREE.Mesh(new THREE.LatheGeometry([[0.02, 0.12], [0.06, 0.1], [0.2, 0.0], [0.3, -0.12], [0.31, -0.13]].map(([a, b]) => new THREE.Vector2(a, b)), 32), new THREE.MeshStandardMaterial({ color: 0x1f3a2a, roughness: 0.3, metalness: 0.4, side: THREE.DoubleSide }));
    shade.position.set(x, H - 0.62, z); root.add(shade);
    const l = new THREE.PointLight(0xffc183, 3.4, 7, 1.3); l.position.set(x, H - 0.8, z); root.add(l);
    const g = glowSprite(0xffc183, 0.7, 0.6); g.position.copy(bulb.position); root.add(g);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), pbr(surfaces.woodFloor(), { color: 0xc89a6a, repeat: [3, 2.4], metalness: 0.05 })); floor.rotation.x = -Math.PI / 2; root.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.4), new THREE.MeshStandardMaterial({ map: rugTex(), roughness: 1 })); rug.rotation.set(-Math.PI / 2, 0, Math.PI / 2); rug.position.set(0, 0.006, 0.4); root.add(rug);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), pbr(surfaces.plaster(), { color: 0x4a3a2c, repeat: [3, 2] })); ceil.rotation.x = Math.PI / 2; ceil.position.y = H; root.add(ceil);
  const beamM = pbr(surfaces.siding(), { color: 0x7a5a40, repeat: [3, 0.3] });
  for (const z of [-2.6, 0, 2.6]) rbox(W, 0.22, 0.2, beamM, 0, H - 0.11, z, root, undefined, 0.02);
  const plaster = pbr(surfaces.plaster(), { color: 0xd8c4a8, repeat: [3, 1] }), wains = pbr(surfaces.siding(), { color: 0x9a6a44, repeat: [4, 0.5] });
  const walls: [number, number, number, number, number][] = [[W, 0, -D / 2, 0, 0], [W, 0, D / 2, Math.PI, 0], [D, -W / 2, 0, Math.PI / 2, 1], [D, W / 2, 0, -Math.PI / 2, 1]];
  for (const [len, x, z, ry] of walls) {
    const up = new THREE.Mesh(new THREE.PlaneGeometry(len, H - 1.1), plaster); up.position.set(x, 1.1 + (H - 1.1) / 2, z); up.rotation.y = ry; root.add(up);
    const lo = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.1), wains); lo.position.set(x, 0.55, z); lo.rotation.y = ry; root.add(lo);
    const rail = rbox(len, 0.06, 0.05, beamM, x, 1.1, z, root, undefined, 0.015); rail.rotation.y = ry; rail.translateZ(0.025);
  }
  // clocks on the walls — all stopped at 3:12: round wall clocks with wooden or brass bezels and glass
  const clocks: { draw: (s: number) => void }[] = [];
  const glassM = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, roughness: 0.02, clearcoat: 1, depthWrite: false });
  const caseWood = new THREE.MeshStandardMaterial({ color: 0x4a2a16, roughness: 0.45, metalness: 0.05 });
  const addClock = (x: number, y: number, z: number, r: number, ry: number, rim: THREE.Material) => {
    const f = clockFace(256); clocks.push(f);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; root.add(g);
    const face = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshStandardMaterial({ map: f.tex, roughness: 0.6 })); face.position.z = 0.03; g.add(face);
    const bez = new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.03, 12, 48), rim); bez.position.z = 0.04; g.add(bez);
    cyl(r + 0.03, r + 0.03, 0.05, rim, 0, 0, 0.0, g, 48).rotation.x = Math.PI / 2;
    const gl = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 8, 0, Math.PI * 2, 0, 0.35), glassM); gl.rotation.x = Math.PI / 2; gl.position.z = 0.0; gl.scale.z = 0.3; g.add(gl);
    return g;
  };
  const bigClock = addClock(0, 2.2, -D / 2 + 0.02, 0.6, 0, brass);
  for (const [x, y, r, b] of [[-3.4, 2.5, 0.3, 0], [-2.2, 1.9, 0.22, 1], [-1.3, 2.8, 0.18, 0], [1.4, 2.7, 0.25, 1], [2.5, 1.9, 0.2, 0], [3.6, 2.6, 0.32, 1]]) addClock(x, y, -D / 2 + 0.02, r, 0, b ? brass : caseWood);
  for (const [z, y, r] of [[-2.5, 2.4, 0.26], [-0.5, 2.0, 0.2], [1.6, 2.6, 0.3]]) addClock(-W / 2 + 0.02, y, z, r, Math.PI / 2, caseWood);
  // a grandfather clock in the corner, pendulum behind glass
  const gf = new THREE.Group(); gf.position.set(4.3, 0, -3.5); gf.rotation.y = -0.5; root.add(gf);
  rbox(0.62, 0.3, 0.4, caseWood, 0, 0.15, 0, gf, undefined, 0.03); rbox(0.5, 1.4, 0.34, caseWood, 0, 1.0, 0, gf, undefined, 0.02); rbox(0.62, 0.6, 0.4, caseWood, 0, 2.0, 0, gf, undefined, 0.03);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.4, 24, 1, false, 0, Math.PI), caseWood); crown.rotation.set(Math.PI / 2, 0, Math.PI / 2); crown.position.set(0, 2.3, 0); crown.scale.set(1, 1, 0.5); gf.add(crown);
  const gff = clockFace(256); clocks.push(gff);
  const gfFace = new THREE.Mesh(new THREE.CircleGeometry(0.22, 40), new THREE.MeshStandardMaterial({ map: gff.tex, roughness: 0.6 })); gfFace.position.set(0, 2.02, 0.205); gf.add(gfFace);
  const pend = new THREE.Group(); pend.position.set(0, 1.6, 0.12); gf.add(pend);
  cyl(0.008, 0.008, 0.9, brass, 0, -0.45, 0, pend, 6); const bob = cyl(0.11, 0.11, 0.02, brass, 0, -0.92, 0, pend, 32); bob.rotation.x = Math.PI / 2;
  const gfGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 1.2), glassM); gfGlass.position.set(0, 1.05, 0.175); gf.add(gfGlass);
  colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(4.3, 1.2, -3.5), new THREE.Vector3(0.7, 2.4, 0.7)));
  // workbench: timber top, drawers, a magnifier lamp, gears, a pocket watch in pieces, screwdrivers
  const wood = pbr(surfaces.woodFloor(), { color: 0xb08058, repeat: [0.8, 0.5] });
  const benchG = new THREE.Group(); benchG.position.set(2.6, 0, -1.0); root.add(benchG);
  const bench = rbox(2.2, 0.08, 0.9, wood, 0, 0.88, 0, benchG, undefined, 0.02);
  for (const s of [-1, 1]) rbox(0.5, 0.84, 0.82, wood, s * 0.82, 0.42, 0, benchG, undefined, 0.01);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { rbox(0.44, 0.22, 0.02, wood, s * 0.82, 0.68 - i * 0.26, 0.42, benchG, undefined, 0.005); cyl(0.012, 0.012, 0.05, brass, s * 0.82, 0.68 - i * 0.26, 0.44, benchG, 10).rotation.x = Math.PI / 2; }
  colliders.push(new THREE.Box3(new THREE.Vector3(1.5, 0, -1.45), new THREE.Vector3(3.7, 1, -0.55)));
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.25, metalness: 1 });
  const gears: THREE.Mesh[] = [];
  for (const [x, z, r, n] of [[-0.55, 0.1, 0.09, 18], [-0.38, 0.22, 0.05, 12], [0.1, 0.25, 0.07, 16], [0.45, -0.1, 0.11, 24]] as const) { const g = new THREE.Mesh(gearGeometry(r, n, 0.012), brass); g.rotation.x = -Math.PI / 2; g.position.set(x, 0.93, z); benchG.add(g); gears.push(g); }
  const watch = new THREE.Group(); watch.position.set(-0.1, 0.93, 0.05); benchG.add(watch);
  const wr = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 10, 32), brass); wr.rotation.x = Math.PI / 2; watch.add(wr);
  const wf = new THREE.Mesh(new THREE.CircleGeometry(0.058, 32), new THREE.MeshStandardMaterial({ map: clockFace(128).tex, roughness: 0.4 })); wf.rotation.x = -Math.PI / 2; wf.position.y = 0.004; watch.add(wf);
  tube([[0, 0, -0.07], [0.04, 0, -0.16], [0.12, 0, -0.2], [0.2, 0, -0.18]], 0.004, brass, watch, 16);
  for (let i = 0; i < 3; i++) { const sd = new THREE.Group(); sd.position.set(0.7 + i * 0.07, 0.94, 0.15); sd.rotation.set(Math.PI / 2, 0, 0.2 * i); benchG.add(sd); cyl(0.014, 0.014, 0.1, new THREE.MeshStandardMaterial({ color: [0xb0201a, 0x1a4ab0, 0xe0b020][i], roughness: 0.3 }), 0, 0.05, 0, sd, 10); cyl(0.003, 0.003, 0.12, steel, 0, -0.06, 0, sd, 6); }
  const mag = new THREE.Group(); mag.position.set(-0.8, 0.92, -0.3); benchG.add(mag);
  cyl(0.09, 0.1, 0.03, new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4, metalness: 0.5 }), 0, 0.015, 0, mag, 24);
  tube([[0, 0.02, 0], [0.05, 0.4, 0.05], [0.25, 0.48, 0.2]], 0.01, steel, mag, 12);
  const magRing = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 10, 32), new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.3 })); magRing.position.set(0.3, 0.42, 0.25); magRing.rotation.x = -1.1; mag.add(magRing);
  const magGlass = new THREE.Mesh(new THREE.CircleGeometry(0.08, 32), new THREE.MeshPhysicalMaterial({ color: 0xddeeff, transparent: true, opacity: 0.25, roughness: 0, clearcoat: 1, depthWrite: false })); magGlass.position.copy(magRing.position); magGlass.rotation.copy(magRing.rotation); mag.add(magGlass);
  const benchLamp = new THREE.PointLight(0xffd2a0, 2.6, 4); benchLamp.position.set(2.0, 1.4, -0.75); root.add(benchLamp);
  // a gear train turning on the back wall: the shop's sign of life when time runs
  const wallGears: THREE.Mesh[] = [];
  for (const [x, y, r, n, d] of [[-4.0, 1.6, 0.22, 20, 1], [-3.62, 1.78, 0.14, 13, -1.55], [-3.7, 1.35, 0.1, 10, -2.2]] as const) { const g = new THREE.Mesh(gearGeometry(r, n, 0.025), brass); g.position.set(x, y, -D / 2 + 0.05); g.userData.d = d; root.add(g); wallGears.push(g); }
  // bookshelf: real carcass, shelves, books of different sizes, a couple leaning
  const shelf = new THREE.Group(); shelf.position.set(-W / 2 + 0.3, 0, -1.2); root.add(shelf);
  const shelfWood = pbr(surfaces.woodFloor(), { color: 0x7a5034, repeat: [0.4, 0.8] });
  for (const z of [-1.0, 1.0]) rbox(0.42, 2.3, 0.04, shelfWood, 0, 1.15, z, shelf, undefined, 0.01);
  rbox(0.04, 2.3, 2.04, shelfWood, -0.19, 1.15, 0, shelf, undefined, 0.01);
  for (let r = 0; r < 5; r++) rbox(0.42, 0.03, 2.0, shelfWood, 0, 0.08 + r * 0.53, 0, shelf, undefined, 0.008);
  const clothSf = surfaces.cloth(), pageEdge = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 });
  const spines = [0x7a2a24, 0x2a4a6a, 0x5a6a2a, 0x8a6a2a, 0x3a2a5a, 0x1a1a1a, 0x6a1a3a];
  for (let r = 0; r < 4; r++) { let z = -0.95; let i = 0; while (z < 0.9) { const th = 0.04 + ((i * 37 + r * 11) % 5) * 0.012, h = 0.3 + ((i * 13 + r) % 4) * 0.04; const lean = i === 6 && r === 1 ? 0.25 : 0; const bk = new THREE.Group(); bk.position.set(0.04, 0.095 + r * 0.53 + h / 2, z + th / 2); bk.rotation.x = lean; shelf.add(bk); rbox(0.3, h, th, new THREE.MeshStandardMaterial({ color: spines[(i + r * 2) % spines.length], map: clothSf.map, normalMap: clothSf.normalMap, roughness: 0.75 }), 0, 0, 0, bk, undefined, 0.006); rbox(0.28, h - 0.02, th - 0.012, pageEdge, -0.015, 0, 0, bk, undefined, 0.002); if (i % 3 === 0) rbox(0.002, 0.02, th, brass, 0.151, h * 0.3, 0, bk, undefined, 0.001); z += th + 0.004 + (lean ? 0.05 : 0); i++; } }
  colliders.push(new THREE.Box3(new THREE.Vector3(-W / 2, 0, -2.25), new THREE.Vector3(-W / 2 + 0.55, 2.4, -0.15)));
  // moonlit window (east wall): sash frame with mullions, glass, the moon's light throwing their shadows
  const win = new THREE.Group(); win.position.set(W / 2 - 0.02, 1.9, -1.2); win.rotation.y = -Math.PI / 2; root.add(win);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.4), new THREE.MeshBasicMaterial({ color: 0x2a4a7a })); sky.position.z = -0.05; win.add(sky);
  const frameM = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.5 });
  for (const [w, h, x, y] of [[1.76, 0.08, 0, 0.74], [1.76, 0.08, 0, -0.74], [0.08, 1.56, -0.84, 0], [0.08, 1.56, 0.84, 0], [0.05, 1.4, 0, 0], [1.6, 0.05, 0, 0]] as const) rbox(w, h, 0.08, frameM, x, y, 0, win, undefined, 0.01);
  rbox(1.9, 0.06, 0.25, frameM, 0, -0.8, 0.1, win, undefined, 0.01);
  const moonLightS = new THREE.SpotLight(0x9fb8e8, 26, 16, 0.55, 0.5, 1.2); moonLightS.position.set(W / 2 + 2.5, 3.4, -1.2); moonLightS.target.position.set(-1, 0, -0.4);
  moonLightS.castShadow = true; moonLightS.shadow.mapSize.set(1024, 1024); moonLightS.shadow.bias = -0.0005; moonLightS.shadow.normalBias = 0.02; moonLightS.shadow.radius = 4;
  root.add(moonLightS, moonLightS.target);
  const shaft = new THREE.Mesh(new THREE.ConeGeometry(1.6, 7, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fb8e8, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending }));
  shaft.rotation.z = -Math.PI / 2.6; shaft.position.set(1.8, 1.5, -1.2); root.add(shaft);
  // the counter by the door: wood with a glass display case of watches
  const counter = new THREE.Group(); counter.position.set(2.6, 0, 2.6); root.add(counter);
  rbox(2.0, 0.9, 0.7, wood, 0, 0.45, 0, counter, undefined, 0.02);
  const caseG = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 0.6), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, clearcoat: 1, depthWrite: false })); caseG.position.set(0, 1.02, 0); counter.add(caseG);
  for (let i = 0; i < 5; i++) { const w = new THREE.Mesh(new THREE.CircleGeometry(0.06, 24), new THREE.MeshStandardMaterial({ map: clockFace(128).tex, roughness: 0.4 })); w.rotation.x = -Math.PI / 2; w.position.set(-0.7 + i * 0.35, 0.92, 0); counter.add(w); const rr = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.01, 8, 24), i % 2 ? brass : steel); rr.rotation.x = Math.PI / 2; rr.position.copy(w.position); counter.add(rr); }
  colliders.push(new THREE.Box3(new THREE.Vector3(1.55, 0, 2.2), new THREE.Vector3(3.65, 1.1, 3.0)));
  // stones that float (Sora's power) — real broken chimney stones
  const stones = new THREE.Group(); stones.position.set(0, 0, -2.2);
  const rockM = pbr(surfaces.rock(), { color: 0xa08068 });
  const rocks: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) {
    const g = new THREE.IcosahedronGeometry(0.09 + Math.random() * 0.1, 1), gp = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < gp.count; k++) { const f = 0.8 + Math.random() * 0.35; gp.setXYZ(k, gp.getX(k) * f, gp.getY(k) * f * 0.8, gp.getZ(k) * f); }
    g.computeVertexNormals();
    const r = new THREE.Mesh(g, rockM); stones.add(r); rocks.push(r);
  }
  root.add(stones);
  // dust in the moonlight
  const dustG = new THREE.BufferGeometry(), dp = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) { dp[i * 3] = Math.random() * W - W / 2; dp[i * 3 + 1] = Math.random() * H; dp[i * 3 + 2] = Math.random() * D - D / 2; }
  dustG.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dustG, new THREE.PointsMaterial({ color: 0xe8d2a8, size: 0.012, transparent: true, opacity: 0.35 }));
  root.add(dust);
  let lastSec = -1;
  return {
    id: 'clockshop', root, colliders, bounds: { minX: -W / 2 + 0.4, maxX: W / 2 - 0.4, minZ: -D / 2 + 0.4, maxZ: D / 2 - 0.4 },
    start: [0, 3.2, 0], spots: { sora: new THREE.Vector3(0, 0, -2.2), rai: new THREE.Vector3(-1.4, 0, 1.6), enemyA: new THREE.Vector3(-2.5, 0, -3), enemyB: new THREE.Vector3(0, 0, -3.3), enemyC: new THREE.Vector3(2.5, 0, -3) },
    background: new THREE.Color(0x140c07), fog: new THREE.Fog(0x1a110a, 9, 22),
    envIntensity: 0.4,
    interactables: { workbench: interact('workbench', bench, 0.9), bookshelf: interact('bookshelf', shelf, 1.0), clock: interact('clock', bigClock, 0.7), window: interact('window', win, 0.8), stones: interact('stones', stones, 0.8), sora: interact('sora', new THREE.Object3D(), 0.6) },
    update(t, _dt, frozen, running) {
      if (!frozen) {
        rocks.forEach((r, i) => { const a = t * (0.6 + (i % 3) * 0.2) + i; r.position.set(Math.cos(a) * (0.6 + (i % 3) * 0.25), 0.6 + (i % 4) * 0.35 + Math.sin(t + i) * 0.08, Math.sin(a) * (0.6 + (i % 3) * 0.25)); r.rotation.x += 0.01; r.rotation.y += 0.013; });
        const a = dust.geometry.attributes.position.array as Float32Array;
        for (let i = 1; i < a.length; i += 3) { a[i] -= 0.002; if (a[i] < 0) a[i] = H; }
        dust.geometry.attributes.position.needsUpdate = true;
        if (running) { pend.rotation.z = Math.sin(t * Math.PI) * 0.18; wallGears.forEach(g => { g.rotation.z = t * 0.5 * g.userData.d; }); }
      }
      const sec = running && !frozen ? Math.floor(t) : 0;
      if (sec !== lastSec) { lastSec = sec; clocks.forEach((c, i) => c.draw(sec + i * 7 * (running ? 1 : 0))); }
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// The cliff outside: the Inubosaki headland — wind in long grass, black rocks at the edge, a timber fence,
// the white tower with its gallery and lantern, and the open Pacific.
function cliff(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  root.add(new THREE.HemisphereLight(0x4a6a9a, 0x0a0e14, 0.45));
  root.add(...moonLight(0xb8c8ff, 1.3, [-18, 22, 12], [0, 0, -4], 18));
  const hgt = (x: number, z: number) => Math.sin(x * 0.3) * 0.15 + Math.cos(z * 0.25) * 0.15;
  const gG = new THREE.PlaneGeometry(40, 40, 60, 60); gG.rotateX(-Math.PI / 2);
  const gp = gG.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gp.count; i++) gp.setY(i, hgt(gp.getX(i), gp.getZ(i)));
  gG.computeVertexNormals();
  const ground = new THREE.Mesh(gG, pbr(surfaces.grass(), { repeat: [10, 10], normal: 1.2 })); ground.userData.receiveOnly = true; root.add(ground);
  const time = { value: 0 };
  root.add(grassField(4500, [-15, 13, -12, 12], hgt, time, (x, z) => Math.hypot(x, z + 14) < 3.2 || Math.hypot(x, z - 0) < 1.2 || (Math.abs(x) < 0.9 && z > -11.5 && z < -2)));
  // a worn footpath to the tower
  const path = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 10), pbr(surfaces.concrete(), { color: 0x6a6258, repeat: [0.5, 3] })); path.rotation.x = -Math.PI / 2; path.position.set(0, 0.04, -7); root.add(path);
  // the lighthouse: tapered white tower, red bands, gallery with railing, lantern room, dome
  const towerM = pbr(surfaces.plaster(), { color: 0xeef0f2, repeat: [3, 4] });
  const towerG = new THREE.LatheGeometry([[2.4, 0], [2.3, 0.3], [2.0, 2], [1.5, 15.2], [1.9, 15.3], [1.9, 15.5], [0, 15.5]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
  const tower = new THREE.Mesh(towerG, towerM); tower.position.set(0, 0, -14); root.add(tower);
  colliders.push(new THREE.Box3(new THREE.Vector3(-2.4, 0, -16.4), new THREE.Vector3(2.4, 16, -11.6)));
  const door = rbox(1.0, 2.0, 0.2, new THREE.MeshStandardMaterial({ color: 0x2a3a4a, roughness: 0.4, metalness: 0.4 }), 0, 1.0, -11.85, root, undefined, 0.03);
  const dlamp = new THREE.PointLight(0xffc890, 2, 5); dlamp.position.set(0, 2.4, -11.3); root.add(dlamp);
  for (let i = 0; i < 3; i++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.7), new THREE.MeshStandardMaterial({ color: 0xffd8a0, emissive: 0xffb060, emissiveIntensity: 1.2 })); const y = 5 + i * 3.4, r = 2.0 - (y - 2) * 0.038; w.position.set(0, y, -14 + r + 0.02); root.add(w); }
  const railM = new THREE.MeshStandardMaterial({ color: 0x20262e, roughness: 0.4, metalness: 0.8 });
  const galR = 2.1, gy = 15.5;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(galR, 0.035, 6, 48), railM); ring.rotation.x = Math.PI / 2; ring.position.set(0, gy + 1, -14); root.add(ring);
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 6), railM, 40), pm = new THREE.Matrix4();
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; posts.setMatrixAt(i, pm.makeTranslation(Math.cos(a) * galR, gy + 0.5, -14 + Math.sin(a) * galR)); }
  root.add(posts);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 2.0, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.25, roughness: 0.02, clearcoat: 1, emissive: 0x8fc4ff, emissiveIntensity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
  lantern.position.set(0, gy + 1.0, -14); root.add(lantern);
  const ldome = new THREE.Mesh(new THREE.SphereGeometry(1.2, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4f7f72, roughness: 0.5, metalness: 0.65 })); ldome.scale.y = 0.6; ldome.position.set(0, gy + 2.0, -14); root.add(ldome);
  const core = glowSprite(0xdff0ff, 3.5, 0.9); core.position.set(0, gy + 1.0, -14); root.add(core);
  const b = beam(gy + 1.0, 120); b.group.position.set(0, 0, -14); root.add(b.group);
  const lampL = new THREE.PointLight(0xa8d4ff, 10, 30); lampL.position.set(0, gy + 1, -14); root.add(lampL);
  // a marker where the beam passes low over the cliff
  const beamSpot = new THREE.Object3D(); beamSpot.position.set(0, 1.6, -9.5); root.add(beamSpot);
  const spotGlow = glowSprite(0xbfe3ff, 2.6, 0.5); spotGlow.position.copy(beamSpot.position); root.add(spotGlow);
  // the edge: black volcanic rocks, a timber fence with a gap, the drop to the sea
  const rockM = pbr(surfaces.rock(), { color: 0x6a6660 });
  for (let i = 0; i < 26; i++) {
    const g = new THREE.IcosahedronGeometry(0.4 + Math.random() * 0.9, 2), p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) { const n = 0.75 + Math.random() * 0.4; p.setXYZ(k, p.getX(k) * n, p.getY(k) * n * 0.7, p.getZ(k) * n); }
    g.computeVertexNormals();
    const r = new THREE.Mesh(g, rockM); const a = -Math.PI * 0.5 + (i / 26) * Math.PI * 1.1;
    r.position.set(-13 - Math.random() * 1.5 + Math.sin(a) * 1.5, -0.1, Math.cos(a) * 11); r.rotation.set(Math.random(), Math.random() * 6, Math.random()); root.add(r);
  }
  const fenceM = pbr(surfaces.siding(), { color: 0x8a7a66, repeat: [0.2, 1] });
  for (let z = -10; z <= 10; z += 2.2) {
    if (Math.abs(z - 2) < 1.5) continue;                                         // the gap where she stands
    rbox(0.12, 1.1, 0.12, fenceM, -10.6, 0.55, z, root, undefined, 0.02);
    if (z + 2.2 <= 10 && Math.abs(z + 2.2 - 2) >= 1.5) for (const y of [0.45, 0.9]) rbox(0.06, 0.08, 2.2, fenceM, -10.6, y, z + 1.1, root, undefined, 0.01);
  }
  colliders.push(new THREE.Box3(new THREE.Vector3(-10.8, 0, -12), new THREE.Vector3(-10.4, 1.2, 0.6)), new THREE.Box3(new THREE.Vector3(-10.8, 0, 3.4), new THREE.Vector3(-10.4, 1.2, 12)));
  const edge = new THREE.Object3D(); edge.position.set(-7, 1.2, 2); root.add(edge);
  const edgeGlow = glowSprite(0xffa040, 1.6, 0.6); edgeGlow.position.copy(edge.position); root.add(edgeGlow);
  const s = sea(800, -30); s.mesh.userData.receiveOnly = true; root.add(s.mesh);
  root.add(stars(900, 300));
  const moon = glowSprite(0xdfe8ff, 40, 0.9); moon.position.set(-160, 90, 80); root.add(moon);
  return {
    id: 'cliff', root, colliders, bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 10 },
    start: [0, 6, 0], spots: {}, background: new THREE.Color(0x03060f), fog: new THREE.FogExp2(0x061020, 0.02),
    envIntensity: 0.3,
    interactables: { beam: interact('beam', beamSpot, 1.2), edge: interact('edge', edge, 1.2) },
    update(t, _dt, frozen) { if (!frozen) { b.update(t); s.update(t); time.value = t; } spotGlow.material.opacity = 0.35 + 0.25 * Math.sin(t * 2); void door; },
  };
}

/** Every opaque lit mesh casts and receives shadows unless it opts out (sky, sea, ground only receive). */
function lit(z: Zone) {
  z.root.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh || m.userData.noShadow) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (mats.some(x => (x as THREE.MeshBasicMaterial).isMeshBasicMaterial || x.transparent || (x as THREE.ShaderMaterial).isShaderMaterial)) return;
    m.castShadow = !m.userData.receiveOnly; m.receiveShadow = true;
  });
  return z;
}

export const ZONES: Record<ZoneId, () => Zone> = { gatehouse: () => lit(gatehouse()), harbour: () => lit(harbour()), clockshop: () => lit(clockshop()), cliff: () => lit(cliff()) };
/** Which cinematic backdrop (and ambience) matches each zone. */
export const ZONE_SET = { gatehouse: 'gatehouse', harbour: 'harbour', clockshop: 'clockshop', cliff: 'gatehouse' } as const;
