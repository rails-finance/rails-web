// Polaris liquidation forensics — the valued two-leg breakdown, in the
// market's own unit.
// ----------------------------------------------------------------------------
// Modelled on the Liquity-fork adapter (components/protocol/liquity-fork/
// liquity-fork-forensics.ts): the collateral leg valued at the block, the debt
// leg at the face the protocol's own ICR math uses, the premium derived from
// the two and checked against the deployment's own constant.
//
// THE LEG IS NOT THE SEIZED TOTAL. `_collLiquidated` is the ENTIRE collateral
// the manager took; the owner's `_collSurplus` and the liquidator's
// `_collateralComp` are carved out of it, so what the Earn Pool received
// is `_collLiquidated − _collSurplus − _collateralComp`. Valued at the block
// and divided by `_debtLiquidated`, that leg lands on the protocol's own 5%
// penalty to four decimal places on both of Sepolia's liquidations; the whole
// seized figure over the same debt is a different quantity — the CDP's
// collateral ratio at the moment it fired — and is stated as such in the
// explainer, never as the premium.
//
// UNITS: everything is in the market's own stablecoin (USDp, or GOLDp on the
// gold market), from the oracle-at-block lane's `previewPrice()`. Never "$".
// The shared card's leg field is called `usd` for the Aave build's sake; here
// the number in it is a value in the debt unit, and the receipts say so.
//
// Undefined when the oracle-at-block lane has not priced the event's block —
// the card then stays native-only, exactly as the fork adapter does.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { PolarisContext } from "@/lib/shared/types/event-shape";
import type { LiquidationForensicsProps } from "@/components/shared/liquidation-forensics";
import {
  atBlockPriceProv,
  liqPoolLegProv,
  liqLegValueProv,
  liqPremiumProv,
  liqPenaltyConstantProv,
  type PolarisCoords,
} from "@/lib/polaris/event-provenance";
import { PETH, POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { formatExact, numberText } from "@/lib/utils/format";

/** A receipt's input that was not read. */
const NOT_READ = "not read";

/** The deployment's own liquidation constants, read on BOTH markets'
 *  cdpManagers at block 11,674,201 (2026-09-10) — identical on each:
 *  `LIQUIDATION_PENALTY_SP()` 0.05e18, `LIQUIDATION_PENALTY_REDISTRIBUTION()`
 *  0.15e18, `MCR()` 1.15e18. Constants of the deployment, so they are stated
 *  here rather than read per event; the receipts name the function to re-run
 *  and the block they were read at. */
export const POLARIS_LIQ_CONSTANTS = {
  sp: { fn: "LIQUIDATION_PENALTY_SP()", fraction: 0.05, raw: "50000000000000000", label: "5%" },
  redistribution: {
    fn: "LIQUIDATION_PENALTY_REDISTRIBUTION()",
    fraction: 0.15,
    raw: "150000000000000000",
    label: "15%",
  },
  /** The minimum collateral ratio, the liquidation line in every mode.
   *  Defensive mode's 150% gates opens only. */
  mcr: { fn: "MCR()", fraction: 1.15, raw: "1150000000000000000", label: "115%" },
  /** The fixed gas compensation each CDP escrows at open, beside its
   *  collateral: returned on close, paid to the liquidator on a liquidation
   *  (the Liquidation's flat compensation). rails-ops TO-DO-polaris-scoping
   *  §4.6 records it; the open tx of usdp/2266 sends 0.05 pETH for a
   *  0.0125 pETH collateral. */
  gasComp: { fn: "fixedGasComp", amount: 0.0375, label: "0.0375 pETH" },
  readAtBlock: 11674201,
} as const;

/** The market's own unit — USDp to 2dp, GOLDp to 4dp (the finer precision an
 *  ounce of gold's own price needs). Exported so the detail, the explainer and
 *  the markdown export all state a figure the same way. */
export const polarisValueFormat =
  (market: PolarisMarket) =>
  (n: number): string =>
    numberText(n, {
      minimumFractionDigits: market === "goldp" ? 4 : 2,
      maximumFractionDigits: market === "goldp" ? 4 : 2,
    });

const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

/** The figures the forensics rests on, shared by the card, the explainer and
 *  the markdown export so no surface can state a different number. */
export interface PolarisLiquidationFigures {
  /** Which constant the protocol applied — the Earn Pool's or the
   *  redistribution's. */
  path: "sp" | "redistribution";
  /** The collateral leg the penalty applies to, in pETH; null where the owner's
   *  surplus or the liquidator's compensation was not read, which leaves the
   *  leg's value and the premium unknown too (ui-jobs 1299). */
  leg: number | null;
  /** That leg valued at the block's feed price, in the market's own unit. */
  legValue: number | null;
  /** The debt the leg cleared, at face, in the market's own unit. */
  cleared: number;
  /** legValue ÷ cleared − 1. */
  premium: number | null;
  /** The ENTIRE seized collateral valued at the same price ÷ the same debt —
   *  the CDP's collateral ratio at the moment it fired. */
  icrAtFire: number;
  /** pETH in the market's own unit at this block. */
  priceInDebt: number;
}

/** The figures, or undefined when this row cannot carry them: no at-block
 *  price, no debt cleared, or a MIXED liquidation.
 *
 *  ⚠️ The redistribution path is UNEXERCISED on Sepolia as of 2026-09-10 —
 *  both of the two liquidations the index has ever seen were absorbed whole by
 *  the Earn Pool (`_debtRedistributed` = 0 on each). The branch below is built from the log's own
 *  fields so a redistribution renders the moment one appears, but no fixture
 *  proves it and the verifier asserts only the Earn Pool path — extend it
 *  when a redistributed liquidation lands. A MIXED row (both legs non-zero) is
 *  refused outright: the log does not say how the surplus and the liquidator's
 *  compensation split across the two paths, so neither leg could be stated
 *  without inventing that split. */
export function polarisLiquidationFigures(ctx: PolarisContext): PolarisLiquidationFigures | undefined {
  const price = ctx.priceAtBlock?.pethInDebt;
  if (price == null || !Number.isFinite(price) || price <= 0) return undefined;

  const seized = num(ctx.collLiquidated);
  const clearedSp = num(ctx.debtLiquidated);
  const redistColl = num(ctx.collRedistributed);
  const redistDebt = num(ctx.debtRedistributed);

  const spPath = clearedSp > 0;
  const redistPath = redistDebt > 0;
  if (spPath === redistPath) return undefined; // neither, or a mixed row (see above)

  const wholeSeized = spPath ? seized : redistColl;
  const cleared = spPath ? clearedSp : redistDebt;
  const unread = ctx.collSurplus == null || ctx.collateralComp == null;
  const leg = unread ? null : wholeSeized - num(ctx.collSurplus) - num(ctx.collateralComp);
  if (!((leg ?? wholeSeized) > 0) || !(cleared > 0)) return undefined;

  const legValue = leg == null ? null : leg * price;
  return {
    path: spPath ? "sp" : "redistribution",
    leg,
    legValue,
    cleared,
    premium: legValue == null ? null : legValue / cleared - 1,
    icrAtFire: (wholeSeized * price) / cleared,
    priceInDebt: price,
  };
}

/** The valued breakdown for the shared card. Undefined exactly where
 *  `polarisLiquidationFigures` is. */
export function buildPolarisLiquidationForensics(
  d: PolarisDeployment,
  ctx: PolarisContext,
  coords: PolarisCoords,
  market: PolarisMarket,
): LiquidationForensicsProps | undefined {
  const f = polarisLiquidationFigures(ctx);
  if (!f) return undefined;

  const stable = POLARIS_MARKET_CONFIG[market].stable.symbol;
  const value = polarisValueFormat(market);
  const constant = POLARIS_LIQ_CONSTANTS[f.path];
  const legName = f.path === "sp" ? ("pool collateral" as const) : ("redistributed collateral" as const);
  const exactPrice = formatExact(f.priceInDebt);

  return {
    seized: {
      symbol: stable,
      usd: f.legValue,
      usdProv: liqLegValueProv(d, legName, coords, {
        amount: f.leg == null ? NOT_READ : `${formatExact(f.leg)} ${PETH.symbol}`,
        priceInDebt: `${exactPrice} ${stable}`,
      }),
    },
    cleared: {
      symbol: stable,
      usd: f.cleared,
      usdProv: liqLegValueProv(d, "cleared debt", coords, { amount: `${formatExact(f.cleared)} ${stable}` }),
    },
    premium: f.premium,
    premiumProv: liqPremiumProv(d, coords, {
      legValue: f.legValue == null ? NOT_READ : `${value(f.legValue)} ${stable}`,
      clearedValue: `${value(f.cleared)} ${stable}`,
      constant: constant.label,
      fn: constant.fn,
    }),
    // The valued leg is the pool's share of the seizure, not all of it.
    seizedLabel: f.path === "sp" ? "Pool's take, valued at liquidation" : "Redistributed, valued at liquidation",
    clearedLabel: "Debt cleared",
    premiumLabel: f.path === "sp" ? "Earn Pool's premium" : "Redistribution premium",
    premiumReference: {
      label: "protocol's liquidation penalty",
      value: constant.label,
      prov: liqPenaltyConstantProv(d, coords, f.path, {
        fn: constant.fn,
        value: constant.label,
        raw: constant.raw,
        readAtBlock: POLARIS_LIQ_CONSTANTS.readAtBlock,
      }),
    },
    // The card carries the row's ONE at-block price pill: the detail's
    // standalone `AtBlockPriceFootnote` is withheld on a liquidation row so
    // the same price is never stated twice.
    pricePills: ctx.priceAtBlock
      ? [
          {
            symbol: PETH.symbol,
            address: d.contracts.tokens.peth,
            priceUsd: f.priceInDebt,
            priceProv: atBlockPriceProv(d, coords, ctx.priceAtBlock, market),
            note: "oracle at block",
            noToday: true,
            unit: stable,
          },
        ]
      : [],
    format: { value, price: value },
  };
}

/** The receipt for the derived pool-leg row in the detail's native-unit grid —
 *  built here so the row and the card cannot disagree about the subtraction. */
export function polarisPoolLegProv(d: PolarisDeployment, ctx: PolarisContext, coords: PolarisCoords) {
  const said = (v?: string) => (v == null ? NOT_READ : `${formatExact(num(v))} ${PETH.symbol}`);
  return liqPoolLegProv(d, coords, {
    seized: said(ctx.collLiquidated),
    surplus: said(ctx.collSurplus),
    comp: said(ctx.collateralComp),
  });
}
