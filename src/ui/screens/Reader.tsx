import { useEffect, useRef, useState } from 'react';
import { advance, choose, fill, visibleChoices } from '../../engine/engine';
import type { Chapter, SaveState } from '../../engine/types';
import { ArtFrame } from '../components/ArtFrame';
import { changes } from '../components/Tracks';
import type { Play } from '../App';

export function Reader({ play, chapter, onSave, onLeave }: {
  play: Play; chapter: Chapter; onSave: (s: SaveState) => Promise<void>; onLeave: () => void;
}) {
  const { ch, save } = play;
  const [toast, setToast] = useState<string[]>([]);
  const [ended, setEnded] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const node = save.node ? chapter.nodes[save.node] : null;

  useEffect(() => { top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [save.node]);

  if (ended || !node) return (
    <main className="screen reader" style={{ ['--hue' as string]: ch.hue }}>
      <ArtFrame src={ch.art.html} state="rest" title={ch.title} className="stage" interactive={false} />
      <div className="page">
        <p className="eyebrow">{chapter.arc} · complete</p>
        <h2>{chapter.title}</h2>
        <p>{ended}</p>
        <button className="btn primary wide" onClick={onLeave}>Back to {ch.title}</button>
      </div>
    </main>
  );

  const choices = visibleChoices(save, node);
  const go = async (next: SaveState) => { setToast(changes(save, next, ch)); await onSave(next); };

  return (
    <main className="screen reader" style={{ ['--hue' as string]: ch.hue }}>
      <ArtFrame src={ch.art.html} state={node.art ?? 'rest'} title={ch.title} className="stage" interactive={false} />
      <div className="page" ref={top}>
        <header className="bar slim"><button className="link" onClick={onLeave}>← Save & leave</button><span className="sub">{chapter.arc}</span></header>
        <h2 className="chapter-title">{chapter.title}</h2>
        {toast.length > 0 && <div className="toast" key={save.node}>{toast.map(t => <span key={t}>{t}</span>)}</div>}
        <div className="prose" key={save.node}>
          {node.speaker && <p className="speaker">{node.speaker}</p>}
          {node.text.map((p, i) => <p key={i}>{fill(p, save, ch)}</p>)}
        </div>
        <div className="choices">
          {choices.length > 0 ? choices.map(c => (
            <button key={c.id} className="choice" onClick={() => go(choose(save, chapter, ch, c.id))}>
              {c.text}{c.hint && <small>{c.hint}</small>}
            </button>
          )) : node.end ? (
            <button className="btn primary wide" onClick={async () => { setEnded(node.end!.summary); await onSave(advance(save, chapter, ch)); }}>End chapter</button>
          ) : (
            <button className="btn primary wide" onClick={() => go(advance(save, chapter, ch))}>Continue</button>
          )}
        </div>
      </div>
    </main>
  );
}
