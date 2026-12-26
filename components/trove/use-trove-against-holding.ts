"use client";

// The Trove against keeping its tokens, at today's prices
// (lib/liquity/against-holding.ts): over the whole history, with the live
// read's balances on an open Trove. The full page's Lifetime flows panel and
// the first view read the one figure.

import { useMemo } from "react";
import type { TroveStateData } from "@/types/api/troveState";
import type { OraclePricesData } from "@/types/api/oracle";
import type { LiquityFlowEvent } from "@/lib/shared/liquity-flows";
import type { BoldPriceState } from "@/lib/liquity-v2/use-bold-price";
import { liquityV2BoldPriceNote, liquityV2PriceNote } from "@/lib/liquity-v2/price-notes";
import { debtFacePrice, liquityAgainstHolding, liquityNoBlockNote } from "@/lib/liquity/against-holding";

/** A wei figure in whole tokens, from its raw read where it is one; else
 *  the formatted figure. */
export const wadOf = (raw: string | null | undefined, formatted: number): number => {
  const n = raw != null && /^\d+$/.test(raw) ? Number(raw) / 1e18 : Number.NaN;
  return Number.isFinite(n) ? n : formatted;
};

/** Liquity V2's gas compensation: 0.0375 WETH into the GasPool at the
 *  opening, back at the close, the liquidator's at a liquidation
 *  (Constants.sol `ETH_GAS_COMPENSATION`). */
const V2_GAS_COMP_WETH = 0.0375;

export function useTroveAgainstHolding({
  holding,
  flowsDone,
  prices,
  collSymbol,
  debtSymbol,
  flowEvents,
  closed,
  liveState,
  surplusClaimed,
  batched,
  shutDown = false,
}: {
  holding: { ownerChanged: boolean; bold: BoldPriceState | null } | null | undefined;
  /** The page holds the Trove's whole history. */
  flowsDone: boolean;
  prices: OraclePricesData | undefined;
  collSymbol: string;
  debtSymbol: string;
  flowEvents: readonly LiquityFlowEvent[];
  closed: boolean;
  liveState: TroveStateData | undefined;
  surplusClaimed: boolean;
  batched: boolean;
  /** The branch is shut down: the overview weighs the Trove at its contract's
   *  price, so the receipt says these are the market's. */
  shutDown?: boolean;
}) {
  return useMemo(() => {
    if (!holding || !flowsDone) return null;
    // BOLD at the Curve pool's price the page reads at head; its $1 face
    // where the page makes no head read or the read failed. Not while it reads.
    const bold = holding.bold;
    if (bold?.state === "loading") return null;
    const p = prices?.[collSymbol.toLowerCase() as keyof OraclePricesData];
    const weth = prices?.weth;
    // The collateral route names no block or time: read with this page.
    const priced = (usd: number | undefined, note: string) =>
      usd != null && usd > 0
        ? { usd, note: liquityNoBlockNote(shutDown ? `the market's price, ${note}` : note) }
        : null;
    // The live read's figures are the chain's raws: one that does not parse
    // gives no line.
    try {
      return liquityAgainstHolding({
        events: flowEvents,
        collSymbol,
        debtSymbol,
        open: !closed,
        live: liveState
          ? {
              coll: wadOf(liveState.collateral.entireRaw, liveState.collateral.entire),
              debt: wadOf(liveState.debt.entireRaw, liveState.debt.entire),
              collRedist: wadOf(liveState.collateral.redistGainRaw, liveState.collateral.redistGain),
              debtRecorded: wadOf(liveState.debt.recordedRaw, liveState.debt.recorded),
              batched,
              ...(liveState.debt.batchDebtSharesRaw != null ? { batchShares: liveState.debt.batchDebtSharesRaw } : {}),
            }
          : null,
        collPrice: priced(p, liquityV2PriceNote(collSymbol)),
        debtPrice:
          bold?.state === "ok"
            ? { usd: bold.price, note: liquityV2BoldPriceNote(bold.read.blockNumber) }
            : debtFacePrice(debtSymbol, bold == null ? "unread" : bold.state === "no-pool" ? "no-pool" : "failed"),
        surplusClaimed,
        gasComp: { symbol: "WETH", amount: V2_GAS_COMP_WETH, price: priced(weth, liquityV2PriceNote("WETH")) },
        ownerChanged: holding.ownerChanged,
        pricedAt: "page",
      });
    } catch {
      return null;
    }
  }, [
    holding,
    flowsDone,
    prices,
    collSymbol,
    debtSymbol,
    flowEvents,
    closed,
    liveState,
    surplusClaimed,
    batched,
    shutDown,
  ]);
}
