// Compound V3's price wording (ui-jobs 743), for every deployment: the card,
// the wallet strips and /wallet. Every price is a Comet's getPrice at its read's block; the WETH
// Comet quotes in ETH, so its price composes with WETH in dollars.

import { formatDate } from "@/lib/date";
import { priceText } from "@/lib/shared/shown-usd";

const at = (block: number | null | undefined) => (block != null ? ` at block ${block.toLocaleString("en-US")}` : "");

/** A USD-quoted Comet's price; `block` where the receipt names a block per row. */
export const cometPriceNote = (comet: string, block?: number | null): string =>
  `${comet}'s getPrice, in dollars${at(block)}`;

/** A Lifetime flows leg's price (ui-jobs 743): the Comet's getPrice (an
 *  ETH-quoted Comet's composed with WETH/USD at the same block) at the
 *  leg's block; a liquidation's AbsorbCollateral usdValue over its amount;
 *  or the nearest read's, both blocks named. */
export function cometFlowPriceNote(o: {
  comet: string;
  priceBlock: number;
  eventBlock: number;
  /** An ETH-quoted Comet's two factors, each shown in the note. */
  factor?: { price: number; ethUsd: number } | null;
  /** Another block's price, where the event's was asked for: why, and the UTC
   *  day of the price (`close`: the stored one at its end). */
  near?: { why: CometWhy; symbol: string; day: number; close?: true };
}): string {
  const read = o.factor
    ? cometComposedPriceNote({
        comet: o.comet,
        ethPrice: o.factor.price,
        ethUsd: o.factor.ethUsd,
        wethFrom: "the Comet's WETH feed at the same block",
      })
    : `${o.comet}'s getPrice, in dollars`;
  if (o.near) {
    const { why, symbol, day, close } = o.near;
    const on = formatDate(day * 86_400);
    const missing = cometMissing(o.comet, symbol, why);
    return `${missing.replace(/^the /, "The ")}: ${read}, price at block ${o.priceBlock.toLocaleString("en-US")}${close ? `, the close of ${on}` : ` on ${on}, the nearest read`}; this event is at block ${o.eventBlock.toLocaleString("en-US")}`;
  }
  return o.priceBlock === o.eventBlock
    ? `${read}${at(o.eventBlock)}`
    : `${read}, price at block ${o.priceBlock.toLocaleString("en-US")}, the nearest read; this event is at block ${o.eventBlock.toLocaleString("en-US")}`;
}

/** Why an event has no price at its block: the Comet gave none, the read
 *  failed, or the page did not ask. */
export type CometWhy = "none" | "unread" | "unasked";
export const cometMissing = (comet: string, symbol: string, why: CometWhy): string =>
  why === "none"
    ? `${comet} gave no ${symbol} price at this block`
    : why === "unasked"
      ? `the page did not ask for the ${symbol} price at this block`
      : `the ${symbol} price at this block was not read`;
/** The same where there is none near it either. */
export const cometMissingNear = (comet: string, symbol: string, why: CometWhy, near: string): string =>
  `${cometMissing(comet, symbol, why)}, ${why === "unasked" ? "and read none" : "nor"} ${near}`;

/** An absorb's collateral leg: the dollars its AbsorbCollateral log states. */
export const cometAbsorbValueNote = (block: number): string =>
  `usdValue in the AbsorbCollateral log, block ${block.toLocaleString("en-US")}`;

/** The ETH-quoted Comet's composed price: its getPrice in ETH times WETH in
 *  dollars, each as shown. `wethFrom` says where the WETH leg was read. */
export function cometComposedPriceNote(o: {
  comet: string;
  ethPrice: number;
  ethUsd: number;
  wethFrom: string;
  block?: number | null;
}): string {
  return `${priceText(o.ethPrice).slice(1)} ETH (${o.comet}'s getPrice, in ETH${at(o.block)}) × ${priceText(o.ethUsd)} (WETH/USD, ${o.wethFrom})`;
}

/** Why a Comet has no dollar price: its getPrice answered zero, or it
 *  quotes in ETH and the read carries no WETH in dollars. */
export type CometUnpriced = { comet: string; why: "zero" | "conversion" };

/** Where a leg holds an unpriced Comet: the no-figure words, each cause named. */
export function cometNoPriceLine(unpriced: readonly CometUnpriced[]): string {
  const zero = unpriced.filter((u) => u.why === "zero").map((u) => u.comet);
  const conv = unpriced.filter((u) => u.why === "conversion").map((u) => u.comet);
  const parts = [
    zero.length ? `${zero.join(", ")}'s getPrice answered zero at this read` : null,
    conv.length
      ? `${conv.join(", ")} ${conv.length === 1 ? "quotes" : "quote"} in ETH and the read carries no WETH in dollars to convert at`
      : null,
  ].filter(Boolean);
  return `no dollar figure: ${parts.join("; ")}`;
}
