import { useEffect, useMemo, useState } from 'react';
import { CHARACTERS, COLLECTION, byId, characterOfToken } from '../content/characters';
import { chapterById } from '../content/chapters';
import { claim, newSave, startChapter } from '../engine/engine';
import { LocalSaveStore, MemorySaveStore, safeStorage, type SaveStore } from '../engine/save';
import type { CharacterDef, SaveState } from '../engine/types';
import { connect, contractFromConfig, discoverWallets, ownedTokens, tokenKey, type WalletInfo } from '../chain/chain';
import { Title } from './screens/Title';
import { Roster, type Slot } from './screens/Roster';
import { Home } from './screens/Home';
import { Prologue } from './screens/Prologue';
import { TurningPointScreen } from './screens/TurningPoint';
import { Reader } from './screens/Reader';

export const GAME_TITLE = "NaaNime's Adversarial Evolution";

export interface Play { ch: CharacterDef; save: SaveState; echo: boolean; tokenId?: number; isNewOwner: boolean }
type Screen = 'title' | 'roster' | 'home' | 'prologue' | 'turning' | 'reader';

const local = new LocalSaveStore(safeStorage());
const echoStore = new MemorySaveStore();

export function App() {
  const contract = useMemo(() => contractFromConfig(COLLECTION.contract), []);
  const [screen, setScreen] = useState<Screen>('title');
  const [wallets, setWallets] = useState<WalletInfo[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  const [owned, setOwned] = useState<number[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [play, setPlay] = useState<Play | null>(null);
  const [reading, setReading] = useState<string | null>(null);

  useEffect(() => { discoverWallets().then(setWallets); }, []);

  const store = (p: Play): SaveStore => (p.echo ? echoStore : local);
  const update = async (save: SaveState) => {
    if (!play) return;
    const p = { ...play, save };
    setPlay(p);
    await store(p).save(save);
  };

  async function connectWallet(w: WalletInfo) {
    setError(null); setBusy('Connecting…');
    try {
      const a = await connect(w);
      setAddress(a);
      if (contract) {
        setBusy('Finding your NaaNime…');
        setOwned(await ownedTokens(contract, a));
      } else setOwned([]);
      setScreen('roster');
    } catch (e) { setError((e as Error).message || 'Could not connect'); }
    finally { setBusy(null); }
  }

  async function open(slot: Slot) {
    const ch = byId(slot.characterId);
    const owner = slot.echo ? 'echo' : address!;
    const key = slot.echo ? `echo:${ch.id}` : tokenKey(contract!, slot.tokenId!);
    const st = slot.echo ? echoStore : local;
    let save = (await st.load(key)) ?? newSave(ch, key, slot.edition, owner);
    let isNewOwner = false;
    if (!slot.echo) { const c = claim(save, owner); save = c.save; isNewOwner = c.isNewOwner; }
    await st.save(save);
    setPlay({ ch, save, echo: !!slot.echo, tokenId: slot.tokenId, isNewOwner });
    setScreen(save.phase === 'turning-point' ? 'turning' : 'home');
  }

  const slots: Slot[] = useMemo(() => {
    const mine = (owned ?? []).map(id => { const c = characterOfToken(id); return c ? { characterId: c.id, edition: c.edition, tokenId: id } : null; }).filter(Boolean) as Slot[];
    const echoes = CHARACTERS.map(c => ({ characterId: c.id, edition: 0, echo: true }));
    return [...mine, ...echoes];
  }, [owned]);

  return (
    <div className="app">
      {screen === 'title' && (
        <Title wallets={wallets} busy={busy} error={error} onConnect={connectWallet} onEcho={() => setScreen('roster')} />
      )}
      {screen === 'roster' && (
        <Roster slots={slots} address={address} contractReady={!!contract} onOpen={open} onBack={() => setScreen('title')} />
      )}
      {play && screen === 'home' && (
        <Home play={play} onBack={() => { setPlay(null); setScreen('roster'); }}
          onPrologue={() => setScreen('prologue')}
          onChapter={async id => { await update(startChapter(play.save, chapterById(id)!, play.ch)); setReading(id); setScreen('reader'); }}
          onResume={() => { setReading(play.save.chapter); setScreen('reader'); }} />
      )}
      {play && screen === 'prologue' && (
        <Prologue play={play} onSave={update} onDone={() => setScreen('home')} />
      )}
      {play && screen === 'turning' && (
        <TurningPointScreen play={play} onSave={async s => { await update(s); setScreen('home'); }} />
      )}
      {play && screen === 'reader' && reading && (
        <Reader play={play} chapter={chapterById(reading)!} onSave={update} onLeave={() => { setReading(null); setScreen('home'); }} />
      )}
    </div>
  );
}
