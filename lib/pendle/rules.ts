// Display rules of the Pendle explorer (rails-ops ui-jobs 654), pure so the
// unit tests run them directly (scripts/test/pendle-rules.test.mjs).

import type { PendleLegValues, PendleMarks, PendlePosition } from "./types";

/**
 * The SY's exchangeRate() read 0 at the block (rails-ops ui-jobs 750). Every
 * PT, YT and LP is priced in SY and every SY is then worth 0 of the asset, so
 * each figure in the asset is 0 whatever its mark in SY, matured or not, and
 * the market's implied APY is withheld. A rate that did not read (null, or
 * anything but digits) is not this.
 */
export function syRateZero(marks: Pick<PendleMarks, "syToAsset">): boolean {
  // BigInt("") and BigInt(" ") are 0n: only a string of digits is a read.
  if (marks.syToAsset == null || !/^\d+$/.test(marks.syToAsset)) return false;
  return BigInt(marks.syToAsset) === BigInt(0);
}

/**
 * A position's values in the asset. Where the SY reads 0 (`syRateZero`), each
 * leg whose balance read is 0, the unclaimed yield is 0 where its SY amount
 * read, and the total is 0 only when all four are; an unread balance stays
 * unread and the total with it. Otherwise the server's values stand.
 */
export function assetValues(
  p: Pick<PendlePosition, "marks" | "balances" | "ytInterest"> & { value: { asset: PendleLegValues } },
): PendleLegValues {
  if (!syRateZero(p.marks)) return p.value.asset;
  const zero = (raw: string | null) => (raw == null ? null : "0");
  const legs = {
    pt: zero(p.balances.pt),
    yt: zero(p.balances.yt),
    lp: zero(p.balances.lp),
    interest: zero(p.ytInterest.sy),
  };
  const whole = Object.values(legs).every((v) => v != null);
  return { ...legs, total: whole ? "0" : null };
}

/**
 * Whether the wallet holds PT at the block (getUserPYInfo's ptBalance): "held",
 * "none" (read as 0) or "unread" (the read did not answer). A fixed rate is the
 * yield of holding PT, so none is shown unless it is held; "no PT held" is said
 * only where the read says 0.
 */
export function ptHolding(p: Pick<PendlePosition, "balances">): "held" | "none" | "unread" {
  const pt = p.balances.pt;
  if (pt == null) return "unread";
  return pt === "0" ? "none" : "held";
}

/**
 * An empty pool: an active market (`expired === false`) whose liquidity in SY
 * is under 0.000001 SY, the smallest figure Rails prints ("<0.000001"). Read
 * from the roster's and the market page's `tvl.sy`; no chain call. Such a
 * pool's implied APY is the rate its last trade stored (rails-ops
 * reference/official-docs/pendle.md, Read on chain 2), so Rails shows none.
 */
export function emptyPool(
  expired: boolean | null,
  tvl: { sy: string } | null | undefined,
  syDecimals: number | null,
): boolean {
  if (expired !== false || tvl == null || syDecimals == null) return false;
  try {
    return BigInt(tvl.sy) < BigInt(10) ** BigInt(Math.max(syDecimals - 6, 0));
  } catch {
    return false;
  }
}

/** The largest Effective Fixed APY stated, a fraction: 10,000%. A PT bought for almost nothing, as in a
 *  drained market, raises its ratio to a year and gives a number with no meaning. */
const FIXED_APY_MAX = 100;

/** Whether an Effective Fixed APY is withheld: over the bound, or not a finite number. */
export const fixedApyWithheld = (apy: number): boolean => !Number.isFinite(apy) || apy > FIXED_APY_MAX;

/** Whether the wallet holds nothing in the market at the block. A balance that
 *  was not read may be one it holds, and yield stays claimable after the YT is
 *  sold, so with either unread the position is not said to be closed. */
export function positionClosed(p: Pick<PendlePosition, "balances" | "ytInterest" | "rewards">): boolean {
  return (
    p.balances.pt === "0" &&
    p.balances.yt === "0" &&
    p.balances.lp === "0" &&
    p.ytInterest.sy === "0" &&
    p.rewards.yt.length === 0 &&
    p.rewards.lp.length === 0
  );
}
