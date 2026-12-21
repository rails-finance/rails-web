// Asymmetry economics — the single-Trove tower, valued at the branch's own oracle.
// ----------------------------------------------------------------------------
// An Asymmetry Trove is single-collateral (its branch token) + single-debt (USDaf).
// Since the 2026-07 depth pass the listing row carries its branch's OWN
// PriceFeed price, so the tower values both sides: collateral at the oracle
// price (chain-derived — the same price the branch liquidates and redeems
// with), debt at USDaf's $1 redemption face (the protocol's own mechanism).
// When the branch is unpriced (RPC down) the tower degrades to the gated
// amount list — a strict guard, never a partial USD total. Unlike Liquity V1,
// Asymmetry charges a user-set annual interest rate, so the USDaf figure is the
// Trove's debt as last emitted (batched debt derived from batch shares) — the
// live entire-debt read rides the detail page's chain lane.
//
// Lifetime flows replay the same timeline the page renders below the tower:
// TroveUpdated emits absolutes, so each event's signed delta is exact
// arithmetic over two consecutive recorded balances, with redemptions and
// liquidations kept apart from the voluntary flows, and collateral a
// redistribution added on a touch kept apart from the act's move. The sums render only when
// the full replay reconciles to the latest recorded balances on both sides —
// a partial capture must not pose as an all-time history. Positive debt
// deltas include upfront fees and interest applied at each touch (the
// V2-family anatomy); the receipts and the note say so.

import { forkCollMove, forkDebtMove } from "@/lib/shared/liquity-fork-ops";
import type { AsymmetryTroveView } from "@/components/protocol/asymmetry/asymmetry-position-card";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { isAsymmetryEvent } from "@/lib/shared/types/event-shape";
import { positionCollateralProv, positionDebtProv, lifetimeFlowProv } from "@/lib/asymmetry/event-provenance";
import type { LiquityForkLifetimeFlow } from "@/lib/shared/liquity-fork-provenance";
import type { LiquityForkTowerData } from "@/lib/shared/liquity-fork-economics-explanation";
import { DEBT_SYMBOL } from "@/lib/asymmetry/asset-catalog";
import { flowsReconcile, type TowerLine } from "@/lib/shared/chain-truth-economics";
import { scaleBaseUnits, type TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import type { ServedFolder } from "@/lib/shared/timeline-folder";
import { folderFlows, mergeFlowBuckets } from "@/lib/shared/timeline-folder-reductions";

const DUST = 1e-9;

/** Lifetime gross flows on both axes, replayed from the Trove's own signed
 *  deltas. Redemptions and liquidations are kept apart from the voluntary
 *  flows — each is its own legend row. */
interface TroveFlows {
  deposited: number; // collateral in (open / top-ups)
  withdrawn: number; // collateral out, voluntary (adjust / close)
  collLiquidated: number; // collateral seized by liquidation
  collRedeemed: number; // collateral exchanged away by redemptions
  collFromRedist: number; // collateral passed in by redistributions (TroveOperation _collIncreaseFromRedist)
  borrowed: number; // USDaf debt added (draws + upfront fees + applied interest)
  repaid: number; // USDaf repaid, voluntary
  debtLiquidated: number; // USDaf cleared by liquidation
  debtRedeemed: number; // USDaf repaid by redemptions
  /** Σ collateral redeemed × the price its Redemption log emitted. */
  collRedeemedUsd: number;
  /** Redemptions whose price did not load; any makes collRedeemedUsd partial. */
  redemptionsUnpriced: number;
  /** Per debt flow, the events whose debt is the net change because no
   *  TroveOperation matched them (forkDebtMove's fallback), counted over the
   *  replayed events only; `windowed` marks a merged total whose summed
   *  history the index added without such a count. */
  debtNet: { borrowed: number; repaid: number; liquidated: number; redeemed: number; windowed: boolean };
}

/** The TroveFlows fields that are summed legs. */
type FlowLeg = Exclude<keyof TroveFlows, "debtNet">;

function replayLifetime(events: BaseActivityEvent[]): TroveFlows {
  const f: TroveFlows = {
    deposited: 0,
    withdrawn: 0,
    collLiquidated: 0,
    collRedeemed: 0,
    collFromRedist: 0,
    borrowed: 0,
    repaid: 0,
    debtLiquidated: 0,
    debtRedeemed: 0,
    collRedeemedUsd: 0,
    redemptionsUnpriced: 0,
    debtNet: { borrowed: 0, repaid: 0, liquidated: 0, redeemed: 0, windowed: false },
  };
  for (const ev of events) {
    if (!isAsymmetryEvent(ev)) continue;
    const ctx = ev.context.data;
    // The act's collateral move is the net change less what a redistribution
    // added on the same touch (forkCollMove). That gain is its own leg, so the
    // flows still reconcile to the recorded balance.
    const collMove = forkCollMove(ctx);
    f.collFromRedist += (Number(ctx.collDelta) || 0) - collMove;
    // The act's own debt move (TroveOperation) is what was repaid, redeemed or
    // liquidated; the rest of the net change (upfront fee, interest accrued
    // since the last touch, redistributed debt) is debt added, so the flows
    // still reconcile to the recorded balance.
    const { value: debtMove, fromOperation } = forkDebtMove(ctx);
    const net = !fromOperation;
    f.borrowed += (Number(ctx.debtDelta) || 0) - debtMove;
    if (ctx.eventType === "liquidate") {
      f.collLiquidated += Math.abs(Math.min(collMove, 0));
      f.debtLiquidated += Math.abs(Math.min(debtMove, 0));
      if (net && debtMove < 0) f.debtNet.liquidated += 1;
      continue;
    }
    if (ctx.eventType === "redeemCollateral") {
      const taken = Math.abs(Math.min(collMove, 0));
      f.collRedeemed += taken;
      f.debtRedeemed += Math.abs(Math.min(debtMove, 0));
      if (net && debtMove < 0) f.debtNet.redeemed += 1;
      const px = ctx.priceAtBlock?.usd;
      if (taken > 0) {
        if (px != null && px > 0) f.collRedeemedUsd += taken * px;
        else f.redemptionsUnpriced += 1;
      }
      continue;
    }
    if (collMove > 0) f.deposited += collMove;
    else f.withdrawn += -collMove;
    if (debtMove > 0) f.borrowed += debtMove;
    else f.repaid += -debtMove;
    if (net && debtMove > 0) f.debtNet.borrowed += 1;
    if (net && debtMove < 0) f.debtNet.repaid += 1;
  }
  return f;
}

/**
 * The lifetime flows for a WINDOWED page: the opening balance's own legs
 * seeded first, the loaded rows' replay added on top. The two halves never
 * overlap — the opening balance covers `block_number < cutoffBlock` and every
 * event passed in is at or after it — so summing them is addition, not
 * reconciliation, and the compute's own reconcile gate then checks the MERGED
 * total against the latest recorded balances exactly as it always has.
 *
 * The opening legs arrive as base-unit integer strings with their decimals
 * stated per bucket (the branch's own for collateral — the BTC branches are 8
 * — and the 18-decimal stable for debt), and the leg names are the TroveFlows
 * fields verbatim, so the merge needs no translation table. A leg that cannot
 * be scaled returns undefined for the WHOLE layer: a lifetime figure short by
 * whatever the summarised part held is a wrong answer, not a partial one.
 */
export function asymmetryLifetimeWithOpening(
  events: BaseActivityEvent[],
  opening: TimelineOpeningBalance | null | undefined,
  folders?: readonly ServedFolder[] | null,
): TroveFlows | undefined {
  // Undefined = nothing outside `events`, so the reducer reads them as the
  // whole history. On a grouped answer the folders hold members `events` does
  // not, and their flows are the third half of the partition (the summary
  // below the cut, the events and the folders above it).
  if (!opening && (folders?.length ?? 0) === 0) return undefined;
  const f = replayLifetime(events);
  f.debtNet.windowed = true;
  let openingRedeemed = 0;
  let openingValued = false;
  for (const bucket of mergeFlowBuckets(opening?.flows, folderFlows(folders))) {
    for (const [leg, raw] of Object.entries(bucket.legs)) {
      if (!(leg in f) || leg === "debtNet") continue;
      const value = scaleBaseUnits(raw, bucket.decimals);
      if (value == null) return undefined;
      f[leg as FlowLeg] += value;
      if (leg === "collRedeemed") openingRedeemed += value;
      if (leg === "collRedeemedUsd" || leg === "redemptionsUnpriced") openingValued = true;
    }
  }
  // A summary that predates the priced leg leaves the value below the cut
  // unknown, so the at-redemption total is not stated.
  if (openingRedeemed > 0 && !openingValued) f.redemptionsUnpriced += 1;
  return f;
}

export function computeAsymmetryEconomics(
  view: AsymmetryTroveView,
  events?: BaseActivityEvent[],
  /** The merged whole-history flows on a windowed page (see
   *  asymmetryLifetimeWithOpening). Present, it IS the lifetime layer and
   *  `events` takes no part in it; absent, the events replay as they always
   *  did. A windowed page whose opening balance has not arrived passes
   *  NEITHER — the lifetime layer states nothing rather than a window's
   *  arithmetic. */
  precomputedLifetime?: TroveFlows,
): LiquityForkTowerData {
  const coords = {
    collateralType: view.collateralType,
    blockNumber: view.atBlock,
    troveId: view.id,
    isBatched: view.isBatched,
  };
  // Strict per-total guard: value ONLY when every contributing line can be
  // priced — the collateral needs the branch price; the debt's $1 face rides
  // along with it (a lone face-valued debt would be a half-valued tower).
  const priced = view.priceUsd != null && view.priceUsd > 0;
  const usdOf = (symbol: string, amount: number): number | null =>
    !priced ? null : symbol === DEBT_SYMBOL ? amount : amount * (view.priceUsd as number);

  const line = (
    key: string,
    symbol: string,
    amount: number,
    prov: TowerLine["prov"],
    flowLabel?: string,
    flowKind?: TowerLine["flowKind"],
  ): TowerLine => ({
    key,
    symbol,
    amount,
    usd: usdOf(symbol, amount),
    prov,
    ...(flowLabel ? { flowLabel } : {}),
    ...(flowKind ? { flowKind } : {}),
  });

  const collateral: TowerLine[] =
    view.collateral > 0
      ? [line(view.collateralType, view.collateralType, view.collateral, positionCollateralProv(coords))]
      : [];
  const debt: TowerLine[] = view.debt > 0 ? [line(DEBT_SYMBOL, DEBT_SYMBOL, view.debt, positionDebtProv(coords))] : [];

  // ── Lifetime layer — only when the replayed flows reconcile to the latest
  //    recorded balances (a partial capture must not pose as all-time truth). ──
  const f = precomputedLifetime ?? (events && events.length > 0 ? replayLifetime(events) : null);
  const reconciles =
    f != null &&
    flowsReconcile(
      f.deposited + f.collFromRedist - f.withdrawn - f.collLiquidated - f.collRedeemed,
      view.collateral,
      f.deposited + f.collFromRedist + f.withdrawn + f.collLiquidated + f.collRedeemed,
    ) &&
    flowsReconcile(
      f.borrowed - f.repaid - f.debtLiquidated - f.debtRedeemed,
      view.debt,
      f.borrowed + f.repaid + f.debtLiquidated + f.debtRedeemed,
    );

  // How many of a debt flow's events counted the net change, for its receipt.
  const debtNetOf = (flow: LiquityForkLifetimeFlow) => {
    if (f == null) return undefined;
    const n = f.debtNet;
    const count =
      flow === "borrowed"
        ? n.borrowed
        : flow === "repaid"
          ? n.repaid
          : flow === "liquidated debt"
            ? n.liquidated
            : flow === "redeemed debt"
              ? n.redeemed
              : 0;
    return { count, windowed: n.windowed };
  };

  const flowLine = (
    amount: number,
    symbol: string,
    key: string,
    flow: LiquityForkLifetimeFlow,
    label?: string,
    flowKind?: TowerLine["flowKind"],
  ): TowerLine[] =>
    reconciles && amount > DUST
      ? [line(key, symbol, amount, lifetimeFlowProv(flow, coords, debtNetOf(flow)), label, flowKind)]
      : [];

  const collExited = flowLine(f?.withdrawn ?? 0, view.collateralType, "coll-withdrawn", "withdrawn");
  const collReceived = flowLine(
    f?.collFromRedist ?? 0,
    view.collateralType,
    "coll-redist",
    "redistribution gains",
    "Redistribution gains",
  );
  const collLiquidated = [
    ...flowLine(f?.collLiquidated ?? 0, view.collateralType, "coll-liq", "liquidated collateral"),
    ...flowLine(
      f?.collRedeemed ?? 0,
      view.collateralType,
      "coll-redeemed",
      "redeemed collateral",
      "Redeemed",
      "redeemed",
    ),
  ];
  const debtExited = flowLine(f?.repaid ?? 0, DEBT_SYMBOL, "debt-repaid", "repaid");
  const debtLiquidated = [
    ...flowLine(f?.debtLiquidated ?? 0, DEBT_SYMBOL, "debt-liq", "liquidated debt"),
    ...flowLine(f?.debtRedeemed ?? 0, DEBT_SYMBOL, "debt-redeemed", "redeemed debt", "Redeemed", "redeemed"),
  ];

  const contributing = [
    ...collateral,
    ...debt,
    ...collExited,
    ...collReceived,
    ...collLiquidated,
    ...debtExited,
    ...debtLiquidated,
  ];
  const valued = contributing.length > 0 && contributing.every((l) => l.usd != null);

  const inflow = (amount: number, symbol: string): number => {
    if (!reconciles || amount <= DUST) return 0;
    return valued ? (usdOf(symbol, amount) ?? 0) : amount;
  };

  const redemptionOutcome =
    reconciles && f != null && f.debtRedeemed > DUST
      ? {
          debtCleared: f.debtRedeemed,
          collTaken: f.collRedeemed,
          collValueAtRedemption: f.redemptionsUnpriced === 0 ? f.collRedeemedUsd : null,
          currentPrice: priced ? (view.priceUsd as number) : null,
        }
      : undefined;

  return {
    ...(redemptionOutcome ? { redemptionOutcome } : {}),
    valued,
    // The branch's own PriceFeed → chain-derived, so the USD bars survive
    // On-chain-values; the debt leg is the $1 redemption face.
    priceKind: valued ? "chain-derived" : undefined,
    collateral: {
      current: collateral,
      interest: null,
      exited: collExited,
      liquidated: collLiquidated,
      received: collReceived,
      lifetimeInflow: inflow(f?.deposited ?? 0, view.collateralType),
    },
    debt: {
      current: debt,
      interest: null,
      exited: debtExited,
      liquidated: debtLiquidated,
      lifetimeInflow: inflow(f?.borrowed ?? 0, DEBT_SYMBOL),
    },
    collateralListLabel: `Collateral · ${view.collateralType}`,
    debtListLabel: `Debt · ${DEBT_SYMBOL}`,
    flowsNote:
      "The tower shows the position as it stands; every inflow and outflow that produced it is in the timeline below, event by event.",
    interestNote: valued
      ? "Asymmetry is a Liquity V2 fork: each Trove carries an annual interest rate. The USDaf figure is the Trove's debt at its last change — interest built up since isn't counted here, and the position card shows the live total. Collateral is valued at the branch's price and the debt at USDaf's $1 redemption face, the protocol's reckoning on both sides. Lifetime bars sum the Trove's recorded deltas; the borrowed total counts every debt increase its events recorded — new draws, 7-day interest fees, and interest applied when an operation touched the Trove."
      : "Asymmetry is a Liquity V2 fork: each Trove carries an annual interest rate. The USDaf figure is the Trove's debt at its last change; interest built up since isn't counted here. The branch's price wasn't available on this load, so the tower shows amounts only — it never asserts a partial dollar total. Lifetime bars sum the Trove's recorded deltas; the borrowed total counts every debt increase its events recorded — new draws, 7-day interest fees, and interest applied when an operation touched the Trove.",
  };
}
