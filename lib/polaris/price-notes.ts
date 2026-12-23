// Polaris's price wording for its dollar receipts (ui-jobs 743): every price is
// the protocol's own chain read on Sepolia, named with its block; the dollars
// are test dollars, not real ones.

import { priceText } from "@/lib/shared/shown-usd";
import type { MedianiserState } from "./medianiser-state";

const blockText = (block: number | null | undefined): string =>
  block != null && block > 0 ? `at block ${block.toLocaleString("en-US")}` : "at a block this read does not name";

/** A medianiser answering lastGoodPrice, its fallback (ui-jobs 921): every
 *  head-read note that names the medianiser says so while its state is
 *  "fallback". `isLive` is each oracle slot's configured flag, so the words
 *  are "flagged live". */
export const POLARIS_XAU_FALLBACK = "the XAU/USD medianiser's last accepted price";
export const POLARIS_ETH_FALLBACK = "the ETH/USD medianiser's last accepted price";
export const POLARIS_NO_LIVE = "none of the medianiser's oracles is flagged live";

/** The suffix a since-last-touch leg's note takes when the medianiser
 *  answers its last accepted price at the head block; empty otherwise. */
export function polarisHeadFallbackNote(which: "eth" | "xau", state: MedianiserState | null | undefined): string {
  if (state !== "fallback") return "";
  return `; at the head block it is ${which === "eth" ? POLARIS_ETH_FALLBACK : POLARIS_XAU_FALLBACK}; ${POLARIS_NO_LIVE}`;
}

/** What a figure at a stored price says of the medianiser behind it: nothing
 *  while an oracle was flagged live at the price's block (`live` counts them),
 *  that it may be the last accepted price where the count was not stored. */
export function polarisStoredFallbackNote(which: "eth" | "xau", live: number | null | undefined): string {
  if (live != null && live > 0) return "";
  const words = which === "eth" ? POLARIS_ETH_FALLBACK : POLARIS_XAU_FALLBACK;
  return live === 0 ? ` It uses ${words}; ${POLARIS_NO_LIVE}.` : ` It may use ${words}.`;
}

/** pETH in dollars: one composed row, the curve × the ETH/USD medianiser,
 *  each factor as shown. `ethState` is the head read's; an at-block note
 *  leaves it out. */
export function polarisPethUsdNote(o: {
  curve: number;
  ethUsd: number;
  block: number | null | undefined;
  ethState?: MedianiserState | null;
}): string {
  const fallback = o.ethState === "fallback";
  return `${priceText(o.curve).slice(1)} ETH (the bonding curve's currentPrice(), pETH in ETH) × ${priceText(o.ethUsd)} (ETH/USD, the medianiser's ${fallback ? "last accepted price" : "previewExternalPrice()"}), ${blockText(o.block)}${fallback ? `; ${POLARIS_NO_LIVE}` : ""}`;
}

/** How many of a medianiser's oracles are flagged live, as a sentence for a
 *  receipt's summary; empty when unknown. The flag is configuration: a
 *  flagged oracle with a stale price is skipped, so only "none" states what
 *  the medianiser answers. */
export function medianiserStateSentence(state: MedianiserState | null | undefined): string {
  switch (state) {
    case "median":
      return "All three of its oracles are flagged live.";
    case "first-of-two":
      return "Two of its three oracles are flagged live.";
    case "first-of-one":
      return "One of its three oracles is flagged live.";
    case "fallback":
      return "None of its oracles is flagged live, so it answers its last accepted price.";
    default:
      return "";
  }
}

/** Gold in dollars: the XAU/USD medianiser. `state` is the head read's; an
 *  at-block note leaves it out. */
export const polarisXauNote = (block: number | null | undefined, state?: MedianiserState | null): string =>
  state === "fallback"
    ? `XAU/USD, the medianiser's last accepted price, ${blockText(block)}; ${POLARIS_NO_LIVE}`
    : `XAU/USD, the medianiser's previewExternalPrice(), ${blockText(block)}`;

/** USDp at its dollar: the market's feed prices pETH in USDp as the curve ×
 *  ETH/USD, so one USDp is a dollar by construction. */
export const POLARIS_USDP_FACE = "$1 a USDp, by construction of the market's feed";

/** The market's feed price for pETH in its debt unit. */
export const polarisFeedPriceNote = (stable: string, block: number | null | undefined): string =>
  `pETH in ${stable}, the market's PriceFeed previewPrice(), ${blockText(block)}`;

/** Every Polaris dollar is Sepolia's. */
export const POLARIS_TEST_DOLLAR = "Sepolia testnet figures: a test dollar, not a real one.";
