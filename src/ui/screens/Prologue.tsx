// Prologue as a cinematic: the character in close-up, the question as their inner voice, three answers.
import { useEffect, useState } from 'react';
import { answerPrologue } from '../../engine/engine';
import type { SaveState, SetId } from '../../engine/types';
import { Stage } from '../scene/Stage';
import { playAmbience, sfx } from '../scene/audio';
import type { Play } from '../App';

const HOME_SET: Record<string, SetId> = { 'kurogane-rai': 'gatehouse', 'amane-sora': 'clockshop' };

export function Prologue({ play, onSave, onDone }: { play: Play; onSave: (s: SaveState) => Promise<void>; onDone: () => void }) {
  const { ch, save } = play;
  const q = ch.prologue[save.prologueIndex];
  const set = HOME_SET[ch.id] ?? 'margin';
  const [shown, setShown] = useState(false);
  useEffect(() => { playAmbience(set); }, [set]);
  useEffect(() => { setShown(false); const t = setTimeout(() => { setShown(true); sfx.choicesAppear(); }, 900); return () => clearTimeout(t); }, [save.prologueIndex]);

  const shots = ['close', 'medium', 'close'] as const;
  const scene = { set, shot: q ? shots[save.prologueIndex % 3] : 'wide' as const, cast: [{ id: ch.id, pos: 'center' as const, state: q ? 'rest' as const : 'power' as const }], focus: ch.id };

  return (
    <main className="cine">
      <Stage scene={scene} />
      <div className="bars top" /><div className="bars bottom" />
      {q ? (
        <>
          <div className="subtitle narration ask-line" key={q.id}>
            <span className="speaker-name">Prologue · {save.prologueIndex + 1} of {ch.prologue.length}</span>
            <p>{q.ask}</p>
          </div>
          {shown && (
            <div className="decision">
              {q.answers.map(a => (
                <button key={a.id} className="option" onClick={async () => { sfx.choose(); await onSave(answerPrologue(save, ch, a.id)); }}>
                  <span>{a.text}</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="ending">
          <p className="eyebrow">Prologue complete</p>
          <h1>{ch.title}</h1>
          <p className="summary">{ch.name} knows a little more about who they are. Chapter 0 is open.</p>
          <button className="btn primary wide" onClick={onDone}>Continue</button>
        </div>
      )}
    </main>
  );
}
