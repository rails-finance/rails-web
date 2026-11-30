// Polaris's price wording for its dollar receipts (ui-jobs 743): every price is
// the protocol's own chain read on Sepolia, named with its block; the dollars
// are test dollars, not real ones.

import { priceText } from "@/lib/shared/shown-usd";
import type { MedianiserState } from "./medianiser-state";

const blockText = (block: number | null | undefined): string =>
  block != null && block > 0 ? `at block ${block.toLocaleString("en-US")}` : "at a block this read does not name";

/** pETH in dollars: one composed row, the curve × the ETH/USD medianiser,
 *  each factor as shown. */
export function polarisPethUsdNote(o: { curve: number; ethUsd: number; block: number | null | undefined }): string {
  return `${priceText(o.curve).slice(1)} ETH (the bonding curve's currentPrice(), pETH in ETH) × ${priceText(o.ethUsd)} (ETH/USD, the medianiser's previewExternalPrice()), ${blockText(o.block)}`;
}

/** The XAU/USD medianiser answering lastGoodPrice, its fallback (ui-jobs
 *  921): every head-read note that names the medianiser says so while its
 *  state is "fallback". */
export const POLARIS_XAU_FALLBACK = "the XAU/USD medianiser's last accepted price";
export const POLARIS_XAU_NO_LIVE = "none of its oracles is live";

/** What a medianiser's price is, by its live oracles, as a sentence for a
 *  receipt's summary; empty when unknown (a median is claimed only with all
 *  three live). */
export function medianiserStateSentence(state: MedianiserState | null | undefined): string {
  switch (state) {
    case "median":
      return "All three of its oracles are live, so it answers their median.";
    case "first-of-two":
      return "Two of its oracles are live, so it answers the first of them.";
    case "first-of-one":
      return "One of its oracles is live, so it answers that oracle's price.";
    case "fallback":
      return "None of its oracles is live, so it answers the last price it accepted.";
    default:
      return "";
  }
}

/** Gold in dollars: the XAU/USD medianiser. `state` is the head read's; an
 *  at-block note leaves it out. */
export const polarisXauNote = (block: number | null | undefined, state?: MedianiserState | null): string =>
  state === "fallback"
    ? `XAU/USD, the medianiser's last accepted price, ${blockText(block)}, as ${POLARIS_XAU_NO_LIVE}`
    : `XAU/USD, the medianiser's previewExternalPrice(), ${blockText(block)}`;

/** USDp at its dollar: the market's feed prices pETH in USDp as the curve ×
 *  ETH/USD, so one USDp is a dollar by construction. */
export const POLARIS_USDP_FACE = "$1 a USDp, by construction of the market's feed";

/** The market's feed price for pETH in its debt unit. */
export const polarisFeedPriceNote = (stable: string, block: number | null | undefined): string =>
  `pETH in ${stable}, the market's PriceFeed previewPrice(), ${blockText(block)}`;

/** Every Polaris dollar is Sepolia's. */
export const POLARIS_TEST_DOLLAR = "Sepolia testnet figures: a test dollar, not a real one.";
