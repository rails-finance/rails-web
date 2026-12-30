// Liquity V1: a Trove life's redemptions, summed from its rows — the
// redemption outcome beside the Lifetime flows panel's heading and in the
// closed life's Explanation. The panel's flows are lib/liquity-v1/flows.ts.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isLiquityV1Event } from "@/lib/shared/types/event-shape";
import type { Provenance } from "@/components/shared/provenance";
import { fmtEth, fmtLusd, fmtUsd, redemptionSplit } from "@/lib/liquity-v1/event-figures";
import { V1_EVENT_NOTES } from "@/lib/liquity-v1/receipt-notes";

/** A Trove life's redemptions, from the rows that carry a price: the LUSD the
 *  redeemers paid in, the ETH taken from the Trove, and that ETH's value at each
 *  redemption's PriceFeed price. Null when there were none, or when a row is
 *  unpriced (a partial sum would state the wrong outcome). */
export interface LiquityV1RedemptionTotals {
  count: number;
  lusdRedeemed: number;
  ethTaken: number;
  ethValueAtRedemption: number;
  /** Reserves burned by full redemptions (LUSD). */
  reserveBurned: number;
  /** A full redemption's ETH taken is the LUSD redeemed over the PriceFeed price at its block: the page holds no
   *  CollSurplusPool read for it. */
  onBlockPrice: boolean;
}

/** The CollSurplusPool read the page holds for the life's closing transaction: its credit in wei. */
export interface LiquityV1SurplusCredit {
  tx: string;
  raw: string;
}

/** `surplus`, the read the card takes for the same transaction: a full redemption's ETH taken is the collateral less
 *  its credit, the split the card draws (`redemptionSplit`). */
export function liquityV1RedemptionTotals(
  events: BaseActivityEvent[] | undefined,
  epoch: number | null,
  surplus?: LiquityV1SurplusCredit | null,
): LiquityV1RedemptionTotals | null {
  if (!events) return null;
  const t: LiquityV1RedemptionTotals = {
    count: 0,
    lusdRedeemed: 0,
    ethTaken: 0,
    ethValueAtRedemption: 0,
    reserveBurned: 0,
    onBlockPrice: false,
  };
  for (const ev of events) {
    if (!isLiquityV1Event(ev)) continue;
    const ctx = ev.context.data;
    if (ctx.eventType !== "redemption") continue;
    if (epoch != null && ctx.epoch != null && ctx.epoch !== epoch) continue;
    const read = surplus && ev.txHash?.toLowerCase() === surplus.tx.toLowerCase() ? surplus.raw : null;
    const split = redemptionSplit(ctx, read);
    if (!split) return null;
    if (split.ethFrom === "price") t.onBlockPrice = true;
    t.count += 1;
    t.lusdRedeemed += split.lusdRedeemed;
    t.ethTaken += split.ethToRedeemer;
    t.ethValueAtRedemption += split.ethToRedeemer * split.price;
    t.reserveBurned += split.reserveBurned;
  }
  return t.count > 0 ? t : null;
}

/** Where the page holds no CollSurplusPool read for a full redemption, its ETH taken is the price-path figure the
 *  card's receipt states before the read lands (lib/liquity-v1/event-provenance.ts, `redemptionLegProv`). */
export const ON_BLOCK_PRICE =
  " The full redemption's figure is the LUSD redeemed divided by the PriceFeed price at its block.";

/** The redemption net outcome's figures and receipts: the net at each redemption's price, and at the latest
 *  block's price where the page has it (lib/liquity-v1/economics-explanation.tsx draws them). */
export function liquityV1RedemptionOutcomeProvs(
  t: LiquityV1RedemptionTotals,
  priceNow?: number | null,
  /** That price is the last one stored: the live read failed. */
  priceStale?: boolean,
): { netThen: number; netNow: number | null; thenProv: Provenance; nowProv: Provenance | null } {
  const onBlock = t.onBlockPrice ? ON_BLOCK_PRICE : "";
  const netThen = t.lusdRedeemed - t.ethValueAtRedemption;
  const thenProv: Provenance = {
    kind: "derived",
    words: V1_EVENT_NOTES.redemptionsNet,
    summary:
      "Redemption net outcome — the LUSD the redeemers paid in, counted at $1, less the ETH taken from the Trove valued at the PriceFeed price at each redemption's block." +
      onBlock,
    formula: "LUSD redeemed − ETH taken, at redemption prices",
    inputs: [
      { label: "LUSD redeemed", value: fmtLusd(t.lusdRedeemed), kind: "chain-derived" },
      {
        label: "ETH taken, at redemption prices",
        value: fmtUsd(t.ethValueAtRedemption),
        kind: "chain-derived",
        pclass: "oracle",
      },
    ],
  };
  const netNow = priceNow != null && priceNow > 0 ? t.lusdRedeemed - t.ethTaken * priceNow : null;
  const nowProv: Provenance | null =
    netNow != null
      ? {
          kind: "derived",
          words: priceStale ? V1_EVENT_NOTES.redemptionsNetStored : V1_EVENT_NOTES.redemptionsNetNow,
          summary:
            "Redemption net outcome at the latest block's price — the LUSD the redeemers paid in, counted at $1, less the ETH taken from the Trove valued at the PriceFeed price at the latest block." +
            onBlock,
          formula: "LUSD redeemed − ETH taken × price now",
          inputs: [
            { label: "LUSD redeemed", value: fmtLusd(t.lusdRedeemed), kind: "chain-derived" },
            { label: "ETH taken", value: fmtEth(t.ethTaken), kind: "chain-derived" },
            { label: "price now", value: fmtUsd(priceNow as number), kind: "chain", pclass: "oracle" },
          ],
        }
      : null;
  return { netThen, netNow, thenProv, nowProv };
}
