// The 3D runtime. One renderer for the whole session (no reload between scenes), zones cached and their
// shaders compiled ahead of time, adaptive resolution held near 60 fps, first- or third-person camera,
// stealth + combat in the style of The Last of Us. React owns the HUD; per-frame HUD values are written
// straight to DOM nodes so the UI never re-renders 60 times a second.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PowerSlot, ZoneId } from '../engine/types';
import { ZONES, type Zone } from './zones';
import { glowTexture } from './textures';
import { MONSTERS, MONSTER_ORDER, tickMonsters, type Monster } from './monsters';

export interface Companion { id: string; cutout: string; spot: string; hue: number; powered?: boolean }
export interface ActiveAction { at: string; label: string; power?: PowerSlot; exit?: boolean }
export type Fx = 'freeze' | 'unfreeze' | 'violet' | 'gravity' | 'fold' | 'hurt' | 'kill' | 'shoot' | 'takedown' | 'spotted' | 'step';
export type View = 'first' | 'third';

export interface Hud {
  markers: HTMLElement | null;              // container for objective waypoints
  cooldown: Partial<Record<'attack' | 'power' | 'second', HTMLElement | null>>;
  fps?: HTMLElement | null;
}

export interface Scene3D {
  zone: ZoneId;
  spawn?: [number, number, number];
  companions: Companion[];
  actions: ActiveAction[];
  fight?: { enemies: number };
  running?: boolean;
  hud: Hud;
  on: {
    target(a: ActiveAction | null): void;
    action(at: string): void;
    fx(kind: Fx): void;
    hp(hp: number, max: number): void;
    enemies(left: number, alerted: number): void;
    won(): void;
    defeated(): void;
    cost(delta: number): void;
  };
}

export interface Input { moveX: number; moveY: number; lookDX: number; lookDY: number; keys: Set<string>; sprint: boolean }

type Awareness = 'idle' | 'search' | 'alert';
interface Enemy {
  mesh: THREE.Object3D; mon: Monster; last: THREE.Vector3; eye: THREE.Sprite; hp: number; cd: number; flash: number; dying: number;
  knock: THREE.Vector3; heading: number; state: Awareness; aware: number; home: THREE.Vector3; patrol: number;
}
interface Shot { obj: THREE.Object3D; vel: THREE.Vector3; life: number; prev: THREE.Vector3 }

const EYE = 1.62, CROUCH_EYE = 1.12, WALK = 2.8, RUN = 5.4, SNEAK = 1.5, RADIUS = 0.3, MAX_HP = 5;
const COOLDOWN = { attack: 0.4, power: 6, second: 4 } as const;

// scratch objects: nothing is allocated per frame
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), hitV = new THREE.Vector3();
const ray = new THREE.Ray(), euler = new THREE.Euler(0, 0, 0, 'YXZ'), line = new THREE.Line3();

export class World {
  readonly input: Input = { moveX: 0, moveY: 0, lookDX: 0, lookDY: 0, keys: new Set(), sprint: false };
  view: View = 'first';
  crouched = false;
  quality: 'high' | 'medium' | 'low' = 'high';
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private cache = new Map<ZoneId, Zone>();
  private zone: Zone | null = null;
  private cfg: Scene3D | null = null;
  private dynamic = new THREE.Group();
  private avatar: THREE.Mesh | null = null;
  private avatarTex: THREE.Texture | null = null;
  private yaw = 0; private pitch = 0; private eye = EYE;
  private pos = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private t = 0; private raf = 0; private last = 0; private running = false;
  private frozenUntil = 0;
  private cd = { attack: 0, power: 0, second: 0 };
  private hp = MAX_HP;
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private billboards: THREE.Object3D[] = [];
  private beacons: { sprite: THREE.Sprite; at: string }[] = [];
  private markerEls = new Map<string, HTMLElement>();
  private target: ActiveAction | null = null;
  private actions: ActiveAction[] = [];
  private fightOver = false;
  private bob = 0; private stepT = 0;
  private hand: THREE.Sprite;
  private shadowTick = 0;
  private disposed = false;
  private auto: { at: string | number; dist: number; done: boolean } | null = null;
  private dpr = 1; private maxDpr = 1; private frameAvg = 16; private tuneT = 0; private fpsShown = 0;

  constructor(private el: HTMLElement, private playerId: string, private hue: number, backUrl: string | null) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
    this.maxDpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = Math.min(this.maxDpr, 1.5);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // real-time shadows from each zone's key light (moon, lamps); soft PCF on high, refreshed less often on low
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 900);
    // image-based light: soft fill + believable reflections on wet streets, glass and metal
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    this.scene.add(this.dynamic);
    this.hand = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(`hsl(${hue},100%,62%)`), transparent: true, opacity: 0, depthTest: false, blending: THREE.AdditiveBlending }));
    this.hand.scale.setScalar(0.2); this.hand.position.set(0.28, -0.26, -0.6); this.hand.renderOrder = 10;
    this.camera.add(this.hand); this.scene.add(this.camera);
    if (backUrl) new THREE.TextureLoader().load(backUrl, t => { t.colorSpace = THREE.SRGBColorSpace; this.avatarTex = t; this.makeAvatar(); });
    this.setupComposer();
    this.resize(); addEventListener('resize', this.resize);
  }

  // ---- lifecycle --------------------------------------------------------------------------------------
  private getZone(id: ZoneId) {
    let z = this.cache.get(id);
    if (!z) { z = ZONES[id](); this.cache.set(id, z); }
    return z;
  }

  /** Build a zone and compile its shaders now (during a cutscene) so stepping into it is instant. */
  prewarm(id: ZoneId) {
    if (this.disposed || this.cache.has(id)) return;
    const z = this.getZone(id);
    const showing = this.zone === z;
    if (!showing) this.scene.add(z.root);
    try { this.renderer.compile(this.scene, this.camera); } catch { /* only a hint */ }
    if (!showing) this.scene.remove(z.root);
  }

  begin(cfg: Scene3D) {
    this.cfg = cfg;
    const z = this.getZone(cfg.zone);
    if (this.zone !== z) {
      if (this.zone) this.scene.remove(this.zone.root);
      this.zone = z; this.scene.add(z.root);
      this.scene.background = z.background; this.scene.fog = z.fog;
      this.scene.environmentIntensity = z.envIntensity;
    }
    this.clearDynamic();
    const [x, zz, deg] = cfg.spawn ?? z.start;
    this.pos.set(x, 0, zz); this.yaw = THREE.MathUtils.degToRad(deg); this.pitch = 0;
    this.camPos.set(x, EYE, zz);
    this.hp = MAX_HP; this.fightOver = false; this.frozenUntil = 0; this.auto = null; this.target = null;
    this.actions = cfg.actions;
    for (const c of cfg.companions) this.addCompanion(c);
    if (cfg.fight) this.spawnEnemies(cfg.fight.enemies);
    this.makeBeacons(); this.makeMarkers();
    if (this.avatar) this.dynamic.add(this.avatar);
    cfg.on.hp(this.hp, MAX_HP);
    this.resize();
    if (!this.running) { this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); }
  }

  /** Pause rendering while a cutscene is on screen; the GPU stays warm for the next scene. */
  end() {
    this.running = false; cancelAnimationFrame(this.raf);
    if (this.cfg?.hud.markers) this.cfg.hud.markers.innerHTML = '';
    this.markerEls.clear(); this.cfg = null;
  }

  dispose() {
    this.end(); this.disposed = true;
    removeEventListener('resize', this.resize);
    for (const z of this.cache.values()) z.root.traverse(o => { (o as THREE.Mesh).geometry?.dispose?.(); });
    this.composer?.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }

  setActions(a: ActiveAction[]) { this.actions = a; this.makeBeacons(); this.makeMarkers(); }
  setView(v: View) { this.view = v; if (this.avatar) this.avatar.visible = v === 'third'; this.hand.visible = v === 'first'; }
  toggleView() { this.setView(this.view === 'first' ? 'third' : 'first'); return this.view; }
  toggleCrouch() { this.crouched = !this.crouched; return this.crouched; }

  private clearDynamic() {
    for (const c of [...this.dynamic.children]) this.dynamic.remove(c);
    this.enemies = []; this.shots = []; this.billboards = []; this.beacons = [];
  }

  private setupComposer() {
    if (this.quality !== 'high') { this.composer?.dispose(); this.composer = null; return; }
    if (this.composer) return;
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.82));
    this.composer.addPass(new OutputPass());
  }

  private resize = () => {
    const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || innerHeight;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) { this.composer.setPixelRatio(this.dpr); this.composer.setSize(w, h); }
    this.camera.aspect = w / h; this.camera.fov = w < h ? 76 : 66; this.camera.updateProjectionMatrix();
  };

  /** Hold frame time near 16 ms: drop resolution, then bloom, when slow; sharpen again with headroom. */
  private adapt(dt: number) {
    this.frameAvg += (dt * 1000 - this.frameAvg) * 0.05;
    this.tuneT += dt;
    const fpsEl = this.cfg?.hud.fps;
    if (fpsEl && this.t - this.fpsShown > 0.5) { this.fpsShown = this.t; fpsEl.textContent = `${Math.round(1000 / this.frameAvg)} fps · ${this.quality} · ${this.dpr.toFixed(2)}x`; }
    if (this.tuneT < 1.5) return;
    this.tuneT = 0;
    if (this.frameAvg > 21) {
      if (this.dpr > 1.0) this.dpr = Math.max(1.0, this.dpr - 0.25);
      else if (this.quality === 'high') { this.quality = 'medium'; this.setupComposer(); }
      else if (this.dpr > 0.7) this.dpr = Math.max(0.7, this.dpr - 0.15);
      else this.quality = 'low';
      this.resize();
    } else if (this.frameAvg < 13 && this.dpr < this.maxDpr) { this.dpr = Math.min(this.maxDpr, this.dpr + 0.25); this.resize(); }
  }

  // ---- people in the world ----------------------------------------------------------------------------
  private makeAvatar() {
    if (!this.avatarTex) return;
    const img = this.avatarTex.image as HTMLImageElement, h = 1.68, w = h * img.width / img.height;
    this.avatar = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: this.avatarTex, transparent: true, alphaTest: 0.1, roughness: 0.9 }));
    this.avatar.visible = this.view === 'third'; this.avatar.castShadow = true;
    if (this.cfg) this.dynamic.add(this.avatar);
  }

  private addCompanion(c: Companion) {
    const z = this.zone!, spot = z.spots[c.spot] ?? new THREE.Vector3(0, 0, -2);
    new THREE.TextureLoader().load(c.cutout, tex => {
      if (this.disposed || !this.cfg) return;
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const h = 1.68, w = h * (tex.image.width / tex.image.height);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.08, roughness: 0.85, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.18 }));
      m.position.set(spot.x, h / 2, spot.z); m.castShadow = true;
      this.dynamic.add(m); this.billboards.push(m);
      if (c.powered) { const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(`hsl(${c.hue},100%,60%)`), transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending })); g.scale.set(w * 2.2, h * 1.5, 1); g.position.copy(m.position); this.dynamic.add(g); }
      const it = z.interactables[c.id === 'amane-sora' ? 'sora' : c.id];
      if (it) { it.object.position.set(spot.x, 1.3, spot.z); it.base.copy(it.object.position); this.makeBeacons(); }
    });
  }

  private spawnEnemies(n: number) {
    const z = this.zone!, spots = ['enemyA', 'enemyB', 'enemyC'].map(k => z.spots[k]).filter(Boolean);
    for (let i = 0; i < n; i++) {
      const s = spots[i % spots.length] ?? new THREE.Vector3((i - 1) * 2, 0, -4);
      const mon = MONSTERS[MONSTER_ORDER[i % MONSTER_ORDER.length]]();
      const m = mon.root; m.position.set(s.x, mon.baseY, s.z);
      const eye = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      eye.scale.setScalar(0.3); mon.eye.add(eye);
      this.dynamic.add(m);
      const heading = (i - 1) * 0.6;
      m.rotation.y = heading + Math.PI;
      this.enemies.push({ mesh: m, mon, last: m.position.clone(), eye, hp: 3, cd: 1 + i * 0.4, flash: 0, dying: 0, knock: new THREE.Vector3(), heading, state: 'idle', aware: 0, home: s.clone(), patrol: i * 1.7 });
    }
    this.report();
  }

  /** Small pulsing lights over everything you can use, like the prompts in The Last of Us. */
  private makeBeacons() {
    for (const b of this.beacons) this.dynamic.remove(b.sprite);
    this.beacons = [];
    if (!this.zone) return;
    for (const a of this.actions) {
      const it = this.zone.interactables[a.at]; if (!it) continue;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: a.power ? new THREE.Color(`hsl(${this.hue},100%,70%)`) : 0xfff2d0, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.scale.setScalar(0.22);
      it.object.getWorldPosition(s.position); s.position.y += 0.35;
      this.dynamic.add(s); this.beacons.push({ sprite: s, at: a.at });
    }
  }

  /** GTA-style waypoints on screen for the actions that move the story on. */
  private makeMarkers() {
    const box = this.cfg?.hud.markers; if (!box) return;
    box.innerHTML = ''; this.markerEls.clear();
    for (const a of this.actions.filter(x => x.exit)) {
      const el = document.createElement('div'); el.className = 'wp'; el.innerHTML = '<i></i><span></span>';
      box.appendChild(el); this.markerEls.set(a.at, el);
    }
  }

  // ---- commands -----------------------------------------------------------------------------------------
  interact() {
    if (!this.target) return;
    if (this.target.at === '__takedown') { this.takedown(); return; }
    if (!this.target.power) this.cfg?.on.action(this.target.at);
  }

  private lookDir(out: THREE.Vector3) { return out.set(0, 0, -1).applyEuler(euler.set(this.pitch, this.yaw, 0, 'YXZ')); }

  /** Aim assist: the shot bends toward a Redactor near the crosshair. */
  private aimed(range: number, cone: number): Enemy | null {
    const dir = this.lookDir(v3);
    let best: Enemy | null = null, bestA = cone;
    for (const e of this.enemies) {
      if (e.dying) continue;
      v2.copy(e.mesh.position).sub(this.camera.position); if (v2.length() > range) continue;
      const a = v2.normalize().angleTo(dir); if (a < bestA) { bestA = a; best = e; }
    }
    return best;
  }

  attack() {
    if (this.cd.attack > 0 || !this.cfg) return;
    this.cd.attack = COOLDOWN.attack;
    const from = this.view === 'first' ? v4.copy(this.camera.position) : v4.set(this.pos.x, 1.35, this.pos.z);
    const tgt = this.aimed(20, 0.45);
    const dir = tgt ? new THREE.Vector3().copy(tgt.mesh.position).sub(from).normalize() : this.lookDir(new THREE.Vector3());
    const sora = this.playerId === 'amane-sora';
    const obj: THREE.Object3D = sora
      ? new THREE.Mesh(new THREE.DodecahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ color: 0x7a5a3a, emissive: 0xff9a3a, emissiveIntensity: 0.6 }))
      : new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x7fc8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    if (!sora) obj.scale.setScalar(0.35);
    obj.position.copy(from).addScaledVector(dir, 0.6);
    this.dynamic.add(obj);
    this.shots.push({ obj, vel: dir.multiplyScalar(22), life: 1.4, prev: obj.position.clone() });
    this.cfg.on.fx('shoot'); this.flashHand();
    for (const e of this.enemies) if (!e.dying && e.mesh.position.distanceTo(this.pos) < 12) this.alert(e);   // gunfire is loud
  }

  power(slot: PowerSlot) {
    if (this.cd[slot] > 0 || !this.cfg) return;
    const rai = this.playerId === 'kurogane-rai', on = this.cfg.on;
    if (this.target?.power === slot) { this.cd[slot] = 1; this.flashHand(); on.fx(slot === 'power' ? (rai ? 'freeze' : 'gravity') : (rai ? 'violet' : 'fold')); on.action(this.target.at); return; }
    this.cd[slot] = COOLDOWN[slot]; this.flashHand();
    if (rai && slot === 'power') { this.frozenUntil = this.t + 4; on.fx('freeze'); }
    else if (rai && slot === 'second') { on.fx('violet'); const e = this.aimed(18, 0.3); if (e) { this.kill(e); on.cost(4); } }
    else if (!rai && slot === 'power') {
      on.fx('gravity');
      for (const e of this.enemies) {
        if (e.dying) continue;
        v2.copy(e.mesh.position).sub(this.pos); v2.y = 0;
        if (v2.length() < 7) { e.knock.copy(v2.normalize().multiplyScalar(6)); this.damage(e, 1); }
      }
    } else {
      on.fx('fold'); on.cost(2);
      v1.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      for (let i = 0; i < 20; i++) this.tryMove(v1.x * 0.22, v1.z * 0.22);
    }
  }

  private takedown() { const e = this.takedownTarget(); if (e) { this.cfg?.on.fx('takedown'); this.kill(e); } }
  private flashHand() { (this.hand.material as THREE.SpriteMaterial).opacity = 1; this.hand.scale.setScalar(0.48); }

  private alert(e: Enemy) { if (e.state !== 'alert') { e.state = 'alert'; e.aware = 1; this.cfg?.on.fx('spotted'); this.report(); } }
  private damage(e: Enemy, n: number) { e.hp -= n; e.flash = 0.25; if (e.hp <= 0) this.kill(e); else this.alert(e); }
  private kill(e: Enemy) {
    if (e.dying) return;
    e.dying = 0.001; this.cfg?.on.fx('kill'); this.report();
    if (this.enemies.every(x => x.dying) && !this.fightOver) { this.fightOver = true; setTimeout(() => !this.disposed && this.cfg?.on.won(), 1400); }
  }
  private report() { this.cfg?.on.enemies(this.enemies.filter(x => !x.dying).length, this.enemies.filter(x => !x.dying && x.state === 'alert').length); }

  /** An unaware Redactor you're standing right behind. */
  private takedownTarget(): Enemy | null {
    for (const e of this.enemies) {
      if (e.dying || e.state === 'alert') continue;
      v1.copy(this.pos).sub(e.mesh.position); v1.y = 0;
      if (v1.length() > 1.6) continue;
      v2.set(-Math.sin(e.heading), 0, -Math.cos(e.heading));
      if (v1.normalize().dot(v2) < -0.2) return e;
    }
    return null;
  }

  // ---- movement -----------------------------------------------------------------------------------------
  private blocked(x: number, z: number) {
    const b = this.zone!.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return true;
    for (const c of this.zone!.colliders) if (x > c.min.x - RADIUS && x < c.max.x + RADIUS && z > c.min.z - RADIUS && z < c.max.z + RADIUS && c.min.y < 1.2) return true;
    return false;
  }
  private tryMove(dx: number, dz: number) {
    if (!this.blocked(this.pos.x + dx, this.pos.z)) this.pos.x += dx;
    if (!this.blocked(this.pos.x, this.pos.z + dz)) this.pos.z += dz;
  }

  // ---- the frame ----------------------------------------------------------------------------------------
  private loop = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt;
    const z = this.zone!, cfg = this.cfg!;
    const frozen = this.t < this.frozenUntil;
    if (!frozen && this.frozenUntil) { this.frozenUntil = 0; cfg.on.fx('unfreeze'); }
    this.adapt(dt);

    // look — applied in the same frame the finger moves
    const k = this.input.keys;
    this.yaw -= this.input.lookDX * 0.0045; this.pitch -= this.input.lookDY * 0.0038;
    if (k.has('arrowleft')) this.yaw += dt * 2.2; if (k.has('arrowright')) this.yaw -= dt * 2.2;
    this.input.lookDX = 0; this.input.lookDY = 0;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.25, 1.25);

    // move: walk, sprint (stick pushed all the way or Shift), sneak while crouched
    let mx = this.input.moveX, my = this.input.moveY;
    if (k.has('w') || k.has('arrowup')) my = 1; if (k.has('s') || k.has('arrowdown')) my = -1;
    if (k.has('a')) mx = -1; if (k.has('d')) mx = 1;
    const sprint = (this.input.sprint || k.has('shift')) && !this.crouched;
    const len = Math.hypot(mx, my);
    let moving = false;
    if (len > 0.05) {
      const speed = (this.crouched ? SNEAK : sprint ? RUN : WALK) * Math.min(1, len);
      const s = speed * dt / Math.max(1, len);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      this.tryMove((fx * my + rx * mx) * s, (fz * my + rz * mx) * s);
      this.bob += dt * (sprint ? 13 : 9) * Math.min(1, len);
      this.stepT += dt * speed;
      if (this.stepT > (sprint ? 1.6 : 1.25)) { this.stepT = 0; if (!this.crouched) cfg.on.fx('step'); }
      moving = true;
    }
    this.autopilot(dt);
    this.eye += ((this.crouched ? CROUCH_EYE : EYE) - this.eye) * Math.min(1, dt * 10);
    this.placeCamera(dt, sprint && moving);

    // world
    z.update(this.t, dt, frozen, !!cfg.running);
    for (const b of this.billboards) b.rotation.y = Math.atan2(this.camera.position.x - b.position.x, this.camera.position.z - b.position.z);
    if (this.avatar) {
      this.avatar.position.set(this.pos.x, 0.84 * (this.crouched ? 0.82 : 1) + Math.abs(Math.sin(this.bob)) * 0.03, this.pos.z);
      this.avatar.scale.y = this.crouched ? 0.82 : 1;
      this.avatar.rotation.y = Math.atan2(this.camera.position.x - this.pos.x, this.camera.position.z - this.pos.z);
    }
    for (const b of this.beacons) { const m = b.sprite.material as THREE.SpriteMaterial; const hot = this.target?.at === b.at; m.opacity = hot ? 0.95 : 0.35 + 0.25 * Math.sin(this.t * 3); b.sprite.scale.setScalar(hot ? 0.32 : 0.2); }
    const hm = this.hand.material as THREE.SpriteMaterial;
    hm.opacity += ((cfg.fight ? 0.55 : 0.22) + 0.08 * Math.sin(this.t * 3) - hm.opacity) * Math.min(1, dt * 3);
    this.hand.scale.setScalar(this.hand.scale.x + (0.2 - this.hand.scale.x) * Math.min(1, dt * 4));

    for (const key of ['attack', 'power', 'second'] as const) {
      this.cd[key] = Math.max(0, this.cd[key] - dt);
      const el = cfg.hud.cooldown[key]; if (el) el.style.setProperty('--cd', (this.cd[key] / COOLDOWN[key]).toFixed(3));
    }

    this.updateEnemies(dt, frozen);
    this.updateShots(dt);
    this.updateTarget();
    this.updateMarkers();
    // on low quality, shadows refresh every third frame
    this.renderer.shadowMap.autoUpdate = this.quality !== 'low' || (++this.shadowTick % 3 === 0);
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
  };

  private placeCamera(dt: number, sprinting: boolean) {
    const fovWant = (this.camera.aspect < 1 ? 76 : 66) + (sprinting ? 7 : 0);
    if (Math.abs(this.camera.fov - fovWant) > 0.05) { this.camera.fov += (fovWant - this.camera.fov) * Math.min(1, dt * 6); this.camera.updateProjectionMatrix(); }
    const bobY = Math.sin(this.bob) * (sprinting ? 0.05 : 0.03);
    if (this.view === 'first') {
      this.camPos.set(this.pos.x, this.eye + bobY, this.pos.z);
      this.camera.position.copy(this.camPos);
      this.camera.rotation.set(this.pitch, this.yaw, Math.sin(this.bob * 0.5) * 0.006, 'YXZ');
      return;
    }
    // third person: over the right shoulder, pulled in when a wall is behind you
    const head = v1.set(this.pos.x, this.eye - 0.05, this.pos.z);
    const back = v2.set(0, 0, 1).applyEuler(euler.set(this.pitch * 0.6, this.yaw, 0, 'YXZ'));
    let dist = 2.6;
    ray.set(head, back);
    for (const c of this.zone!.colliders) if (ray.intersectBox(c, hitV)) dist = Math.min(dist, hitV.distanceTo(head) - 0.25);
    dist = Math.max(0.6, dist);
    const side = v3.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const want = v4.copy(head).addScaledVector(back, dist).addScaledVector(side, 0.45);
    want.y += 0.25 + bobY * 0.5;
    const b = this.zone!.bounds;
    want.x = THREE.MathUtils.clamp(want.x, b.minX - 0.2, b.maxX + 0.2); want.z = THREE.MathUtils.clamp(want.z, b.minZ - 0.2, b.maxZ + 0.2);
    want.y = Math.max(0.3, want.y);
    this.camPos.lerp(want, Math.min(1, dt * 12));
    this.camera.position.copy(this.camPos);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  private updateEnemies(dt: number, frozen: boolean) {
    const cfg = this.cfg!;
    if (this.enemies.length) tickMonsters(this.t);
    for (const e of this.enemies) {
      const m = e.mesh, mon = e.mon, em = e.eye.material as THREE.SpriteMaterial;
      if (e.dying) {
        e.dying += dt; mon.die(Math.min(1, e.dying / 1.4), dt); em.opacity = 0;
        if (e.dying > 1.6 && m.parent) this.dynamic.remove(m);
        continue;
      }
      e.flash = Math.max(0, e.flash - dt);
      if (frozen) { mon.flash('frozen'); continue; }
      mon.flash(e.flash > 0 ? 'hit' : null);
      if (e.knock.lengthSq() > 0.01) { m.position.addScaledVector(e.knock, dt); e.knock.multiplyScalar(Math.max(0, 1 - dt * 4)); }
      v1.copy(this.pos).sub(m.position); v1.y = 0;
      const d = v1.length();
      if (e.state !== 'alert') {
        // they see you if you're in front and close; crouching halves the distance and slows them noticing
        v2.set(-Math.sin(e.heading), 0, -Math.cos(e.heading));
        const inCone = d > 0.01 && (v1.x * v2.x + v1.z * v2.z) / d > 0.35;
        const range = this.crouched ? 4.5 : 9;
        if (inCone && d < range) { e.aware += dt * (this.crouched ? 0.6 : 1.4) * (1 + (range - d) / range); e.state = 'search'; }
        else e.aware = Math.max(0, e.aware - dt * 0.3);
        if (e.aware >= 1 || d < 0.9) this.alert(e);
        e.patrol += dt * 0.5;
        e.heading += Math.sin(e.patrol) * dt * 0.6;
        const px = e.home.x + Math.sin(e.patrol * 0.7) * 1.2, pz = e.home.z + Math.cos(e.patrol * 0.5) * 0.6;
        m.position.x += (px - m.position.x) * dt * 0.8; m.position.z += (pz - m.position.z) * dt * 0.8;
        em.color.setRGB(1, 1 - e.aware * 0.6, 1 - e.aware); em.opacity = e.aware > 0.02 ? 0.4 + e.aware * 0.6 : 0;
      } else {
        e.heading = Math.atan2(-v1.x, -v1.z);
        if (d > 1.7) m.position.addScaledVector(v1.normalize(), mon.speed * dt);
        em.color.setRGB(1, 0.15, 0.15); em.opacity = 0.9;
        e.cd -= dt;
        if (d < 2.0 && e.cd <= 0 && this.hp > 0) {
          e.cd = 1.4; this.hp -= 1; cfg.on.hp(this.hp, MAX_HP); cfg.on.fx('hurt');
          if (this.hp <= 0) { this.fightOver = true; cfg.on.defeated(); }
        }
      }
      // turn the body smoothly toward where it's looking
      let dr = e.heading + Math.PI - m.rotation.y; while (dr > Math.PI) dr -= 2 * Math.PI; while (dr < -Math.PI) dr += 2 * Math.PI;
      m.rotation.y += dr * Math.min(1, dt * 5);
      const b = this.zone!.bounds; m.position.x = THREE.MathUtils.clamp(m.position.x, b.minX, b.maxX); m.position.z = THREE.MathUtils.clamp(m.position.z, b.minZ, b.maxZ);
      m.position.y = mon.baseY;
      const speed = Math.hypot(m.position.x - e.last.x, m.position.z - e.last.z) / Math.max(dt, 1e-3); e.last.copy(m.position);
      mon.update(this.t, dt, { speed, alert: e.state === 'alert' ? 1 : e.aware });
    }
  }

  private updateShots(dt: number) {
    let dead = false;
    for (const s of this.shots) {
      s.prev.copy(s.obj.position);
      s.life -= dt; s.obj.position.addScaledVector(s.vel, dt); s.obj.rotation.x += dt * 8;
      line.set(s.prev, s.obj.position);       // swept: a fast shot on a slow frame can't skip a target
      for (const e of this.enemies) {
        if (e.dying || s.life <= 0) continue;
        line.closestPointToPoint(e.mesh.position, true, v1);
        if (Math.hypot(v1.x - e.mesh.position.x, v1.z - e.mesh.position.z) < 0.5 && Math.abs(v1.y - e.mesh.position.y) < 1.0) { this.damage(e, 1); s.life = 0; }
      }
      if (s.life <= 0) { this.dynamic.remove(s.obj); dead = true; }
    }
    if (dead) this.shots = this.shots.filter(x => x.life > 0);
  }

  private updateTarget() {
    const dir = this.lookDir(v3);
    let best: ActiveAction | null = null, bestScore = Infinity;
    const reach = this.zone!.id === 'cliff' ? 7 : 3.4;
    if (this.takedownTarget()) best = { at: '__takedown', label: 'Takedown' };
    else for (const a of this.actions) {
      const it = this.zone!.interactables[a.at]; if (!it) continue;
      it.object.getWorldPosition(v1);
      const dChar = Math.hypot(v1.x - this.pos.x, v1.z - this.pos.z);     // from the character, so 3rd person reaches the same
      if (dChar > reach + it.radius) continue;
      v2.copy(v1).sub(this.camera.position); const d = v2.length();
      const ang = v2.normalize().angleTo(dir), lim = Math.atan2(it.radius, Math.max(0.3, d)) + (this.view === 'third' ? 0.3 : 0.14);
      if (ang < lim && ang * d < bestScore) { bestScore = ang * d; best = a; }
    }
    if (best?.at !== this.target?.at) { this.target = best; this.cfg!.on.target(best); }
  }

  private updateMarkers() {
    if (!this.markerEls.size) return;
    const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight;
    for (const [at, el] of this.markerEls) {
      const it = this.zone!.interactables[at]; if (!it) continue;
      it.object.getWorldPosition(v1); v1.y += 0.6;
      const dist = Math.hypot(v1.x - this.pos.x, v1.z - this.pos.z);
      v2.copy(v1).project(this.camera);
      const behind = v2.z > 1;
      let x = (v2.x * 0.5 + 0.5) * w, y = (-v2.y * 0.5 + 0.5) * h;
      if (behind) { x = w - x; y = h - 160; }
      const off = behind || x < 24 || x > w - 24 || y < 96 || y > h - 160;
      x = THREE.MathUtils.clamp(x, 24, w - 24); y = THREE.MathUtils.clamp(y, 96, h - 160);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.classList.toggle('edge', off);
      el.style.opacity = dist < 1.8 ? '0' : '1';
      const span = el.lastChild as HTMLElement, txt = `${Math.round(dist)} m`;
      if (span.textContent !== txt) span.textContent = txt;
    }
  }

  // ---- automation (tests, demo footage) ----------------------------------------------------------------
  private locate(at: string | number) {
    if (typeof at === 'number') return this.enemies.filter(e => !e.dying)[at]?.mesh.position.clone() ?? null;
    if (at === 'behind') {
      const e = this.enemies.find(x => !x.dying && x.state !== 'alert'); if (!e) return null;
      return e.mesh.position.clone().add(new THREE.Vector3(Math.sin(e.heading), 0, Math.cos(e.heading)).multiplyScalar(1.0));
    }
    const it = this.zone?.interactables[at]; return it ? it.object.getWorldPosition(new THREE.Vector3()) : null;
  }
  goto(at: string | number, dist = 1.6) {
    const p = this.locate(at); if (!p) return false;
    if (at === 'behind') { this.pos.set(p.x, 0, p.z); const e = this.enemies.find(x => !x.dying && x.state !== 'alert')!; this.yaw = e.heading; this.pitch = 0; return true; }
    v2.set(p.x - this.pos.x, 0, p.z - this.pos.z); const d = v2.length();
    if (d > dist) { v2.normalize(); const steps = Math.ceil((d - dist) / 0.1); for (let i = 0; i < steps; i++) this.tryMove(v2.x * 0.1, v2.z * 0.1); }
    v2.set(p.x - this.pos.x, p.y - this.eye, p.z - this.pos.z);
    this.yaw = Math.atan2(-v2.x, -v2.z); this.pitch = Math.atan2(v2.y, Math.hypot(v2.x, v2.z));
    return true;
  }
  walk(at: string | number, dist = 1.6) { this.auto = { at, dist, done: false }; }
  private autopilot(dt: number) {
    const a = this.auto; if (!a || a.done) return;
    const p = this.locate(a.at); if (!p) { a.done = true; return; }
    const tx = p.x - this.pos.x, tz = p.z - this.pos.z, d = Math.hypot(tx, tz);
    const wide = d > 4 && Math.abs(this.pos.x) > 1.2;      // long walks keep to the middle of the street or room
    const want = Math.atan2(-(wide ? -this.pos.x : tx), -(wide ? Math.sign(tz) * 2 : tz));
    let dy = want - this.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    this.yaw += THREE.MathUtils.clamp(dy, -dt * 2.4, dt * 2.4);
    const pitchWant = Math.atan2(p.y - this.eye, Math.max(0.5, d)); this.pitch += (pitchWant - this.pitch) * Math.min(1, dt * 3);
    if (d > a.dist) {
      const s = WALK * 0.85 * dt;
      for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.57, -1.57, 2.2, -2.2]) {
        const bx = this.pos.x, bz = this.pos.z;
        this.tryMove(-Math.sin(want + off) * s, -Math.cos(want + off) * s);
        if (Math.hypot(this.pos.x - bx, this.pos.z - bz) > s * 0.5) break;
      }
      this.bob += dt * 8;
    } else if (Math.abs(dy) < 0.05 && Math.abs(pitchWant - this.pitch) < 0.05) a.done = true;
  }
  state() {
    return { auto: this.auto ? this.auto.done : true, x: this.pos.x, z: this.pos.z, hp: this.hp, view: this.view, crouched: this.crouched, quality: this.quality, dpr: this.dpr,
      fps: Math.round(1000 / this.frameAvg), enemies: this.enemies.filter(e => !e.dying).length, alerted: this.enemies.filter(e => !e.dying && e.state === 'alert').length, target: this.target?.at ?? null };
  }

  retry() {
    if (!this.cfg) return;
    for (const e of this.enemies) this.dynamic.remove(e.mesh);
    this.enemies = []; this.hp = MAX_HP; this.fightOver = false; this.cfg.on.hp(this.hp, MAX_HP);
    const [x, z, deg] = this.cfg.spawn ?? this.zone!.start; this.pos.set(x, 0, z); this.yaw = THREE.MathUtils.degToRad(deg);
    if (this.cfg.fight) this.spawnEnemies(this.cfg.fight.enemies);
  }
}
