// The Aave V3 family's liquidation read (Aave V3, SparkLend, Seamless): one
// rule for the position card, its explanation and the Markdown export, so the
// three state one figure. Rule: rails-ops reference/lifetime-price-chart.md,
// ruling 7; the chart's twin is `aaveV3Levels` (lib/aave-v3/flows-health.ts).
//
// Pure and import-free.

export interface LiquidationReserve {
  symbol: string;
  address: string;
  amount: number;
}

export interface LiquidationView<R extends LiquidationReserve = LiquidationReserve> {
  supplies: readonly R[];
  borrows: readonly LiquidationReserve[];
  /** Oracle price by lowercase address. */
  priceByAddress?: Record<string, number>;
  healthFactor?: number | null;
}

/** All-null where there is no debt or health factor, at a health factor of 1
 *  or under (the factor itself says liquidatable), and at 100 or over. */
export interface LiquidationRead {
  /** How far the whole collateral can fall before the health factor reaches 1
   *  (percent): 1 − 1 ÷ health factor. */
  dropPct: number | null;
  /** The one collateral that carries at least SINGLE_COLLATERAL_SHARE of the
   *  priced collateral, and its price at a health factor of 1. */
  single: { symbol: string; address: string; price: number; liqPrice: number } | null;
  /** Every collateral and every borrowed reserve is this one token: one oracle
   *  price stands on both sides of the health factor and cancels, so no price
   *  can liquidate the account and the two figures above are null. */
  sameAsset: { symbol: string } | null;
  /** More than dust of the collateral is also borrowed. Its price moves both
   *  sides, so no figure that holds the debt still is true, nor one that holds
   *  the collateral still. Null: not established. */
  borrowedCollateral: boolean | null;
}

/** The share of the oracle-priced collateral one reserve must carry to anchor
 *  a single-asset liquidation price; what is left is dust. */
export const SINGLE_COLLATERAL_SHARE = 0.995;

const NONE: LiquidationRead = { dropPct: null, single: null, sameAsset: null, borrowedCollateral: null };

/** The account's supplies that back its debt. `notCollateral`: the lowercased
 *  supplies that back none (lib/aave-v3/collateral-split.ts); the health
 *  factor counts none of them, so no liquidation figure may. */
const collateralOf = <R extends LiquidationReserve>(view: LiquidationView<R>, notCollateral: ReadonlySet<string>) =>
  view.supplies.filter((r) => r.amount > 0 && !notCollateral.has(r.address.toLowerCase()));

/** Debt with nothing behind it, by the live Pool read alone: its collateral
 *  total is zero, its health factor under 1, and its reserves list a debt and no
 *  supply that is collateral. The index's balances, which can trail it, are not
 *  asked. False without a read, or with a stale one. */
export function noCollateralLeft(
  chain:
    | {
        chainStale?: boolean;
        healthFactor: number | null;
        totalCollateralUsd: number;
        reserves: readonly { isCollateral: boolean; supplyBalanceRaw: string; debtBalanceRaw: string }[];
      }
    | null
    | undefined,
): boolean {
  if (!chain || chain.chainStale || chain.healthFactor == null || chain.healthFactor >= 1) return false;
  return (
    chain.totalCollateralUsd === 0 &&
    chain.reserves.some((r) => r.debtBalanceRaw !== "0") &&
    !chain.reserves.some((r) => r.isCollateral && r.supplyBalanceRaw !== "0")
  );
}

/** The one token every collateral and every borrowed reserve is, or null. */
export function sameAssetOf(
  view: LiquidationView,
  notCollateral: ReadonlySet<string>,
): { symbol: string; address: string } | null {
  const s = collateralOf(view, notCollateral);
  const d = view.borrows.filter((r) => r.amount > 0);
  if (s.length !== 1 || d.length !== 1) return null;
  if (s[0].address.toLowerCase() !== d[0].address.toLowerCase()) return null;
  return { symbol: s[0].symbol, address: s[0].address.toLowerCase() };
}

/** The collateral at the oracle's prices; undefined while one has no price. */
function pricedCollateral<R extends LiquidationReserve>(view: LiquidationView<R>, notCollateral: ReadonlySet<string>) {
  const out: { reserve: R; price: number; usd: number }[] = [];
  for (const reserve of collateralOf(view, notCollateral)) {
    const price = view.priceByAddress?.[reserve.address.toLowerCase()];
    if (typeof price !== "number" || !(price > 0)) return undefined;
    out.push({ reserve, price, usd: price * reserve.amount });
  }
  return out.length > 0 ? out : undefined;
}

/** Whether more than dust of the collateral is also borrowed; any of it while
 *  a collateral reserve has no price. */
export function collateralBorrowed(view: LiquidationView, notCollateral: ReadonlySet<string>): boolean {
  const owed = new Set(view.borrows.filter((r) => r.amount > 0).map((r) => r.address.toLowerCase()));
  const isOwed = (r: LiquidationReserve) => owed.has(r.address.toLowerCase());
  const priced = pricedCollateral(view, notCollateral);
  if (!priced) return collateralOf(view, notCollateral).some(isOwed);
  const total = priced.reduce((s, p) => s + p.usd, 0);
  const both = priced.reduce((s, p) => (isOwed(p.reserve) ? s + p.usd : s), 0);
  return both > total * (1 - SINGLE_COLLATERAL_SHARE);
}

/** The collateral reserve that anchors a single-asset liquidation price.
 *  `undefined` while a collateral reserve has no oracle price (the rule cannot
 *  run), null where no reserve carries the share. */
export function singleCollateral<R extends LiquidationReserve>(
  view: LiquidationView<R>,
  notCollateral: ReadonlySet<string>,
): { reserve: R; price: number } | null | undefined {
  const priced = pricedCollateral(view, notCollateral);
  if (!priced) return undefined;
  const total = priced.reduce((s, p) => s + p.usd, 0);
  const top = priced.reduce((a, b) => (b.usd > a.usd ? b : a));
  return total > 0 && top.usd / total >= SINGLE_COLLATERAL_SHARE ? { reserve: top.reserve, price: top.price } : null;
}

/** `notCollateral` null: the split was not read, so neither a price nor a drop
 *  is stated. The one-token rule needs no split: where every supply is the one
 *  borrowed token, so is the collateral. */
export function liquidationRead(
  view: LiquidationView,
  notCollateral: ReadonlySet<string> | null,
  /** The oracle price over the health factor, as the family's receipt rounds them. */
  liqPriceOf: (price: number, hf: number) => number = (price, hf) => price / hf,
): LiquidationRead {
  const hf = view.healthFactor;
  if (hf == null || hf <= 1 || hf >= 100) return NONE;
  const same = sameAssetOf(view, notCollateral ?? new Set());
  if (same) return { ...NONE, sameAsset: { symbol: same.symbol }, borrowedCollateral: true };
  if (!notCollateral) return NONE;
  if (collateralBorrowed(view, notCollateral)) return { ...NONE, borrowedCollateral: true };
  const top = singleCollateral(view, notCollateral);
  const single = top
    ? {
        symbol: top.reserve.symbol,
        address: top.reserve.address,
        price: top.price,
        liqPrice: liqPriceOf(top.price, hf),
      }
    : null;
  return { dropPct: (1 - 1 / hf) * 100, single, sameAsset: null, borrowedCollateral: false };
}

/** What a card's liquidation cell says where the read states no figure; true
 *  leaves it to the panel's words. Liquidatable below a health factor of 1. */
export function noFigureWords(
  hf: number | null | undefined,
  read: LiquidationRead | null,
  notCollateral: ReadonlySet<string> | null,
  noCollateral = false,
): true | string {
  if (hf == null) return "health factor unavailable";
  if (noCollateral) return "no collateral left";
  if (hf < 1) return "liquidatable now";
  if (hf === 1) return "at the liquidation line";
  if (hf >= 100) return "no liquidation price";
  if (read?.borrowedCollateral) return "collateral also borrowed";
  return notCollateral ? true : "collateral not read";
}
