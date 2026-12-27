// The page's holder facts with their server reads (lib/shared/holder-facts.ts).
// SERVER-ONLY.

import { after } from "next/server";
import { lookUpEnsNames } from "@/lib/ens/resolve-ens";
import { iporFusionVaultAt } from "@/lib/ipor-fusion/vault-lookup";
import type { ChainId } from "@/lib/shared/chains";
import { readHolderFacts, type HolderFactsRead } from "@/lib/shared/holder-facts";
import { pageIsFixture, type PageSource } from "@/lib/shared/page-is-fixture";
import { keptAddressKind } from "@/lib/sources/chain/address-kind";

type Owner = Parameters<typeof readHolderFacts>[0];

/** Start the reads for the page's holder. Call it beside the page's reads;
 *  `HolderFactsGate` waits for it. A page that learns its holder from its
 *  read passes a function giving that read's promise. A fixture page starts
 *  nothing, and gets null. */
export function startHolderFacts(
  owner: Owner | (() => Owner),
  chainId: ChainId,
  page: PageSource,
): HolderFactsRead | null {
  if (pageIsFixture(page)) return null;
  const read = readHolderFacts(typeof owner === "function" ? owner() : owner, chainId, {
    name: async (a) => (await lookUpEnsNames([a])).get(a),
    kind: (a) => keptAddressKind(a, chainId),
    ipor: (a) => iporFusionVaultAt(chainId, a),
  });
  // A read the page did not wait for still finishes and is kept for the next visit.
  after(() => read.done);
  return read;
}
