// 3D zones built in code: stylised, lit, foggy, light enough for a phone. Each zone exposes named
// interactables (story actions point at them by id), collision boxes, a start point and an update loop.
import * as THREE from 'three';
import type { ZoneId } from '../engine/types';
import { clockFace, glowTexture, logbookTexture, photoTexture, posterTexture, signTexture, windowsTexture } from './textures';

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

/** Wet asphalt: rough with smooth puddles (roughness map), so lamps and signs reflect. */
function wetGround() {
  const el = document.createElement('canvas'); el.width = el.height = 512;
  const c = el.getContext('2d')!;
  c.fillStyle = '#c8c8c8'; c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26; i++) { const x = Math.random() * 512, y = Math.random() * 512, r = 20 + Math.random() * 70; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, '#101010'); g.addColorStop(1, 'rgba(16,16,16,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(x, y, r, r * 0.6, Math.random() * 3, 0, Math.PI * 2); c.fill(); }
  for (let i = 0; i < 4000; i++) { const v = 150 + Math.random() * 90; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
  const t = new THREE.CanvasTexture(el); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 12);
  return t;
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
// The Gatehouse is modelled on Inubosaki Lighthouse, Chiba — a white tower on a sea cliff, Japan's first sunrise.
function gatehouse(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  const R = 4.6;
  root.add(new THREE.HemisphereLight(0x6a88c0, 0x141822, 0.95));
  // floor + low wall + glass ring + roof
  const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 48), std(0x2a2f3a, 0.7)); floor.rotation.x = -Math.PI / 2; root.add(floor);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.0, 48, 1, true), std(0x3a4050, 0.8)); wall.position.y = 0.5; (wall.material as THREE.Material).side = THREE.DoubleSide; root.add(wall);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 2.4, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide }));
  glass.position.y = 2.2; root.add(glass);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; box(0.08, 2.4, 0.08, std(0x1c2028), Math.cos(a) * R, 2.2, Math.sin(a) * R, root); }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(R + 0.3, 1.6, 48), std(0x1a1e26, 0.6)); roof.position.y = 4.2; root.add(roof);
  // the lamp
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 1.0, 24), std(0x2b3140, 0.4, 0.6)); lampBase.position.y = 0.5; root.add(lampBase);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 16), new THREE.MeshStandardMaterial({ color: 0x9fc8f0, emissive: 0x6fb0f0, emissiveIntensity: 1.1, roughness: 0.1, transparent: true, opacity: 0.92 }));
  lamp.position.y = 1.55; root.add(lamp);
  colliders.push(new THREE.Box3(new THREE.Vector3(-0.9, 0, -0.9), new THREE.Vector3(0.9, 3, 0.9)));
  const lampLight = new THREE.PointLight(0xa8d4ff, 6, 9, 1.6); lampLight.position.y = 1.6; root.add(lampLight);
  const b = beam(1.55, 70); root.add(b.group);
  // desk with logbook + photo
  box(1.4, 0.06, 0.7, std(0x4a3220, 0.6), -3.1, 0.82, -1.3, root, colliders);
  for (const [x, z] of [[-3.7, -1.55], [-2.5, -1.55], [-3.7, -1.05], [-2.5, -1.05]]) box(0.06, 0.8, 0.06, std(0x3a2618), x, 0.4, z, root);
  const log = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), new THREE.MeshStandardMaterial({ map: logbookTexture(), roughness: 0.9 }));
  log.rotation.x = -Math.PI / 2; log.position.set(-3.25, 0.86, -1.3); root.add(log);
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.2), new THREE.MeshStandardMaterial({ map: photoTexture(), roughness: 0.8 }));
  photo.position.set(-2.7, 0.97, -1.5); photo.rotation.x = -0.35; root.add(photo);
  const deskLamp = new THREE.PointLight(0xffc27a, 1.2, 3); deskLamp.position.set(-3.1, 1.4, -1.3); root.add(deskLamp);
  // stair hatch
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 1.2), std(0x111317, 0.9)); hatch.position.set(2.9, 0.03, 2.2); root.add(hatch);
  const rail = box(1.2, 0.9, 0.05, std(0x55606f, 0.4, 0.6), 2.9, 0.45, 1.6, root);
  const hatchGlow = glowSprite(0xffb070, 1.4, 0.5); hatchGlow.position.set(2.9, 0.2, 2.2); root.add(hatchGlow);
  // outside: sky, sea far below, distant town lights
  root.add(stars(900, 300));
  const s = sea(600, -40); root.add(s.mesh);
  for (let i = 0; i < 60; i++) { const g = glowSprite(0xffb36a, 2 + Math.random() * 2, 0.6); const a = -0.6 + Math.random() * 1.2; g.position.set(Math.sin(a) * 120, -36, -Math.cos(a) * 120); root.add(g); }
  const moon = glowSprite(0xdfe8ff, 40, 0.9); moon.position.set(-80, 70, -160); root.add(moon);
  return {
    id: 'gatehouse', root, colliders, bounds: { minX: -R + 0.5, maxX: R - 0.5, minZ: -R + 0.5, maxZ: R - 0.5 },
    start: [0, 3.2, 0], spots: {}, background: new THREE.Color(0x03060f), fog: new THREE.FogExp2(0x050a16, 0.006),
    envIntensity: 0.3,
    interactables: { lamp: interact('lamp', lamp, 0.9), logbook: interact('logbook', log, 0.5), photo: interact('photo', photo, 0.4), stairs: interact('stairs', rail, 0.8) },
    update(t, _dt, frozen) { if (!frozen) { b.update(t); s.update(t); } lamp.scale.setScalar(1 + 0.03 * Math.sin(t * 2)); hatchGlow.material.opacity = 0.4 + 0.2 * Math.sin(t * 1.3); },
  };
}

// ---------------------------------------------------------------------------------------------------
// Minamisato is modelled on Onomichi, Hiroshima — a real hillside port town on the Seto Inland Sea, with
// temple stairs climbing the slope, narrow shopping lanes, overhead power lines and ferries crossing the strait.
function harbour(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  root.add(new THREE.HemisphereLight(0x5a7a8a, 0x0a1014, 0.8));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 60), new THREE.MeshStandardMaterial({ color: 0x1c252d, roughness: 1, roughnessMap: wetGround(), metalness: 0.35 }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -12; root.add(ground);
  const curbM = std(0x2a333b, 0.9);
  box(0.3, 0.15, 60, curbM, -4.2, 0.07, -12, root); box(0.3, 0.15, 60, curbM, 4.2, 0.07, -12, root);
  // two-storey wooden shophouses with noren curtains and lit signs
  const noren = [0x1e3a5a, 0x7a2a24, 0x2a4a2a, 0x5a3a6a];
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) {
    const h = 5.2 + ((i * 7 + (side > 0 ? 3 : 0)) % 4) * 0.9, z = 6 - i * 5.4;
    const facade = new THREE.MeshStandardMaterial({ map: windowsTexture(i * 2 + (side > 0 ? 1 : 0), 3, 4), emissive: 0xffffff, emissiveMap: windowsTexture(i * 2 + (side > 0 ? 1 : 0), 3, 4), emissiveIntensity: 0.8, roughness: 0.9 });
    const wood = std(0x2a1e16), mats = [wood, wood, std(0x1a1410), wood, wood, wood];
    if (side < 0) mats[0] = facade; else mats[1] = facade;
    const m = new THREE.Mesh(new THREE.BoxGeometry(4, h, 5), mats);
    m.position.set(side * 6.6, h / 2, z); root.add(m); colliders.push(new THREE.Box3().setFromObject(m));
    // tiled eave
    const eave = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 5.2), std(0x2c3238, 0.6)); eave.position.set(side * 4.5, 2.7, z); eave.rotation.z = side * 0.25; root.add(eave);
    // noren curtain over the shop door
    const n = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7), std(noren[(i + (side > 0 ? 1 : 0)) % noren.length], 1));
    n.position.set(side * 4.58, 2.05, z + 0.8); n.rotation.y = -side * Math.PI / 2; root.add(n);
  }
  // overhead power lines on wooden poles
  const wireM = new THREE.LineBasicMaterial({ color: 0x05080a });
  const poles: [number, number][] = [[-3.9, 4], [3.9, -6], [-3.9, -16], [3.9, -24]];
  for (const [x, z] of poles) { box(0.18, 7.5, 0.18, std(0x2a2620), x, 3.75, z, root, colliders); box(1.4, 0.1, 0.1, std(0x2a2620), x, 7, z, root); }
  for (let i = 0; i < poles.length - 1; i++) for (const dy of [0, 0.35, -0.3]) {
    const [x1, z1] = poles[i], [x2, z2] = poles[i + 1];
    const pts = Array.from({ length: 12 }, (_, k) => { const t = k / 11; return new THREE.Vector3(x1 + (x2 - x1) * t, 7 + dy - Math.sin(t * Math.PI) * 0.6, z1 + (z2 - z1) * t); });
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM));
  }
  // street lamps (warm sodium)
  const lamps: THREE.Sprite[] = [];
  for (const [x, z] of [[-3.8, -1], [3.8, -11], [-3.8, -21]]) {
    box(0.1, 4, 0.1, std(0x0a0d10, 0.5, 0.7), x, 2, z, root, colliders);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd39a })); head.position.set(x, 4, z); root.add(head);
    const l = new THREE.PointLight(0xffb873, 6, 13, 1.3); l.position.set(x, 3.9, z); root.add(l);
    const g = glowSprite(0xffb873, 3, 0.7); g.position.set(x, 4, z); root.add(g); lamps.push(g);
  }
  // glowing vending machines — every Japanese street at night has one
  for (const [x, z, c] of [[-3.6, 1.2, 0xe8f4ff], [3.6, -15.5, 0xfff2d8]] as const) {
    const vm = new THREE.Group(); vm.position.set(x, 0, z);
    box(0.9, 1.85, 0.7, std(0xd8dde6, 0.4), 0, 0.93, 0, vm);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.1), new THREE.MeshBasicMaterial({ color: c })); front.position.set(x > 0 ? -0.46 : 0.46, 1.2, 0); front.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2; vm.add(front);
    const vl = new THREE.PointLight(c, 1.6, 4); vl.position.set(x > 0 ? -0.8 : 0.8, 1.2, 0); vm.add(vl);
    root.add(vm); colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, 1, z), new THREE.Vector3(0.9, 2, 0.7)));
  }
  // shrine stairs climbing the hill between the houses, with a torii at the foot
  const torii = new THREE.Group(); torii.position.set(-4.6, 0, -9.5); torii.rotation.y = Math.PI / 2;
  const red = std(0xb0281e, 0.6);
  box(0.16, 3, 0.16, red, -0.9, 1.5, 0, torii); box(0.16, 3, 0.16, red, 0.9, 1.5, 0, torii);
  box(2.6, 0.16, 0.22, red, 0, 3.05, 0, torii); box(2.1, 0.12, 0.16, red, 0, 2.6, 0, torii);
  root.add(torii);
  for (let i = 0; i < 14; i++) box(2, 0.18, 0.4, std(0x4a4a48, 0.95), -5.4 - i * 0.4, 0.09 + i * 0.18, -9.5, root);
  // the hillside behind: houses stepping up the slope, their windows lit
  for (let i = 0; i < 140; i++) {
    const x = -60 + Math.random() * 120, y = 4 + Math.random() * 24, z = -45 - Math.random() * 25;
    const g = glowSprite(Math.random() < 0.8 ? 0xffb36a : 0xcfe4ff, 0.8 + Math.random() * 0.8, 0.8); g.position.set(x, y, z); root.add(g);
  }
  const hill = new THREE.Mesh(new THREE.ConeGeometry(70, 34, 24, 1, true), std(0x0a1210, 1)); hill.position.set(0, 10, -75); root.add(hill);
  // pagoda silhouette on the hilltop (Onomichi's temples)
  const pag = new THREE.Group(); pag.position.set(-18, 26, -62);
  for (let k = 0; k < 3; k++) { box(3.2 - k * 0.7, 0.3, 3.2 - k * 0.7, std(0x06090b), 0, k * 1.4, 0, pag); box(1.6 - k * 0.3, 1.1, 1.6 - k * 0.3, std(0x0a0e10), 0, k * 1.4 - 0.6, 0, pag); }
  root.add(pag);
  // missing poster
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.05), new THREE.MeshStandardMaterial({ map: posterTexture(), roughness: 1 }));
  poster.position.set(-4.08, 1.6, -3.5); poster.rotation.y = Math.PI / 2; root.add(poster);
  // green public phone (the old kind still found by Japanese harbours)
  const booth = new THREE.Group(); booth.position.set(3.4, 0, -12);
  box(1, 2.3, 1, new THREE.MeshStandardMaterial({ color: 0x2a6a4a, transparent: true, opacity: 0.55, roughness: 0.2 }), 0, 1.15, 0, booth);
  box(1.04, 0.2, 1.04, std(0x1a3a2a), 0, 2.35, 0, booth);
  const bl = new THREE.PointLight(0x9fffc8, 2.2, 4); bl.position.y = 2; booth.add(bl);
  root.add(booth); colliders.push(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(3.4, 1, -12), new THREE.Vector3(1, 2, 1)));
  // the clock shop at the end of the lane
  const shop = new THREE.Group(); shop.position.set(0, 0, -27);
  box(9, 6, 0.4, std(0x2a1c10, 0.8), 0, 3, 0, shop);
  const door = box(1.3, 2.3, 0.1, new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa94d, emissiveIntensity: 0.8 }), 0, 1.15, 0.22, shop);
  for (const x of [-0.75, 0.75]) box(0.35, 0.06, 0.05, std(0x3a2a1a), x * 1.6, 1.6, 0.25, shop);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.8), new THREE.MeshStandardMaterial({ map: signTexture('Kurogane Clocks', 'repairs · since 1987'), roughness: 0.8 }));
  sign.position.set(0, 3.1, 0.23); shop.add(sign);
  const shopGlow = new THREE.PointLight(0xffa04a, 3, 6); shopGlow.position.set(0, 1.4, 1.2); shop.add(shopGlow);
  root.add(shop); colliders.push(new THREE.Box3(new THREE.Vector3(-4.5, 0, -27.3), new THREE.Vector3(4.5, 6, -26.6)));
  // sea fog drifting in from the strait
  const fogs: THREE.Sprite[] = [];
  for (let i = 0; i < 22; i++) { const f = glowSprite(0x7f9ca6, 6 + Math.random() * 6, 0.1); f.material.blending = THREE.NormalBlending; f.position.set(-4 + Math.random() * 8, 0.6 + Math.random(), 6 - Math.random() * 32); root.add(f); fogs.push(f); }
  // the Gatehouse beam sweeping over the strait
  const bm = beam(26, 120); bm.group.position.set(30, 0, -60); root.add(bm.group);
  root.add(stars(300, 300));
  const rn = rain(2400, [-7, 7, -28, 9]); root.add(rn.mesh);
  return {
    id: 'harbour', root, colliders, bounds: { minX: -3.9, maxX: 3.9, minZ: -26.2, maxZ: 8 },
    start: [0, 6, 0], spots: {}, background: new THREE.Color(0x07111a), fog: new THREE.FogExp2(0x0f1e26, 0.04),
    interactables: { poster: interact('poster', poster, 0.6), phone: interact('phone', booth, 0.9), 'shop-door': interact('shop-door', door, 1.0) },
    envIntensity: 0.35,
    update(t, _dt, frozen) {
      if (frozen) return;
      bm.update(t); rn.update(t);
      fogs.forEach((f, i) => { f.position.x += Math.sin(t * 0.2 + i) * 0.004; });
      lamps.forEach((l, i) => { l.material.opacity = 0.6 + 0.1 * Math.sin(t * 6 + i * 2); });
    },
  };
}

// ---------------------------------------------------------------------------------------------------
function clockshop(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  const W = 10, D = 8, H = 3.6;
  root.add(new THREE.HemisphereLight(0xc09a70, 0x2a1a0e, 1.1));
  for (const [x, z] of [[-2.2, 0.5], [2.2, 0.5], [0, -2.4]]) {           // pendant lamps
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); bulb.position.set(x, H - 0.7, z); root.add(bulb);
    box(0.01, 0.7, 0.01, std(0x111111), x, H - 0.35, z, root);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 16, 1, true), std(0x2a3a2a, 0.5, 0.3)); shade.position.set(x, H - 0.62, z); (shade.material as THREE.Material).side = THREE.DoubleSide; root.add(shade);
    const l = new THREE.PointLight(0xffc183, 3.2, 7, 1.3); l.position.set(x, H - 0.8, z); root.add(l);
    const g = glowSprite(0xffc183, 0.9, 0.7); g.position.copy(bulb.position); root.add(g);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std(0x5a3c24, 0.7)); floor.rotation.x = -Math.PI / 2; root.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std(0x1d140c)); ceil.rotation.x = Math.PI / 2; ceil.position.y = H; root.add(ceil);
  const wallM = std(0x6a4a30, 0.9);
  box(W, H, 0.2, wallM, 0, H / 2, -D / 2, root); box(W, H, 0.2, wallM, 0, H / 2, D / 2, root);
  box(0.2, H, D, wallM, -W / 2, H / 2, 0, root); box(0.2, H, D, wallM, W / 2, H / 2, 0, root);
  // clocks on the walls — all stopped at 3:12
  const clocks: { draw: (s: number) => void }[] = [];
  const addClock = (x: number, y: number, z: number, r: number, ry: number) => {
    const f = clockFace(256); clocks.push(f);
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ map: f.tex, roughness: 0.6 }));
    m.position.set(x, y, z); m.rotation.y = ry; root.add(m); return m;
  };
  const bigClock = addClock(0, 2.2, -D / 2 + 0.12, 0.6, 0);
  for (const [x, y, r] of [[-3.4, 2.5, 0.3], [-2.2, 1.9, 0.22], [-1.3, 2.8, 0.18], [1.4, 2.7, 0.25], [2.5, 1.9, 0.2], [3.6, 2.6, 0.32]]) addClock(x, y, -D / 2 + 0.12, r, 0);
  for (const [z, y, r] of [[-2.5, 2.4, 0.26], [-0.5, 2.0, 0.2], [1.6, 2.6, 0.3]]) addClock(-W / 2 + 0.12, y, z, r, Math.PI / 2);
  // workbench
  const bench = box(2.2, 0.9, 0.9, std(0x5a3d22, 0.6), 2.6, 0.45, -1.0, root, colliders);
  for (let i = 0; i < 6; i++) box(0.08, 0.04, 0.3, std(0x8a8f99, 0.3, 0.9), 1.9 + i * 0.25, 0.93, -1.0 + (i % 2) * 0.15, root);
  const benchLamp = new THREE.PointLight(0xffb366, 2.2, 5); benchLamp.position.set(2.6, 1.8, -1.0); root.add(benchLamp);
  // bookshelf
  const shelf = new THREE.Group(); shelf.position.set(-W / 2 + 0.3, 0, -1.2);
  box(0.4, 2.2, 2.0, std(0x3a2414), 0, 1.1, 0, shelf);
  const spines = [0x7a2a24, 0x2a4a6a, 0x5a6a2a, 0x8a6a2a, 0x3a2a5a, 0xe8e2d0];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) box(0.24, 0.32, 0.08 + (i % 3) * 0.03, std(spines[(i + r * 2) % spines.length]), 0.12, 0.3 + r * 0.5, -0.85 + i * 0.2, shelf);
  root.add(shelf); colliders.push(new THREE.Box3().setFromObject(shelf));
  // moonlit window (east wall)
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.4), new THREE.MeshBasicMaterial({ color: 0x3a5a8a }));
  win.position.set(W / 2 - 0.12, 1.9, -1.2); win.rotation.y = -Math.PI / 2; root.add(win);
  const moonLight = new THREE.SpotLight(0x9fb8e8, 8, 14, 0.6, 0.6); moonLight.position.set(W / 2 + 1, 3, -1.2); moonLight.target.position.set(-1, 0, 0); root.add(moonLight, moonLight.target);
  const shaft = new THREE.Mesh(new THREE.ConeGeometry(1.6, 7, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fb8e8, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending }));
  shaft.rotation.z = -Math.PI / 2.6; shaft.position.set(1.8, 1.5, -1.2); root.add(shaft);
  // stones that float (Sora's power) — near where she sits
  const stones = new THREE.Group(); stones.position.set(0, 0, -2.2);
  const rockM = std(0x6a4a34, 0.95);
  const rocks: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08 + Math.random() * 0.1, 0), rockM); stones.add(r); rocks.push(r); }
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
    envIntensity: 0.45,
    interactables: { workbench: interact('workbench', bench, 0.9), bookshelf: interact('bookshelf', shelf, 1.0), clock: interact('clock', bigClock, 0.7), window: interact('window', win, 0.8), stones: interact('stones', stones, 0.8), sora: interact('sora', new THREE.Object3D(), 0.6) },
    update(t, _dt, frozen, running) {
      if (!frozen) {
        rocks.forEach((r, i) => { const a = t * (0.6 + (i % 3) * 0.2) + i; r.position.set(Math.cos(a) * (0.6 + (i % 3) * 0.25), 0.6 + (i % 4) * 0.35 + Math.sin(t + i) * 0.08, Math.sin(a) * (0.6 + (i % 3) * 0.25)); r.rotation.x += 0.01; r.rotation.y += 0.013; });
        const a = dust.geometry.attributes.position.array as Float32Array;
        for (let i = 1; i < a.length; i += 3) { a[i] -= 0.002; if (a[i] < 0) a[i] = H; }
        dust.geometry.attributes.position.needsUpdate = true;
      }
      const sec = running && !frozen ? Math.floor(t) : 0;
      if (sec !== lastSec) { lastSec = sec; clocks.forEach((c, i) => c.draw(sec + i * 7 * (running ? 1 : 0))); }
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// The cliff outside: the Inubosaki headland — grass, wind, the tower and the open Pacific.
function cliff(): Zone {
  const root = new THREE.Group(), colliders: THREE.Box3[] = [];
  root.add(new THREE.HemisphereLight(0x4a6a9a, 0x0a0e14, 0.7));
  const gG = new THREE.PlaneGeometry(40, 40, 30, 30); gG.rotateX(-Math.PI / 2);
  const gp = gG.attributes.position.array as Float32Array;
  for (let i = 0; i < gp.length; i += 3) gp[i + 1] = Math.sin(gp[i] * 0.3) * 0.15 + Math.cos(gp[i + 2] * 0.25) * 0.15;
  gG.computeVertexNormals();
  const ground = new THREE.Mesh(gG, std(0x1c2a1e, 0.95)); root.add(ground);
  // lighthouse
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 16, 24), std(0xd8dde6, 0.7)); tower.position.set(0, 8, -14); root.add(tower);
  colliders.push(new THREE.Box3(new THREE.Vector3(-2.3, 0, -16.3), new THREE.Vector3(2.3, 16, -11.7)));
  for (const y of [4, 9, 14]) { const band = new THREE.Mesh(new THREE.CylinderGeometry(1.75 - y * 0.03, 1.8 - y * 0.03, 0.8, 24), std(0x9a2a24, 0.6)); band.position.set(0, y, -14); root.add(band); }
  const b = beam(17, 120); b.group.position.set(0, 0, -14); root.add(b.group);
  const lampL = new THREE.PointLight(0xa8d4ff, 8, 30); lampL.position.set(0, 17, -14); root.add(lampL);
  // a marker where the beam passes low over the cliff
  const beamSpot = new THREE.Object3D(); beamSpot.position.set(0, 1.6, -9.5); root.add(beamSpot);
  const spotGlow = glowSprite(0xbfe3ff, 2.6, 0.5); spotGlow.position.copy(beamSpot.position); root.add(spotGlow);
  // edge + sea
  const edge = new THREE.Object3D(); edge.position.set(-7, 1.2, 2); root.add(edge);
  const edgeGlow = glowSprite(0xffa040, 1.6, 0.6); edgeGlow.position.copy(edge.position); root.add(edgeGlow);
  const s = sea(800, -30); root.add(s.mesh);
  root.add(stars(900, 300));
  // grass tufts
  const tuftM = std(0x2a3e2a, 1);
  for (let i = 0; i < 160; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 4), tuftM); t.position.set(Math.random() * 30 - 15, 0.15, Math.random() * 24 - 12); root.add(t); }
  return {
    id: 'cliff', root, colliders, bounds: { minX: -12, maxX: 12, minZ: -12, maxZ: 10 },
    start: [0, 6, 0], spots: {}, background: new THREE.Color(0x03060f), fog: new THREE.FogExp2(0x061020, 0.02),
    envIntensity: 0.3,
    interactables: { beam: interact('beam', beamSpot, 1.2), edge: interact('edge', edge, 1.2) },
    update(t, _dt, frozen) { if (!frozen) { b.update(t); s.update(t); } spotGlow.material.opacity = 0.35 + 0.25 * Math.sin(t * 2); },
  };
}

export const ZONES: Record<ZoneId, () => Zone> = { gatehouse, harbour, clockshop, cliff };
/** Which cinematic backdrop (and ambience) matches each zone. */
export const ZONE_SET = { gatehouse: 'gatehouse', harbour: 'harbour', clockshop: 'clockshop', cliff: 'gatehouse' } as const;
