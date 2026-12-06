// First-person runtime: renderer, movement + look, collisions, targeting, powers, Redactor fights.
// React owns the HUD; this class owns the 3D world and reports what happens through callbacks.
import * as THREE from 'three';
import type { PowerSlot, ZoneId } from '../engine/types';
import { ZONES, type Zone } from './zones';
import { glowTexture, redactorTexture } from './textures';

export interface Companion { id: string; cutout: string; spot: string; hue: number; powered?: boolean }
export interface ActiveAction { at: string; label: string; power?: PowerSlot }
export type Fx = 'freeze' | 'unfreeze' | 'violet' | 'gravity' | 'fold' | 'hurt' | 'kill' | 'shoot';

export interface WorldOptions {
  zone: ZoneId;
  spawn?: [number, number, number];
  playerId: string;               // 'kurogane-rai' | 'amane-sora'
  companions: Companion[];
  actions: ActiveAction[];
  fight?: { enemies: number };
  running?: boolean;              // clocks ticking
  on: {
    target(a: ActiveAction | null): void;
    action(at: string): void;
    fx(kind: Fx): void;
    hp(hp: number, max: number): void;
    enemies(left: number): void;
    won(): void;
    defeated(): void;
    cost(delta: number): void;
    cooldowns(c: Record<'attack' | 'power' | 'second', number>): void;
  };
}

export interface Input { moveX: number; moveY: number; lookDX: number; lookDY: number; keys: Set<string> }

interface Enemy { mesh: THREE.Mesh; hp: number; vel: THREE.Vector3; cd: number; flash: number; dying: number; knock: THREE.Vector3 }
interface Shot { obj: THREE.Object3D; vel: THREE.Vector3; life: number }

const EYE = 1.6, SPEED = 2.8, RADIUS = 0.3, MAX_HP = 5;
const COOLDOWN = { attack: 0.45, power: 6, second: 4 } as const;

export class World {
  readonly input: Input = { moveX: 0, moveY: 0, lookDX: 0, lookDY: 0, keys: new Set() };
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private zone: Zone;
  private yaw = 0; private pitch = 0;
  private pos = new THREE.Vector3();
  private t = 0; private raf = 0; private last = 0;
  private frozenUntil = 0;
  private cd = { attack: 0, power: 0, second: 0 };
  private hp = MAX_HP;
  private enemies: Enemy[] = [];
  private shots: Shot[] = [];
  private billboards: THREE.Mesh[] = [];
  private target: ActiveAction | null = null;
  private actions: ActiveAction[];
  private fightOver = false;
  private bob = 0;
  private hand: THREE.Group;
  private redTex: THREE.Texture | null = null;
  private disposed = false;
  private auto: { at: string | number; dist: number; done: boolean } | null = null;

  constructor(private el: HTMLElement, private opts: WorldOptions) {
    this.renderer = new THREE.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 900);
    this.zone = ZONES[opts.zone]();
    this.scene.add(this.zone.root);
    this.scene.background = this.zone.background;
    this.scene.fog = this.zone.fog;
    const [x, z, deg] = opts.spawn ?? this.zone.start;
    this.pos.set(x, 0, z); this.yaw = THREE.MathUtils.degToRad(deg);
    this.actions = opts.actions;
    this.hand = this.makeHand();
    this.camera.add(this.hand); this.scene.add(this.camera);
    for (const c of opts.companions) this.addCompanion(c);
    if (opts.fight) this.spawnEnemies(opts.fight.enemies);
    this.resize();
    addEventListener('resize', this.resize);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
    opts.on.hp(this.hp, MAX_HP);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.resize);
    this.scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach(x => x.dispose()); });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  setActions(a: ActiveAction[]) { this.actions = a; }

  private resize = () => {
    const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h; this.camera.fov = w < h ? 78 : 68; this.camera.updateProjectionMatrix();
  };

  // ---- the player's hand (first person: you see your power, not your face) -----------------------
  private makeHand() {
    const g = new THREE.Group();
    const hue = this.opts.playerId === 'amane-sora' ? 0.12 : 0.57;
    const orb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color().setHSL(hue, 1, 0.6), transparent: true, opacity: 0.0, depthTest: false, blending: THREE.AdditiveBlending }));
    orb.scale.setScalar(0.22); orb.position.set(0.28, -0.26, -0.6); orb.name = 'orb';
    g.add(orb);
    return g;
  }

  private addCompanion(c: Companion) {
    const spot = this.zone.spots[c.spot] ?? new THREE.Vector3(0, 0, -2);
    new THREE.TextureLoader().load(c.cutout, tex => {
      if (this.disposed) return;
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const h = 1.68, w = h * (tex.image.width / tex.image.height);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.08, color: 0xd8d8d8 }));
      m.position.set(spot.x, h / 2, spot.z);
      m.userData.hue = c.hue;
      this.scene.add(m); this.billboards.push(m);
      if (c.powered) { const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(`hsl(${c.hue},100%,60%)`), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending })); g.scale.set(w * 2.2, h * 1.5, 1); g.position.copy(m.position); g.position.z -= 0.05; this.scene.add(g); }
      // a talkable character becomes the interactable of the same id
      const it = this.zone.interactables[c.id === 'amane-sora' ? 'sora' : c.id];
      if (it) { it.object.position.set(spot.x, 1.3, spot.z); it.base.copy(it.object.position); }
    });
  }

  private spawnEnemies(n: number) {
    this.redTex ??= redactorTexture();
    const spots = ['enemyA', 'enemyB', 'enemyC'].map(k => this.zone.spots[k]).filter(Boolean);
    for (let i = 0; i < n; i++) {
      const s = spots[i % spots.length] ?? new THREE.Vector3((i - 1) * 2, 0, -4);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 1.9), new THREE.MeshBasicMaterial({ map: this.redTex, transparent: true, alphaTest: 0.05, color: 0xdddddd }));
      m.position.set(s.x, 0.95, s.z);
      this.scene.add(m);
      this.enemies.push({ mesh: m, hp: 3, vel: new THREE.Vector3(), cd: 1 + i * 0.4, flash: 0, dying: 0, knock: new THREE.Vector3() });
    }
    this.opts.on.enemies(n);
  }

  // ---- player commands ----------------------------------------------------------------------------
  interact() {
    if (this.target && !this.target.power) this.opts.on.action(this.target.at);
  }

  attack() {
    if (this.cd.attack > 0) return;
    this.cd.attack = COOLDOWN.attack;
    const dir = this.lookDir();
    const sora = this.opts.playerId === 'amane-sora';
    const obj: THREE.Object3D = sora
      ? new THREE.Mesh(new THREE.DodecahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ color: 0x7a5a3a, emissive: 0xff9a3a, emissiveIntensity: 0.4 }))
      : new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x7fc8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    if (!sora) obj.scale.setScalar(0.35);
    obj.position.copy(this.camera.position).addScaledVector(dir, 0.6).add(new THREE.Vector3(0, -0.15, 0));
    this.scene.add(obj);
    this.shots.push({ obj, vel: dir.multiplyScalar(18), life: 1.4 });
    this.opts.on.fx('shoot');
  }

  power(slot: PowerSlot) {
    if (this.cd[slot] > 0) return;
    const rai = this.opts.playerId === 'kurogane-rai';
    // a story action that needs this power, if you're looking at it
    if (this.target?.power === slot) { this.cd[slot] = 1; this.flashHand(); this.opts.on.fx(slot === 'power' ? (rai ? 'freeze' : 'gravity') : (rai ? 'violet' : 'fold')); this.opts.on.action(this.target.at); return; }
    this.cd[slot] = COOLDOWN[slot];
    this.flashHand();
    if (rai && slot === 'power') {                 // Sapphire Gate: time stops
      this.frozenUntil = this.t + 4; this.opts.on.fx('freeze');
    } else if (rai && slot === 'second') {         // Violet Ascension: unwrite the Redactor you look at
      this.opts.on.fx('violet');
      const e = this.aimedEnemy(16);
      if (e) { this.kill(e); this.opts.on.cost(4); }
    } else if (!rai && slot === 'power') {         // Gravity: a shockwave of stone
      this.opts.on.fx('gravity');
      for (const e of this.enemies) {
        if (e.dying) continue;
        const d = e.mesh.position.clone().sub(this.pos); d.y = 0;
        if (d.length() < 7) { e.knock.copy(d.normalize().multiplyScalar(6)); this.damage(e, 1); }
      }
    } else {                                        // Fold: blink forward
      this.opts.on.fx('fold'); this.opts.on.cost(2);
      const dir = this.lookDir(); dir.y = 0; dir.normalize();
      for (let i = 0; i < 20; i++) this.tryMove(dir.x * 0.22, dir.z * 0.22);
    }
  }

  private flashHand() { const o = this.hand.getObjectByName('orb') as THREE.Sprite; (o.material as THREE.SpriteMaterial).opacity = 1; o.scale.setScalar(0.5); }

  private lookDir() { return new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ')); }

  private aimedEnemy(range: number) {
    const dir = this.lookDir(); let best: Enemy | null = null, bestA = 0.2;
    for (const e of this.enemies) {
      if (e.dying) continue;
      const to = e.mesh.position.clone().sub(this.camera.position); const d = to.length();
      if (d > range) continue;
      const a = to.normalize().angleTo(dir);
      if (a < bestA) { bestA = a; best = e; }
    }
    return best;
  }

  private damage(e: Enemy, n: number) { e.hp -= n; e.flash = 0.25; if (e.hp <= 0) this.kill(e); }
  private kill(e: Enemy) {
    if (e.dying) return;
    e.dying = 0.001; this.opts.on.fx('kill');
    const left = this.enemies.filter(x => !x.dying).length;
    this.opts.on.enemies(left);
    if (left === 0 && !this.fightOver) { this.fightOver = true; setTimeout(() => !this.disposed && this.opts.on.won(), 1400); }
  }

  // ---- movement + collisions ------------------------------------------------------------------------
  private tryMove(dx: number, dz: number) {
    const b = this.zone.bounds;
    const blocked = (x: number, z: number) => x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ ||
      this.zone.colliders.some(c => x > c.min.x - RADIUS && x < c.max.x + RADIUS && z > c.min.z - RADIUS && z < c.max.z + RADIUS && c.min.y < 1.2);
    if (!blocked(this.pos.x + dx, this.pos.z)) this.pos.x += dx;
    if (!blocked(this.pos.x, this.pos.z + dz)) this.pos.z += dz;
  }

  // ---- the frame ----------------------------------------------------------------------------------
  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt;
    const frozen = this.t < this.frozenUntil;
    if (!frozen && this.frozenUntil && this.t - dt < this.frozenUntil) { this.frozenUntil = 0; this.opts.on.fx('unfreeze'); }

    // look
    const k = this.input.keys;
    this.yaw -= this.input.lookDX * 0.0042; this.pitch -= this.input.lookDY * 0.0036;
    if (k.has('arrowleft')) this.yaw += dt * 2; if (k.has('arrowright')) this.yaw -= dt * 2;
    this.input.lookDX = 0; this.input.lookDY = 0;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.2, 1.2);

    // move (joystick or WASD), relative to where you look
    let mx = this.input.moveX, my = this.input.moveY;
    if (k.has('w') || k.has('arrowup')) my = 1; if (k.has('s') || k.has('arrowdown')) my = -1;
    if (k.has('a')) mx = -1; if (k.has('d')) mx = 1;
    const len = Math.hypot(mx, my);
    if (len > 0.05) {
      const s = SPEED * Math.min(1, len) * dt / Math.max(1, len);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      this.tryMove((fx * my + rx * mx) * s, (fz * my + rz * mx) * s);
      this.bob += dt * 9 * Math.min(1, len);
    }
    this.camera.position.set(this.pos.x, EYE + Math.sin(this.bob) * 0.035, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, Math.sin(this.bob * 0.5) * 0.006, 'YXZ');

    this.autopilot(dt);
    // world
    this.zone.update(this.t, dt, frozen, !!this.opts.running);
    for (const b of this.billboards) b.rotation.y = Math.atan2(this.camera.position.x - b.position.x, this.camera.position.z - b.position.z);

    // hand glow settles back
    const orb = this.hand.getObjectByName('orb') as THREE.Sprite;
    const om = orb.material as THREE.SpriteMaterial;
    om.opacity += ((this.opts.fight ? 0.55 : 0.25) + 0.1 * Math.sin(this.t * 3) - om.opacity) * Math.min(1, dt * 3);
    orb.scale.setScalar(orb.scale.x + (0.22 - orb.scale.x) * Math.min(1, dt * 4));

    // cooldowns
    for (const key of ['attack', 'power', 'second'] as const) this.cd[key] = Math.max(0, this.cd[key] - dt);
    this.opts.on.cooldowns({ attack: this.cd.attack / COOLDOWN.attack, power: this.cd.power / COOLDOWN.power, second: this.cd.second / COOLDOWN.second });

    this.updateEnemies(dt, frozen);
    this.updateShots(dt);
    this.updateTarget();
    this.renderer.render(this.scene, this.camera);
  };

  private updateEnemies(dt: number, frozen: boolean) {
    for (const e of this.enemies) {
      const m = e.mesh, mat = m.material as THREE.MeshBasicMaterial;
      m.rotation.y = Math.atan2(this.camera.position.x - m.position.x, this.camera.position.z - m.position.z);
      if (e.dying) {
        e.dying += dt; m.scale.set(1 + e.dying * 0.6, Math.max(0.01, 1 - e.dying * 1.4), 1);
        mat.opacity = Math.max(0, 1 - e.dying * 1.3); mat.transparent = true;
        if (e.dying > 0.9 && m.parent) this.scene.remove(m);
        continue;
      }
      e.flash = Math.max(0, e.flash - dt);
      mat.color.setRGB(1, e.flash > 0 ? 0.4 : 1, e.flash > 0 ? 0.4 : 1);
      if (frozen) { mat.color.setRGB(0.55, 0.75, 1); continue; }
      // knockback, then walk toward the player and strike when close
      if (e.knock.lengthSq() > 0.01) { m.position.addScaledVector(e.knock, dt); e.knock.multiplyScalar(Math.max(0, 1 - dt * 4)); }
      const to = this.pos.clone().sub(m.position); to.y = 0;
      const d = to.length();
      if (d > 1.7) m.position.addScaledVector(to.normalize(), 1.1 * dt);
      m.position.y = 0.95 + Math.sin(this.t * 6 + m.id) * 0.02;
      const b = this.zone.bounds; m.position.x = THREE.MathUtils.clamp(m.position.x, b.minX, b.maxX); m.position.z = THREE.MathUtils.clamp(m.position.z, b.minZ, b.maxZ);
      e.cd -= dt;
      if (d < 2.0 && e.cd <= 0 && this.hp > 0) {
        e.cd = 1.4; this.hp -= 1; this.opts.on.hp(this.hp, MAX_HP); this.opts.on.fx('hurt');
        if (this.hp <= 0) { this.fightOver = true; this.opts.on.defeated(); }
      }
    }
  }

  private updateShots(dt: number) {
    for (const s of this.shots) {
      const from = s.obj.position.clone();
      s.life -= dt; s.obj.position.addScaledVector(s.vel, dt); s.obj.rotation.x += dt * 8;
      // test the whole path travelled this frame, so a fast shot on a slow frame can't skip through a target
      const seg = new THREE.Line3(from, s.obj.position.clone()), closest = new THREE.Vector3();
      for (const e of this.enemies) {
        if (e.dying || s.life <= 0) continue;
        seg.closestPointToPoint(e.mesh.position, true, closest);
        const dx = closest.x - e.mesh.position.x, dz = closest.z - e.mesh.position.z, dy = closest.y - e.mesh.position.y;
        if (Math.hypot(dx, dz) < 0.5 && Math.abs(dy) < 1.0) { this.damage(e, 1); s.life = 0; }
      }
    }
    for (const s of this.shots.filter(x => x.life <= 0)) this.scene.remove(s.obj);
    this.shots = this.shots.filter(x => x.life > 0);
  }

  private updateTarget() {
    const dir = this.lookDir(); let best: ActiveAction | null = null, bestScore = Infinity;
    const reach = this.opts.zone === 'cliff' ? 7 : 3.4;
    for (const a of this.actions) {
      const it = this.zone.interactables[a.at]; if (!it) continue;
      const p = it.object.getWorldPosition(new THREE.Vector3());
      const to = p.clone().sub(this.camera.position); const d = to.length();
      if (d > reach + it.radius) continue;
      const ang = to.normalize().angleTo(dir), lim = Math.atan2(it.radius, Math.max(0.3, d)) + 0.14;
      if (ang < lim && ang * d < bestScore) { bestScore = ang * d; best = a; }
      // highlight: gentle bob for anything you can use
      if (it.object !== this.zone.root && it.object.type === 'Mesh') { /* emissive pulse is per-material; keep cheap */ }
    }
    if (best !== this.target) { this.target = best; this.opts.on.target(best); }
  }

  /** Test/automation helper: walk next to an interactable (or enemy index) and face it. */
  goto(at: string | number, dist = 1.6) {
    const p = typeof at === 'number' ? this.enemies.filter(e => !e.dying)[at]?.mesh.position.clone() : this.zone.interactables[at]?.object.getWorldPosition(new THREE.Vector3());
    if (!p) return false;
    const from = new THREE.Vector3(this.pos.x, 0, this.pos.z), flat = new THREE.Vector3(p.x, 0, p.z);
    const dir = flat.clone().sub(from); const d = dir.length();
    if (d > dist) { dir.normalize(); const steps = Math.ceil((d - dist) / 0.1); for (let i = 0; i < steps; i++) this.tryMove(dir.x * 0.1, dir.z * 0.1); }
    const to = p.clone().sub(new THREE.Vector3(this.pos.x, EYE, this.pos.z));
    this.yaw = Math.atan2(-to.x, -to.z); this.pitch = Math.atan2(to.y, Math.hypot(to.x, to.z));
    return true;
  }
  /** Automation for demo footage: walk there naturally (turning and walking like a player), then face it. */
  walk(at: string | number, dist = 1.6) { this.auto = { at, dist, done: false }; }
  private autopilot(dt: number) {
    const a = this.auto; if (!a || a.done) return;
    const p = typeof a.at === 'number' ? this.enemies.filter(e => !e.dying)[a.at]?.mesh.position.clone() : this.zone.interactables[a.at]?.object.getWorldPosition(new THREE.Vector3());
    if (!p) { a.done = true; return; }
    const to = new THREE.Vector3(p.x - this.pos.x, 0, p.z - this.pos.z), d = to.length();
    // long walks keep to the middle of the room or street, away from walls and posts
    const steer = d > 4 && Math.abs(this.pos.x) > 1.2 ? new THREE.Vector3(-this.pos.x, 0, Math.sign(to.z) * 2) : to;
    const want = Math.atan2(-steer.x, -steer.z);
    let dy = want - this.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    this.yaw += THREE.MathUtils.clamp(dy, -dt * 2.2, dt * 2.2);
    const pitchWant = Math.atan2(p.y - EYE, Math.max(0.5, d)); this.pitch += (pitchWant - this.pitch) * Math.min(1, dt * 3);
    if (d > a.dist && (Math.abs(dy) < 0.6 || steer !== to)) {
      // walk toward it; if something is in the way, slide around it (try angled steps before giving up)
      const s = SPEED * 0.8 * dt, base = want;
      for (const off of [0, 0.5, -0.5, 1.0, -1.0, 1.57, -1.57, 2.2, -2.2]) {
        const bx = this.pos.x, bz = this.pos.z;
        this.tryMove(-Math.sin(base + off) * s, -Math.cos(base + off) * s);
        if (Math.hypot(this.pos.x - bx, this.pos.z - bz) > s * 0.5) break;
      }
      this.bob += dt * 8;
    }
    else if (Math.abs(dy) < 0.05 && Math.abs(pitchWant - this.pitch) < 0.05) a.done = true;
  }

  state() { return { auto: this.auto ? this.auto.done : true, x: this.pos.x, z: this.pos.z, hp: this.hp, enemies: this.enemies.filter(e => !e.dying).length, target: this.target?.at ?? null }; }

  /** Reset a lost fight: full health, Redactors back where they started. */
  retry() {
    for (const e of this.enemies) this.scene.remove(e.mesh);
    this.enemies = []; this.hp = MAX_HP; this.fightOver = false; this.opts.on.hp(this.hp, MAX_HP);
    const [x, z, deg] = this.opts.spawn ?? this.zone.start; this.pos.set(x, 0, z); this.yaw = THREE.MathUtils.degToRad(deg);
    if (this.opts.fight) this.spawnEnemies(this.opts.fight.enemies);
  }
}
