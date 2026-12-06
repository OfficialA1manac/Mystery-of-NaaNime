// First-person play: you move and act as the character. Story actions in the world make the choices.
import { useEffect, useMemo, useRef, useState } from 'react';
import { advance, apply, choose, playActions, useClue } from '../../engine/engine';
import type { Chapter, SaveState, StoryNode } from '../../engine/types';
import { byId } from '../../content/characters';
import { World, type ActiveAction, type Fx } from '../../game3d/world';
import { ZONE_SET } from '../../game3d/zones';
import { isMuted, playAmbience, setMuted, sfx3d, sfx } from '../scene/audio';
import type { Play } from '../App';

const POWER_NAMES: Record<string, [string, string, string]> = {
  'kurogane-rai': ['Sapphire', 'Violet', 'Bolt'],
  'amane-sora': ['Gravity', 'Fold', 'Stone'],
};
const SPOT: Record<string, string> = { 'amane-sora': 'sora', 'kurogane-rai': 'rai' };

export function FirstPerson({ play, chapter, node, onSave, onLeave }: {
  play: Play; chapter: Chapter; node: StoryNode; onSave: (s: SaveState) => Promise<void>; onLeave: () => void;
}) {
  const { ch } = play;
  const p = node.play!;
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const saveRef = useRef(play.save); saveRef.current = play.save;
  const [target, setTarget] = useState<ActiveAction | null>(null);
  const [captions, setCaptions] = useState<string[]>(node.text.map(t => t.replace(/^\[[^\]]+\]\s*/, '')));
  const [fx, setFx] = useState<string>('');
  const [frozen, setFrozen] = useState(false);
  const [hp, setHp] = useState<[number, number]>([5, 5]);
  const [left, setLeft] = useState<number | null>(p.fight ? p.fight.enemies : null);
  const [lost, setLost] = useState(false);
  const [cool, setCool] = useState({ attack: 0, power: 0, second: 0 });
  const [muted, setMute] = useState(isMuted());
  const [help, setHelp] = useState(true);
  const busy = useRef(false);
  const names = POWER_NAMES[ch.id] ?? ['Power', 'Second', 'Attack'];

  const actions = useMemo(() => playActions(play.save, node).filter(a => !(a.effects && !a.choice && !a.goal && play.save.flags[`clue:${chapter.id}:${a.at}`])), [play.save, node, chapter.id]);

  useEffect(() => { playAmbience(ZONE_SET[p.zone]); }, [p.zone]);
  useEffect(() => { const t = setTimeout(() => setHelp(false), 7000); return () => clearTimeout(t); }, []);

  // captions: one line at a time
  useEffect(() => { if (!captions.length) return; const t = setTimeout(() => setCaptions(c => c.slice(1)), 2600 + captions[0].length * 30); return () => clearTimeout(t); }, [captions]);

  const flash = (cls: string, ms: number) => { setFx(cls); setTimeout(() => setFx(f => (f === cls ? '' : f)), ms); };

  // build the world once per node
  useEffect(() => {
    const save = saveRef.current;
    const companions = (node.scene?.cast ?? []).filter(m => m.id !== ch.id && byId(m.id)?.art.cutout)
      .map(m => ({ id: m.id, cutout: byId(m.id).art.cutout!, spot: SPOT[m.id] ?? 'sora', hue: byId(m.id).hue, powered: (m.state ?? 'rest') !== 'rest' }));
    const w = new World(host.current!, {
      zone: p.zone, spawn: p.spawn, playerId: ch.id, companions,
      actions: actions.map(a => ({ at: a.at, label: a.label, power: a.power })),
      fight: p.fight, running: node.scene?.clocks === 'running',
      on: {
        target: setTarget,
        action: at => doAction(at),
        fx: (k: Fx) => {
          if (k === 'freeze') { setFrozen(true); sfx3d.freeze(); }
          else if (k === 'unfreeze') setFrozen(false);
          else if (k === 'violet') { flash('fx-violet', 700); sfx3d.violet(); }
          else if (k === 'gravity') { flash('fx-gravity', 600); sfx3d.gravity(); }
          else if (k === 'fold') { flash('fx-fold', 350); sfx3d.fold(); }
          else if (k === 'hurt') { flash('fx-hurt', 450); sfx3d.hit(); navigator.vibrate?.(60); }
          else if (k === 'kill') sfx3d.kill();
          else if (k === 'shoot') sfx3d.shoot();
        },
        hp: (h, m) => setHp([h, m]),
        enemies: n => setLeft(n),
        won: async () => {
          if (busy.current) return; busy.current = true;
          const s = saveRef.current;
          await onSave(p.fight?.choice ? choose(s, chapter, ch, p.fight.choice) : advance(s, chapter, ch));
        },
        defeated: () => setLost(true),
        cost: d => { const s = apply(saveRef.current, [{ stat: 'cost', add: d }], ch); saveRef.current = s; onSave(s); },
        cooldowns: c => setCool(prev => (Math.abs(prev.attack - c.attack) + Math.abs(prev.power - c.power) + Math.abs(prev.second - c.second) > 0.04 || (c.attack === 0 && prev.attack !== 0) || (c.power === 0 && prev.power !== 0) || (c.second === 0 && prev.second !== 0) ? c : prev)),
      },
    });
    world.current = w;
    if (/[?&]debug\b/.test(location.search)) (window as unknown as { __world: World }).__world = w;
    void save;
    return () => { w.dispose(); world.current = null; };
  }, [node.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { world.current?.setActions(actions.map(a => ({ at: a.at, label: a.label, power: a.power }))); }, [actions]);

  async function doAction(at: string) {
    if (busy.current) return;
    const s = saveRef.current;
    const a = playActions(s, node).find(x => x.at === at);
    if (!a) return;
    if (a.say) setCaptions(a.say);
    if (a.effects && !a.choice && !a.goal) { sfx3d.clue(); const next = useClue(s, chapter, ch, at); saveRef.current = next; await onSave(next); return; }
    busy.current = true;
    sfx.choose();
    await new Promise(r => setTimeout(r, a.say ? 2200 : 500));
    if (a.choice) await onSave(choose(saveRef.current, chapter, ch, a.choice));
    else if (a.goal) await onSave(advance(saveRef.current, chapter, ch));
  }

  // keyboard (desktop)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase(); world.current?.input.keys.add(k);
      if (k === 'e') world.current?.interact(); if (k === 'q') world.current?.power('power'); if (k === 'r') world.current?.power('second'); if (k === ' ') world.current?.attack();
    };
    const up = (e: KeyboardEvent) => world.current?.input.keys.delete(e.key.toLowerCase());
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, []);

  // footsteps
  useEffect(() => {
    const iv = setInterval(() => { const i = world.current?.input; if (i && (Math.hypot(i.moveX, i.moveY) > 0.3 || ['w', 'a', 's', 'd'].some(k => i.keys.has(k)))) sfx3d.step(); }, 420);
    return () => clearInterval(iv);
  }, []);

  // touch: left side = joystick, right side = look
  const pointers = useRef(new Map<number, { kind: 'move' | 'look'; x0: number; y0: number; x: number; y: number }>());
  const [stick, setStick] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const kind = e.clientX < innerWidth * 0.45 && e.pointerType !== 'mouse' ? 'move' : 'look';
    pointers.current.set(e.pointerId, { kind, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
    if (kind === 'move') setStick({ x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
  };
  const onMove = (e: React.PointerEvent) => {
    const pt = pointers.current.get(e.pointerId); const w = world.current; if (!pt || !w) return;
    if (pt.kind === 'look') { w.input.lookDX += e.clientX - pt.x; w.input.lookDY += e.clientY - pt.y; }
    pt.x = e.clientX; pt.y = e.clientY;
    if (pt.kind === 'move') {
      const dx = pt.x - pt.x0, dy = pt.y - pt.y0, r = 55, l = Math.hypot(dx, dy), k = l > r ? r / l : 1;
      w.input.moveX = (dx * k) / r; w.input.moveY = -(dy * k) / r;
      setStick({ x0: pt.x0, y0: pt.y0, x: pt.x0 + dx * k, y: pt.y0 + dy * k });
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const pt = pointers.current.get(e.pointerId); pointers.current.delete(e.pointerId);
    if (pt?.kind === 'move' && world.current) { world.current.input.moveX = 0; world.current.input.moveY = 0; setStick(null); }
  };

  const btn = (slot: 'power' | 'second', name: string) => {
    const needed = target?.power === slot;
    return (
      <button className={`fp-btn ${slot} ${needed ? 'needed' : ''}`} style={{ ['--cd' as string]: cool[slot] }} onPointerDown={e => { e.stopPropagation(); world.current?.power(slot); }}>
        <span>{name}</span>
      </button>
    );
  };

  return (
    <main className={`fp ${fx} ${frozen ? 'fx-frozen' : ''}`} style={{ ['--hue' as string]: ch.hue }}>
      <div className="fp-view" ref={host} />
      <div className="fp-touch" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
      <div className="fp-overlay" />

      <div className="fp-top">
        <button className="hud-btn" onPointerDown={e => e.stopPropagation()} onClick={onLeave} aria-label="Save and leave">❚❚</button>
        <div className="fp-objective"><span>{chapter.arc}</span>{p.objective}</div>
        <button className="hud-btn" onPointerDown={e => e.stopPropagation()} onClick={() => { setMuted(!muted); setMute(!muted); }}>{muted ? '🔇' : '🔊'}</button>
      </div>

      {p.fight && (
        <div className="fp-fight">
          <div className="hearts">{Array.from({ length: hp[1] }, (_, i) => <i key={i} className={i < hp[0] ? 'on' : ''} />)}</div>
          <span>Redactors: {left}</span>
        </div>
      )}

      <div className="fp-cross"><i className={target ? 'on' : ''} /></div>

      {captions.length > 0 && <div className="fp-caption" key={captions[0]}>{captions[0]}</div>}
      {help && <div className="fp-help">Left thumb: move · Right thumb: look · Tap a glowing prompt to act</div>}

      {stick && <div className="stick" style={{ left: stick.x0, top: stick.y0 }}><i style={{ transform: `translate(${stick.x - stick.x0}px, ${stick.y - stick.y0}px)` }} /></div>}

      {target && (
        <button className={`fp-prompt ${target.power ? 'power' : ''}`} onPointerDown={e => { e.stopPropagation(); if (target.power) world.current?.power(target.power); else world.current?.interact(); }}>
          {target.power ? `${target.power === 'power' ? names[0] : names[1]}: ` : ''}{target.label}
        </button>
      )}

      <div className="fp-actions">
        {p.fight && <button className="fp-btn attack" style={{ ['--cd' as string]: cool.attack }} onPointerDown={e => { e.stopPropagation(); world.current?.attack(); }}><span>{names[2]}</span></button>}
        {btn('power', names[0])}
        {btn('second', names[1])}
      </div>

      {lost && (
        <div className="ending" onPointerDown={e => e.stopPropagation()}>
          <p className="eyebrow">Erased</p>
          <h1>The static took you.</h1>
          <p className="summary">Every story can be written again. Use {names[0]} and {names[1]} — and keep moving.</p>
          <button className="btn primary wide" onClick={() => { setLost(false); world.current?.retry(); }}>Try again</button>
        </div>
      )}
    </main>
  );
}
