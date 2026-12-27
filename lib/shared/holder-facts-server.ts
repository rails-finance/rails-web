// The page's holder facts with their server reads (lib/shared/holder-facts.ts).
// SERVER-ONLY.

import { after } from "next/server";
import { lookUpEnsNames } from "@/lib/ens/resolve-ens";
import { iporFusionVaultAt } from "@/lib/ipor-fusion/vault-lookup";
import type { ChainId } from "@/lib/shared/chains";
import { readHolderFacts, type HolderFactsRead } from "@/lib/shared/holder-facts";
import { keptAddressKind } from "@/lib/sources/chain/address-kind";

/** Start the reads for the page's holder. Call it beside the page's own reads;
 *  `HolderFactsGate` waits for it. A page that learns its holder from its own
 *  read passes that read's promise. */
export function startHolderFacts(owner: Parameters<typeof readHolderFacts>[0], chainId: ChainId): HolderFactsRead {
  const read = readHolderFacts(owner, chainId, {
    name: async (a) => (await lookUpEnsNames([a])).get(a),
    kind: (a) => keptAddressKind(a, chainId),
    ipor: (a) => iporFusionVaultAt(chainId, a),
  });
  // A read the page did not wait for still finishes and is kept for the next visit.
  after(() => read.done);
  return read;
}
