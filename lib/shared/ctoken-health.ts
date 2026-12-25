// The Compound V2 family's source for the Lifetime flows chart's health view
// (Compound V2, Moonwell on Ethereum and Base; rails-ops
// reference/lifetime-price-chart.md, ruling 15; ui-jobs 328 step 5; the view
// is lib/shared/flows-health.ts).
//
// RULES.
// - A day's health factor is the card's: Σ supply × price × collateral
//   factor ÷ Σ debt × price, a market's supply counting where the account
//   had it entered (getAssetsIn), at the factor Comptroller.markets() gave,
//   both at the end of the block of the day's last event
//   (/api/chain/ctoken-liquidity-at?factors=), and at the block of each
//   NewCollateralFactor in the life on a market held as collateral
//   (lib/shared/collateral-factor-changes.ts). One factor per market sets the
//   borrowing limit and the liquidation line alike.
// - Today's factors and entered markets are the card's read.
// - An asset's level is ruling 7's (`basketLevels`): the card states none per
//   collateral. Today's levels are worked from the card's read (`cardLevels`),
//   so they rest on the balances the card states.

import { BASKET_LEVEL_FORMULA, type FactorRead, type HealthLine, type HealthSource } from "@/lib/shared/flows-health";
import type { CTokenProtocol } from "@/lib/api/fetch-ctoken-liquidity-at";
import type { HealthPick, HealthReader } from "@/hooks/useFlowsHealth";
import { healthRead } from "@/lib/shared/health-reads";
import { groupsByBlock } from "@/lib/shared/level-reads";

const DAY_S = 86_400;

interface CTokenFactorsAt {
  block: number;
  factors: Record<string, number>;
}
const acceptFactors = (b: unknown): CTokenFactorsAt | null => {
  const a = b as Partial<CTokenFactorsAt> | null;
  return a && typeof a.block === "number" && a.factors ? { block: a.block, factors: a.factors } : null;
};

/** The reader for one account's markets (keyed as the timeline keys them). */
export function ctokenHealthReader(protocol: CTokenProtocol, wallet: string, markets: string[]): HealthReader | null {
  if (markets.length === 0) return null;
  const path = "/api/chain/ctoken-liquidity-at";
  const query = `protocol=${protocol}&wallet=${wallet.toLowerCase()}&factors=${markets.join(",")}`;
  const read = (a: CTokenFactorsAt, e: HealthPick): FactorRead => {
    const lt: Record<string, number> = {};
    for (const [k, v] of Object.entries(a.factors)) lt[k.toLowerCase()] = v;
    return { day: Math.floor(e.timestamp / DAY_S), block: a.block, lt };
  };
  return {
    key: `ctoken:${query}`,
    load: (e) =>
      healthRead(`${path}?${query}&block=${e.blockNumber}`, acceptFactors).then((a) => (a ? read(a, e) : null)),
    // Moonwell on Base asks a block at a time.
    ...(protocol !== "moonwell-base" ? { groups: groupsByBlock({ path, query, accept: acceptFactors, read }) } : {}),
  };
}

/** The card's read as today's factors: each entered market's collateral
 *  factor, 0 for the rest. */
export function ctokenTodayRead(
  chain: { blockNumber: number; markets: { market: string; collateralFactor: number | null; entered: boolean }[] },
  now: number,
): FactorRead {
  const lt: Record<string, number> = {};
  for (const m of chain.markets) lt[m.market.toLowerCase()] = m.entered ? (m.collateralFactor ?? 0) : 0;
  return { day: Math.floor(now / DAY_S), block: chain.blockNumber, lt };
}

/** The card's read as the view's lines; the caller hands a read whose balances
 *  that count were all read. */
export function ctokenCardLines(chain: {
  markets: {
    market: string;
    supplyUnderlying: number | null;
    borrowUnderlying: number | null;
    priceUsd: number | null;
    collateralFactor: number | null;
    entered: boolean;
  }[];
}): HealthLine[] {
  return chain.markets.map((m) => ({
    asset: m.market,
    coll: m.supplyUnderlying ?? 0,
    debt: m.borrowUnderlying ?? 0,
    price: m.priceUsd ?? 0,
    lt: m.entered ? (m.collateralFactor ?? 0) : 0,
  }));
}

/** A Comptroller's source; `changed` where a factor changed in the life,
 *  read at its block. */
export function ctokenHealthSource(chain: number, changed = false): HealthSource {
  return {
    oracle: "the Comptroller's oracle",
    pool: "the Comptroller",
    chain,
    factor: "collateral factor",
    factors: ["collateral factors", "collateral factors and entered markets"],
    readAt: changed
      ? "on the markets entered as collateral, read at the block of each day's last event and of each change to one"
      : "on the markets entered as collateral, read at the block of each day's last event",
    held: "the collateral factors and entered markets the Comptroller held at the end of block {block}",
    live: "the card's read of the Comptroller now: collateral capacity ÷ debt",
    levels: {
      formula: BASKET_LEVEL_FORMULA,
      summary:
        "Liquidation level. The asset's price at which the health factor reaches 1, with every other balance and price as they stood on the day and the collateral factors the Comptroller held at the day's last read.",
      here: {
        live: "Here at today's balances and prices and the card's health factor.",
        read: "Here at the balances and prices of {day}, against the collateral factors the Comptroller held at the end of block {block}.",
      },
    },
  };
}
