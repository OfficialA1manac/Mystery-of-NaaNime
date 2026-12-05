import { alignmentWord, costShown } from '../../engine/engine';
import type { CharacterDef, SaveState } from '../../engine/types';
import { CHARACTERS } from '../../content/characters';

const nameOf = (id: string) => CHARACTERS.find(c => c.id === id)?.title ?? id.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');

export function Tracks({ s, ch }: { s: SaveState; ch: CharacterDef }) {
  const cost = costShown(s, ch);
  const bonds = Object.entries(s.bonds).filter(([, v]) => v !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  return (
    <div className="tracks">
      <div className="track">
        <div className="track-head"><span>Alignment</span><b>{alignmentWord(s.alignment)}</b></div>
        <div className="align-bar"><i style={{ left: `${(s.alignment + 100) / 2}%` }} /></div>
        <div className="align-ends"><span>Guardian</span><span>Unwritten</span><span>Usurper</span></div>
      </div>
      <div className="track">
        <div className="track-head"><span>{ch.cost.label}</span><b>{cost}</b></div>
        <div className="meter"><i style={{ width: `${cost}%`, background: s.flags[ch.cost.breakFlag] ? 'var(--danger)' : undefined }} /></div>
        {s.flags[ch.cost.breakFlag] ? <p className="warn">Changed for good by the cost of power.</p> : null}
      </div>
      <div className="track">
        <div className="track-head"><span>Mastery</span></div>
        {ch.powers.map(p => (
          <div className="mastery" key={p.id}>
            <span>{p.name}</span>
            <span className="dots">{[1, 2, 3, 4, 5].map(n => <i key={n} className={n <= (s.mastery[p.id] ?? 1) ? 'on' : ''} />)}</span>
          </div>
        ))}
      </div>
      {bonds.length > 0 && (
        <div className="track">
          <div className="track-head"><span>Bonds</span></div>
          {bonds.map(([id, v]) => (
            <div className="mastery" key={id}><span>{nameOf(id)}</span><b className={v > 0 ? 'pos' : 'neg'}>{v > 0 ? `+${v}` : v}</b></div>
          ))}
        </div>
      )}
    </div>
  );
}

/** What changed between two saves, in words, for the toast after a choice. */
export function changes(a: SaveState, b: SaveState, ch: CharacterDef): string[] {
  const out: string[] = [];
  if (b.alignment !== a.alignment) out.push(`${b.alignment < a.alignment ? 'Toward Guardian' : 'Toward Usurper'}`);
  if (b.cost !== a.cost) {
    const d = b.cost - a.cost, shown = ch.cost.display === 'remaining' ? -d : d;
    out.push(`${ch.cost.label} ${shown > 0 ? '+' : ''}${shown}`);
  }
  for (const p of ch.powers) if ((b.mastery[p.id] ?? 1) > (a.mastery[p.id] ?? 1)) out.push(`${p.name} mastery up`);
  for (const [id, v] of Object.entries(b.bonds)) { const d = v - (a.bonds[id] ?? 0); if (d) out.push(`Bond with ${nameOf(id)} ${d > 0 ? '+' : ''}${d}`); }
  for (const [t, v] of Object.entries(b.threads)) if (a.threads[t] !== v) out.push(v === 'open' ? 'A new thread opens' : 'A thread is resolved');
  return out;
}
