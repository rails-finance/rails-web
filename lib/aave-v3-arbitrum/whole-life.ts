// When an Aave V3 Arbitrum history counts as a whole life: no holes, from the
// Pool's first block, and, from the per-wallet store, confirmed by a second
// chain witness. An answer from the Sieve (source "index") is sent only whole,
// so it needs no confirmation. Read by the page and the share card.

import type { ChainTimelineCoverage } from "@/lib/api/fetch-chain-timeline";

export function aaveV3ArbitrumWholeLife(coverage: ChainTimelineCoverage): boolean {
  return (
    coverage.gaps.length === 0 &&
    coverage.fromDeployment === true &&
    (coverage.source === "index" || coverage.confirmation?.status === "confirmed")
  );
}
