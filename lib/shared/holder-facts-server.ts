// The page's holder facts with their server reads (lib/shared/holder-facts.ts).
// SERVER-ONLY.

import { after } from "next/server";
import { ensNameForPage } from "@/lib/ens/resolve-ens";
import { readsKindOn } from "@/lib/api/fetch-address-kind";
import { iporFusionVaultAt } from "@/lib/ipor-fusion/vault-lookup";
import type { ChainId } from "@/lib/shared/chains";
import { readHolderFacts, type HolderFactsRead } from "@/lib/shared/holder-facts";
import { pageIsFixture, type PageSource } from "@/lib/shared/page-is-fixture";
import { addressKindForPage, storeAddressKind } from "@/lib/sources/chain/address-kind";

/** Start the lookups for the page's holder. Call it beside the page's reads;
 *  `HolderFactsGate` waits for it. A page that learns its holder from its
 *  read passes a function giving that read's promise. A kind read on chain is
 *  stored only once the page has found its position (ui-jobs 1219). A fixture page starts nothing, and gets null.
 *  On a testnet the name alone is looked up. */
export function startHolderFacts(
  owner: Parameters<typeof readHolderFacts>[0],
  chainId: ChainId,
  page: PageSource,
): HolderFactsRead | null {
  if (pageIsFixture(page)) return null;
  const read = readHolderFacts(owner, chainId, {
    name: ensNameForPage,
    kind: async (a) => (readsKindOn(chainId) ? addressKindForPage(a, chainId) : undefined),
    storeKind: (a) => storeAddressKind(a, chainId),
    ipor: (a) => iporFusionVaultAt(chainId, a),
  });
  // A read the page did not wait for still finishes and is kept for the next visit.
  after(() => read.finish());
  return read;
}
