import { byId, COLLECTION } from '../../content/characters';
import { Sigil } from '../components/Sigil';

export interface Slot { characterId: string; edition: number; tokenId?: number; preview?: boolean }

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function Roster({ slots, address, contractReady, preview, onOpen, onBack }: {
  slots: Slot[]; address: string | null; contractReady: boolean; preview: boolean; onOpen: (s: Slot) => void; onBack: () => void;
}) {
  return (
    <main className="screen">
      <header className="bar"><button className="link" onClick={onBack}>← Disconnect</button>{address && <span className="chip">{short(address)}</span>}</header>
      {slots.length > 0 ? (
        <section>
          <h2>Your characters</h2>
          {preview && <p className="note"><span className="pill preview">Creator preview</span> The collection isn't deployed yet, so the founder wallet can play every released character. Players will need to hold the NFT.</p>}
          <div className="cards">{slots.map(s => <Card key={s.tokenId ?? s.characterId} s={s} onOpen={onOpen} />)}</div>
        </section>
      ) : (
        <section className="gate">
          <h2>{contractReady ? 'No NaaNime in this wallet' : 'Season 1 opens soon'}</h2>
          <p className="note">
            {contractReady
              ? 'Every playable character is a NaaNime NFT. Hold one in this wallet to play its story — and when you pass it on, its story goes with it.'
              : 'NaaNime characters haven\'t been released yet. When they are, hold one in your wallet and connect here to play.'}
          </p>
          <a className="btn ghost" href={COLLECTION.site} target="_blank" rel="noreferrer">Meet the characters</a>
        </section>
      )}
    </main>
  );
}

function Card({ s, onOpen }: { s: Slot; onOpen: (s: Slot) => void }) {
  const c = byId(s.characterId);
  return (
    <button className="card" style={{ ['--hue' as string]: c.hue }} onClick={() => onOpen(s)}>
      <div className="emblem"><Sigil kind={c.sigil} hue={c.hue} size={72} /><span className="num">#{String(c.number).padStart(3, '0')}</span></div>
      <div className="card-body">
        <span className={`pill ${c.rarity.toLowerCase()}`}>{c.rarity}{c.origin ? ' · Origin' : ''}</span>
        <b>{c.title}</b>
        <span className="sub">{c.name} · #{String(c.number).padStart(3, '0')}</span>
        <span className="sub">{s.preview ? 'Creator preview' : `Edition ${s.edition} of 3 · token #${s.tokenId}`}</span>
      </div>
    </button>
  );
}
