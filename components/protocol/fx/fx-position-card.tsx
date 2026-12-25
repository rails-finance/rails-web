"use client";

// f(x) position card, the tick-tree analog of the MakerDAO vault card. It is a
// slot builder (rails-ops TO-DO-position-card 322, ui-jobs 307):
// `useFxCardSlots` turns the position's view and the page's reads into one
// `PositionCardSlots` object and the shared `PositionCard`
// (components/shared/position-card.tsx) draws it, open and closed.
//
// The position page's overview (fx-first-view.tsx) reads the detail slots; the
// wallet page draws the listing card.
//
// f(x) socializes funding charges, tick rebalances and bad-debt write-offs
// across every position with NO per-position event, so the CURRENT state here
// is the SETTLED lane: the pool's own getPosition / getPositionDebtRatio
// views, swept server-side at a named head block. Settled amounts are
// RATE-NORMALIZED 1e18 units (stETH-equivalent for the wstETH pool) and the
// card labels them with the normalized symbol, never the deposit token's. USD
// is the settled collateral × the pool's oracle price, and names the block
// that price was read at. Debt is fxUSD, rendered as fxUSD and never equated
// to dollars, so the Debt headline carries no USD line.
//
// What the pool moved between the events and the settled figures is the
// overview's note (fx-overview-lines.tsx).

import { fxAtAnchor } from "@/lib/fx/latest-view";
import { FX_NO_ANCHOR } from "@/lib/fx/price-notes";
import { fxAnchorOf, fxPositionCollUsd } from "@/lib/fx/usd-receipt";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { ListingTag } from "@/components/shared/listing-tag";
import type { ReactNode } from "react";
import {
  PositionCard,
  type PositionCardExports,
  type PositionCardHead,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
} from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { WalletPill } from "@/components/shared/wallet-pill";
import { Prov } from "@/components/shared/provenance";
import {
  settledCollateralProv,
  settledDebtProv,
  settledDebtRatioProv,
  poolLineProv,
  triggerPriceProv,
  oracleLegAtProv,
  minRatioProv,
  minTriggerPriceProv,
} from "@/lib/fx/event-provenance";
import { useFxPoolTermsRead, useFxPricesAtRead, type FxPoolTerms } from "@/lib/fx/use-event-state";
import { fxEndedLiquidated, type FxLastLoan } from "@/lib/fx/loans";
import { FX_LIQUIDATION_RULE } from "@/lib/fx/row-figures";
import type { FxStateAt } from "@/lib/sources/chain/fx-event-state";
import { FX_POOLS, fxPositionSlug } from "@/lib/fx/asset-catalog";
import { fxPositionContent } from "@/lib/fx/position-content";
import { formatUnitsExact, formatUsdValue } from "@/lib/utils/format";
import { formatLiquidationPrice } from "@/lib/utils/liquidation-utils";
import { PanelFigure } from "@/components/shared/position-card-panel";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import type { FxPositionSummary } from "@/lib/sources/api/fx-positions";
import { serverReadAt } from "@/lib/shared/server-head-read";
import { fxCollateralUnitTip } from "@/lib/fx/statement-words";

const DUST = 1e-9;

/** The card view IS the listing summary: the settled lane, the implied lane
 *  and the activity meta all arrive on one row (no extra chain merge here). */
export type FxPositionView = FxPositionSummary & {
  /** What the NFT's last loan and the ones before it held (lib/fx/loans.ts);
   *  absent on a listing and null where the page's rows do not know it. */
  lastLoan?: FxLastLoan | null;
};

const short = (a: string | null): string => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");

const pctLine = (r: number) => `${(r * 100).toFixed(1).replace(/\.0$/, "")}%`;

/** The debt ratio at the oracle's min price, the price the pool judges its
 *  lines at (read at the settled block); null without the price read. */
function minPriceRatio(v: FxPositionView, px: { min: number } | null): number | null {
  const { colls, debts } = v.settled;
  if (!px || colls == null || debts == null || colls <= 0 || px.min <= 0) return null;
  return debts / (colls * px.min);
}

/** The min price at which this position reaches each of the pool's lines, each
 *  line stated in its stat's tip. */
function ratioRows(
  v: FxPositionView,
  terms: FxPoolTerms | null,
  px: { anchor: number; min: number; block: number; tick?: number | null; ticksAbove?: number | null } | null,
): PositionPanelRow[] {
  const { colls, debts, debtRatio } = v.settled;
  if (colls == null || debts == null || debtRatio == null || colls <= 0 || debtRatio <= 0) return [];
  const anchor = px?.anchor ?? debts / (colls * debtRatio);
  const sym = v.normalizedSymbol;
  const fall = (p: number, from: number) => `−${((1 - p / from) * 100).toFixed(1)}%`;
  const minRatio = minPriceRatio(v, px);

  const lines: PositionPanelRow[] = [];
  if (terms) {
    // The pool's two lines, each read from the pool with its receipt.
    const lineFigure = (which: "rebalance" | "liquidate") => (
      <Prov info={poolLineProv(v.pool, which, terms.block, serverReadAt(terms.head, terms.block))}>
        {pctLine(which === "rebalance" ? terms.rebalanceRatio : terms.liquidateRatio)}
      </Prov>
    );
    const basis = px && minRatio != null ? "min" : "anchor";
    const keeper = {
      rebalance: "from which a keeper can rebalance the position's tick",
      liquidation: "from which a keeper can liquidate the position",
    };
    const reachTip = (what: "rebalance" | "liquidation", withLiquidation = false): ReactNode => (
      <>
        The {basis} price at which this position&apos;s LTV reaches the pool&apos;s{" "}
        {lineFigure(what === "rebalance" ? "rebalance" : "liquidate")} {what} line, {keeper[what]}, with the fall from
        today&apos;s.
        {withLiquidation && (
          <>
            {" "}
            Its liquidation line is {lineFigure("liquidate")}, {keeper.liquidation}.
          </>
        )}{" "}
        It holds collateral and debt where they are now; funding keeps taking collateral, which raises this price
        slowly.
      </>
    );
    const pastLine = (): PositionPanelRow => ({
      id: "rebalance-at",
      label: "Rebalances at",
      value: <>at or past the {lineFigure("rebalance")} rebalance line now</>,
      tip: reachTip("rebalance", true),
    });
    if (px && minRatio != null) {
      if (minRatio >= terms.rebalanceRatio) lines.push(pastLine());
      else {
        const rb = debts / (colls * terms.rebalanceRatio);
        const lq = debts / (colls * terms.liquidateRatio);
        lines.push(
          {
            id: "rebalance-at",
            label: "Rebalances at",
            value: (
              <>
                <Prov
                  info={minTriggerPriceProv(v.pool, pctLine(terms.rebalanceRatio), {
                    debts,
                    colls,
                    sym,
                    line: terms.rebalanceRatio,
                  })}
                >
                  <PanelFigure>{formatLiquidationPrice(rb)}</PanelFigure>
                </Prov>{" "}
                min price ({fall(rb, px.min)})
              </>
            ),
            tip: reachTip("rebalance"),
          },
          {
            id: "liquidation-at",
            label: "Liquidates at",
            value: (
              <>
                <Prov
                  info={minTriggerPriceProv(v.pool, pctLine(terms.liquidateRatio), {
                    debts,
                    colls,
                    sym,
                    line: terms.liquidateRatio,
                  })}
                >
                  <PanelFigure>{formatLiquidationPrice(lq)}</PanelFigure>
                </Prov>{" "}
                min price ({fall(lq, px.min)})
              </>
            ),
            tip: reachTip("liquidation"),
          },
        );
      }
    } else if (debtRatio >= terms.rebalanceRatio) {
      lines.push(pastLine());
    } else {
      const at = anchor * (debtRatio / terms.rebalanceRatio);
      lines.push({
        id: "rebalance-at",
        label: "Rebalances at",
        value: (
          <>
            <Prov
              info={triggerPriceProv(v.pool, pctLine(terms.rebalanceRatio), {
                anchor,
                ratio: debtRatio,
                line: terms.rebalanceRatio,
                sym,
              })}
            >
              <PanelFigure>{formatLiquidationPrice(at)}</PanelFigure>
            </Prov>{" "}
            anchor price ({fall(at, anchor)})
          </>
        ),
        tip: reachTip("rebalance", true),
      });
    }
  }
  return lines;
}

/** The settled collateral in USD. On the detail page it is valued at the
 *  anchor price of the settled block (read with the min leg beside it), so
 *  the debt divided by it is the debt ratio. Where no anchor read stands there
 *  is no figure, and the cell says so. The wallet page's card states no
 *  dollar figure. */
function collateralUsd(
  v: FxPositionView,
  anchor: { anchor: number; block: number } | null,
  /** The anchor read is still on its way: no figure yet, and no word. */
  waiting: boolean,
): ReactNode | null {
  if (waiting || v.settled.colls == null || v.settled.colls <= 0) return null;
  // The shown product at the anchor leg, its receipt naming it and its block.
  const r = fxPositionCollUsd(v, anchor);
  if (!r) return <span className="text-xs font-normal text-rb-500">{FX_NO_ANCHOR}</span>;
  return (
    <Prov info={r.prov}>
      <span className="font-bold text-green-400">{formatUsdValue(r.usd)}</span>
    </Prov>
  );
}

export interface FxPositionCardProps {
  v: FxPositionView;
  /** `detail` on the position page, `listing` inside a listing row. */
  surface: "detail" | "listing";
  /** The card ⋮'s export shapes (Copy position, Markdown, CSV). */
  exports?: PositionCardExports | null;
}

/** The card's two reads, detail page only: the pool's terms, and the oracle's
 *  legs with the position's tick at the settled block. `settled`: the read has
 *  answered, a miss with no value. */
export interface FxCardReads {
  terms: { value: FxPoolTerms | null; settled: boolean };
  prices: { value: FxStateAt | null; settled: boolean };
}

export function useFxCardReads(v: FxPositionView, detail: boolean): FxCardReads {
  return {
    terms: useFxPoolTermsRead(detail ? v.pool : null),
    prices: useFxPricesAtRead(v.pool, v.positionId, detail && v.status === "open" ? v.settled.block : null, true),
  };
}

/** The oracle's legs at the settled block, where both were read. */
export function fxCardPrices(v: FxPositionView, pxRead: FxStateAt | null) {
  return pxRead?.anchorPrice != null && pxRead.minPrice != null && v.settled.block != null
    ? {
        anchor: Number(pxRead.anchorPrice) / 1e18,
        min: Number(pxRead.minPrice) / 1e18,
        block: v.settled.block,
        tick: pxRead.tick ?? null,
        ticksAbove: pxRead.ticksAbove ?? null,
      }
    : null;
}

export function useFxCardSlots(props: FxPositionCardProps): PositionCardSlots {
  return fxCardSlots(props, useFxCardReads(props.v, props.surface === "detail"));
}

export function fxCardSlots(
  { v: given, surface, exports }: FxPositionCardProps,
  { terms: { value: terms }, prices: pxState }: FxCardReads,
): PositionCardSlots {
  const detail = surface === "detail";
  const poolMeta = FX_POOLS[given.pool];
  const pxRead = pxState.value;
  const px = fxCardPrices(given, pxRead);
  const v = fxAtAnchor(given, px?.anchor);

  const closed = v.status === "closed";
  // Pre-sweep rows: the settled read has not landed, so the lifecycle is not
  // asserted either way.
  const status: PositionCardStatus | null = closed
    ? fxEndedLiquidated(v)
      ? { word: "Liquidated", tone: "danger" }
      : { word: "Closed", tone: "muted" }
    : v.status === "unknown"
      ? { word: "Unsettled", tone: "caution" }
      : null;

  // The detail page draws the owner on the wallet row above the card
  // (ui-jobs 228); the listing card keeps it.
  // The position's name (ui-jobs 703): the pool's token and the position id.
  const name = positionName({ market: poolMeta.tokenSymbol, noun: POSITION_NOUN.fx, id: v.positionId });
  // The pool and the position as the tag on both surfaces (ui-jobs 807).
  const tag = <ListingTag market={poolMeta.tokenSymbol} id={v.positionId} />;
  // The listing keeps the owner on the left.
  const identity = detail ? undefined : v.owner ? (
    <WalletPill wallet={v.owner} ensName={null} filterProtocol="fx" bookmark />
  ) : (
    <span className="text-xs font-normal tabular-nums text-rb-400">{short(v.owner)}</span>
  );

  const counters = {
    lastActivityAt: v.activity.lastTs,
    // The summary's eventCount is operates + liquidations; the shared pill
    // claims "excludes liquidations", so the liquidations come off here —
    // the liquidations have a badge beside it.
    eventCount: v.activity.eventCount - v.liquidationCount,
    liquidationCount: v.liquidationCount,
    ...(detail ? { liquidationRule: FX_LIQUIDATION_RULE, order: "age-last" as const } : {}),
  };
  const common = { status, identity, tag, counters, name };

  // Settled getPosition read: NORMALIZED units, labeled with the normalized
  // symbol (stETH-equivalent on the wstETH pool), never the deposit token's.
  const collateralValue =
    v.settled.colls != null ? (
      <Prov info={settledCollateralProv(v.pool, v.normalizedSymbol, v.settled.block, v.settled.basis)}>
        <AssetAmount
          value={v.settled.colls}
          symbol={v.normalizedSymbol}
          exact={formatUnitsExact(v.settled.collsRaw, 18)}
        />
      </Prov>
    ) : null;
  const debtValue =
    v.settled.debts != null ? (
      <Prov info={settledDebtProv(v.pool, v.settled.block, v.settled.basis)}>
        <AssetAmount value={v.settled.debts} symbol="fxUSD" exact={formatUnitsExact(v.settled.debtsRaw, 18)} />
      </Prov>
    ) : null;

  const minRatio = minPriceRatio(v, px);
  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;
  if (closed) {
    // Closed: the settled lane has emptied, so the heads carry the settled
    // zeros (there is no peak aggregate on the summary). The overview draws
    // the latest loan's peaks in their place (fx-first-view.tsx).
    heads = [
      {
        id: "final-collateral",
        label: CARD_VOCAB.finalCollateral,
        value: collateralValue,
      },
      {
        id: "final-debt",
        label: CARD_VOCAB.finalDebt,
        value: debtValue,
      },
    ];
    outcome = {
      word: fxEndedLiquidated(v) ? "Liquidated" : "Closed",
      dates: v.activity.lastTs ? [{ at: v.activity.lastTs }] : undefined,
    };
  } else {
    heads = [
      {
        id: "collateral",
        label: CARD_VOCAB.collateral,
        ...(v.poolSymbol !== v.normalizedSymbol
          ? { labelTip: fxCollateralUnitTip(v.poolSymbol, v.normalizedSymbol) }
          : {}),
        tier: "amount",
        value: collateralValue,
        usd: detail ? collateralUsd(v, fxAnchorOf(pxRead, v.settled.block), !pxState.settled) : null,
      },
      // fxUSD is not pinned to a dollar, so the debt carries no USD line.
      { id: "debt", label: CARD_VOCAB.debt, tier: "amount", value: debtValue },
      {
        id: "debt-ratio",
        label: "LTV",
        labelTip: (
          <>
            The position&apos;s debt divided by its collateral&apos;s value at the oracle&apos;s anchor price,{" "}
            {v.settled.basis === "event"
              ? "both at the position's newest event."
              : "read from the pool in the same settled sweep."}
            {px && minRatio != null && (
              <>
                {" "}
                The pool judges its lines at the oracle&apos;s min price,{" "}
                <Prov info={oracleLegAtProv(v.pool, "min", v.normalizedSymbol, px.block)}>
                  {formatLiquidationPrice(px.min)}
                </Prov>
                , where the ratio is{" "}
                <Prov
                  info={minRatioProv(v.pool, px.block, {
                    debts: v.settled.debts ?? 0,
                    colls: v.settled.colls ?? 0,
                    sym: v.normalizedSymbol,
                    min: px.min,
                  })}
                >
                  {(minRatio * 100).toFixed(1)}%
                </Prov>
                .
              </>
            )}
          </>
        ),
        // getPositionDebtRatio, 0–1 scaled to a percentage: the pool's own
        // risk figure.
        value:
          v.settled.debtRatio != null ? (
            <Prov
              info={settledDebtRatioProv(v.pool, v.settled.block, v.settled.basis, {
                debts: v.settled.debts,
                colls: v.settled.colls,
                sym: v.normalizedSymbol,
                anchor: px?.anchor,
              })}
            >
              {(v.settled.debtRatio * 100).toFixed(1)}%
            </Prov>
          ) : null,
      },
    ];
  }

  if (!detail) return { ...common, heads, surface: "listing", menu: null, outcome };

  const detailCommon = {
    ...common,
    heads,
    surface: "detail" as const,
    explainer: { body: null },
    learnMore: closed
      ? fxPositionContent({ status: fxEndedLiquidated(v) ? "liquidated" : "closed", pool: poolMeta.tokenSymbol, terms })
      : fxPositionContent({
          status: "open",
          pool: poolMeta.tokenSymbol,
          terms,
          colls: v.settled.colls,
          normalizedSymbol: v.normalizedSymbol,
        }),
    // The overview draws its menu (position-view.tsx).
    menu: null,
  };
  if (outcome)
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...detailCommon,
      outcome,
      panel: [[], []],
    };

  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...detailCommon,
    outcome: undefined,
    panel: [[], ratioRows(v, terms, px)],
  };
}

export function FxPositionCard(props: FxPositionCardProps) {
  return <PositionCard slots={useFxCardSlots(props)} />;
}

/** Build a card view from the listing summary row (identity: the summary
 *  already carries the settled + implied lanes the card asserts). */
export function viewFromSummary(s: FxPositionSummary): FxPositionView {
  return s;
}
