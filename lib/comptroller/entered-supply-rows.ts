// The rows of a Comptroller account's capacity receipt: each entered market's
// supply, oracle price and collateral factor.

import type { ProvInput } from "@/components/shared/provenance";
import { allDigits, amountRow } from "../shared/leg-rows";

export interface EnteredSupply {
  symbol: string;
  entered: boolean;
  supplyUnderlying: number | null;
  priceUsd: number | null;
  /** Null where the factor is zero or was not read. */
  collateralFactor: number | null;
}

/** A market with a zero factor adds nothing and is left out. */
export const enteredSupplyRows = (markets: readonly EnteredSupply[]): ProvInput[] =>
  markets
    .filter((m) => m.entered && (m.supplyUnderlying ?? 0) > 0 && m.collateralFactor)
    .flatMap((m): ProvInput[] => [
      {
        ...amountRow(`${m.symbol} entered supply`, m.supplyUnderlying ?? 0, m.symbol),
        kind: "chain",
        pclass: "state",
        note: "balanceOf × exchangeRateStored @ head",
      },
      {
        label: `${m.symbol} price`,
        value: m.priceUsd == null ? "—" : `$${allDigits(m.priceUsd)}`,
        kind: "chain",
        pclass: "oracle",
        note: "getUnderlyingPrice @ head",
      },
      {
        label: `${m.symbol} collateral factor`,
        value: allDigits(m.collateralFactor ?? 0),
        kind: "chain",
        pclass: "state",
        note: "Comptroller.markets @ head",
      },
    ]);
