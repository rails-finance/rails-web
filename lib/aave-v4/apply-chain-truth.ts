// ============================================================================
// Chain-state overrides for Aave V4 spoke card + per-reserve stats
// ============================================================================
//
// The detail page's economics band (Lifetime flows + runway stack + headline
// card) historically derived "current state" from the event-indexed running
// balances in ReserveStats. Those balances are a replay of the spoke's
// Supply/Withdraw/Borrow/Repay/liquidation amounts, so they leave out what no
// event records: the interest accrued since, and any balance the index holds
// no event for. Swaps through Aave's position managers (CoW orders that call
// the Giver and Taker managers) emit ordinary spoke events and are indexed in
// full. The gap once flipped a wallet's detail HF from 1.02 (safe) to 0.98
// (underwater), against both Aave's site and our own listing page.
//
// This module patches those derived numbers with the live chain state
// fetched from the spoke contract. History-derived fields (peakDebt,
// debtSeries, flowEvents, eventCount) are left intact — they describe what
// happened, not what's true now.
//
// RULE: a reserve's collateral factor (`lt`) is the one at the dynamic config
// key the position last took, getDynamicReserveConfig(id, key).collateralFactor,
// which can be older than the reserve's current key (Kelp rsETH: 95% on key 0,
// 0% on key 1). There is no table of factors here and no stand-in: where one
// was not read, the figures it weighs are withheld (`factorUnread`).

import type { AaveSpokeCardInfo, ReserveStats } from "./spoke-cards";
import type { AaveV4SpokePositionChainResponse } from "@/lib/api/fetch-aave-v4-spoke-position";
import { holdsNothingOnChain, scaleChainBalance } from "@/lib/api/fetch-aave-v4-spoke-position";
import {
  calculateAaveV4Position,
  computeSupplyBreakdown,
  sameToken,
  type CalcPositionInputs,
} from "./utils/position-calculation";
import { resolvePrice, type PriceEntry } from "@/lib/aave/prices";
import { pricesHaveLoaded } from "@/lib/aave-v4/unpriced";
import { debtHubsOf } from "@/components/protocol/aave-v4/aave-v4-spoke-constants";

/** The chain read's rows per token: balances summed, collateral where any
 *  reserve of it is, and the collateral factor that counts the same dollars
 *  (each reserve's by its amount, one that is not collateral at 0). */
function chainPerToken(reserves: AaveV4SpokePositionChainResponse["reserves"]) {
  const by = new Map<string, { supplied: number; borrowed: number; isCollateral: boolean; lt: number | undefined }>();
  for (const symbol of new Set(reserves.map((r) => r.symbol))) {
    const rows = reserves.filter((r) => r.symbol === symbol);
    const supply = rows.map((r) => scaleChainBalance(r.supplyBalanceRaw, r.decimals));
    const supplied = supply.reduce((n, x) => n + x, 0);
    const counted = rows.reduce((n, r, i) => n + (r.isCollateral ? supply[i] * (r.lt ?? 0) : 0), 0);
    by.set(symbol, {
      supplied,
      borrowed: rows.reduce((n, r) => n + scaleChainBalance(r.debtBalanceRaw, r.decimals), 0),
      isCollateral: rows.some((r) => r.isCollateral),
      lt: rows.length > 1 && counted > 0 ? counted / supplied : (rows[0].lt ?? undefined),
    });
  }
  return by;
}

/** Patch a ReserveStats[] so each row carries the chain-state current
 *  balance alongside the event-derived lifetime fields. Lifetime
 *  `supplied`/`withdrawn`/`borrowed`/`repaid` are preserved — the Lifetime
 *  flows totals (lib/aave-v4/lifetime-totals.ts) need them. Current state is exposed as `currentSupplied`
 *  / `currentBorrowed`, which consumers should prefer when computing
 *  what's-active-now.
 *
 *  Reserves that exist on chain but not in the event history (e.g. a new
 *  asset the wallet never moved in our indexer) are appended as minimal
 *  rows. Reserves in event history with no chain presence are kept (so
 *  history-only displays still see them) and their current balances are
 *  pinned to 0. */
export function patchReservesWithChain(
  reserves: ReserveStats[],
  chain: AaveV4SpokePositionChainResponse,
): ReserveStats[] {
  // The events' rows are per token, and a spoke can hold one token in two
  // reserves (one per hub): its chain rows are summed.
  const chainBySymbol = chainPerToken(chain.reserves);

  const seen = new Set<string>();
  const patched: ReserveStats[] = reserves.map((r) => {
    const c = chainBySymbol.get(r.symbol);
    if (!c) {
      // No chain row for this symbol → wallet has no current position in it
      // (or the symbol just doesn't exist on this spoke). Pin current state
      // to 0; keep lifetime history intact.
      return { ...r, currentSupplied: 0, currentBorrowed: 0 };
    }
    seen.add(r.symbol);
    return {
      ...r,
      currentSupplied: c.supplied,
      currentBorrowed: c.borrowed,
      collateralEnabled: c.isCollateral,
      lt: c.lt,
    };
  });

  // Append chain rows that the event history didn't know about. Common when
  // the indexer is behind on a brand-new reserve. Lifetime fields stay 0
  // since we never saw the supply/borrow events.
  for (const [symbol, c] of chainBySymbol) {
    if (seen.has(symbol) || (c.supplied <= 0 && c.borrowed <= 0)) continue;
    patched.push({
      symbol,
      supplied: 0,
      withdrawn: 0,
      borrowed: 0,
      repaid: 0,
      liquidatedDebt: 0,
      liquidatedCollateral: 0,
      liquidationCount: 0,
      eventCount: 0,
      collateralEnabled: c.isCollateral,
      debtSeries: [],
      peakDebt: 0,
      peakDebtTimestamp: 0,
      peakSupply: 0,
      flowEvents: [],
      withdrawnUsd: 0,
      repaidUsd: 0,
      liquidatedDebtUsd: 0,
      liquidatedCollateralUsd: 0,
      currentSupplied: c.supplied,
      currentBorrowed: c.borrowed,
      lt: c.lt,
    });
  }

  return patched;
}

/** Build a new `AaveSpokeCardInfo` whose headline numbers (HF, supply USD,
 *  debt USD, liq price, borrow power, asset liq prices, current symbols)
 *  come from the chain. History-only fields are passed through from the
 *  event-derived card. */
export function patchSpokeCardWithChain(
  card: AaveSpokeCardInfo,
  chain: AaveV4SpokePositionChainResponse,
  prices: Record<string, PriceEntry | number>,
): AaveSpokeCardInfo {
  // Build the calculation's inputs from chain reserves so per-asset liq prices use
  // the same balances Aave would. A reserve no source prices enters at zero:
  // that is the only weight a USD calculation can give a leg it cannot value.
  // Its name rides on `unpricedSymbols` below, so the totals can say they are
  // short of it.
  const calcInputs: CalcPositionInputs = {
    supplies: chain.reserves
      .filter((r) => scaleChainBalance(r.supplyBalanceRaw, r.decimals) > 0)
      .map((r) => ({
        symbol: r.symbol,
        address: r.address,
        amount: scaleChainBalance(r.supplyBalanceRaw, r.decimals),
        price: resolvePrice(r.symbol, prices) ?? 0,
        lt: r.lt ?? 0,
        collateralEnabled: r.isCollateral,
        hub: r.hub,
      })),
    debts: chain.reserves
      .filter((r) => scaleChainBalance(r.debtBalanceRaw, r.decimals) > 0)
      .map((r) => ({
        symbol: r.symbol,
        address: r.address,
        amount: scaleChainBalance(r.debtBalanceRaw, r.decimals),
        price: resolvePrice(r.symbol, prices) ?? 0,
        hub: r.hub,
      })),
  };
  const calc = calculateAaveV4Position(calcInputs);
  const factorUnread = chain.reserves.some(
    (r) => r.isCollateral && r.lt == null && scaleChainBalance(r.supplyBalanceRaw, r.decimals) > 0,
  );

  // Symbol lists from chain. supplyingSymbols = currently-active supplies
  // (positive balance), borrowingSymbols = currently-active debts.
  const supplyingSymbols = calcInputs.supplies.map((s) => s.symbol);
  const borrowingSymbols = calcInputs.debts.map((d) => d.symbol);

  // Dominant-collateral liq price = the largest USD supply with a valid
  // calculated liq price. Matches what the listing/detail headline expects.
  let liqPrice: AaveSpokeCardInfo["liqPrice"] = null;
  if (calc.totalDebtUsd > 0 && !factorUnread) {
    const withShare = calcInputs.supplies
      .map((s, i) => {
        const usd = s.amount * s.price;
        const lp = calc.assetLiqPrices[i];
        return { s, usd, lp };
      })
      .filter((x) => x.lp?.liqPrice != null && x.lp.liqPrice > 0)
      .sort((a, b) => b.usd - a.usd);
    if (withShare.length > 0) {
      const top = withShare[0];
      liqPrice = {
        symbol: top.s.symbol,
        currentPrice: top.s.price,
        liqPrice: top.lp.liqPrice!,
        headroomPct: top.lp.headroomPct ?? 0,
      };
    }
  }

  // Per-asset liq prices array, sorted by USD share desc, with addresses
  // resolved from the chain reserve list.
  const addrLookup = new Map<string, string>();
  for (const r of chain.reserves) addrLookup.set(r.symbol, r.address);
  const assetLiqPrices = calcInputs.supplies
    .map((s, i) => {
      const usd = s.amount * s.price;
      const totalSupplyUsd = calc.totalCollateralUsd || 1;
      return {
        symbol: s.symbol,
        address: addrLookup.get(s.symbol),
        currentPrice: s.price,
        liqPrice: factorUnread ? null : (calc.assetLiqPrices[i]?.liqPrice ?? null),
        headroomPct: factorUnread ? null : (calc.assetLiqPrices[i]?.headroomPct ?? null),
        usdShare: (usd / totalSupplyUsd) * 100,
      };
    })
    // One row per token: its reserves share one price and one level.
    .reduce<AaveSpokeCardInfo["assetLiqPrices"]>((rows, a) => {
      const same = rows.find((r) => sameToken(r, a) && (r.liqPrice == null) === (a.liqPrice == null));
      if (same) same.usdShare += a.usdShare;
      else rows.push(a);
      return rows;
    }, [])
    .sort((a, b) => b.usdShare - a.usdShare);

  // Recompute the collateral-only blended LT from the SAME chain LTs the liq
  // price and weighted collateral now use — Σ(collateralUsd × lt) / Σ(collateral
  // Usd) over collateral-enabled reserves. Without this it would stay the stale
  // event-derived value (the conservative 0.70 fallback when the indexer carried
  // no LT), so the exposure footnote ("…% blended liquidation threshold") would
  // contradict the chain-LT liq price shown alongside it. Falls back to the
  // event card's value only when there's no priced collateral to blend.
  let collValueUsd = 0;
  let collWeightedLtUsd = 0;
  for (const s of calcInputs.supplies) {
    if (!s.collateralEnabled || s.lt <= 0) continue;
    const usd = s.amount * s.price;
    collValueUsd += usd;
    collWeightedLtUsd += usd * s.lt;
  }
  const blendedLt = factorUnread ? null : collValueUsd > 0 ? collWeightedLtUsd / collValueUsd : card.blendedLt;

  // RULE: Rails never invents a price (lib/aave-v4/unpriced.ts). A reserve with
  // no price source enters the calculation at zero — it keeps its place in the symbol
  // rows, because holding it is a fact of the chain read, and adds no dollars
  // to any total. Recomputed here on the chain basis (the event-derived list on
  // `card` was drawn from a different reserve set) so a surface printing one of
  // these totals can say it is partial and name what is missing.
  const unpricedSymbols = [
    ...new Set(
      (pricesHaveLoaded(prices) ? chain.reserves : [])
        .filter(
          (r) =>
            (scaleChainBalance(r.supplyBalanceRaw, r.decimals) > 0 ||
              scaleChainBalance(r.debtBalanceRaw, r.decimals) > 0) &&
            resolvePrice(r.symbol, prices) == null,
        )
        .map((r) => r.symbol),
    ),
  ];

  // RULE: the card's health factor comes from the same balances and prices as
  // its collateral and debt (TO-DO-ui-jobs §101). The position read is a
  // snapshot from an earlier block, priced then, while the card values the
  // balances at the current oracle price, so its getUserAccountData figure can
  // disagree with the totals beside it. The balances already carry the premium
  // debt (getUserTotalDebt), so the calculation matches the spoke's own at the
  // same prices. The read's figure stands in when a leg has no price or a
  // collateral factor was not read.
  const calcHf = pricesHaveLoaded(prices) && unpricedSymbols.length === 0 && !factorUnread ? calc.healthFactor : null;
  const healthFactor = calcHf ?? chain.healthFactor;
  const healthFactorBasis: "calc" | "chain" = calcHf != null ? "calc" : "chain";

  return {
    ...card,
    collateralUnclear: undefined,
    balancesAsOf: undefined,
    factorUnread: factorUnread || undefined,
    debtHubs: debtHubsOf(
      chain.reserves.map((r) => ({ hub: r.hub, hasDebt: scaleChainBalance(r.debtBalanceRaw, r.decimals) > 0 })),
    ),
    unpricedSymbols,
    totalSupplyUsd: calc.totalCollateralUsd,
    weightedCollateralUsd: factorUnread ? 0 : calc.weightedCollateralUsd,
    blendedLt,
    totalDebtUsd: calc.totalDebtUsd,
    collRatio: calc.totalDebtUsd > 0 ? calc.totalCollateralUsd / calc.totalDebtUsd : null,
    supplyingSymbols,
    borrowingSymbols,
    healthFactor,
    healthFactorBasis,
    liqPrice,
    assetLiqPrices,
    debtLegs: calcInputs.debts,
    supplyLegs: calcInputs.supplies,
    borrowingPowerUsd: factorUnread ? 0 : calc.borrowCapacityUsd,
    supplyBreakdown: computeSupplyBreakdown(calcInputs.supplies),
    heldReserves: chain.reserves
      .map((r) => ({
        reserveId: r.reserveId,
        symbol: r.symbol,
        collateral: r.isCollateral && scaleChainBalance(r.supplyBalanceRaw, r.decimals) > 0,
        debt: scaleChainBalance(r.debtBalanceRaw, r.decimals) > 0,
        ...(r.maxLiquidationBonusBps != null ? { maxLiquidationBonusBps: r.maxLiquidationBonusBps } : {}),
      }))
      .filter((r) => r.collateral || r.debt),
    // The shared lifecycle rule (holdsNothingOnChain): the listing card reads it too.
    isClosed: holdsNothingOnChain(chain.reserves),
    openUnknown: undefined,
    owes: chain.reserves.some((r) => scaleChainBalance(r.debtBalanceRaw, r.decimals) > 0),
  };
}
