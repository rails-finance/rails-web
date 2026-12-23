// When a branch's stored PriceFeed price still values a listing row. The
// hourly filler prices a branch at its events, so a quiet branch's newest
// price can be months old; past two days it gives no dollars. The listing's
// answer carries no head block, so the head is estimated from the clock.

/** Two days of Ethereum blocks at 12 s. */
export const STORED_PRICE_MAX_BLOCKS = 14_400;

/** A block and its time (23 Dec 2026), and the seconds a block took on average
 *  over the 1.3 million before it, missed slots included. */
const ANCHOR = { block: 26_693_326, time: 1_798_031_759, pace: 12.044 };

/** Ethereum's head block by the clock, good to a few hundred blocks over a
 *  year at that pace. */
export const ethereumHeadByClock = (nowMs: number): number =>
  Math.round(ANCHOR.block + (nowMs / 1000 - ANCHOR.time) / ANCHOR.pace);

/** The stored dollars of a row, or null where the price's block is unknown or
 *  over `STORED_PRICE_MAX_BLOCKS` behind the head. */
export const recentStoredUsd = (
  c: { storedValueUsd?: number | null; priceBlock?: number | null },
  nowMs: number,
): number | null =>
  c.storedValueUsd != null &&
  c.priceBlock != null &&
  ethereumHeadByClock(nowMs) - c.priceBlock <= STORED_PRICE_MAX_BLOCKS
    ? c.storedValueUsd
    : null;
