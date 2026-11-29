// The Clipper breaker as one rule (rails-ops ui-jobs 894), apart from the
// words in auctions-off.ts so the wallet's server read takes it without the
// strings file.

/** True when the ilk's Clipper refuses new auctions (`stopped` above 0). */
export const auctionsSwitchedOff = (auction: { stopped: number } | null | undefined): boolean =>
  auction != null && auction.stopped > 0;
