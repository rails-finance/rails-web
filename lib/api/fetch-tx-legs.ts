// Client for /api/chain/tx-legs — what a transaction moved to and from a
// wallet, read from its receipt (rails-ops TO-DO-ui-jobs 438). One request per
// (chain, hash, wallet) for the life of the tab; a failure is kept too and
// reads as no answer, so the row stays "Transferred".

import type { ChainId } from "@/lib/shared/chains";
import type { TxLegs } from "@/lib/shared/tx-legs";

const cache = new Map<string, Promise<TxLegs | null>>();
const landed = new Map<string, TxLegs>();
const keyOf = (chainId: ChainId, hash: string, wallet: string) =>
  `${chainId}:${hash.toLowerCase()}:${wallet.toLowerCase()}`;

/** The answer where the page has read it. */
export const heldTxLegs = (chainId: ChainId, hash: string, wallet: string): TxLegs | undefined =>
  landed.get(keyOf(chainId, hash, wallet));

export function fetchTxLegs(chainId: ChainId, hash: string, wallet: string, via: string): Promise<TxLegs | null> {
  const key = keyOf(chainId, hash, wallet);
  let p = cache.get(key);
  if (!p) {
    const q = new URLSearchParams({
      chain: String(chainId),
      hash: hash.toLowerCase(),
      wallet: wallet.toLowerCase(),
      via: via.toLowerCase(),
    });
    p = fetch(`/api/chain/tx-legs?${q}`)
      .then((r) => (r.ok ? (r.json() as Promise<TxLegs>) : null))
      .catch(() => null)
      .then((legs) => {
        if (legs) landed.set(key, legs);
        return legs;
      });
    cache.set(key, p);
  }
  return p;
}
