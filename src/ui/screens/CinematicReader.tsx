// Cinematic chapter player: scenes play out beat by beat with camera moves, subtitles and score;
// decisions appear on screen with a timer, and silence (the default) is a choice too.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { advance, choose, fill, parseBeat, resolveScene, visibleChoices } from '../../engine/engine';
import type { Chapter, Choice, SaveState, Scene } from '../../engine/types';
import { CHARACTERS } from '../../content/characters';
import { Stage } from '../scene/Stage';
import { isMuted, playAmbience, setMuted, sfx } from '../scene/audio';
import type { Play } from '../App';

const CPS = 38; // typewriter speed, characters per second

const titleOf = (id: string) => CHARACTERS.find(c => c.id === id)?.name.split(' ').pop() ?? id;

/** Notices shown after a decision, in the style of "Sora will remember that." */
function notices(a: SaveState, b: SaveState, costLabel: string): string[] {
  const out: string[] = [];
  for (const [id, v] of Object.entries(b.bonds)) {
    const d = v - (a.bonds[id] ?? 0);
    if (d > 0) out.push(`${titleOf(id)} will remember that.`);
    if (d < 0) out.push(`${titleOf(id)} won't forget that.`);
  }
  if (b.cost > a.cost) out.push(`${costLabel} paid.`);
  for (const [t, v] of Object.entries(b.threads)) if (a.threads[t] !== v && v === 'open') out.push('A new question has opened.');
  return out;
}

export function CinematicReader({ play, chapter, onSave, onLeave }: {
  play: Play; chapter: Chapter; onSave: (s: SaveState) => Promise<void>; onLeave: () => void;
}) {
  const { ch, save } = play;
  const node = save.node ? chapter.nodes[save.node] : null;
  const fresh = save.node === chapter.start && !save.log.some(e => e.chapter === chapter.id);
  const [card, setCard] = useState(fresh);
  const [beat, setBeat] = useState(0);
  const [typed, setTyped] = useState(0);
  const [auto, setAuto] = useState(true);
  const [muted, setMute] = useState(isMuted());
  const [left, setLeft] = useState<number | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [ending, setEnding] = useState<{ summary: string; picks: string[] } | null>(null);
  const sceneRef = useRef<Scene | null>(null);

  const scene = useMemo(() => {
    if (!node) return sceneRef.current ?? { set: 'margin' as const };
    const s = resolveScene(sceneRef.current, node, ch.id);
    sceneRef.current = s; return s;
  }, [node, ch.id]);

  const beats = useMemo(() => (node ? node.text.map(t => parseBeat(fill(t, save, ch))) : []), [node]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = beats[beat];
  const lastBeat = beat >= beats.length - 1;
  const lineDone = !cur || typed >= cur.line.length;
  const choices = node ? visibleChoices(save, node) : [];
  const showChoices = !card && !ending && lastBeat && lineDone && choices.length > 0;

  // a new node: restart beats, set the mood
  useEffect(() => { setBeat(0); setTyped(0); }, [save.node]);
  useEffect(() => { playAmbience(scene.set); }, [scene.set]);
  useEffect(() => { if (card) { sfx.titleHit(); const t = setTimeout(() => setCard(false), 3600); return () => clearTimeout(t); } }, [card]);
  useEffect(() => { if (node?.art && node.art !== 'rest') sfx.power(); }, [save.node]); // eslint-disable-line react-hooks/exhaustive-deps

  // typewriter
  useEffect(() => {
    if (card || !cur || typed >= cur.line.length) return;
    const t = setTimeout(() => setTyped(n => Math.min(cur.line.length, n + 2)), 2000 / CPS);
    return () => clearTimeout(t);
  }, [typed, cur, card]);

  const next = useCallback(async () => {
    if (!node || card || ending) return;
    if (!lineDone) { setTyped(cur.line.length); return; }
    if (!lastBeat) { setBeat(b => b + 1); setTyped(0); return; }
    if (choices.length) return;
    if (node.end) {
      const picks = save.log.filter(e => e.chapter === chapter.id).map(e => e.text);
      setEnding({ summary: node.end.summary, picks });
      await onSave(advance(save, chapter, ch));
      return;
    }
    setNotes([]); await onSave(advance(save, chapter, ch));
  }, [node, card, ending, lineDone, lastBeat, choices.length, cur, save, chapter, ch, onSave]);

  // auto-play: hold each finished line long enough to read, then move on (never past a decision)
  useEffect(() => {
    if (!auto || card || ending || !cur || !lineDone || showChoices) return;
    const t = setTimeout(next, 1400 + cur.line.length * 35);
    return () => clearTimeout(t);
  }, [auto, card, ending, cur, lineDone, showChoices, next]);

  const pick = useCallback(async (c: Choice) => {
    if (!node) return;
    sfx.choose();
    const after = choose(save, chapter, ch, c.id);
    const n = notices(save, after, ch.cost.label);
    setNotes(n); if (n.length) setTimeout(sfx.remember, 400);
    setLeft(null);
    await onSave(after);
  }, [node, save, chapter, ch, onSave]);

  // decision timer
  useEffect(() => {
    if (!showChoices) { setLeft(null); return; }
    sfx.choicesAppear();
    if (!node?.timer) return;
    const total = node.timer.seconds * 1000, t0 = performance.now();
    setLeft(1);
    const iv = setInterval(() => {
      const r = 1 - (performance.now() - t0) / total;
      if (r <= 0.3 && Math.round(r * 100) % 10 === 0) sfx.heartbeat();
      if (r <= 0) { clearInterval(iv); const d = choices.find(c => c.id === node.timer!.default); if (d) pick(d); }
      else setLeft(r);
    }, 100);
    return () => clearInterval(iv);
  }, [showChoices, save.node]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!notes.length) return; const t = setTimeout(() => setNotes([]), 4200); return () => clearTimeout(t); }, [notes]);

  return (
    <main className="cine" onClick={() => !showChoices && next()}>
      <Stage scene={scene} running={scene.clocks === 'running'} />
      <div className="bars top" /><div className="bars bottom" />

      <div className="hud" onClick={e => e.stopPropagation()}>
        <button className="hud-btn" onClick={onLeave} aria-label="Save and leave">❚❚</button>
        <span className="hud-chapter">{chapter.arc}</span>
        <button className={`hud-btn ${auto ? 'on' : ''}`} onClick={() => setAuto(a => !a)}>Auto</button>
        <button className="hud-btn" onClick={() => { setMuted(!muted); setMute(!muted); }} aria-label={muted ? 'Sound on' : 'Sound off'}>{muted ? '🔇' : '🔊'}</button>
      </div>

      {notes.length > 0 && <div className="notices">{notes.map(n => <p key={n}>{n}</p>)}</div>}

      {!card && !ending && cur && (
        <div className={`subtitle ${cur.speaker ? 'spoken' : 'narration'}`} key={`${save.node}-${beat}`}>
          {cur.speaker && <span className="speaker-name">{cur.speaker}</span>}
          <p>{cur.line.slice(0, typed)}<span className="caret">{lineDone ? '' : '▍'}</span></p>
          {!showChoices && lineDone && <span className="tap-next">▼</span>}
        </div>
      )}

      {showChoices && (
        <div className="decision" onClick={e => e.stopPropagation()}>
          {left !== null && <div className="timer"><i style={{ transform: `scaleX(${left})` }} /></div>}
          {choices.map(c => (
            <button key={c.id} className="option" onClick={() => pick(c)}>
              <span>{c.text}</span>{c.hint && <small>{c.hint}</small>}
            </button>
          ))}
        </div>
      )}

      {card && (
        <div className="title-card" onClick={e => { e.stopPropagation(); setCard(false); }}>
          <p className="eyebrow">{chapter.arc}</p>
          <h1>{chapter.title}</h1>
          <p className="sub">{ch.title} · {ch.name}</p>
        </div>
      )}

      {ending && (
        <div className="ending" onClick={e => e.stopPropagation()}>
          <p className="eyebrow">{chapter.arc} · complete</p>
          <h1>{chapter.title}</h1>
          <p className="summary">{ending.summary}</p>
          {ending.picks.length > 0 && <><h3>Your choices</h3><ul>{ending.picks.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
          <button className="btn primary wide" onClick={onLeave}>Back to {ch.title}</button>
        </div>
      )}
    </main>
  );
}
