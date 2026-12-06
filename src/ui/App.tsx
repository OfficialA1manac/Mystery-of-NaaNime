import { useEffect, useMemo, useState } from 'react';
import { CHARACTERS, COLLECTION, byId, characterOfToken } from '../content/characters';
import { claim, newSave } from '../engine/engine';
import { LocalSaveStore, safeStorage } from '../engine/save';
import type { CharacterDef, SaveState } from '../engine/types';
import { connect, contractFromConfig, discoverWallets, ownedTokens, tokenKey, type WalletInfo } from '../chain/chain';
import { Title } from './screens/Title';
import { Roster, type Slot } from './screens/Roster';
import { GameSession } from './screens/GameSession';
import { unlockAudio } from './scene/audio';

export const GAME_TITLE = "NaaNime's Adversarial Evolution";

export interface Play { ch: CharacterDef; save: SaveState; preview: boolean; tokenId?: number; isNewOwner: boolean }
type Screen = 'title' | 'roster' | 'game';

const local = new LocalSaveStore(safeStorage());

export function App() {
  const contract = useMemo(() => contractFromConfig(COLLECTION.contract), []);
  const [screen, setScreen] = useState<Screen>('title');
  const [wallets, setWallets] = useState<WalletInfo[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  const [owned, setOwned] = useState<number[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [play, setPlay] = useState<Play | null>(null);

  useEffect(() => { discoverWallets().then(setWallets); }, []);

  const update = async (save: SaveState) => {
    if (!play) return;
    setPlay({ ...play, save });
    await local.save(save);
  };
  // Before the contract is deployed, only the founder (creator) wallet can open the game, as a preview.
  const isFounder = !!address && address.toLowerCase() === COLLECTION.founder.toLowerCase();
  const preview = !contract && isFounder;

  async function connectWallet(w: WalletInfo) {
    unlockAudio();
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
    unlockAudio();
    const ch = byId(slot.characterId);
    const owner = address!;
    const key = slot.preview ? `preview:${ch.id}` : tokenKey(contract!, slot.tokenId!);
    let save = (await local.load(key)) ?? newSave(ch, key, slot.edition, owner);
    const c = claim(save, owner); save = c.save;
    await local.save(save);
    setPlay({ ch, save, preview: !!slot.preview, tokenId: slot.tokenId, isNewOwner: c.isNewOwner });
    setScreen('game');
  }

  const slots: Slot[] = useMemo(() => {
    if (preview) return CHARACTERS.map(c => ({ characterId: c.id, edition: 1, preview: true }));
    return (owned ?? []).map(id => { const c = characterOfToken(id); return c ? { characterId: c.id, edition: c.edition, tokenId: id } : null; }).filter(Boolean) as Slot[];
  }, [owned, preview]);

  return (
    <div className="app">
      {screen === 'title' && (
        <Title wallets={wallets} busy={busy} error={error} onConnect={connectWallet} />
      )}
      {screen === 'roster' && (
        <Roster slots={slots} address={address} contractReady={!!contract} preview={preview} onOpen={open} onBack={() => { setAddress(null); setOwned(null); setScreen('title'); }} />
      )}
      {play && screen === 'game' && (
        <GameSession play={play} onSave={update} onExit={() => { setPlay(null); setScreen('roster'); }} />
      )}
    </div>
  );
}
