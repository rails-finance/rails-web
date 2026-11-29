// What happens next for a vault under its minimum while its collateral type's
// auctions are switched off (the Clipper's `stopped` above 0; rails-ops ui-jobs
// 894): one string from content/makerdao/event-prose.yaml, read by the vault
// explanation, the panel's Auctions tip and the wallet card's status tip.
// Server-safe.

import { positionWords } from "@/lib/makerdao/event-templates";

/** True when the ilk's Clipper refuses new auctions. */
export const auctionsSwitchedOff = (auction: { stopped: number } | null | undefined): boolean =>
  auction != null && auction.stopped > 0;

/** The next step as two sentences: what a sale needs, then what would lift
 *  the vault clear and that Rails cannot say when. `capped`: Maker's price is
 *  held at governance's cap, so only a higher cap lifts it. */
export function auctionsOffSteps(ilk: string, collSymbol: string, capped: boolean): [string, string] {
  return [
    positionWords("auctions_off_next", { ilk }),
    positionWords(capped ? "auctions_off_lift_capped" : "auctions_off_lift", { coll_symbol: collSymbol }),
  ];
}

/** The same as one tip. */
export const auctionsOffNext = (ilk: string, collSymbol: string, capped: boolean): string =>
  auctionsOffSteps(ilk, collSymbol, capped).join(" ");
