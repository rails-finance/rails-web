"use client";

// Polaris event body (T2) — the card's `cells`, `notes` and the at-block price
// for its price row (ui-jobs 309). A touch renders the CDP's two resulting
// figures (collateral / debt — each the
// log's own `_newColl` / `_newDebt`) with before→after transitions built from
// the lag columns, then the protocol's own legs grouped as the twelve-field
// log states them: interest · gains · the PSM shares · a settlement mint. The
// rate in force at the touch stands under the grid as a line. A
// liquidation renders the pool/redistribution split and the liquidator's
// compensation; a transfer states from → to as a note, with no cells.
//
// The grid is native units throughout. A liquidation adds one valued block
// beneath it — the shared LiquidationForensics, fed by
// polaris-liquidation-forensics.ts — and even that is denominated in the
// MARKET'S own unit (USDp / GOLDp at the feed's price at the event's block),
// never in dollars.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { PolarisContext } from "@/lib/shared/types/event-shape";
import type { ReactNode } from "react";
import {
  chainTruthCells,
  chainTruthDeltaValue,
  type ChainTruthStat,
  type ChainTruthTransition,
} from "@/components/shared/chain-truth-event";
import type { EventCells } from "@/components/shared/event-cells";
import type { EventPriceChip } from "@/components/shared/event-price-row";
import { LinkedAddress } from "@/components/shared/linked-address";
import { Prov } from "@/components/shared/provenance";
import { LiquidationForensics } from "@/components/shared/liquidation-forensics";
import {
  POLARIS_LIQ_CONSTANTS,
  buildPolarisLiquidationForensics,
  polarisLiquidationFigures,
  polarisPoolLegProv,
  polarisValueFormat,
} from "./polaris-liquidation-forensics";
import {
  ledgerFieldProv,
  beforeProv,
  netChangeProv,
  liquidationFieldProv,
  rateInForceProv,
  transferProv,
  liquidatorProv,
  atBlockPriceProv,
  gasCompEscrowProv,
  gasCompReturnProv,
  crAtEventProv,
  crBeforeAtEventProv,
  crChangeAtEventProv,
  type PolarisCoords,
  type PolarisLedgerField,
  type PolarisLiquidationField,
} from "@/lib/polaris/event-provenance";
import { crPct1, crPct2, polarisCrAtEvent, polarisCrReceipt, type PolarisCrAtEvent } from "@/lib/polaris/cr-at-event";
import { PETH, POLARIS_MARKET_CONFIG } from "@/lib/polaris/asset-catalog";
import { formatNumber, formatExact, numberText } from "@/lib/utils/format";
import { TipLabel } from "@/components/shared/tip-label";
import type { EventSheet } from "@/components/shared/event-sheet";
import { polarisSheet } from "./polaris-sheet";
import { POLARIS_WORDS } from "@/lib/polaris/event-templates";

/** The primary rate, glossed where a row first states it. */
const PRIMARY_RATE_TIP =
  "The primary rate is the part of the market's interest rate that moves with its stablecoin's peg: it rises when traders redeem through the peg stability module (PSM) and falls when they mint. The market adds a secondary rate, which rises with its debt-to-reserve ratio, and a position pays both on its debt.";

/** The market's own unit — USDp to 2dp, GOLDp to 4dp (the finer precision an
 *  ounce of gold's own price needs). Stated once, beside the forensics that
 *  values the liquidation legs in the same unit. */
const priceFormat = polarisValueFormat;

/** The opened card's parts. */
export interface PolarisEventBody {
  cells: EventCells;
  /** T2 as a balance sheet (ui-jobs 330) for an open, an adjust and a close;
   *  a liquidation and a transfer keep the cells. */
  sheet?: EventSheet;
  notes?: ReactNode;
  /** pETH at the block in the market's unit, for the price row. */
  price?: EventPriceChip;
}

const NOT_READ = POLARIS_WORDS.sheet_figure_not_read;
const fmt = (human?: string): string => (human == null ? "—" : formatNumber(Math.abs(Number(human))));
const num = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n : 0;
};

function transitionOf(
  d: PolarisDeployment,
  after: string | undefined,
  before: string | undefined,
  what: "coll" | "debt",
  coords: PolarisCoords,
  rawBefore?: string,
  opens?: boolean,
): ChainTruthTransition | undefined {
  const afterN = after != null ? Number(after) : null;
  const beforeN = before != null ? Number(before) : null;
  if (afterN == null || beforeN == null || !Number.isFinite(afterN) || !Number.isFinite(beforeN)) return undefined;
  const changeN = afterN - beforeN;
  if (changeN === 0) return undefined;
  const sign = changeN >= 0 ? "+" : "−";
  return {
    before: formatNumber(beforeN),
    beforeExact: formatExact(beforeN),
    beforeProv: beforeProv(d, what, coords, rawBefore, opens),
    change: `${sign}${formatNumber(Math.abs(changeN))}`,
    changeExact: `${sign}${formatExact(Math.abs(changeN))}`,
    changeProv: netChangeProv(d, what, coords, { after: formatExact(afterN), before: formatExact(beforeN) }),
  };
}

/** The ratio's before-to-after transition: the lag columns at the SAME
 *  block's price against the resulting figures, the change in percentage
 *  points (U+2212 minus). Undefined on the open (no debt before), on a
 *  liquidation (the at-fire figure has no before) and where nothing moved. */
function crTransitionOf(
  d: PolarisDeployment,
  ctx: PolarisContext,
  cr: PolarisCrAtEvent,
  coords: PolarisCoords,
): ChainTruthTransition | undefined {
  if (cr.source !== "formula" || cr.beforePct == null) return undefined;
  const change = cr.pct - cr.beforePct;
  if (Math.abs(change) < 0.005) return undefined;
  const sign = change >= 0 ? "+" : "−";
  const stable = POLARIS_MARKET_CONFIG[ctx.market].stable.symbol;
  return {
    before: crPct1(cr.beforePct),
    beforeExact: crPct2(cr.beforePct),
    beforeProv: crBeforeAtEventProv(d, coords, {
      collBefore: `${formatExact(num(ctx.collBefore))} ${PETH.symbol}`,
      priceInDebt: `${formatExact(cr.price)} ${stable}`,
      debtBefore: `${formatExact(num(ctx.debtBefore))} ${stable}`,
    }),
    change: `${sign}${Math.abs(change).toFixed(1)} pts`,
    changeExact: `${sign}${Math.abs(change).toFixed(2)} pts`,
    changeProv: crChangeAtEventProv(d, coords, { after: crPct2(cr.pct), before: crPct2(cr.beforePct) }),
  };
}

/** `ledgers`: the page ties its timeline to the Lifetime flows panel, so the
 *  Collateral and Debt cells open into their ledgers. */
export function polarisEventBody(
  d: PolarisDeployment,
  ctx: PolarisContext,
  coords: PolarisCoords,
  ledgers: boolean,
  /** The CDP's previous event, where the page hands it down. */
  prev?: PolarisContext,
  /** That event's block, which its stored prices were read at. */
  prevBlock?: number,
): PolarisEventBody {
  const stable = ctx.stableSymbol;
  const stableAddr = d.contracts.markets[ctx.market].stable;

  if (ctx.eventType === "transfer") {
    return {
      cells: { none: "a transfer moves no collateral or debt" },
      notes: (
        <div className="px-5 py-2 text-xs text-rb-500">
          <Prov info={transferProv(d, coords)}>
            <span>
              Custody moved
              {ctx.fromAddr ? (
                <>
                  {" "}
                  from <LinkedAddress address={ctx.fromAddr} holderOf={d.session} />
                </>
              ) : null}
              {ctx.toAddr ? (
                <>
                  {" "}
                  to <LinkedAddress address={ctx.toAddr} holderOf={d.session} />
                </>
              ) : null}
              : the position&rsquo;s collateral and debt did not change.
            </span>
          </Prov>
        </div>
      ),
    };
  }

  // The Collateral and Debt cells open into the Lifetime flows ledgers where
  // the page has the panel; while its model is on its way they stand as
  // placeholder rows (components/protocol/polaris/polaris-ledger.tsx).

  const stats: ChainTruthStat[] = [];
  /** A protocol leg, signed by what it does to the CDP: "+" adds to the
   *  collateral or the debt, "−" takes from it. `lowers` flips a field the
   *  log states as a magnitude that comes OFF the debt (a stability gain). */
  const leg = (field: PolarisLedgerField, label: string, symbol: string, address: string, lowers = false): void => {
    const v = ctx[field];
    if (v == null || num(v) === 0) return;
    const signedN = lowers ? -Math.abs(num(v)) : num(v);
    stats.push({
      label,
      // The field's decimal string, as the sheet and the explanation key it.
      value: chainTruthDeltaValue(Math.abs(num(v)), true, v),
      display: `${signedN < 0 ? "−" : "+"}${fmt(v)}`,
      symbol,
      address,
      prov: ledgerFieldProv(d, field, coords, ctx.raw?.[field]),
    });
  };
  const liq = (field: PolarisLiquidationField, label: string, symbol: string, address: string): void => {
    const v = ctx[field];
    // The two shares taken out of the pool's: unread, they say so.
    const unread = v == null && (field === "collateralComp" || field === "collSurplus");
    if (!unread && num(v) === 0) return;
    // The exact figure the head's legs register (polarisLiquidationDeltas, the surplus clause), shown as before.
    stats.push({
      label,
      ...(unread
        ? { value: NOT_READ, display: NOT_READ, symbol: "" }
        : { value: formatExact(num(v)), display: fmt(v), symbol }),
      address,
      prov: liquidationFieldProv(d, field, coords, ctx.raw?.[field]),
    });
  };

  // The two resulting figures, with their transitions.
  if (ctx.newColl != null)
    stats.push({
      label: "Collateral",
      // Shown to three decimals; the tip and the receipt carry the exact
      // decimal, as the before figure beside it does.
      value: formatExact(num(ctx.newColl)),
      display: fmt(ctx.newColl),
      symbol: PETH.symbol,
      address: d.contracts.tokens.peth,
      prov: ledgerFieldProv(d, "newColl", coords, ctx.raw?.newColl),
      transition: transitionOf(
        d,
        ctx.newColl,
        ctx.collBefore,
        "coll",
        coords,
        ctx.raw?.collBefore,
        ctx.eventType === "open",
      ),
      changed: ctx.newColl !== ctx.collBefore,
      ...(ledgers ? { ledger: "collateral" as const } : {}),
    });
  if (ctx.newDebt != null)
    stats.push({
      label: "Debt",
      // Shown to three decimals; the tip and the receipt carry the exact
      // decimal, as the before figure beside it does.
      value: formatExact(num(ctx.newDebt)),
      display: fmt(ctx.newDebt),
      symbol: stable,
      address: stableAddr,
      prov: ledgerFieldProv(d, "newDebt", coords, ctx.raw?.newDebt),
      transition: transitionOf(
        d,
        ctx.newDebt,
        ctx.debtBefore,
        "debt",
        coords,
        ctx.raw?.debtBefore,
        ctx.eventType === "open",
      ),
      changed: ctx.newDebt !== ctx.debtBefore,
      ...(ledgers ? { ledger: "debt" as const } : {}),
    });

  // The collateral ratio at this event, always on (as Liquity V2's metric is):
  // the resulting figures at the block's own price, or the ratio at fire on a
  // liquidation (lib/polaris/cr-at-event.ts, the one place the figure is
  // computed). A dash where the lane has no price for the block, or where
  // the row leaves no debt to divide by (a close). The grid draws no chip for
  // an empty symbol.
  {
    const cr = polarisCrAtEvent(ctx);
    if (cr) {
      const r = polarisCrReceipt(d, ctx, coords, cr);
      stats.push({
        label: "Collateral ratio",
        value: crPct1(cr.pct),
        symbol: "",
        prov: r.info,
        transition: crTransitionOf(d, ctx, cr, coords),
        changed: cr.source !== "formula" || ctx.newColl !== ctx.collBefore || ctx.newDebt !== ctx.debtBefore,
      });
    } else {
      stats.push({
        label: "Collateral ratio",
        value: "—",
        symbol: "",
        prov: crAtEventProv(d, coords, {
          newColl: ctx.newColl != null ? `${formatExact(num(ctx.newColl))} ${PETH.symbol}` : "—",
          priceInDebt: ctx.priceAtBlock ? `${formatExact(ctx.priceAtBlock.pethInDebt)} ${stable}` : "—",
          newDebt: ctx.newDebt != null ? `${formatExact(num(ctx.newDebt))} ${stable}` : "—",
          mcrPct: POLARIS_LIQ_CONSTANTS.mcr.label,
          unread:
            ctx.newDebt != null && num(ctx.newDebt) <= 0
              ? "debt"
              : ctx.newColl == null || ctx.newDebt == null
                ? "figures"
                : "price",
        }),
        changed: false,
      });
    }
  }

  const figures = ctx.eventType === "liquidate" ? polarisLiquidationFigures(ctx) : undefined;

  if (ctx.eventType === "liquidate") {
    // `_collLiquidated` is the ENTIRE collateral seized — the owner's surplus
    // and the liquidator's compensation come out of it — so the row says
    // "seized" and the pool's own leg is stated separately, derived from the
    // three emitted fields.
    // One sum that closes: the seized collateral, then the three places it
    // went. The gas compensation comes last and apart — it is the escrow the
    // CDP set aside at opening, outside the seized figure.
    liq("collLiquidated", "Collateral seized", PETH.symbol, d.contracts.tokens.peth);
    if (figures?.path === "sp")
      stats.push({
        label: "Of which to the Earn Pool",
        ...(figures.leg == null
          ? { value: NOT_READ, display: NOT_READ, symbol: "" }
          : { value: formatNumber(figures.leg), symbol: PETH.symbol }),
        address: d.contracts.tokens.peth,
        prov: polarisPoolLegProv(d, ctx, coords),
      });
    liq("collRedistributed", "Of which redistributed to other positions", PETH.symbol, d.contracts.tokens.peth);
    liq("collateralComp", "Of which to the liquidator (0.5%)", PETH.symbol, d.contracts.tokens.peth);
    liq("collSurplus", "Of which surplus for the owner to claim", PETH.symbol, d.contracts.tokens.peth);
    liq("debtLiquidated", "Debt absorbed by the pool", stable, stableAddr);
    liq("debtRedistributed", "Debt redistributed", stable, stableAddr);
    if (ctx.flatComp != null && num(ctx.flatComp) !== 0) {
      // A round constant, stated whole so it reads as the open row's escrow.
      const flat = numberText(num(ctx.flatComp), { maximumFractionDigits: 6 });
      stats.push({
        label: "Gas compensation, from the escrow sent at the open",
        value: flat,
        display: flat,
        symbol: PETH.symbol,
        address: d.contracts.tokens.peth,
        prov: liquidationFieldProv(d, "flatComp", coords, ctx.raw?.flatComp),
      });
    }
  }

  // The protocol's legs at this touch — grouped: interest · gains · PSM · the
  // stables minted to the holder.
  leg("accruedInterest", "Interest charged · debt", stable, stableAddr);
  leg("stableGain", "Stability gain · debt", stable, stableAddr, true);
  leg("bcTokenGain", "Reward pETH · collateral", PETH.symbol, d.contracts.tokens.peth);
  leg("mintRedeemCollGain", "Net PSM share · collateral", PETH.symbol, d.contracts.tokens.peth);
  leg("mintRedeemDebtGain", "Net PSM share · debt", stable, stableAddr);
  leg("stablesMintedToEnsureZeroDebt", "Minted to the holder", stable, stableAddr);

  // The gas compensation escrow, a leg of its own held apart from the
  // collateral: sent with it at the open, returned with it at the close (a
  // liquidation states it above, from the escrow). The log does not carry it;
  // the amount is the protocol's constant (POLARIS_LIQ_CONSTANTS.gasComp).
  if (ctx.eventType === "open" || ctx.eventType === "close") {
    const close = ctx.eventType === "close";
    stats.push({
      label: close
        ? "Gas compensation escrow, returned to the holder"
        : "Gas compensation escrow, sent with the collateral",
      value: String(POLARIS_LIQ_CONSTANTS.gasComp.amount),
      display: `${close ? "−" : "+"}${POLARIS_LIQ_CONSTANTS.gasComp.amount}`,
      symbol: PETH.symbol,
      address: d.contracts.tokens.peth,
      prov: close ? gasCompReturnProv(d, coords) : gasCompEscrowProv(d, coords),
    });
  }

  const forensics =
    ctx.eventType === "liquidate" ? buildPolarisLiquidationForensics(d, ctx, coords, ctx.market) : undefined;

  // The forensics block carries the at-block price pill, so the price
  // row's pill is withheld wherever it renders: one price pill on a row,
  // never two. The price is in the market's unit, so it has no "today" side.
  const price: EventPriceChip | undefined =
    ctx.priceAtBlock && !forensics
      ? {
          symbol: PETH.symbol,
          address: d.contracts.tokens.peth,
          usd: ctx.priceAtBlock.pethInDebt,
          info: atBlockPriceProv(d, coords, ctx.priceAtBlock, ctx.market),
          unit: { format: priceFormat(ctx.market), symbol: stable },
          named: { note: "oracle at block" },
        }
      : undefined;

  const sheet = polarisSheet(d, ctx, coords, prev, prevBlock);

  // The sheet states the primary rate in its Limits panel and the escrow in
  // a panel of its own; the cells carry both in the grid.
  // Who liquidated the CDP, the Liquidation log's indexed `_liquidator`.
  const liquidator =
    ctx.eventType === "liquidate" && ctx.liquidator ? (
      <div className="px-5 py-1 text-xs text-rb-500" data-liquidator="">
        {POLARIS_WORDS.liquidated_by}{" "}
        <Prov info={liquidatorProv(d, coords)} value={ctx.liquidator}>
          <LinkedAddress address={ctx.liquidator} />
        </Prov>
      </div>
    ) : null;
  const notes =
    forensics || liquidator || (!sheet && ctx.primaryRate != null) ? (
      <>
        {liquidator}
        {forensics && <LiquidationForensics {...forensics} />}
        {!sheet && ctx.primaryRate != null && (
          // px-5 mirrors the grid's inset so the line sits on the cells' left
          // edge. The figure only: the "set by the market, not the holder"
          // clause lives in the explanation bullet and the receipt.
          <div className="px-5 py-1 text-xs text-rb-500 tabular-nums">
            <Prov
              info={rateInForceProv(d, coords, ctx.raw?.primaryRate)}
              value={`${(ctx.primaryRate * 100).toFixed(2)}%`}
            >
              <span>{(ctx.primaryRate * 100).toFixed(2)}%</span>
            </Prov>{" "}
            <TipLabel text="primary rate in force" tip={PRIMARY_RATE_TIP} />
          </div>
        )}
      </>
    ) : undefined;

  return {
    // In full, three decimals — the row's and the card's rule — with the
    // token named after each figure.
    cells:
      stats.length > 0
        ? chainTruthCells(
            stats.map((st) => (st.symbol && st.display == null ? { ...st, display: st.value } : st)),
            { symbolText: true, inputs: { "Collateral ratio": ["collateral", "debt"] } },
          )
        : { none: "the event carries no figure of the position" },
    sheet,
    notes,
    price,
  };
}
