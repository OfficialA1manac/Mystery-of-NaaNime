// In-world play HUD. The 3D world itself is a persistent World owned by the GameSession; this component
// starts a scene in it, shows the HUD, routes input, and turns in-world actions into story choices.
import { useEffect, useMemo, useRef, useState } from 'react';
import { advance, apply, choose, fill, playActions, useClue } from '../../engine/engine';
import type { Chapter, SaveState, StoryNode } from '../../engine/types';
import { byId } from '../../content/characters';
import type { ActiveAction, Fx, World } from '../../game3d/world';
import { ZONE_SET } from '../../game3d/zones';
import { playAmbience, sfx3d, sfx } from '../scene/audio';
import type { Play } from '../App';

export const POWER_NAMES: Record<string, [string, string, string]> = {
  'kurogane-rai': ['Sapphire', 'Violet', 'Bolt'],
  'amane-sora': ['Gravity', 'Fold', 'Stone'],
};
const SPOT: Record<string, string> = { 'amane-sora': 'sora', 'kurogane-rai': 'rai' };

export function FirstPerson({ play, chapter, node, world, onSave, onMenu }: {
  play: Play; chapter: Chapter; node: StoryNode; world: World; onSave: (s: SaveState) => Promise<void>; onMenu: () => void;
}) {
  const { ch } = play;
  const p = node.play!;
  const saveRef = useRef(play.save); saveRef.current = play.save;
  const [target, setTarget] = useState<ActiveAction | null>(null);
  const [captions, setCaptions] = useState<string[]>(node.text.map(t => fill(t, play.save, ch).replace(/^\[[^\]]+\]\s*/, '')));
  const [fx, setFx] = useState('');
  const [frozen, setFrozen] = useState(false);
  const [hp, setHp] = useState<[number, number]>([5, 5]);
  const [foes, setFoes] = useState<[number, number] | null>(p.fight ? [p.fight.enemies, 0] : null);
  const [lost, setLost] = useState(false);
  const [view, setView] = useState(world.view);
  const [crouch, setCrouch] = useState(world.crouched);
  const [toast, setToast] = useState<string | null>(null);
  const markers = useRef<HTMLDivElement>(null);
  const cdAttack = useRef<HTMLButtonElement>(null), cdPower = useRef<HTMLButtonElement>(null), cdSecond = useRef<HTMLButtonElement>(null);
  const fpsEl = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const names = POWER_NAMES[ch.id] ?? ['Power', 'Second', 'Attack'];

  const actions = useMemo(() => playActions(play.save, node).filter(a => !(a.effects && !a.choice && !a.goal && play.save.flags[`clue:${chapter.id}:${a.at}`])), [play.save, node, chapter.id]);
  const toWorld = (list: typeof actions) => list.map(a => ({ at: a.at, label: a.label, power: a.power, exit: !!(a.choice || a.goal) }));

  useEffect(() => { playAmbience(ZONE_SET[p.zone]); }, [p.zone]);
  useEffect(() => { if (!captions.length) return; const t = setTimeout(() => setCaptions(c => c.slice(1)), 2400 + captions[0].length * 28); return () => clearTimeout(t); }, [captions]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 1600); return () => clearTimeout(t); }, [toast]);
  const flash = (cls: string, ms: number) => { setFx(cls); setTimeout(() => setFx(f => (f === cls ? '' : f)), ms); };

  // start this scene in the persistent world
  useEffect(() => {
    const companions = (node.scene?.cast ?? []).filter(m => m.id !== ch.id && byId(m.id)?.art.cutout)
      .map(m => ({ id: m.id, cutout: byId(m.id).art.cutout!, spot: SPOT[m.id] ?? 'sora', hue: byId(m.id).hue, powered: (m.state ?? 'rest') !== 'rest' }));
    world.begin({
      zone: p.zone, spawn: p.spawn, companions, actions: toWorld(actions), fight: p.fight, running: node.scene?.clocks === 'running',
      hud: { markers: markers.current, cooldown: { attack: cdAttack.current, power: cdPower.current, second: cdSecond.current }, fps: fpsEl.current },
      on: {
        target: setTarget,
        action: (at: string) => doAction(at),
        fx: (k: Fx) => {
          if (k === 'freeze') { setFrozen(true); sfx3d.freeze(); }
          else if (k === 'unfreeze') setFrozen(false);
          else if (k === 'violet') { flash('fx-violet', 700); sfx3d.violet(); }
          else if (k === 'gravity') { flash('fx-gravity', 600); sfx3d.gravity(); }
          else if (k === 'fold') { flash('fx-fold', 350); sfx3d.fold(); }
          else if (k === 'hurt') { flash('fx-hurt', 450); sfx3d.hit(); navigator.vibrate?.(60); }
          else if (k === 'kill') sfx3d.kill();
          else if (k === 'takedown') { flash('fx-takedown', 500); sfx3d.kill(); setToast('Takedown'); navigator.vibrate?.(30); }
          else if (k === 'spotted') { sfx3d.hit(); setToast('Spotted'); }
          else if (k === 'shoot') sfx3d.shoot();
          else if (k === 'step') sfx3d.step();
        },
        hp: (h: number, m: number) => setHp([h, m]),
        enemies: (n: number, a: number) => setFoes([n, a]),
        won: async () => {
          if (busy.current) return; busy.current = true;
          const s = saveRef.current;
          await onSave(p.fight?.choice ? choose(s, chapter, ch, p.fight.choice) : advance(s, chapter, ch));
        },
        defeated: () => setLost(true),
        cost: (d: number) => { const s = apply(saveRef.current, [{ stat: 'cost', add: d }], ch); saveRef.current = s; onSave(s); },
      },
    });
    if (/[?&]debug\b/.test(location.search)) (window as unknown as { __world: World }).__world = world;
    return () => world.end();
  }, [node.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { world.setActions(toWorld(actions)); }, [actions]); // eslint-disable-line react-hooks/exhaustive-deps

  async function doAction(at: string) {
    if (busy.current) return;
    const s = saveRef.current;
    const a = playActions(s, node).find(x => x.at === at);
    if (!a) return;
    if (a.say) setCaptions(a.say);
    if (a.effects && !a.choice && !a.goal) { sfx3d.clue(); setToast('Clue found'); const next = useClue(s, chapter, ch, at); saveRef.current = next; await onSave(next); return; }
    busy.current = true;
    sfx.choose();
    await new Promise(r => setTimeout(r, a.say ? 2000 : 350));
    if (a.choice) await onSave(choose(saveRef.current, chapter, ch, a.choice));
    else if (a.goal) await onSave(advance(saveRef.current, chapter, ch));
  }

  // keyboard (desktop)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(); world.input.keys.add(k);
      if (k === 'e') world.interact(); if (k === 'q') world.power('power'); if (k === 'r') world.power('second'); if (k === ' ') world.attack();
      if (k === 'v') setView(world.toggleView()); if (k === 'c') setCrouch(world.toggleCrouch()); if (k === 'escape') onMenu();
    };
    const up = (e: KeyboardEvent) => world.input.keys.delete(e.key.toLowerCase());
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); world.input.keys.clear(); };
  }, [world, onMenu]);

  // touch: left = joystick (push past the rim to sprint), right = look. Mouse drag looks on desktop.
  const pointers = useRef(new Map<number, { kind: 'move' | 'look'; x0: number; y0: number; x: number; y: number }>());
  const stick = useRef<HTMLDivElement>(null), knob = useRef<HTMLElement>(null);
  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const kind = e.clientX < innerWidth * 0.45 && e.pointerType !== 'mouse' ? 'move' : 'look';
    pointers.current.set(e.pointerId, { kind, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    if (kind === 'move' && stick.current) { stick.current.style.display = 'block'; stick.current.style.left = `${e.clientX}px`; stick.current.style.top = `${e.clientY}px`; }
  };
  const onMove = (e: React.PointerEvent) => {
    const pt = pointers.current.get(e.pointerId); if (!pt) return;
    // every sample the finger produced since the last event, for the smoothest look
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [];
    for (const ev of evs.length ? evs : [e.nativeEvent]) {
      if (pt.kind === 'look') { world.input.lookDX += ev.clientX - pt.x; world.input.lookDY += ev.clientY - pt.y; }
      pt.x = ev.clientX; pt.y = ev.clientY;
    }
    if (pt.kind === 'move') {
      const dx = pt.x - pt.x0, dy = pt.y - pt.y0, r = 55, l = Math.hypot(dx, dy), k = l > r ? r / l : 1;
      world.input.moveX = (dx * k) / r; world.input.moveY = -(dy * k) / r;
      world.input.sprint = l > r * 1.15;
      if (knob.current) knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      stick.current?.classList.toggle('run', world.input.sprint);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const pt = pointers.current.get(e.pointerId); pointers.current.delete(e.pointerId);
    if (pt?.kind === 'move') { world.input.moveX = 0; world.input.moveY = 0; world.input.sprint = false; if (stick.current) stick.current.style.display = 'none'; if (knob.current) knob.current.style.transform = ''; }
  };

  const tap = (fn: () => void) => (e: React.PointerEvent) => { e.stopPropagation(); fn(); };
  const needed = (slot: 'power' | 'second') => (target?.power === slot ? 'needed' : '');

  return (
    <div className={`fp ${fx} ${frozen ? 'fx-frozen' : ''} ${view === 'third' ? 'tp' : ''}`} style={{ ['--hue' as string]: ch.hue }}>
      <div className="fp-touch" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      <div className="fp-overlay" />
      <div className="fp-grain" />
      <div className="fp-markers" ref={markers} />

      <div className="fp-top">
        <button className="hud-btn" onPointerDown={tap(onMenu)} aria-label="Menu">❚❚</button>
        <div className="fp-objective"><span>{chapter.arc}</span>{p.objective}</div>
        <button className="hud-btn" onPointerDown={tap(() => setView(world.toggleView()))} aria-label="Switch camera">{view === 'first' ? '1P' : '3P'}</button>
      </div>
      {/[?&](debug|fps)\b/.test(location.search) && <div className="fp-fps" ref={fpsEl} />}

      {foes && (
        <div className="fp-fight">
          <div className="hearts">{Array.from({ length: hp[1] }, (_, i) => <i key={i} className={i < hp[0] ? 'on' : ''} />)}</div>
          <span>Redactors: {foes[0]}{foes[1] ? ` · ${foes[1]} hunting you` : foes[0] ? ' · unaware' : ''}</span>
        </div>
      )}

      <div className="fp-cross"><i className={target ? 'on' : ''} /></div>
      {captions.length > 0 && <div className="fp-caption" key={captions[0]}>{captions[0]}</div>}
      {toast && <div className="fp-toast" key={toast}>{toast}</div>}

      <div className="stick" ref={stick}><i ref={knob} /></div>

      {target && (
        <button className={`fp-prompt ${target.power ? 'power' : ''} ${target.at === '__takedown' ? 'takedown' : ''}`} onPointerDown={tap(() => { if (target.power) world.power(target.power); else world.interact(); })}>
          {target.power ? `${target.power === 'power' ? names[0] : names[1]}: ` : ''}{target.label}
        </button>
      )}

      <div className="fp-actions">
        <button className={`fp-btn small ${crouch ? 'on' : ''}`} onPointerDown={tap(() => setCrouch(world.toggleCrouch()))}><span>{crouch ? 'Stand' : 'Crouch'}</span></button>
        {p.fight && <button ref={cdAttack} className="fp-btn attack" onPointerDown={tap(() => world.attack())}><span>{names[2]}</span></button>}
        <button ref={cdPower} className={`fp-btn power ${needed('power')}`} onPointerDown={tap(() => world.power('power'))}><span>{names[0]}</span></button>
        <button ref={cdSecond} className={`fp-btn second ${needed('second')}`} onPointerDown={tap(() => world.power('second'))}><span>{names[1]}</span></button>
      </div>

      {lost && (
        <div className="ending" onPointerDown={e => e.stopPropagation()}>
          <p className="eyebrow">Erased</p>
          <h1>The static took you.</h1>
          <p className="summary">Every story can be written again. Stay low, take them from behind, and use {names[0]} and {names[1]}.</p>
          <button className="btn primary wide" onClick={() => { setLost(false); world.retry(); }}>Try again</button>
        </div>
      )}
    </div>
  );
}
