// What other Troves' liquidations added to a Liquity V2 Trove since its last
// event, from the page's live read, each side with that read's receipt.

import { LIQUITY_V2_BRANCHES } from "@/lib/liquity/asset-catalog";
import { stateOriginVia } from "@/lib/shared/trove-state-origin";
import type { TroveStateData } from "@/types/api/troveState";

export function liquityV2Redistribution(state: TroveStateData, symbol: string) {
  const side = (amount: number, unit: string, field: string) => ({
    amount,
    symbol: unit,
    read: {
      kind: "chain" as const,
      pclass: "state" as const,
      contract: {
        name: `Liquity V2 ${symbol} TroveManager`,
        address: LIQUITY_V2_BRANCHES[symbol.toLowerCase()]?.troveManager ?? "",
      },
      via: stateOriginVia(true, field),
    },
  });
  return [
    side(state.collateral.redistGain, symbol, "collateral gained from redistribution"),
    side(state.debt.redistGain, "BOLD", "debt gained from redistribution"),
  ] as const;
}
