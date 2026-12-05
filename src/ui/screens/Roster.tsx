import { byId } from '../../content/characters';

export interface Slot { characterId: string; edition: number; tokenId?: number; echo?: boolean }

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function Roster({ slots, address, contractReady, onOpen, onBack }: {
  slots: Slot[]; address: string | null; contractReady: boolean; onOpen: (s: Slot) => void; onBack: () => void;
}) {
  const mine = slots.filter(s => !s.echo), echoes = slots.filter(s => s.echo);
  return (
    <main className="screen">
      <header className="bar"><button className="link" onClick={onBack}>← Back</button>{address && <span className="chip">{short(address)}</span>}</header>
      {address && (
        <section>
          <h2>Your characters</h2>
          {!contractReady && <p className="note">The NaaNime contract isn't deployed yet. Once it is, the characters you own appear here automatically.</p>}
          {contractReady && mine.length === 0 && <p className="note">This wallet doesn't hold a NaaNime yet. You can still play any character as an Echo.</p>}
          <div className="cards">{mine.map(s => <Card key={`t${s.tokenId}`} s={s} onOpen={onOpen} />)}</div>
        </section>
      )}
      <section>
        <h2>Echoes</h2>
        <p className="sub">Free to play: prologue and first chapter. Owners keep their progress and pass it on when they sell.</p>
        <div className="cards">{echoes.map(s => <Card key={`e${s.characterId}`} s={s} onOpen={onOpen} />)}</div>
      </section>
    </main>
  );
}

function Card({ s, onOpen }: { s: Slot; onOpen: (s: Slot) => void }) {
  const c = byId(s.characterId);
  return (
    <button className="card" style={{ ['--hue' as string]: c.hue }} onClick={() => onOpen(s)}>
      <img src={c.art.png} alt={`${c.title} — ${c.name}`} loading="lazy" />
      <div className="card-body">
        <span className={`pill ${c.rarity.toLowerCase()}`}>{c.rarity}{c.origin ? ' · Origin' : ''}</span>
        <b>{c.title}</b>
        <span className="sub">{c.name} · #{String(c.number).padStart(3, '0')}</span>
        <span className="sub">{s.echo ? 'Echo' : `Edition ${s.edition} of 3 · token #${s.tokenId}`}</span>
      </div>
    </button>
  );
}
