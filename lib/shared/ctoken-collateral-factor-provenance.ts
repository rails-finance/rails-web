// The receipt of one market's collateral factor on a Compound V2-style
// Comptroller: Comptroller.markets(cToken).collateralFactorMantissa, read at
// the latest block. Compound V2 and Moonwell share it; each passes its own
// Comptroller, the route its live read came through and the word its
// docs use for the market's token, so a receipt never names the other
// deployment's contracts.

import { COMPTROLLER_POSITION_NOTES } from "@/lib/comptroller/receipt-notes";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import type { Provenance, ProvVerify } from "@/components/shared/provenance";

export interface CTokenFactorSource {
  comptroller: { name: string; address: string };
  /** The live read's route, as the via line names it. */
  positionRoute: string;
  /** "cToken" on Compound V2, "mToken" on Moonwell. */
  token: "cToken" | "mToken";
  /** How to check the read, in the family's own words. */
  verify: ProvVerify;
  /** The market's token contract, named as an input where the caller has it. */
  market?: { label: string; address: string };
}

/** One entered market's collateral factor: the share of an entered supply's
 *  oracle value the account may borrow against, and its liquidation line. */
export function ctokenCollateralFactorProv(
  sym: string,
  src: CTokenFactorSource,
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      words: COMPTROLLER_POSITION_NOTES.factor,
      pclass: "state",
      verify: src.verify,
      summary: `${sym} collateral factor — the Comptroller's markets entry for the ${sym} market, read at the latest block: the share of an entered supply's oracle value the account may borrow against, and the line it is liquidated at.`,
      contract: src.comptroller,
      via: `GET ${src.positionRoute} · Comptroller.markets(${src.token}).collateralFactorMantissa @ head`,
      ...(src.market
        ? {
            inputs: [
              {
                label: src.token,
                value: src.market.address,
                kind: "chain" as const,
                pclass: "state" as const,
                note: `the ${src.market.label} market's key in Comptroller.markets`,
                contract: { name: src.market.label, address: src.market.address },
              },
            ],
          }
        : {}),
    },
    readBy,
  );
}
