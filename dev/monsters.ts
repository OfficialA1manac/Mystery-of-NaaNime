// Dev-only turntable for the Redactors (npx vite → /dev/monsters.html?kind=typist&alert=1).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MONSTERS, tickMonsters, type MonsterKind } from '../src/game3d/monsters';
import { pbr, surfaces } from '../src/game3d/materials';
const q = new URLSearchParams(location.search), kind = (q.get('kind') ?? 'typist') as MonsterKind, alert = +(q.get('alert') ?? 0), ang = +(q.get('angle') ?? 0.5);
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(innerWidth, innerHeight); r.setPixelRatio(1.5);
r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.appendChild(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1a120c);
const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.4;
scene.add(new THREE.HemisphereLight(0xc09a70, 0x2a1a0e, 0.6));
const key = new THREE.SpotLight(0xffd2a0, 40, 12, 0.7, 0.5, 1.2); key.position.set(2, 3.5, 2.5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); scene.add(key);
const rim = new THREE.PointLight(0x9fb8e8, 6, 8); rim.position.set(-2, 2, -2); scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), pbr(surfaces.woodFloor(), { color: 0xc89a6a, repeat: [3, 3] })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const m = MONSTERS[kind](); m.root.position.y = m.baseY; m.root.rotation.y = ang; scene.add(m.root);
const h = kind === 'shredder' ? 0.6 : kind === 'censor' ? 1.3 : 1.3, dist = kind === 'shredder' ? 1.7 : 2.6;
const cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.05, 50); cam.position.set(0, h + 0.3, dist); cam.lookAt(0, h - (kind === 'typist' ? 0.1 : 0.1), 0);
let t = 0; (window as unknown as { step: (n: number) => void }).step = n => { for (let i = 0; i < n; i++) { t += 1 / 30; tickMonsters(t); m.update(t, 1 / 30, { speed: q.has('walk') ? 1.5 : 0, alert }); } r.render(scene, cam); };
(window as unknown as { step: (n: number) => void }).step(40);
