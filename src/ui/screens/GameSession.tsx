// A play session: one persistent 3D world for the whole session. Tap a character and you're standing in
// their world immediately; the prologue is their inner voice in-world, chapters start playable, cutscenes
// cut in for story moments, and the next chapter starts on its own.
import { useEffect, useMemo, useRef, useState } from 'react';
import { answerPrologue, canStart, startChapter } from '../../engine/engine';
import type { SaveState, ZoneId } from '../../engine/types';
import { chapterById, chaptersFor } from '../../content/chapters';
import { World } from '../../game3d/world';
import { ZONE_SET } from '../../game3d/zones';
import { playAmbience, sfx, isMuted, setMuted } from '../scene/audio';
import { CinematicReader } from './CinematicReader';
import { FirstPerson } from './FirstPerson';
import { TurningPointScreen } from './TurningPoint';
import { Tracks } from '../components/Tracks';
import type { Play } from '../App';

const HOME_ZONE: Record<string, ZoneId> = { gatehouse: 'gatehouse', clockshop: 'clockshop', harbour: 'harbour', sky: 'cliff', margin: 'gatehouse' };

export function GameSession({ play, onSave, onExit }: { play: Play; onSave: (s: SaveState) => Promise<void>; onExit: () => void }) {
  const { ch, save } = play;
  const host = useRef<HTMLDivElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [reading, setReading] = useState<string | null>(save.phase === 'chapter' ? save.chapter : null);
  const [menu, setMenu] = useState(false);
  const [tab, setTab] = useState<'stats' | 'lore'>('stats');
  const [muted, setMute] = useState(isMuted());
  const homeZone = HOME_ZONE[ch.homeSet] ?? 'gatehouse';
  const chapters = useMemo(() => chaptersFor(ch.id), [ch.id]);

  // one renderer for the whole session; build every zone this character visits while the player reads
  useEffect(() => {
    // paint the HUD first, then build the world on the next frame so the tap feels instant
    let w: World | null = null; const timers: ReturnType<typeof setTimeout>[] = [];
    // rAF fires before the frame paints, so hop one task further: the prologue card paints, then the world builds
    const raf = requestAnimationFrame(() => timers.push(setTimeout(() => {
      w = new World(host.current!, ch.id, ch.hue, ch.art.back ?? null);
      setWorld(w);
      const zones = new Set<ZoneId>([homeZone]);
      for (const c of chapters) for (const n of Object.values(c.nodes)) if (n.play) zones.add(n.play.zone);
      [...zones].forEach((z, i) => timers.push(setTimeout(() => w?.prewarm(z), 600 + i * 450)));
    }, 0)));
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); w?.dispose(); };
  }, [ch.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // between chapters: start the next one right away (no menus in the way)
  useEffect(() => {
    if (save.phase !== 'between' || reading) return;
    const next = chapters.find(c => canStart(save, c));
    if (next) { onSave(startChapter(save, next, ch)); setReading(next.id); }
  }, [save.phase, reading]); // eslint-disable-line react-hooks/exhaustive-deps

  const chapter = reading ? chapterById(reading) ?? null : null;
  const node = chapter && save.node ? chapter.nodes[save.node] : null;
  const inPlay = !!node?.play;
  const idle = !inPlay && (save.phase === 'prologue' || (save.phase === 'between' && !reading));

  // an idle world (prologue, end of available story): stand in the character's home and look around
  useEffect(() => {
    if (!world || !idle) return;
    playAmbience(ZONE_SET[homeZone]);
    world.begin({ zone: homeZone, companions: [], actions: [], hud: { markers: null, cooldown: {} },
      on: { target() {}, action() {}, fx() {}, hp() {}, enemies() {}, won() {}, defeated() {}, cost() {} } });
    return () => world.end();
  }, [world, idle, homeZone]);

  const q = save.phase === 'prologue' ? ch.prologue[save.prologueIndex] : null;
  const showWorld = inPlay || idle;

  return (
    <main className="session" style={{ ['--hue' as string]: ch.hue }}>
      <div className="world-host" ref={host} style={{ visibility: showWorld ? 'visible' : 'hidden' }} />

      {save.phase === 'turning-point' && <div className="over"><TurningPointScreen play={play} onSave={onSave} /></div>}

      {q && (
        <div className="inner-voice">
          <div className="fp-top"><button className="hud-btn" onPointerDown={() => setMenu(true)} aria-label="Menu">❚❚</button>
            <div className="fp-objective"><span>Prologue · {save.prologueIndex + 1} of {ch.prologue.length}</span>Who is {ch.name}? Answer as them.</div></div>
          <div className="voice-card" key={q.id}>
            <p className="voice-q">{q.ask}</p>
            <div className="decision static">
              {q.answers.map(a => <button key={a.id} className="option" onClick={async () => { sfx.choose(); await onSave(answerPrologue(save, ch, a.id)); }}><span>{a.text}</span></button>)}
            </div>
          </div>
        </div>
      )}

      {world && chapter && node?.play && <FirstPerson key={node.id} play={play} chapter={chapter} node={node} world={world} onSave={onSave} onMenu={() => setMenu(true)} />}
      {chapter && !node?.play && <div className="over"><CinematicReader play={play} chapter={chapter} onSave={onSave} onLeave={() => { if (save.phase === 'chapter') setMenu(true); else setReading(null); }} /></div>}

      {idle && !q && save.phase === 'between' && (
        <div className="free-roam">
          <div className="fp-top"><button className="hud-btn" onPointerDown={() => setMenu(true)} aria-label="Menu">❚❚</button>
            <div className="fp-objective"><span>Season 1</span>You've played every chapter released for {ch.title}. Arc I, "The Breach", is next.</div></div>
        </div>
      )}

      {menu && (
        <div className="pause" onPointerDown={e => e.stopPropagation()}>
          <div className="pause-card">
            <p className="eyebrow">Paused</p>
            <h2>{ch.title}</h2>
            <p className="sub">{ch.name} · {play.preview ? 'Creator preview' : `Edition ${save.edition} of 3`}</p>
            <div className="pause-row">
              <button className="btn" onClick={() => { const v = world?.toggleView(); setMenu(false); return v; }}>Camera: {world?.view === 'third' ? 'Third person' : 'First person'}</button>
              <button className="btn" onClick={() => { setMuted(!muted); setMute(!muted); }}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <nav className="tabs">{(['stats', 'lore'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'stats' ? 'Choices so far' : 'Lore'}</button>)}</nav>
            {tab === 'stats' ? <Tracks s={save} ch={ch} /> : <div className="lore"><p>{ch.lore}</p>{ch.powers.map(p => <p key={p.id}><b>{p.name}.</b> {p.summary}</p>)}</div>}
            <div className="pause-row">
              <button className="btn primary" onClick={() => setMenu(false)}>Resume</button>
              <button className="btn ghost" onClick={onExit}>Save & quit</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
