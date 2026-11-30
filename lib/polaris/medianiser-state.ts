// What a Polaris medianiser's price is, by how many of its oracles are live
// (ui-jobs 921).
//
// A medianiser holds three oracle slots, each with an `isLive` flag, and an
// `askOracle` switch. With `askOracle` set, previewExternalPrice() asks only
// the live slots: three valid answers give their median, one or two the first
// valid one, and none the stored `lastGoodPrice`. With `askOracle` off it
// answers `adminPrice`. `lastGoodPrice` has no getter (storage slot 20), so
// the state is read from the slots: `askOracle()` and `oracles(0..2)`, in the
// multicall that reads the price. Pure, so
// scripts/test/polaris-medianiser-state.test.mjs asserts it.

type Res = { status: string; result?: unknown } | undefined;

/** Three live slots: the median. One or two: the first live oracle's answer.
 *  None: the last accepted price. Null (no claim): a read failed, or
 *  `askOracle` is off and the price is the admin's. */
export type MedianiserState = "median" | "first-of-one" | "first-of-two" | "fallback";

/** The calls per medianiser: askOracle() and oracles(0..2). */
export const MEDIANISER_STATE_CALLS = 4;

/** `oracles(i)` answers (stalenessThreshold, aggregator, decimals, isLive). */
function isLiveOf(r: Res): boolean | null {
  if (r?.status !== "success" || !Array.isArray(r.result)) return null;
  const live = r.result[3];
  return typeof live === "boolean" ? live : null;
}

/** One medianiser's state from its four answers, in call order: askOracle(),
 *  oracles(0), oracles(1), oracles(2). */
export function decodeMedianiserState(res: Res[]): MedianiserState | null {
  if (res.length !== MEDIANISER_STATE_CALLS) return null;
  const [ask, ...slots] = res;
  if (ask?.status !== "success" || ask.result !== true) return null;
  const live = slots.map(isLiveOf);
  if (live.some((l) => l == null)) return null;
  const n = live.filter(Boolean).length;
  return n === 3 ? "median" : n === 2 ? "first-of-two" : n === 1 ? "first-of-one" : "fallback";
}

/** Where the medianiser reads sit in one CDP's multicall: ETH/USD's four
 *  right after the price calls, then XAU/USD's on GOLDp. */
export function positionStateOffsets(
  priceStart: number,
  priceCalls: number,
  gold: boolean,
): { eth: number; xau: number | null } {
  const eth = priceStart + priceCalls;
  return { eth, xau: gold ? eth + MEDIANISER_STATE_CALLS : null };
}

/** Where each market's block starts in the board's multicall, and where the
 *  shared medianiser reads sit after every market: ETH/USD's, then XAU/USD's. */
export function boardStateOffsets(perMarket: number[]): { starts: number[]; eth: number; xau: number } {
  const starts: number[] = [];
  let at = 0;
  for (const n of perMarket) {
    starts.push(at);
    at += n;
  }
  return { starts, eth: at, xau: at + MEDIANISER_STATE_CALLS };
}
