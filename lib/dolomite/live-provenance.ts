// Provenance vocabulary for the Dolomite live position reads — the risk
// surfaces' sources (/api/chain/dolomite/position). One core contract judges
// every account, and the vocabulary names three kinds of source:
//
//   • STATE — a live eth_call at the latest block against the core:
//     getAccountBalances (par + wei per market — the wei is par × the CURRENT
//     index, which accrues on read), getAccountValues /
//     getAdjustedAccountValues (the core's own USD aggregation at 1e36),
//     getMarginRatio / getLiquidationSpread / the per-market getters, and
//     ⚠️ getAccountRiskOverrideByAccount — the carve-out read.
//   • VERDICT INPUTS — the adjusted values ARE the protocol's own risk math:
//     premiums applied multiplicatively BY THE CORE (supply ÷ (1+premium),
//     borrow × (1+premium)), or skipped entirely when the account carries the
//     override. The threshold is the core's own getMarginRatioForAccount.
//   • RATIO — collateralization = adjustedSupply ÷ adjustedBorrow: one
//     division over the core's own two getters. The inputs are the protocol's
//     own; the division is ours, and the receipts say exactly that.
//
// Both of this explorer's lanes are `state`-class — unusual on this roster —
// and the verify texts say so.

import { allDigits, usdRow } from "@/lib/shared/leg-rows";
import type { Provenance, ProvInput, ProvVerify } from "@/components/shared/provenance";
import { DOLOMITE_ADDRESSES } from "./asset-catalog";
import { supplyRateRows, type SupplyRateTerms } from "./supply-rate-rows";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";
import { DOLOMITE_POSITION_NOTES } from "./receipt-notes";

const LANE_VIA = "GET /api/chain/dolomite/position";

const MARGIN = { name: "DolomiteMargin", address: DOLOMITE_ADDRESSES.MARGIN };

const recompute = (method: string): ProvVerify => ({
  kind: "recompute",
  text: `Re-run the DolomiteMargin.${method} eth_call against any node`,
});

/** The account's effective margin ratio — the core's own choice of
 *  override-else-global (getMarginRatioForAccount). */
export function dolomiteRequirementProv(readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: recompute("getMarginRatioForAccount"),
      words: DOLOMITE_POSITION_NOTES.line,
      summary:
        "The minimum collateralisation this account must keep — 1 + the core's own `getMarginRatioForAccount`, which answers the account's risk override when one is set and the global `getMarginRatio` otherwise. The protocol stating its own line for exactly this account; adjusted supply ÷ adjusted borrow below it is liquidatable.",
      contract: MARGIN,
      via: `${LANE_VIA} · 1 + getMarginRatioForAccount @ head`,
    },
    readBy,
  );
}

interface AdjustedValues {
  adjSupplyValueUsd: number;
  adjBorrowValueUsd: number;
}

const lineRow = (line: number): ProvInput => ({
  label: "liquidation line",
  value: allDigits(line),
  kind: "chain",
  pclass: "state",
  note: "1 + getMarginRatioForAccount @ head",
});

/** collateralization = adjustedSupply ÷ adjustedBorrow — one division over
 *  the core's own two getters. */
export function dolomiteCollateralizationProv(c: AdjustedValues, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain-derived",
      pclass: "state",
      verify: {
        kind: "recompute",
        text: "Re-run the DolomiteMargin.getAdjustedAccountValues eth_call and divide supply by borrow — both legs are the core's own figures; only the division is arithmetic.",
      },
      words: DOLOMITE_POSITION_NOTES.margin,
      summary:
        "This account's collateralisation — the core's own adjusted supply value ÷ its own adjusted borrow value, read in one call at the same block. Both legs are the protocol's own risk math (premiums applied by the core, or skipped under the override); the division is client arithmetic over them, graded state because every input is a same-block slot read. The line it is judged against is the core's own getMarginRatioForAccount, rendered beside it.",
      contract: MARGIN,
      via: `${LANE_VIA} · adjusted supply ÷ adjusted borrow (both getAdjustedAccountValues legs)`,
      formula: "adjusted supply ÷ adjusted borrow",
      inputs: [
        usdRow("adjusted supply", c.adjSupplyValueUsd, "getAdjustedAccountValues @ head"),
        usdRow("adjusted borrow", c.adjBorrowValueUsd, "getAdjustedAccountValues @ head"),
      ],
    },
    readBy,
  );
}

/** The adjusted debt at which the account reaches its line: adjusted supply ÷
 *  line, over the same two core reads. */
export function dolomiteDebtLineProv(
  c: { adjSupplyValueUsd: number; line: number },
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain-derived",
      pclass: "state",
      verify: {
        kind: "recompute",
        text: "Re-run DolomiteMargin.getAdjustedAccountValues and getMarginRatioForAccount, and divide the supply value by 1 plus the ratio.",
      },
      words: DOLOMITE_POSITION_NOTES.debtAtLine,
      summary:
        "The debt at which this account reaches its liquidation line. It is the supply value after the core's risk adjustments, in dollars, divided by the line. Both inputs are the core's reads at the same block; the division is client arithmetic.",
      contract: MARGIN,
      via: `${LANE_VIA} · adjusted supply ÷ (1 + getMarginRatioForAccount)`,
      formula: "adjusted supply ÷ line",
      inputs: [usdRow("adjusted supply", c.adjSupplyValueUsd, "getAdjustedAccountValues @ head"), lineRow(c.line)],
    },
    readBy,
  );
}

/** The fall to the line: 1 − line ÷ collateralisation, over the two core
 *  reads above. */
export function dolomiteDropProv(
  c: { collateralisation: number; line: number },
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain-derived",
      pclass: "state",
      verify: {
        kind: "recompute",
        text: "Re-run DolomiteMargin.getAdjustedAccountValues and getMarginRatioForAccount, divide the line by supply ÷ borrow and take it from 1.",
      },
      words: DOLOMITE_POSITION_NOTES.fall,
      summary:
        "The fall to the liquidation line — how far the collateral's value can drop, with the debt unchanged, before this account reaches its line: 1 − line ÷ collateralisation, rounded to a whole percent. Both inputs are the core's own reads at the same block; the subtraction and division are client arithmetic.",
      contract: MARGIN,
      via: `${LANE_VIA} · 1 − (1 + getMarginRatioForAccount) ÷ (adjusted supply ÷ adjusted borrow)`,
      formula: "1 − line ÷ collateralisation",
      inputs: [
        {
          label: "collateralisation",
          value: allDigits(c.collateralisation),
          kind: "chain-derived",
          pclass: "state",
          note: "adjusted supply ÷ adjusted borrow",
          step: true,
        },
        lineRow(c.line),
      ],
    },
    readBy,
  );
}

/** A figure whose read did not answer. `method`: the core's getter. */
export const dolomiteUnreadProv = (what: string, method: string): Provenance => ({
  kind: "chain",
  pclass: "state",
  words: DOLOMITE_POSITION_NOTES.unread,
  summary: `${what} was not read. The core's \`${method}\` gave no answer at the latest block.`,
  contract: MARGIN,
  via: `${LANE_VIA} · ${method} @ head: no answer`,
});

/** The core's global minimum, where the account's override sets another. */
export function dolomiteGlobalLineProv(readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: recompute("getMarginRatio"),
      words: DOLOMITE_POSITION_NOTES.lineOfAll,
      summary:
        "The global liquidation line. It is 1 plus the core's `getMarginRatio`, the margin ratio an account with no risk override must keep.",
      contract: MARGIN,
      via: `${LANE_VIA} · 1 + getMarginRatio @ head`,
    },
    readBy,
  );
}

/** What a liquidation pays over the debt it repays: the account's override's
 *  spread where it sets one, else the global one. */
export function dolomiteSpreadProv(overridden: boolean, readBy?: ServerRead | null): Provenance {
  const method = overridden ? "getAccountRiskOverrideByAccount" : "getLiquidationSpread";
  return stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: recompute(method),
      words: overridden ? DOLOMITE_POSITION_NOTES.spreadOfAccount : DOLOMITE_POSITION_NOTES.spread,
      summary: overridden
        ? "The liquidation spread for this account. It is read from the core's risk override for the account, and is what a liquidator receives over the debt it repays."
        : "The global liquidation spread. It is read from the core, and is what a liquidator receives over the debt it repays before any market's spread premium raises it.",
      contract: MARGIN,
      via: `${LANE_VIA} · ${method} @ head`,
    },
    readBy,
  );
}

/** One market's margin premium. */
export function dolomiteMarginPremiumProv(symbol: string, marketId: number, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: recompute(`getMarketMarginPremium(${marketId})`),
      words: DOLOMITE_POSITION_NOTES.marginPremium,
      summary: `The ${symbol} margin premium. It is read from the core for market ${marketId}: a supply's value is divided by 1 plus it, and a debt's value multiplied by 1 plus it.`,
      contract: MARGIN,
      via: `${LANE_VIA} · getMarketMarginPremium @ head`,
    },
    readBy,
  );
}

/** One market's supply rate: Dolomite's formula over core reads. */
export function dolomiteSupplyRateProv(
  symbol: string,
  marketId: number,
  terms: SupplyRateTerms,
  readBy?: ServerRead | null,
): Provenance {
  return stampServerRead(
    {
      kind: "chain-derived",
      pclass: "state",
      verify: {
        kind: "recompute",
        text: `Re-run DolomiteMargin.getMarketInterestRate(${marketId}), getMarketTotalPar, getMarketCurrentIndex and getEarningsRate, then multiply the yearly borrow rate by utilisation and the earnings rate.`,
      },
      words: DOLOMITE_POSITION_NOTES.supplyRate,
      summary: `The ${symbol} supply APR. It is the market's borrow APR times its utilisation times the share of borrow interest Dolomite pays to suppliers, all from core reads at one block.`,
      contract: MARGIN,
      via: `${LANE_VIA} · borrow APR × utilisation × getEarningsRate @ head`,
      formula: "borrow APR × utilisation × earnings rate",
      inputs: supplyRateRows(terms),
    },
    readBy,
  );
}
