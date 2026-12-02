// The Liquity V2 map page's state from its answer (ui-jobs 875), on the
// server: the page reads it, and scripts/test renders the view from it, so a
// test builds the model the page builds. `tx` is the page's `?tx=`.

import { buildLiquityRailModel, type LiquityRailAnswer, type LiquityRailContext } from "@/lib/liquity-v2/rail-map";
import { railTxFromParam } from "@/lib/shared/rail-map/tx";
import { liquityV2DepositHref, LIQUITY_V2_BASE_PATH, normalizeSpBranch } from "@/lib/liquity-v2/sp-routes";
import type { LiquityMapViewState } from "@/app/(app)/ethereum/liquity-v2/map/[address]/map-view";

/** The pop-ups' links for an address: its Troves and its deposits. */
export function liquityRailContext(address: string): LiquityRailContext {
  return {
    troveHref: (symbol, id) => `${LIQUITY_V2_BASE_PATH}/trove/${symbol}/${id}`,
    depositHref: (symbol) => liquityV2DepositHref(normalizeSpBranch(symbol) ?? "WETH", address),
  };
}

export function liquityMapState(
  address: string,
  answer: LiquityRailAnswer | null,
  tx?: string | string[] | null,
): LiquityMapViewState {
  if (answer == null) return { kind: "unread" };
  return { kind: "ok", model: buildLiquityRailModel(answer, liquityRailContext(address), { tx: railTxFromParam(tx) }) };
}
