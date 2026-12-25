// The holder census's words on a vault family's About page, each figure with
// its receipt: the census the Holders figures come from, and the vaults whose
// holder set is not proven whole.

import { Prov } from "@/components/shared/provenance";
import type { VaultCensusRow } from "@/lib/aave-vaults/vault-position";
import { censusDays } from "@/lib/vaults/census-age";
import { holdersCensusBlockProv, unprovenCountProv } from "@/lib/vaults/census-provenance";

const n = (v: number) => v.toLocaleString("en-US");

/** "each vault's last census (14 Dec 2026, up to block 26,300,000)"; draws
 *  nothing with no census, so its sentence is left out with it. */
export function LastCensus({ census }: { census: readonly VaultCensusRow[] }) {
  if (census.length === 0) return null;
  const days = censusDays(census);
  return (
    <Prov info={holdersCensusBlockProv(census)}>
      each vault&rsquo;s last census ({days && `${days}, `}up to block{" "}
      {n(Math.max(...census.map((c) => c.censusBlock)))})
    </Prov>
  );
}

/** The vaults whose balances did not add up to the shares issued; draws nothing
 *  where every set is whole. */
export function UnprovenSentence({ census }: { census: readonly VaultCensusRow[] }) {
  const unproven = census.filter((c) => !c.sumMatches);
  if (unproven.length === 0) return null;
  const one = unproven.length === 1;
  return (
    <>
      <Prov info={unprovenCountProv(census)}>
        {n(unproven.length)} vault{one ? "" : "s"}
      </Prov>{" "}
      failed the Σ <code>balanceOf</code> check at the last sweep, so{" "}
      {one ? "its holder set is" : "their holder sets are"} not stated as whole:{" "}
      {unproven.map((c) => c.symbol ?? c.vault).join(", ")}.
    </>
  );
}
