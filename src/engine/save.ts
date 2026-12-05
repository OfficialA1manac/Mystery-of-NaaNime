// Save storage. LocalSaveStore keeps progress on this device; a RemoteSaveStore (game server, keyed by
// token so a buyer continues the seller's story on any device) plugs in behind the same interface.
import type { SaveState } from './types';

export interface SaveStore {
  load(tokenKey: string): Promise<SaveState | null>;
  save(state: SaveState): Promise<void>;
  remove(tokenKey: string): Promise<void>;
}

const PREFIX = 'naanime.save.';

export function validateSave(x: unknown): x is SaveState {
  const s = x as SaveState;
  return !!s && s.version === 1 && typeof s.tokenKey === 'string' && typeof s.characterId === 'string'
    && Array.isArray(s.owners) && s.owners.length > 0 && Array.isArray(s.log) && typeof s.alignment === 'number';
}

export class LocalSaveStore implements SaveStore {
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {}
  async load(tokenKey: string) {
    try {
      const raw = this.storage.getItem(PREFIX + tokenKey);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return validateSave(s) ? s : null;
    } catch { return null; }
  }
  async save(state: SaveState) { this.storage.setItem(PREFIX + state.tokenKey, JSON.stringify(state)); }
  async remove(tokenKey: string) { this.storage.removeItem(PREFIX + tokenKey); }
}

/** In-memory store for Echo play and tests: nothing survives a reload. */
export class MemorySaveStore implements SaveStore {
  private m = new Map<string, string>();
  async load(k: string) { const r = this.m.get(k); return r ? JSON.parse(r) as SaveState : null; }
  async save(s: SaveState) { this.m.set(s.tokenKey, JSON.stringify(s)); }
  async remove(k: string) { this.m.delete(k); }
}

/** Storage that never throws (private browsing, wallet in-app browsers with storage disabled). */
export function safeStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    const k = '__naanime_probe'; localStorage.setItem(k, '1'); localStorage.removeItem(k);
    return localStorage;
  } catch {
    const m = new Map<string, string>();
    return { getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k) };
  }
}
