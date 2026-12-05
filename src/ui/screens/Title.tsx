import type { WalletInfo } from '../../chain/chain';
import { CHARACTERS } from '../../content/characters';
import { GAME_TITLE } from '../App';

export function Title({ wallets, busy, error, onConnect, onEcho }: {
  wallets: WalletInfo[]; busy: string | null; error: string | null;
  onConnect: (w: WalletInfo) => void; onEcho: () => void;
}) {
  return (
    <main className="title-screen">
      <div className="title-art">
        {CHARACTERS.slice(0, 2).map(c => <img key={c.id} src={c.art.png} alt={`${c.title} — ${c.name}`} />)}
      </div>
      <div className="title-copy">
        <p className="eyebrow">Season 1 · The Missing Page</p>
        <h1>{GAME_TITLE}</h1>
        <p className="lead">Every story ever imagined is a real world. Yours is the one that decides how it ends.</p>
      </div>
      <div className="title-actions">
        {wallets.length > 0 ? wallets.map(w => (
          <button key={w.name} className="btn primary" disabled={!!busy} onClick={() => onConnect(w)}>
            {w.icon ? <img src={w.icon} alt="" className="wicon" /> : null}
            {busy ?? `Connect ${w.name}`}
          </button>
        )) : (
          <p className="note">Open this page in your wallet's browser (Bifrost, MetaMask) to play the NaaNime you own.</p>
        )}
        <button className="btn ghost" onClick={onEcho}>Play free as an Echo</button>
        <p className="fine">Echo play lets anyone try the prologue and first chapter. Progress is not saved.</p>
        {error && <p className="error">{error}</p>}
      </div>
    </main>
  );
}
