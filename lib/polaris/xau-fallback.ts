// Whether the XAU/USD medianiser is answering its fallback (ui-jobs 921).
//
// A Polaris medianiser holds three oracle slots, each with an `isLive` flag,
// and an `askOracle` switch. With `askOracle` set, previewExternalPrice() asks
// only the live slots: three valid answers give their median, one or two the
// first valid one, and none the stored `lastGoodPrice`. With `askOracle` off
// it answers `adminPrice`. `lastGoodPrice` has no getter (storage slot 20), so
// the fallback is read from the slots: `askOracle()` and `oracles(0..2)`, in
// the same multicall as the price. Pure, so
// scripts/test/polaris-xau-fallback.test.mjs asserts it.

type Res = { status: string; result?: unknown } | undefined;

/** `oracles(i)` answers (stalenessThreshold, aggregator, decimals, isLive). */
function isLiveOf(r: Res): boolean | null {
  if (r?.status !== "success" || !Array.isArray(r.result)) return null;
  const live = r.result[3];
  return typeof live === "boolean" ? live : null;
}

/**
 * True when the medianiser asks its oracles and none is live, so the price it
 * answers is `lastGoodPrice`; false when at least one slot is live; null when
 * any of the reads failed or `askOracle` is off (an admin price). Null is
 * unknown: the words for it claim neither a median nor a fallback.
 */
export function decodeXauFallback(ask: Res, slots: Res[]): boolean | null {
  if (ask?.status !== "success" || ask.result !== true) return null;
  if (slots.length !== 3) return null;
  const live = slots.map(isLiveOf);
  if (live.some((l) => l == null)) return null;
  return !live.includes(true);
}
