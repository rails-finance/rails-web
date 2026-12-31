// Provenance vocabulary for the Liquity V1 live-position view — the state-read
// builders behind the risk surfaces (collateral ratio, liquidation price,
// redemption queue, system state). The event-level vocabulary stays in
// ./event-provenance; this file covers only live eth_calls at the latest block
// against the fixed singleton contracts (every address chain-verified by
// scripts/verify-liquity-v1-chain.mjs).
//
// V1's ratio story is stronger than the Aave-family cards': the collateral
// ratio is not client arithmetic — TroveManager.getCurrentICR computes it on
// the contract itself, so it ships as kind "chain". Only the liquidation price
// (a rearrangement of the same equation) and the redemption-queue sums are
// "chain-derived".
//
// Two lanes live here, each naming its own route in `via`:
//   • the POSITION lane (/api/chain/liquity-v1/position) — one Trove,
//   • the SYSTEM lane (/api/chain/liquity-v1/system) — the whole protocol at
//     one head block, behind the protocol view (see the section at the foot).

import type { Provenance, ProvVerify, ReceiptNote } from "@/components/shared/provenance";
import { TROVE_NOTES } from "@/lib/liquity/receipt-notes";
import { LIQUITY_V1_ADDRESSES } from "./asset-catalog";
import { V1_SYSTEM_NOTES, V1_TROVE_NOTES } from "./receipt-notes";
import { amountText, priceText, toTheCent } from "@/lib/shared/holder-usd-receipt";
import { sumRows } from "@/lib/shared/sum-receipt";
import { formatExact } from "@/lib/utils/format";
import { stampServerRead, type ServerRead } from "@/lib/shared/server-head-read";

const TROVE_MANAGER: Provenance["contract"] = {
  name: "Liquity V1 TroveManager",
  address: LIQUITY_V1_ADDRESSES.TROVE_MANAGER,
};
const PRICE_FEED: Provenance["contract"] = {
  name: "Liquity V1 PriceFeed",
  address: LIQUITY_V1_ADDRESSES.PRICE_FEED,
};
const MULTI_TROVE_GETTER: Provenance["contract"] = {
  name: "Liquity V1 MultiTroveGetter",
  address: LIQUITY_V1_ADDRESSES.MULTI_TROVE_GETTER,
};
const STABILITY_POOL: Provenance["contract"] = {
  name: "Liquity V1 StabilityPool",
  address: LIQUITY_V1_ADDRESSES.STABILITY_POOL,
};

const STATE_VERIFY: ProvVerify = {
  kind: "recompute",
  text: "Re-run the eth_call against any node",
};

const CHAIN_VIA = "GET /api/chain/liquity-v1/position";

/** The protocol's own ETH:USD price — PriceFeed.fetchPrice() simulated via
 *  eth_call at the latest block: the exact price a liquidation or redemption
 *  would use this block (Chainlink with a Tellor fallback, the protocol's own
 *  selection logic). */
export function protocolPriceProv(readBy?: ServerRead | null, stale = false): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      pclass: "oracle",
      verify: STATE_VERIFY,
      words: stale ? V1_TROVE_NOTES.ethPriceStored : V1_TROVE_NOTES.ethPrice,
      summary: stale
        ? "ETH price in USD — the last price a Liquity operation stored in the PriceFeed. The price now was not read."
        : "ETH price in USD — the protocol's own PriceFeed.fetchPrice() simulated at the latest block: the exact price Liquity's liquidation and redemption paths would use this block (Chainlink, with a Tellor fallback, selected by the protocol's own logic — not a market-price cache).",
      contract: PRICE_FEED,
      via: `${CHAIN_VIA} · PriceFeed.${stale ? "lastGoodPrice @ head" : "fetchPrice @ head (eth_call simulation)"} · ÷10^18`,
    },
    readBy,
  );
}

/** The Trove's ENTIRE collateral — getEntireDebtAndColl at the latest block,
 *  pending redistribution included: the balance the protocol's own liquidation
 *  and redemption paths act on. Preferred over the last recorded TroveUpdated
 *  absolute on the live card face — the captured index is frozen while the
 *  protocol moves, so the two can differ. */
export function entireCollateralProv(blockNumber?: number, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: STATE_VERIFY,
      words: TROVE_NOTES.collateral,
      summary:
        "ETH collateral the Trove holds — TroveManager.getEntireDebtAndColl at the latest block, pending redistribution from past liquidations included: the balance the protocol's own liquidation and redemption paths act on. Read live from the chain, so it reflects every operation and redemption since the captured history's last event.",
      contract: TROVE_MANAGER,
      via: `${CHAIN_VIA} · TroveManager.getEntireDebtAndColl(borrower)${blockNumber && !readBy ? ` @ block ${blockNumber}` : " @ head"} · ÷10^18`,
    },
    readBy,
  );
}

/** The Trove's ENTIRE debt — same read, same basis; interest-free, so exact. */
export function entireDebtProv(blockNumber?: number, readBy?: ServerRead | null): Provenance {
  return stampServerRead(
    {
      kind: "chain",
      pclass: "state",
      verify: STATE_VERIFY,
      words: V1_TROVE_NOTES.debt,
      summary:
        "LUSD debt the Trove owes — TroveManager.getEntireDebtAndColl at the latest block, pending redistribution included: the exact obligation the protocol's own ratio checks measure (Liquity V1 charges no ongoing interest). Read live from the chain, so it reflects every operation and redemption since the captured history's last event.",
      contract: TROVE_MANAGER,
      via: `${CHAIN_VIA} · TroveManager.getEntireDebtAndColl(borrower)${blockNumber && !readBy ? ` @ block ${blockNumber}` : " @ head"} · ÷10^18`,
    },
    readBy,
  );
}

/** The Trove's current individual collateral ratio — computed BY the
 *  TroveManager itself (getCurrentICR = entire collateral × price ÷ entire
 *  debt), so a direct chain read, not client arithmetic. */
export function icrProv(vals: {
  coll: number;
  debt: number;
  price: number;
  stale?: boolean;
  recoveryMode: boolean;
}): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: STATE_VERIFY,
    words: vals.recoveryMode ? V1_TROVE_NOTES.ratioInRecovery : V1_TROVE_NOTES.ratio,
    summary:
      "Collateral ratio — TroveManager.getCurrentICR for this borrower at the latest block: the contract's own ratio (entire collateral × PriceFeed price ÷ entire debt, pending redistribution rewards included). The same figure the liquidation path checks against the 110% minimum.",
    contract: TROVE_MANAGER,
    via: `${CHAIN_VIA} · TroveManager.getCurrentICR(borrower, price) @ head · ÷10^18`,
    inputs: [
      {
        label: "entire collateral",
        value: `${formatExact(vals.coll)} ETH`,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
      {
        label: "ETH price",
        value: `$${formatExact(vals.price)}`,
        kind: "chain",
        pclass: "oracle",
        note: vals.stale ? "PriceFeed.lastGoodPrice @ head" : "PriceFeed.fetchPrice @ head",
      },
      {
        label: "entire debt",
        value: `${formatExact(vals.debt)} LUSD`,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
    ],
  };
}

/** A chain-verified protocol constant (MCR 110% / CCR 150%) — a public constant
 *  getter on the TroveManager. */
export function ratioConstantProv(what: string, getter: string, words: ReceiptNote): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: STATE_VERIFY,
    words,
    summary: `${what} — a public constant on the TroveManager (${getter}), chain-verified. Fixed for the life of the protocol.`,
    contract: TROVE_MANAGER,
    via: `TroveManager.${getter} · ÷10^18 (chain-verified constant)`,
  };
}

/** The figure a sentence on a liquidated Trove's owner prints: the LUSD
 *  received, repaid, kept, or repaid beyond what was received. */
export type OwnerFigure = "received" | "repaid" | "kept" | "extra";

const OWNER_FIGURE: Record<OwnerFigure, { words: ReceiptNote; summary: string; formula: string }> = {
  received: {
    words: V1_TROVE_NOTES.ownerReceived,
    summary: "LUSD received. The LUSD the Trove's opening and borrows minted to its owner.",
    formula: "Σ LUSD received",
  },
  repaid: {
    words: V1_TROVE_NOTES.ownerRepaid,
    summary: "LUSD repaid. The LUSD repaid to the Trove over its life.",
    formula: "Σ LUSD repaid",
  },
  kept: {
    words: V1_TROVE_NOTES.ownerKept,
    summary: "LUSD kept. The LUSD the Trove's opening and borrows minted to its owner, less the LUSD repaid to it.",
    formula: "LUSD received − LUSD repaid",
  },
  extra: {
    words: V1_TROVE_NOTES.ownerExtra,
    summary:
      "LUSD repaid beyond what was received. The LUSD repaid to the Trove, less the LUSD its opening and borrows minted to its owner.",
    formula: "LUSD repaid − LUSD received",
  },
};

export const ownerKeptProv = (what: OwnerFigure, received: string, repaid: string): Provenance => ({
  kind: "derived",
  via: "added up across the Trove's events",
  ...OWNER_FIGURE[what],
  inputs: [
    ...(what === "repaid"
      ? []
      : [
          {
            label: "LUSD received",
            value: received,
            kind: "chain" as const,
            pclass: "indexed" as const,
            note: "LUSD Transfer logs",
          },
        ]),
    ...(what === "received"
      ? []
      : [
          {
            label: "LUSD repaid",
            value: repaid,
            kind: "chain" as const,
            pclass: "indexed" as const,
            note: "TroveUpdated",
          },
        ]),
  ],
});

/** The ETH price at which this Trove's ratio hits the 110% minimum — the
 *  liquidation equation rearranged for price: debt × MCR ÷ collateral, every
 *  input a chain read at the same block. */
export function liquidationPriceProv(ops?: {
  debt?: number;
  coll?: number;
  recoveryMode?: boolean;
  /** How far the price can fall to it, as the figure's tip states it. */
  fall?: { price: string; drop: string; stale: boolean };
}): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: STATE_VERIFY,
    words: ops?.recoveryMode ? V1_TROVE_NOTES.liquidationPriceInRecovery : V1_TROVE_NOTES.liquidationPrice,
    summary:
      "Liquidation price — the ETH price at which this Trove's collateral ratio reaches the 110% minimum, from the protocol's own liquidation equation rearranged for price. Every input is a chain read at the same block (entire debt/collateral, the MCR constant).",
    contract: TROVE_MANAGER,
    via: `${CHAIN_VIA} · derived from getEntireDebtAndColl @ head + MCR`,
    formula: "entire debt × MCR ÷ entire collateral",
    inputs: [
      {
        label: "entire debt",
        value: ops?.debt != null ? String(ops.debt) : undefined,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
      {
        label: "entire collateral",
        value: ops?.coll != null ? String(ops.coll) : undefined,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
      { label: "MCR", value: "1.10", kind: "chain", pclass: "state", note: "TroveManager.MCR constant" },
      ...(ops?.fall
        ? [
            {
              label: "ETH price",
              value: ops.fall.price,
              kind: "chain" as const,
              pclass: "oracle" as const,
              note: ops.fall.stale
                ? "PriceFeed.lastGoodPrice, the last fetchPrice result @ head"
                : "PriceFeed.fetchPrice @ head",
            },
            {
              label: "1 − liquidation price ÷ ETH price",
              value: ops.fall.drop,
              kind: "derived" as const,
              step: true as const,
            },
          ]
        : []),
    ],
  };
}

/** LUSD the Trove could still draw before its ratio hits the active minimum
 *  (110%, or 150% while the system is in recovery mode) — the ratio equation
 *  rearranged for debt, every input a chain read at the same block. */
export function borrowHeadroomProv(
  threshold: string,
  vals: { coll: number; price: number; debt: number; stale?: boolean; recoveryMode: boolean },
): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: STATE_VERIFY,
    words: vals.recoveryMode ? V1_TROVE_NOTES.roomToBorrowInRecovery : V1_TROVE_NOTES.roomToBorrow,
    summary: `Borrowing headroom — the additional LUSD this Trove could owe before its collateral ratio falls to the ${threshold} minimum, from the ratio equation rearranged for debt. Every input is a chain read at the same block (entire collateral, the PriceFeed price, the ratio constant). A ceiling, not an offer — the one-time borrowing fee adds to any new draw.`,
    contract: TROVE_MANAGER,
    via: `${CHAIN_VIA} · derived from getEntireDebtAndColl + PriceFeed @ head`,
    formula: `max(0, entire collateral × price ÷ ${threshold} − entire debt)`,
    inputs: [
      {
        label: "entire collateral",
        value: `${formatExact(vals.coll)} ETH`,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
      {
        label: "price",
        value: `$${formatExact(vals.price)}`,
        kind: "chain",
        pclass: "oracle",
        note: vals.stale ? "PriceFeed.lastGoodPrice @ head" : "PriceFeed.fetchPrice @ head",
      },
      {
        label: "entire debt",
        value: `${formatExact(vals.debt)} LUSD`,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
    ],
  };
}

/** The system's total collateral ratio at the live read's block. */
export function totalRatioProv(): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    verify: STATE_VERIFY,
    words: V1_TROVE_NOTES.totalRatio,
    summary:
      "Total collateral ratio — read from the TroveManager at the latest block (getTCR(price)). System-wide protocol state, not this Trove's own.",
    contract: TROVE_MANAGER,
    via: `${CHAIN_VIA} · TroveManager.getTCR(price) @ head`,
  };
}

/** The runway fraction — debt in front restated against the whole queue. */
export function queueShareProv(vals: { debtInFront: number; queueTotal: number }): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: STATE_VERIFY,
    words: V1_TROVE_NOTES.shareInFront,
    summary:
      "Share of the redemption queue in front of this Trove — debt in front ÷ the total recorded debt across the protocol's own SortedTroves list, both summed from the same MultiTroveGetter sweep at the same block. This is the redemption runway's fill: redemptions repay from the front of the queue (lowest collateral ratio first), so a larger share is a longer runway before they reach this Trove.",
    contract: MULTI_TROVE_GETTER,
    via: `${CHAIN_VIA} · MultiTroveGetter sweep of SortedTroves @ head · derived ratio`,
    formula: "debt in front ÷ queue total",
    inputs: [
      {
        label: "debt in front",
        value: `${formatExact(vals.debtInFront)} LUSD`,
        kind: "chain-derived",
        pclass: "state",
        note: "Σ debt below this Trove",
      },
      {
        label: "queue total",
        value: `${formatExact(vals.queueTotal)} LUSD`,
        kind: "chain-derived",
        pclass: "state",
        note: "Σ debt of the whole list",
      },
    ],
  };
}

/** The LUSD owed by the Troves a redemption reaches before this one; `troves`,
 *  how many the sum adds. */
export function debtInFrontProv(troves: number | null): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: STATE_VERIFY,
    words: V1_TROVE_NOTES.debtInFront,
    summary:
      "Debt in front of this Trove in the redemption queue — the recorded LUSD debt of every Trove below it in the protocol's SortedTroves list (lowest collateral ratio first), summed from one MultiTroveGetter sweep at the latest block.",
    contract: MULTI_TROVE_GETTER,
    via: `${CHAIN_VIA} · MultiTroveGetter sweep of SortedTroves @ head · Σ recorded debt below this Trove · ÷10^18`,
    formula: "Σ recorded debt of the Troves with a lower collateral ratio",
    inputs: sumRows({ events: troves, of: "Troves", within: "one read of the list" }),
  };
}

/** How many Troves a redemption reaches before this one. */
export function trovesAheadProv(troves: number): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: STATE_VERIFY,
    words: V1_TROVE_NOTES.trovesInFront,
    summary:
      "Troves in front of this one in the redemption queue — the count of Troves below it in the protocol's SortedTroves list (lowest collateral ratio first), from the same MultiTroveGetter sweep at the latest block.",
    contract: MULTI_TROVE_GETTER,
    via: `${CHAIN_VIA} · MultiTroveGetter sweep of SortedTroves @ head · count below this Trove`,
    formula: "count(Troves with a lower collateral ratio)",
    inputs: sumRows({ events: troves, of: "Troves", within: "one read of the list" }),
  };
}

/** The collateral's worth in USD at the protocol's price. */
export function collateralUsdProv(coll: number, price: number, stale = false): Provenance {
  const read = stale ? "PriceFeed.lastGoodPrice" : "PriceFeed.fetchPrice";
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: STATE_VERIFY,
    words: stale ? V1_TROVE_NOTES.collateralUsdStored : TROVE_NOTES.collateralUsd,
    summary: stale
      ? `Collateral value in USD — the Trove's entire ETH collateral times the PriceFeed's lastGoodPrice (the fetchPrice simulation failed) at the latest block, as the rows show them, ${toTheCent(coll, price)}.`
      : `Collateral value in USD — the Trove's entire ETH collateral times the PriceFeed price that liquidation and redemption use at the latest block, as the rows show them, ${toTheCent(coll, price)}.`,
    contract: PRICE_FEED,
    via: `${CHAIN_VIA} · getEntireDebtAndColl × ${read} @ head`,
    formula: "entire collateral × ETH price",
    inputs: [
      {
        label: "entire collateral",
        value: `${amountText(coll)} ETH`,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
      {
        label: "ETH price",
        value: priceText(price),
        kind: "chain",
        pclass: "oracle",
        note: stale ? "PriceFeed.lastGoodPrice, the last fetchPrice result @ head" : "PriceFeed.fetchPrice @ head",
      },
    ],
  };
}

/** The debt in USD at LUSD's $1 face. */
export function debtUsdProv(debt: number): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    verify: STATE_VERIFY,
    words: TROVE_NOTES.debtUsd,
    summary:
      "Debt value in USD — the LUSD debt at its $1 face: the protocol redeems LUSD for $1 of ETH, and the card states no market price for it.",
    contract: TROVE_MANAGER,
    via: `${CHAIN_VIA} · getEntireDebtAndColl @ head × $1`,
    formula: "entire debt × $1",
    inputs: [
      {
        label: "entire debt",
        value: `${debt} LUSD`,
        kind: "chain",
        pclass: "state",
        note: "getEntireDebtAndColl @ head",
      },
      { label: "face", value: "$1", kind: "derived", definition: true, note: "LUSD redeems at $1" },
    ],
  };
}

// ── The system lane — /api/chain/liquity-v1/system ───────────────────────────
//
// The protocol view's builders: the same singleton contracts, read for the
// whole system at one head block rather than for one Trove. Each names the
// system route in `via`, so a receipt says which request delivered the figure.
//
// V1's shape drives the vocabulary here. There are no branches to compare and
// no user-set rates: redemptions take the LOWEST COLLATERAL RATIO first, so a
// Trove's queue position is an outcome (price × its own collateral), not a
// choice — and the only rate-like quantities are protocol-wide, decaying from
// one shared base rate. The V2 family's "a higher rate buys a later place"
// simply has no counterpart, and these summaries say so rather than borrowing
// the phrasing.

const SYSTEM_VIA = "GET /api/chain/liquity-v1/system";

/** A system-wide aggregate or verdict on the system lane — total collateral /
 *  debt, the TCR, the recovery-mode flag, the open-Trove count. */
export function systemLaneProv(what: string, call: string, words: ReceiptNote, note?: string): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: words,
    verify: STATE_VERIFY,
    summary: `${what} — read from the TroveManager at the latest block (${call}). System-wide protocol state${note ? `. ${note}` : ", not any one Trove's"}.`,
    contract: TROVE_MANAGER,
    via: `${SYSTEM_VIA} · TroveManager.${call} @ head`,
  };
}

/** The protocol's own ETH:USD price on the system lane. */
export function systemPriceProv(stale: boolean): Provenance {
  return {
    kind: "chain",
    pclass: "oracle",
    words: stale ? V1_TROVE_NOTES.ethPriceStored : V1_TROVE_NOTES.ethPrice,
    verify: STATE_VERIFY,
    summary: stale
      ? "ETH price in USD — the PriceFeed's lastGoodPrice: the last value a user operation fetched (the live fetchPrice simulation failed on this read). Treat it as the protocol's most recent price, not this block's."
      : "ETH price in USD — the protocol's own PriceFeed.fetchPrice() simulated at the latest block: the exact price Liquity's liquidation and redemption paths would use this block (Chainlink, with a Tellor fallback, selected by the protocol's own logic — not a market-price cache). Every ratio on this page is measured at it.",
    contract: PRICE_FEED,
    via: `${SYSTEM_VIA} · PriceFeed.${stale ? "lastGoodPrice" : "fetchPrice"} @ head · ÷10^18`,
  };
}

/** The system's total collateral ratio — the TroveManager's own getTCR at its
 *  own price, and the quantity recovery mode turns on. */
export function systemTcrProv(): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: V1_TROVE_NOTES.totalRatio,
    verify: STATE_VERIFY,
    summary:
      "Total collateral ratio — TroveManager.getTCR at the protocol's own price, computed by the contract itself: the entire system's collateral value against its entire LUSD debt. Below the 150% critical ratio the system enters recovery mode, where the liquidation line rises from 110% to the TCR itself and borrowing is restricted.",
    contract: TROVE_MANAGER,
    via: `${SYSTEM_VIA} · TroveManager.getTCR(price) @ head · ÷10^18`,
    inputs: [
      { label: "price", kind: "chain", pclass: "oracle", note: "PriceFeed.fetchPrice @ head" },
      {
        label: "system coll / debt",
        kind: "chain",
        pclass: "state",
        note: "getEntireSystemColl / getEntireSystemDebt",
      },
    ],
  };
}

/** The shared base rate — V1's one rate-like protocol quantity. */
export function baseRateProv(): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: V1_SYSTEM_NOTES.baseRate,
    verify: STATE_VERIFY,
    summary:
      "The baseRate — TroveManager.baseRate at the latest block. Liquity V1 has no per-Trove interest rate: this single protocol-wide value is what both fees derive from. Redeeming raises it (in proportion to how much of the supply was redeemed) and time decays it back toward zero, so it reads as a measure of recent redemption pressure rather than a price anyone sets.",
    contract: TROVE_MANAGER,
    via: `${SYSTEM_VIA} · TroveManager.baseRate @ head · ÷10^18`,
  };
}

/** A current fee rate with decay applied, on the system lane. */
export function systemFeeRateProv(what: string, call: string, words: ReceiptNote): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: words,
    verify: STATE_VERIFY,
    summary: `${what} — TroveManager.${call} at the latest block: the contract's own current rate (the shared baseRate with time decay applied). A one-time fee, not an ongoing interest rate — V1 charges no interest.`,
    contract: TROVE_MANAGER,
    via: `${SYSTEM_VIA} · TroveManager.${call} @ head · ÷10^18`,
  };
}

/** The Stability Pool's LUSD — the liquidation backstop's depth. */
export function stabilityPoolProv(): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: V1_SYSTEM_NOTES.poolDeposits,
    verify: STATE_VERIFY,
    summary:
      "LUSD in the Stability Pool — StabilityPool.getTotalLUSDDeposits at the latest block. This is the protocol's first line against liquidations: a liquidated Trove's debt is cleared against these deposits and its ETH handed to the depositors. What the pool can't absorb is redistributed to the remaining Troves instead, which is why its depth is a system fact and not a depositor's private one.",
    contract: STABILITY_POOL,
    via: `${SYSTEM_VIA} · StabilityPool.getTotalLUSDDeposits @ head · ÷10^18`,
  };
}

/** SP depth against system debt — the absorption headroom. */
export function spCoverageProv(vals: { deposits: number; debt: number }): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: V1_SYSTEM_NOTES.poolCover,
    verify: STATE_VERIFY,
    summary:
      "Share of the system's debt the Stability Pool could absorb — pool deposits ÷ entire system debt, both read at the same block. Not a prediction: liquidations arrive one Trove at a time and only ever need to absorb the ones below the minimum ratio. It states how deep the backstop is against the whole book, which is the bound on how much could ever be redistributed to other Troves instead.",
    contract: STABILITY_POOL,
    via: `${SYSTEM_VIA} · derived ratio`,
    formula: "Stability Pool deposits ÷ entire system debt",
    inputs: [
      {
        label: "Stability Pool deposits",
        value: `${formatExact(vals.deposits)} LUSD`,
        kind: "chain",
        pclass: "state",
        note: "getTotalLUSDDeposits @ head",
      },
      {
        label: "entire system debt",
        value: `${formatExact(vals.debt)} LUSD`,
        kind: "chain",
        pclass: "state",
        note: "getEntireSystemDebt @ head",
      },
    ],
  };
}

/** The queue's order — the protocol's own sorted list, read as redemption
 *  order. V1's ordering key is the collateral ratio, not a user-set rate. */
export function queueOrderProv(): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: V1_SYSTEM_NOTES.queueLength,
    verify: STATE_VERIFY,
    summary:
      "The redemption order — the protocol's OWN SortedTroves list, swept through MultiTroveGetter at the latest block. The contract keeps it in descending collateral ratio and redemptions take the LOWEST first, so the queue is shown reversed: front (redeemed first) at the top. The order is the protocol's. Unlike Liquity V2 and its forks, nothing about this position is chosen — a Trove's place is its collateral ratio, which the ETH price moves.",
    contract: MULTI_TROVE_GETTER,
    via: `${SYSTEM_VIA} · MultiTroveGetter sweep of SortedTroves @ head (reversed to redemption order)`,
  };
}

/** One queued Trove's ICR — the CONTRACT's own, at the same price. */
export function queueIcrProv(): Provenance {
  return {
    kind: "chain",
    pclass: "state",
    words: V1_SYSTEM_NOTES.lowestRatio,
    verify: STATE_VERIFY,
    summary:
      "Collateral ratio — TroveManager.getCurrentICR for this Trove at the protocol's own price, computed by the contract itself (not client arithmetic), at the same block as the rest of the queue. This is both the figure the liquidation path checks against the 110% minimum and the Trove's place in the redemption queue.",
    contract: TROVE_MANAGER,
    via: `${SYSTEM_VIA} · TroveManager.getCurrentICR(borrower, price) @ head · ÷10^18`,
  };
}

/** The whole queue's debt — what a redemption would have to consume to reach
 *  the back of it. */
export function queueDebtTotalProv(troves: number): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: V1_SYSTEM_NOTES.queueDebt,
    verify: STATE_VERIFY,
    summary:
      "The whole queue's LUSD debt — every Trove in the protocol's own sorted list, summed from one MultiTroveGetter sweep at the latest block. This is what a redemption would have to consume to reach the back of the queue. RECORDED debt, not entire: pending redistribution rewards from earlier liquidations aren't applied to swept entries (they land on a Trove's next operation), so a Trove's own page — which reads getEntireDebtAndColl — can state a slightly larger figure than its share of this one. Both are the chain's; they answer different questions.",
    contract: MULTI_TROVE_GETTER,
    via: `${SYSTEM_VIA} · MultiTroveGetter sweep @ head · Σ recorded debt · ÷10^18`,
    formula: "Σ recorded debt across the sorted list",
    inputs: sumRows({ events: troves, of: "Troves", within: "one read of the list" }),
  };
}

/** How many of the listed Troves (`troves`) are below the 110% minimum right now. */
export function queueBelowMinimumProv(troves: number): Provenance {
  return {
    kind: "chain-derived",
    pclass: "state",
    words: V1_SYSTEM_NOTES.belowMinimum,
    verify: STATE_VERIFY,
    summary:
      "Troves below the 110% minimum — how many in the protocol's own sorted list sit under its minimum collateral ratio at its own price. The contract's own comparison, counted over EVERY listed Trove rather than inferred from where the queue's order breaks: each ICR is TroveManager.getCurrentICR at the same block and price as the rest of this page. Below the minimum means liquidatable now, by anyone — a fact about the contract's threshold.",
    contract: TROVE_MANAGER,
    via: `${SYSTEM_VIA} · count of TroveManager.getCurrentICR(borrower, price) < MCR @ head`,
    rule: "how many Troves in the sorted list have an ICR below 110%",
    inputs: [
      { label: "Troves in the sorted list", value: troves.toLocaleString("en-US"), kind: "chain", pclass: "state" },
      {
        label: "each Trove's ICR",
        value: "compared with 110%",
        kind: "chain",
        pclass: "state",
        note: "TroveManager.getCurrentICR at the same block and price",
      },
    ],
  };
}
