// A LlamaLend position's card view with the live read on it: the same slots at
// one head, the converted amount included. Where the index has no row, a live
// loan gives the view alone. Where the index calls the position closed and the
// read finds a loan, the read wins: a new loan's events are not listed yet. A
// read older than the newest listed event does not speak for what followed it.
//
// Client-safe.

import { viewFromChain, type LlamalendPositionView } from "@/components/protocol/llamalend/llamalend-position-card";
import type { LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { shownUsd } from "@/lib/shared/shown-usd";

/** `newestBlock`: the newest listed event's block, 0 where none is listed. */
export function llamalendLiveView(
  view: LlamalendPositionView | null,
  chain: LlamalendChainResponse | null,
  newestBlock: number,
): LlamalendPositionView | null {
  if (!chain || !chain.hasLoan) return view;
  if (!view) return viewFromChain(chain);
  if (view.status !== "open" && chain.blockNumber < newestBlock) return view;
  return {
    ...view,
    status: "open",
    collateral: chain.collateral ?? view.collateral,
    collateralRaw: chain.collateralRaw ?? view.collateralRaw,
    debt: chain.debt ?? view.debt,
    debtRaw: chain.debtRaw ?? view.debtRaw,
    converted: chain.converted,
    convertedRaw: chain.convertedRaw,
    inSoftLiq: chain.inSoftLiq,
    healthFull: chain.healthFull,
    healthFullRaw: chain.healthFullRaw,
    liquidatable: chain.healthFull != null ? chain.healthFull < 0 : null,
    convertedCrossCheckExact: chain.convertedCrossCheckExact,
    priceOracle: chain.priceOracle ?? view.priceOracle,
    stateBasis: "chain",
    readBy: serverReadOf(chain),
    collateralUsd:
      chain.borrowedIsCrvusd && chain.priceOracle != null && chain.collateral != null
        ? shownUsd(chain.collateral, chain.priceOracle)
        : view.collateralUsd,
    debtUsd: chain.borrowedIsCrvusd && chain.debt != null ? chain.debt : view.debtUsd,
  };
}
