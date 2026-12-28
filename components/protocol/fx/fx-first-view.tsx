"use client";

// An f(x) position's overview (the shared first view), from the card's slots,
// so each figure keeps the card's receipt. The NFT outlives its loans and can
// be funded again: a closed position's figures, status and summary are its
// latest loan's (lib/fx/life.ts), and an earlier loan's liquidations are the
// note's.

import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import { useMemo, type ReactNode } from "react";
import {
  fxCardPrices,
  fxCardSlots,
  useFxCardReads,
  type FxCardReads,
  type FxPositionView,
} from "@/components/protocol/fx/fx-position-card";
import { FxOwnerOutcomeLine } from "@/components/protocol/fx/fx-loans-line";
import { AssetAmount } from "@/components/shared/asset-amount";
import {
  type CardFigure,
  cardFirstViewSlots,
  endedOn,
  FirstViewWithReceipts,
  lifeUnread,
} from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import {
  GLANCE_NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewGlance,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { FX_POOLS } from "@/lib/fx/asset-catalog";
import { minTriggerPriceProv } from "@/lib/fx/event-provenance";
import { FX_FIRST_VIEW as W } from "@/lib/fx/first-view-words";
import { fxAtAnchor, fxLatestView } from "@/lib/fx/latest-view";
import { FX_LIFE_PROV, fxLifeOf, fxLifeTaken, type FxLife, type FxLifeTaken } from "@/lib/fx/life";
import { fxEndedLiquidated } from "@/lib/fx/loans";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { earlierTimes } from "@/lib/shared/latest-life";
import { shortPositionId } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { isFxEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { formatExact } from "@/lib/utils/format";
import { formatLiquidationPrice } from "@/lib/utils/liquidation-utils";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the f(x) overview's summary";
const DEBT = "fxUSD";
/** Under this the position owes nothing: the card's line. */
const DUST = 1e-9;
const FIGURES: CardFigure[] = [
  { id: "debt-ratio", label: "LTV", debt: true },
  { id: "rebalance-at", label: "Rebalances at", debt: true },
  { id: "liquidation-at", label: "Liquidates at", debt: true },
];

const said = (n: number, sym: string) => (n === 0 ? `0 ${sym}` : `${formatHeadlineAmount(n, sym)} ${sym}`);

const amount = (n: number, sym: string, info: Provenance, digits?: DecimalSum) => (
  <Prov {...figureReceipt(info, n, digits)} symbol={sym}>
    {said(n, sym)}
  </Prov>
);

/** The min price at each of the pool's lines, and its fall from the price now:
 *  0 or under where the position is at or past the line. */
function linesOf(v: FxPositionView, reads: FxCardReads) {
  const { colls, debts } = v.settled;
  const terms = reads.terms.value;
  const px = fxCardPrices(v, reads.prices.value);
  if (!terms || !px || colls == null || debts == null || !(colls > 0) || debts <= DUST || !(px.min > 0)) return null;
  const at = (line: number) => ({ line, price: debts / (colls * line), fall: 1 - debts / (colls * line) / px.min });
  return { px, rebalance: at(terms.rebalanceRatio), liquidate: at(terms.liquidateRatio) };
}

/** The receipt of the price at a line; with `from`, of the fall to it. */
const lineProv = (v: FxPositionView, line: number, from?: number) =>
  minTriggerPriceProv(v.pool, `${(line * 100).toFixed(1).replace(/\.0$/, "")}%`, {
    debts: v.settled.debts ?? 0,
    colls: v.settled.colls ?? 0,
    sym: v.normalizedSymbol,
    line,
    from,
  });

/** The card as the overview reads it: a closed position's heads are its latest
 *  loan's peaks; an open one's line prices are bars while a read is out, and
 *  the liquidation price stands where the card gives it in a tip. */
function overviewCard(
  card: PositionCardSlots,
  v: FxPositionView,
  life: FxLife | null,
  reads: FxCardReads,
): PositionCardSlots {
  if (card.surface !== "detail") return card;
  if (card.outcome) {
    const peak = (id: string, label: string, n: number | null | undefined, sym: string, info: Provenance) => ({
      id,
      label,
      value:
        n == null ? null : (
          <Prov info={info}>
            <AssetAmount value={n} symbol={sym} />
          </Prov>
        ),
    });
    const P = FX_LIFE_PROV;
    return {
      ...card,
      heads: [
        peak("peak-collateral", CARD_VOCAB.peakCollateral, life?.peakCollateral, v.normalizedSymbol, P.peakCollateral),
        peak("peak-debt", CARD_VOCAB.peakDebt, life?.peakDebt, DEBT, P.peakDebt),
      ],
    };
  }
  if (v.status !== "open") return card;
  const rows = (card.panel ?? []).flat();
  const waiting = !reads.terms.settled || !reads.prices.settled;
  const lines = linesOf(v, reads);
  const held = (id: string) => rows.some((r) => r.id === id);
  const extra = waiting
    ? FIGURES.slice(1).map((f) => ({ id: String(f.id), label: f.label, value: null, pending: true }))
    : lines && !held("liquidation-at")
      ? [
          {
            id: "liquidation-at",
            label: "Liquidates at",
            value:
              lines.liquidate.fall <= 0 ? (
                W.pastLine
              ) : (
                <>
                  <Prov info={lineProv(v, lines.liquidate.line)}>{formatLiquidationPrice(lines.liquidate.price)}</Prov>{" "}
                  min price (−{(lines.liquidate.fall * 100).toFixed(1)}%)
                </>
              ),
          },
        ]
      : [];
  // An event's figures come without the ratio: it waits on the price.
  const ratioOut = v.settled.basis === "event" && v.settled.debtRatio == null && !reads.prices.settled;
  const heads = card.heads.map((h) => (ratioOut && h.id === "debt-ratio" ? { ...h, pending: true } : h));
  return { ...card, heads, panel: [[...(waiting ? rows.filter((r) => r.id !== "rebalance-at") : rows), ...extra], []] };
}

/** Both sides at the anchor price, as the LTV is; the mark is the debt that
 *  reaches the liquidation line, which the pool judges at the min price. */
function glanceOf(v: FxPositionView, reads: FxCardReads): FirstViewGlance {
  const { colls, debts, debtRatio: share } = v.settled;
  if (share == null || !(share > 0))
    return {
      label: W.glance,
      tip: W.glanceTip,
      // Collateral and a debt with no ratio: the price read failed, or landed without one.
      ...(colls == null || debts == null || (colls > 0 && debts > 0 && !reads.prices.value)
        ? GLANCE_NOT_READ
        : glanceShare(colls > 0 ? null : 0, debts)),
      mark: null,
    };
  const lines = linesOf(v, reads);
  const mark = lines ? Math.min(1, (lines.liquidate.line * lines.px.min) / lines.px.anchor) : null;
  return { label: W.glance, tip: mark != null ? W.glanceTipMark : W.glanceTip, share: Math.min(1, share), mark };
}

/** The LTV's tip: what it is, the LTV the pool's lines are judged at, the tick
 *  the position sits in and whether fxUSD can be redeemed, as they are read. */
function ltvTip(v: FxPositionView, reads: FxCardReads): string {
  const px = fxCardPrices(v, reads.prices.value);
  const { colls, debts } = v.settled;
  const min = px && colls && debts != null && px.min > 0 ? debts / (colls * px.min) : null;
  const terms = reads.terms.value;
  return [
    W.ltvTip,
    min != null ? W.ltvMinTip(`${(min * 100).toFixed(1)}%`) : null,
    px?.tick != null ? W.tickTip(px.tick, px.ticksAbove) : null,
    px?.tick != null && terms ? W.redeemTip(terms.redeemAllowed) : null,
  ]
    .filter(Boolean)
    .join(" ");
}

/** The collateral's tip: how far the owner can withdraw while the position
 *  owes something, as the pool's terms are read. */
function withdrawTip(v: FxPositionView, reads: FxCardReads): string | null {
  const limit = reads.terms.value?.maxBorrowRatio;
  const { debts } = v.settled;
  return limit && debts != null && debts > DUST
    ? W.withdrawTip(`${(limit * 100).toFixed(2).replace(/\.?0+$/, "")}%`)
    : null;
}

/** How far the pool's two lines are, in words. */
function linesSentence(v: FxPositionView, reads: FxCardReads): ReactNode {
  const lines = linesOf(v, reads);
  if (!lines) return null;
  if (lines.liquidate.fall <= 0) return W.pastLiquidate;
  if (lines.rebalance.fall <= 0) return W.pastRebalance;
  const fall = (l: { line: number; fall: number }) => (
    <Prov info={lineProv(v, l.line, lines.px.min)}>{(l.fall * 100).toFixed(1)}%</Prov>
  );
  return fillNodes(W.lines, { rebalance: fall(lines.rebalance), liquidate: fall(lines.liquidate) }, NAME);
}

/** A closed position's figures: its latest loan's. */
function closedFigures(
  v: FxPositionView,
  life: FxLife | null,
  taken: FxLifeTaken | null,
  flowsPending: boolean,
  liquidated: boolean,
  missing: string,
): FirstViewFigure[] {
  const dash = (label: string, tip = missing): FirstViewFigure => ({ label, value: "—", tip });
  if (!life) return [dash(W.funding), ...(liquidated ? [dash(W.seized), dash(W.cleared)] : [])];
  const P = FX_LIFE_PROV;
  const sym = v.normalizedSymbol;
  const read = (label: string, tip: string, value: (t: FxLifeTaken) => ReactNode): FirstViewFigure =>
    taken
      ? { label, value: value(taken), tip }
      : flowsPending
        ? { label, value: null, tip, pending: true }
        : dash(label, W.failed);
  return [
    read(W.funding, W.fundingTip, (t) => amount(t.funding, sym, P.funding(t.times.funding))),
    ...(life.liquidations > 0
      ? [
          read(W.seized, W.seizedTip, (t) => amount(t.seized, sym, P.seized(t.times.seized))),
          read(W.cleared, W.clearedTip, (t) => amount(t.cleared, DEBT, P.cleared(t.times.cleared))),
        ]
      : []),
  ];
}

export interface FxFirstViewProps {
  /** The served position. */
  v: FxPositionView;
  /** The page's events, oldest first. */
  events: readonly BaseActivityEvent[];
  /** `events` are the position's whole history. */
  historyComplete: boolean;
  /** The Lifetime flows read's rows (hooks/useFxFlows.ts), null
   *  while it is out and where it failed. */
  flowRows: Parameters<typeof fxLifeTaken>[1] | null;
  /** That read is still out. */
  flowsPending: boolean;
  priceAssets: LatestPriceAsset[];
  /** A closed position's closing row, whose price `priceAssets` then is. */
  pricesAt?: PricesAt;
  /** Lines after the overview's notes. */
  moreNotes?: ReactNode;
  menu: ReactNode;
}

export function FxFirstView(props: FxFirstViewProps) {
  const { v: served, events } = props;
  const v = useMemo(() => fxLatestView(served, events.filter(isFxEvent)), [served, events]);
  return <FxOverview {...props} v={v} reads={useFxCardReads(v, true)} />;
}

/** The overview with the card's reads given. */
export function FxOverview({
  v: view,
  events,
  historyComplete,
  flowRows,
  flowsPending,
  priceAssets,
  pricesAt,
  moreNotes,
  menu,
  reads,
}: FxFirstViewProps & { reads: FxCardReads }) {
  const rows = useMemo(() => events.filter(isFxEvent), [events]);
  const { life, before } = useMemo(() => fxLifeOf(rows, view.status), [rows, view.status]);
  const taken = useMemo(() => (flowRows ? fxLifeTaken(rows, flowRows) : null), [rows, flowRows]);
  const v = useMemo(
    () => ({
      ...fxAtAnchor(view, fxCardPrices(view, reads.prices.value)?.anchor),
      lastLoan: life && { liquidations: life.liquidations, before },
    }),
    [view, reads.prices.value, life, before],
  );
  const card = fxCardSlots({ v, surface: "detail", exports: null }, reads);
  const market = FX_POOLS[v.pool].tokenSymbol;
  const closed = v.status === "closed";
  // A closed position whose rows do not end its loan tells its status and date
  // from the index alone.
  const told = !closed || life?.to != null ? life : null;
  const liquidated = closed && fxEndedLiquidated(v);
  const { colls, debts } = v.settled;
  const noDebt = debts != null && debts <= DUST;
  const missing = rows.length === 0 ? W.noEvents : historyComplete ? W.unended : W.unread;
  const slots = cardFirstViewSlots({
    card: overviewCard(card, v, told, reads),
    empty: [...(colls != null && colls <= DUST ? ["collateral"] : []), ...(noDebt ? ["debt"] : [])],
    hook: "fx-first-view",
    noun: POSITION_NOUN.fx,
    heading: {
      protocol: { icon: "fx", text: "f(x)", label: "f(x)", tip: W.protocolTip },
      market: { text: market, label: market, tip: W.marketTip(market) },
      id: { text: shortPositionId(v.positionId), label: W.idLabel, tip: W.idTip },
      menu,
    },
    glance: glanceOf(v, reads),
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    noDebt,
    figures: FIGURES,
    closedFigures: closedFigures(v, told, taken, flowsPending, liquidated, missing),
    outcomeLabel: W.outcome,
    liquidated,
    endedAt: (liquidated ? told?.liquidatedAt : told?.to) ?? undefined,
    endedSummary: ({ ended }) => {
      if (!told)
        return fillNodes(
          ended == null ? W.ended.closedUndated : liquidated ? W.ended.liquidatedUnread : W.ended.closedUnread,
          { market, ended: endedOn(ended ?? "—", null, W.openForTip) },
          NAME,
        );
      const text = told.endedByLiquidation
        ? W.ended.liquidated
        : liquidated
          ? W.ended.liquidatedThenClosed
          : W.ended.closed;
      const on = (day: string) => endedOn(day, told, told.reopened ? W.openForLastTip : W.openForTip);
      const liquidatedOn = told.liquidatedAt ? formatDate(told.liquidatedAt) : "—";
      return fillNodes(
        told.reopened ? W.sinceReopened(text, told.from > 0) : text,
        {
          market,
          ended: on(told.to ? formatDate(told.to) : "—"),
          liquidated: told.endedByLiquidation ? on(liquidatedOn) : liquidatedOn,
          opened: formatDate(told.from),
          coll: told.peakCollateral != null ? said(told.peakCollateral, v.normalizedSymbol) : W.unstated,
          debt: told.peakDebt != null ? said(told.peakDebt, DEBT) : W.unstated,
        },
        NAME,
      );
    },
    foot: {
      readBlock: closed ? null : v.settled.block,
      readAt: v.settled.blockTime ?? events.find((e) => e.blockNumber === v.settled.block)?.timestamp,
      takenAt: closed ? null : v.settled.takenAt,
      prices: {
        assets: priceAssets,
        pending: !closed && !reads.prices.settled,
        subject: POSITION_NOUN.fx,
        ...(pricesAt ? { at: pricesAt } : {}),
      },
    },
  });
  if (!slots) return null;

  const notes: string[] = [];
  if (!closed && told && told.liquidations > 0 && told.liquidatedAt != null) {
    const on = formatDate(told.liquidatedAt);
    notes.push(
      noDebt && told.borrowingEndedInLiquidation
        ? W.endedBorrowing(on)
        : told.liquidations === 1
          ? W.liquidatedOnce(on)
          : W.liquidatedOften(told.liquidations, on),
    );
  }
  if (before) {
    const { count, when } = earlierTimes({ last: before.last, liquidations: before.liquidations });
    notes.push(W.before(before.loans, `${count ?? ""}${when}`));
  }
  // Which loan a liquidation belongs to is not known without the last loan.
  if (!life && v.everLiquidated && !liquidated) notes.push(W.liquidatedTimes(Math.max(1, v.liquidationCount)));
  const kept = told?.endedByLiquidation && told.kept > 0 ? told.kept : null;
  const note =
    notes.length > 0 || kept != null || moreNotes ? (
      <div className="space-y-1">
        {notes.length > 0 && <p className="text-sm text-ink-body">{notes.join(" ")}</p>}
        {kept != null && <FxOwnerOutcomeLine kept={kept} on={told?.reopened ? "its last loan" : "it"} />}
        {moreNotes}
      </div>
    ) : null;

  const drawn: FirstViewSlots = closed
    ? {
        ...slots,
        outcome: slots.outcome && { ...slots.outcome, ...(liquidated ? { tip: W.liquidatedTip } : {}) },
        ...(told ? {} : lifeUnread(slots, slots.summary, missing)),
      }
    : {
        ...slots,
        figures: slots.figures.map((f) => (f.label === "LTV" ? { ...f, tip: ltvTip(v, reads) } : f)),
        headlines: slots.headlines.map((h) => {
          const [n, sym] = h.hook === "debt" ? [debts, DEBT] : [colls, v.normalizedSymbol];
          const tip = h.hook === "debt" ? null : withdrawTip(v, reads);
          return {
            ...h,
            ...(n != null && n > DUST ? { said: said(n, sym) } : {}),
            ...(tip ? { tip: [h.tip, tip].filter(Boolean).join(" ") } : {}),
          };
        }),
      };
  const lines = closed ? null : linesSentence(v, reads);
  return (
    <FirstViewWithReceipts
      slots={{
        ...drawn,
        ...(closed
          ? {}
          : {
              summary:
                v.status === "unknown" ? (
                  fillNodes(W.unsettled, { market }, NAME)
                ) : (
                  <>
                    <FirstViewSummary slots={{ ...drawn, figures: drawn.figures.slice(0, 1) }} />
                    {lines && <> {lines}</>}
                  </>
                ),
            }),
        ...(note ? { note } : {}),
      }}
    />
  );
}
