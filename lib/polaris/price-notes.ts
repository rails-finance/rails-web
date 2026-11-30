// Polaris's price wording for its dollar receipts (ui-jobs 743): every price is
// the protocol's own chain read on Sepolia, named with its block; the dollars
// are test dollars, not real ones.

import { priceText } from "@/lib/shared/shown-usd";

const blockText = (block: number | null | undefined): string =>
  block != null && block > 0 ? `at block ${block.toLocaleString("en-US")}` : "at a block this read does not name";

/** pETH in dollars: one composed row, the curve × the ETH/USD medianiser,
 *  each factor as shown. */
export function polarisPethUsdNote(o: { curve: number; ethUsd: number; block: number | null | undefined }): string {
  return `${priceText(o.curve).slice(1)} ETH (the bonding curve's currentPrice(), pETH in ETH) × ${priceText(o.ethUsd)} (ETH/USD, the medianiser's previewExternalPrice()), ${blockText(o.block)}`;
}

/** The XAU/USD medianiser answering its fallback (ui-jobs 921): every note
 *  that names the medianiser says so while `xauFallback` is true. */
export const POLARIS_XAU_FALLBACK = "the XAU/USD medianiser's fallback price (lastGoodPrice)";
export const POLARIS_XAU_NO_LIVE = "none of its oracles is live";

/** Gold in dollars: the XAU/USD medianiser. `fallback` is the head read's
 *  flag; an at-block note leaves it out. */
export const polarisXauNote = (block: number | null | undefined, fallback?: boolean | null): string =>
  fallback === true
    ? `XAU/USD, the medianiser's fallback price (lastGoodPrice), ${blockText(block)}: ${POLARIS_XAU_NO_LIVE}`
    : `XAU/USD, the medianiser's previewExternalPrice(), ${blockText(block)}`;

/** USDp at its dollar: the market's feed prices pETH in USDp as the curve ×
 *  ETH/USD, so one USDp is a dollar by construction. */
export const POLARIS_USDP_FACE = "$1 a USDp, by construction of the market's feed";

/** The market's feed price for pETH in its debt unit. */
export const polarisFeedPriceNote = (stable: string, block: number | null | undefined): string =>
  `pETH in ${stable}, the market's PriceFeed previewPrice(), ${blockText(block)}`;

/** Every Polaris dollar is Sepolia's. */
export const POLARIS_TEST_DOLLAR = "Sepolia testnet figures: a test dollar, not a real one.";
