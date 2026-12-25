// Compound V3's source for the Lifetime flows chart's health view (rails-ops
// reference/lifetime-price-chart.md, ruling 15; ui-jobs 328 step 5; the view
// is lib/shared/flows-health.ts).
//
// RULES.
// - A day's health factor is the card's: Σ collateral × price ×
//   liquidateCollateralFactor ÷ debt × base price (liquidation capacity ÷
//   debt, the same ratio in base tokens), each collateral's factor the
//   Comet's at the end of the block of the day's last event
//   (/api/chain/compound/factors-at-block, getAssetInfoByAddress), and at the
//   block of each upgrade in the life that changed a held collateral's factor
//   (lib/shared/collateral-factor-changes.ts). A supplied base backs no debt:
//   it counts 0.
// - Today's factors are the card's read (`liquidateCollateralFactor` per held
//   collateral at head).
// - An asset's level is ruling 7's (`basketLevels`): the card states none per
//   collateral. Today's levels are worked from the card's read (`cardLevels`),
//   so they rest on the balances the card states.
//
// Pure.

import {
  BASKET_LEVEL_RULE,
  factorValue,
  type FactorRead,
  type HealthLine,
  type HealthSource,
} from "@/lib/shared/flows-health";
import { scaleCompoundChainBalance, type CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { collAsset, DEBT_ASSET, SUPPLY_ASSET } from "@/lib/compound/flows";
import type { CompoundDeploymentKey } from "@/lib/compound/deployments";
import type { HealthPick, HealthReader } from "@/hooks/useFlowsHealth";
import { healthRead } from "@/lib/shared/health-reads";
import { groupsByBlock } from "@/lib/shared/level-reads";

const DAY_S = 86_400;

/** One factors-at-block answer as the view's read, keyed as the Comet
 *  timeline keys its assets. */
export function cometFactorRead(
  answer: { block: number; factors: Record<string, { liquidate: number }> },
  timestamp: number,
): FactorRead {
  const lt: Record<string, number> = { [SUPPLY_ASSET]: 0 };
  for (const [token, f] of Object.entries(answer.factors)) lt[collAsset(token.toLowerCase())] = f.liquidate;
  return { day: Math.floor(timestamp / DAY_S), block: answer.block, lt, line: 1 };
}

type CometFactorsAt = Parameters<typeof cometFactorRead>[0];
const acceptFactors = (b: unknown): CometFactorsAt | null => {
  const a = b as { block?: number; factors?: Record<string, { liquidate: number }> } | null;
  return a && typeof a.block === "number" && a.factors ? { block: a.block, factors: a.factors } : null;
};

/** The reader for one Comet's collaterals. */
export function cometHealthReader(deployment: CompoundDeploymentKey, market: string, assets: string[]): HealthReader {
  const path = "/api/chain/compound/factors-at-block";
  const query = `deployment=${deployment}&market=${market}&assets=${assets.join(",")}`;
  const read = (a: CometFactorsAt, e: HealthPick) => cometFactorRead(a, e.timestamp);
  return {
    key: `cv3:${query}`,
    load: (e) =>
      healthRead(`${path}?${query}&block=${e.blockNumber}`, acceptFactors).then((a) => (a ? read(a, e) : null)),
    // Base and Arbitrum ask a block at a time.
    ...(deployment === "ethereum" ? { groups: groupsByBlock({ path, query, accept: acceptFactors, read }) } : {}),
  };
}

/** The card's read as today's factors. */
export function cometTodayRead(chain: CompoundMarketChainResponse, now: number): FactorRead {
  const lt: Record<string, number> = { [SUPPLY_ASSET]: 0 };
  for (const c of chain.collateral) lt[collAsset(c.address.toLowerCase())] = c.liquidateCollateralFactor;
  return { day: Math.floor(now / DAY_S), block: chain.blockNumber, lt, line: 1 };
}

/** The card's read as the view's lines, in the Comet's quote unit. */
export function cometCardLines(chain: CompoundMarketChainResponse): HealthLine[] {
  const supply = scaleCompoundChainBalance(chain.supplyBalanceRaw || "0", chain.baseDecimals);
  const borrow = scaleCompoundChainBalance(chain.borrowBalanceRaw || "0", chain.baseDecimals);
  return [
    ...chain.collateral.map((c) => ({
      asset: collAsset(c.address.toLowerCase()),
      coll: scaleCompoundChainBalance(c.balanceRaw, c.decimals),
      debt: 0,
      price: c.price,
      lt: c.liquidateCollateralFactor,
    })),
    { asset: SUPPLY_ASSET, coll: supply, debt: 0, price: chain.basePrice, lt: 0 },
    { asset: DEBT_ASSET, coll: 0, debt: borrow, price: chain.basePrice, lt: 0 },
  ];
}

/** A Comet's source: its oracle and its liquidate factors; `changed` where
 *  an upgrade in the life changed one, read at its block. */
export function cometHealthSource(chain: number, changed = false): HealthSource {
  return {
    oracle: "the Comet's",
    pool: "the Comet",
    chain,
    factor: "Liquidation CF",
    factors: ["Liquidation CFs", "liquidation collateral factors"],
    readAt: changed
      ? "read at the block of each day's last event and of each upgrade that changed one"
      : "read at the block of each day's last event",
    held: "the liquidation collateral factors the Comet held at the end of block {block}",
    live: "the card's read of the Comet now: debt ÷ liquidation capacity, in base tokens",
    levels: {
      rule: BASKET_LEVEL_RULE,
      label: "Liquidation point",
      summary:
        "Liquidation point, Rails's name; Compound's docs name no such level. The asset's price at which the borrow balance reaches 100% of the liquidation point, with every other balance and price as they stood on the day and the liquidation collateral factors the Comet held at the day's last read.",
      here: {
        live: "Here at today's balances and prices and the card's Liquidation point reached.",
        read: "Here at the balances and prices of {day}, against the liquidation collateral factors the Comet held at the end of block {block}.",
      },
    },
    below: "the account is liquidatable and anyone may call absorb on it",
    ratio: {
      label: "Liquidation point reached",
      liquidates: "above",
      formula: "debt × price ÷ (Σ collateral × price × Liquidation CF)",
      inputs: {
        price: "price",
        factors: (lines) =>
          lines
            .filter((l) => l.coll > 0)
            .map((l) => ({
              label: `${l.asset} Liquidation CF`,
              value: factorValue(l.lt),
              kind: "chain",
              pclass: "state",
            })),
      },
      line: {
        rule: "past 100% the account is liquidatable",
        summary:
          "Liquidation point, Rails's name; Compound's docs name no such level. At 100% the borrow balance equals each collateral's value times its Liquidation CF, added up; past it the account is liquidatable and anyone may call absorb on it.",
      },
      help: "on the same days: the borrow balance as a share of the liquidation point, each collateral at the Comet's price feed and Liquidation CF that day. The red line is 100%; past it the account is liquidatable. The list in the tip picks it or the collateral's price.",
    },
  };
}
