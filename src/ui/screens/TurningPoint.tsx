import { recap, takeTurningPoint } from '../../engine/engine';
import type { SaveState } from '../../engine/types';
import { ArtFrame } from '../components/ArtFrame';
import type { Play } from '../App';

const short = (a: string) => (a.startsWith('0x') ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

export function TurningPointScreen({ play, onSave }: { play: Play; onSave: (s: SaveState) => Promise<void> }) {
  const { ch, save } = play;
  return (
    <main className="screen reader" style={{ ['--hue' as string]: ch.hue }}>
      <ArtFrame src={ch.art.html} state="second" title={ch.title} className="stage" interactive={false} />
      <div className="page">
        <p className="eyebrow">New owner · Turning Point</p>
        <h2>{ch.title} is yours now.</h2>
        <p>Their story continues from where the last owner left it. Before you go on, you may change its direction once.</p>
        <div className="recap">
          <h3>Previously on {ch.title}…</h3>
          {recap(save).map((h, i) => <div key={i}><p className="sub">Owner {short(h.owner)}</p><ul>{h.entries.map((e, j) => <li key={j}>{e}</li>)}</ul></div>)}
        </div>
        <div className="choices">
          {ch.turningPoints.map(t => (
            <button key={t.id} className="choice" onClick={() => onSave(takeTurningPoint(save, ch, t.id))}>
              {t.text}{t.hint && <small>{t.hint}</small>}
            </button>
          ))}
          <button className="choice quiet" onClick={() => onSave(takeTurningPoint(save, ch, null))}>Keep the path as it is</button>
        </div>
      </div>
    </main>
  );
}
