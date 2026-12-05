// Wallet connect + NaaNime ownership reads. Reads go to the network's public RPC, so the game works in any
// browser; the wallet is only used to prove who the player is.
import { Interface, getAddress } from 'ethers';

export interface Network { chainId: number; name: string; rpc: string; explorer: string }

export const NETWORKS: Record<number, Network> = {
  14: { chainId: 14, name: 'Flare', rpc: 'https://flare-api.flare.network/ext/C/rpc', explorer: 'https://flare-explorer.flare.network' },
  114: { chainId: 114, name: 'Flare Testnet Coston2', rpc: 'https://coston2-api.flare.network/ext/C/rpc', explorer: 'https://coston2-explorer.flare.network' },
};

export interface ContractRef { chainId: number; address: string; rpc?: string }

const NFT = new Interface([
  'function totalSupply() view returns (uint256)',
  'function ownerOf(uint256) view returns (address)',
]);

type Fetch = typeof fetch;

async function rpcBatch(url: string, calls: { to: string; data: string }[], f: Fetch = fetch): Promise<(string | null)[]> {
  const out: (string | null)[] = [];
  // public RPCs cap batch sizes; 50 per request is safe
  for (let i = 0; i < calls.length; i += 50) {
    const chunk = calls.slice(i, i + 50);
    const body = chunk.map((c, j) => ({ jsonrpc: '2.0', id: i + j, method: 'eth_call', params: [c, 'latest'] }));
    const res = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`RPC ${res.status}`);
    const json = await res.json();
    const arr = (Array.isArray(json) ? json : [json]) as { id: number; result?: string; error?: unknown }[];
    const byId = new Map(arr.map(r => [r.id, r]));
    for (let j = 0; j < chunk.length; j++) { const r = byId.get(i + j); out.push(r && !r.error && r.result && r.result !== '0x' ? r.result : null); }
  }
  return out;
}

/** Token ids the address owns in the NaaNime contract (≤ 300 tokens: one totalSupply + batched ownerOf). */
export async function ownedTokens(c: ContractRef, owner: string, f: Fetch = fetch): Promise<number[]> {
  const url = c.rpc ?? NETWORKS[c.chainId]?.rpc;
  if (!url) throw new Error(`no RPC for chain ${c.chainId}`);
  const [ts] = await rpcBatch(url, [{ to: c.address, data: NFT.encodeFunctionData('totalSupply') }], f);
  if (!ts) throw new Error('could not read totalSupply — wrong network or contract?');
  const total = Number(NFT.decodeFunctionResult('totalSupply', ts)[0]);
  const ids = Array.from({ length: total }, (_, i) => i + 1);
  const res = await rpcBatch(url, ids.map(id => ({ to: c.address, data: NFT.encodeFunctionData('ownerOf', [id]) })), f);
  const me = getAddress(owner);
  return ids.filter((_, i) => res[i] && getAddress(NFT.decodeFunctionResult('ownerOf', res[i]!)[0]) === me);
}

export const tokenKey = (c: ContractRef, id: number) => `${c.chainId}:${c.address.toLowerCase()}:${id}`;

// ---- wallets (EIP-6963 + injected) ---------------------------------------------------------------

export interface Eip1193 { request(a: { method: string; params?: unknown[] }): Promise<unknown> }
export interface WalletInfo { name: string; icon?: string; provider: Eip1193 }

export function discoverWallets(timeoutMs = 400): Promise<WalletInfo[]> {
  return new Promise(resolve => {
    const found: WalletInfo[] = [];
    const onAnnounce = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.provider && !found.some(w => w.provider === d.provider)) found.push({ name: d.info?.name ?? 'Wallet', icon: d.info?.icon, provider: d.provider });
    };
    window.addEventListener('eip6963:announceProvider', onAnnounce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', onAnnounce);
      const inj = (window as unknown as { ethereum?: Eip1193 }).ethereum;
      if (inj && !found.some(w => w.provider === inj)) found.push({ name: 'Browser wallet', provider: inj });
      resolve(found);
    }, timeoutMs);
  });
}

export async function connect(w: WalletInfo): Promise<string> {
  const accts = await w.provider.request({ method: 'eth_requestAccounts' }) as string[];
  if (!accts?.length) throw new Error('No account was shared');
  return getAddress(accts[0]);
}

/** Which contract the game reads: the collection's deployed contract, or a test override (?chain=114&contract=0x…). */
export function contractFromConfig(cfg: { chainId: number; address: string } | null, search = typeof location !== 'undefined' ? location.search : ''): ContractRef | null {
  const q = new URLSearchParams(search);
  const addr = q.get('contract'); const chain = Number(q.get('chain') || 0);
  if (addr && /^0x[0-9a-fA-F]{40}$/.test(addr) && chain) return { chainId: chain, address: addr, rpc: q.get('rpc') ?? undefined };
  return cfg ? { chainId: cfg.chainId, address: cfg.address } : null;
}
