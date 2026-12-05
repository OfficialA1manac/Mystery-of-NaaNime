// Ownership against a real EVM: set NAANIME_TEST_RPC + NAANIME_TEST_CONTRACT (a NaAnime deployment with
// tokens airdropped) to run the live test; the batching/decoding test always runs against a fake RPC.
import { describe, expect, it } from 'vitest';
import { AbiCoder, Interface } from 'ethers';
import { contractFromConfig, ownedTokens } from './chain';

const I = new Interface(['function totalSupply() view returns (uint256)', 'function ownerOf(uint256) view returns (address)']);
const A = '0x1111111111111111111111111111111111111111', B = '0x2222222222222222222222222222222222222222';

function fakeRpc(owners: string[]) {
  let requests = 0;
  const f = (async (_url: string, init: { body: string }) => {
    requests++;
    const body = JSON.parse(init.body) as { id: number; params: [{ data: string }] }[];
    const out = body.map(r => {
      const tx = I.parseTransaction({ data: r.params[0].data })!;
      const enc = AbiCoder.defaultAbiCoder();
      const result = tx.name === 'totalSupply' ? enc.encode(['uint256'], [owners.length]) : enc.encode(['address'], [owners[Number(tx.args[0]) - 1]]);
      return { jsonrpc: '2.0', id: r.id, result };
    });
    return { ok: true, json: async () => out.reverse() } as Response;   // out of order on purpose
  }) as unknown as typeof fetch;
  return { f, count: () => requests };
}

describe('ownedTokens', () => {
  it('finds every token an address owns, across batches, in any response order', async () => {
    const owners = Array.from({ length: 120 }, (_, i) => (i % 7 === 0 ? A : B));
    const { f, count } = fakeRpc(owners);
    const got = await ownedTokens({ chainId: 114, address: '0x' + '3'.repeat(40), rpc: 'http://x' }, A.toLowerCase(), f);
    expect(got).toEqual(owners.map((o, i) => (o === A ? i + 1 : 0)).filter(Boolean));
    expect(count()).toBe(1 + 3); // totalSupply + 120 ownerOf in batches of 50
  });

  const rpc = process.env.NAANIME_TEST_RPC, addr = process.env.NAANIME_TEST_CONTRACT, who = process.env.NAANIME_TEST_OWNER;
  it.skipIf(!rpc || !addr || !who)('reads a real deployment', async () => {
    const got = await ownedTokens({ chainId: 114, address: addr!, rpc }, who!);
    expect(got.length).toBeGreaterThan(0);
    expect(got.every(n => Number.isInteger(n) && n > 0)).toBe(true);
  });
});

describe('contractFromConfig', () => {
  it('uses the collection contract, or a valid test override', () => {
    expect(contractFromConfig(null, '')).toBeNull();
    expect(contractFromConfig({ chainId: 14, address: A }, '')).toEqual({ chainId: 14, address: A });
    expect(contractFromConfig(null, `?chain=114&contract=${B}`)).toEqual({ chainId: 114, address: B, rpc: undefined });
    expect(contractFromConfig(null, '?chain=114&contract=0xnope')).toBeNull();
  });
});
