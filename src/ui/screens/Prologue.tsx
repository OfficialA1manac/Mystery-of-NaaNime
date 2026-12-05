import { useState } from 'react';
import { answerPrologue } from '../../engine/engine';
import type { SaveState } from '../../engine/types';
import { ArtFrame } from '../components/ArtFrame';
import { changes } from '../components/Tracks';
import type { Play } from '../App';

export function Prologue({ play, onSave, onDone }: { play: Play; onSave: (s: SaveState) => Promise<void>; onDone: () => void }) {
  const { ch, save } = play;
  const [toast, setToast] = useState<string[]>([]);
  const q = ch.prologue[save.prologueIndex];

  if (!q) return (
    <main className="screen reader" style={{ ['--hue' as string]: ch.hue }}>
      <ArtFrame src={ch.art.html} state="power" title={ch.title} className="stage" interactive={false} />
      <div className="page"><h2>Prologue complete</h2><p>{ch.title} knows a little more about who they are. Chapter 0 is open.</p>
        <button className="btn primary wide" onClick={onDone}>Continue</button></div>
    </main>
  );

  return (
    <main className="screen reader" style={{ ['--hue' as string]: ch.hue }}>
      <ArtFrame src={ch.art.html} state="rest" title={ch.title} className="stage" interactive={false} />
      <div className="page">
        <p className="eyebrow">Prologue · {save.prologueIndex + 1} of {ch.prologue.length}</p>
        <h2 className="ask">{q.ask}</h2>
        <div className="choices">
          {q.answers.map(a => (
            <button key={a.id} className="choice" onClick={async () => {
              const next = answerPrologue(save, ch, a.id);
              setToast(changes(save, next, ch));
              await onSave(next);
            }}>{a.text}</button>
          ))}
        </div>
        {toast.length > 0 && <div className="toast">{toast.map(t => <span key={t}>{t}</span>)}</div>}
      </div>
    </main>
  );
}
