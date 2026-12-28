"use client";

// A Fluid position's overview (the shared first view), from the card's slots,
// so each figure keeps the card's receipt. The NFT outlives its balances and
// can be funded again: a closed position's figures, status and summary are its
// latest life's (lib/fluid/life.ts), and earlier liquidations are the note's.
// The ratio and the vault's limits stand at the price its oracle gives
// liquidations, in the debt leg's unit.

import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import { useMemo, type ReactNode } from "react";
import {
  fluidCardSlots,
  fluidLegName,
  fluidPairText,
  type FluidPositionView,
} from "@/components/protocol/fluid/fluid-position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { AmountUnread } from "@/components/shared/not-loaded";
import {
  type CardFigure,
  cardFirstViewSlots,
  LAST_OPENING,
  endedOn,
  FirstViewWithReceipts,
  lifeUnread,
  NO_FIGURE_WHY,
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
import { unavailableWords } from "@/components/shared/position-card-panel";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { pct } from "@/components/shared/ratio-bar";
import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import { formatDate } from "@/lib/date";
import { actedByOther } from "@/lib/shared/external-actor";
import { fluidHeldNow, fluidLegAddress, fluidUnread, fluidUnscaled } from "@/lib/fluid/asset-catalog";
import { fluidLegHolds } from "@/lib/fluid/explainer-clauses";
import { FLUID_FIRST_VIEW as W } from "@/lib/fluid/first-view-words";
import { FLUID_LIFE_PROV, fluidLifeOf, type FluidLife } from "@/lib/fluid/life";
import { fluidLiqPriceProv, fluidRoomProv } from "@/lib/fluid/live-provenance";
import { fluidRoom } from "@/lib/fluid/room";
import { fluidLiveView, fluidNotReadSince } from "@/lib/fluid/live-view";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { earlierTimes } from "@/lib/shared/latest-life";
import { shortPositionId } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { isFluidEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { formatExact } from "@/lib/utils/format";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the Fluid overview's summary";
const FIGURES: CardFigure[] = [
  { id: "position-ratio", label: W.ratio, debt: true },
  { id: "liquidates-at", label: W.liquidatesAt, debt: true },
  { id: "room", label: W.room, debt: true },
  { id: "borrow-rate", label: "Borrow rate", debt: true, unpriced: true },
];
/** The vault states no whole rate for a debt in pool shares. */
const SHARES_FIGURES = FIGURES.filter((f) => f.id !== "borrow-rate");
/** An open position that holds under this share of the most it held, and owes
 *  nothing, holds dust. */
const DUST_SHARE = 1e-6;

/** A vault's limit: "92%", "92.5%". */
const limit = (f: number) => pct(f).replace(/\.0%$/, "%");

const said = (n: number, sym: string) => (n === 0 ? `0 ${sym}` : `${formatHeadlineAmount(n, sym)} ${sym}`);

const amount = (n: number, sym: string, info: Provenance, digits?: DecimalSum) => (
  <Prov {...figureReceipt(info, n, digits)} symbol={sym}>
    {said(n, sym)}
  </Prov>
);

/** An amount of a side whose decimals may not have been read (null). */
const orUnread = (n: number | null, sym: string, info: Provenance, digits?: DecimalSum) =>
  n == null ? <AmountUnread tokens={fluidUnread(sym)} /> : amount(n, sym, info, digits);

/** The live read of a position with a debt against collateral, where the
 *  vault's oracle priced it. */
interface FluidRiskRead extends FluidPositionChainResponse {
  ratio: number;
  oraclePriceLiquidateDebtPerCol: number;
  liqPriceDebtPerCol: number;
}
function riskOf(chain: FluidPositionChainResponse | null): FluidRiskRead | null {
  return chain &&
    chain.borrow > 0 &&
    chain.supply > 0 &&
    chain.ratio != null &&
    chain.oraclePriceLiquidateDebtPerCol != null &&
    chain.liqPriceDebtPerCol != null
    ? (chain as FluidRiskRead)
    : null;
}

/** How far the oracle's price is from the liquidation price; 0 or under past
 *  the threshold. */
const fallOf = (r: FluidRiskRead) => 1 - r.liqPriceDebtPerCol / r.oraclePriceLiquidateDebtPerCol;

/** The figures the overview draws beside the card's ratio and borrow rate. */
function riskFigures(v: FluidPositionView, r: FluidRiskRead): FirstViewFigure[] {
  const [coll, debt] = [fluidLegName(v, "supply", r), fluidLegName(v, "borrow", r)];
  const info = fluidLiqPriceProv(coll, debt, r, fluidPairText(v, r), serverReadOf(r));
  const fall = fallOf(r);
  const drop = `−${(fall * 100).toFixed(1)}%`;
  const shares = r.isSmartCol || r.isSmartDebt;
  const roomInfo = fluidRoomProv(coll, debt, r, fluidPairText(v, r), serverReadOf(r));
  const room = fluidRoom(r);
  return [
    {
      label: W.liquidatesAt,
      tip: shares ? W.liquidatesSharesTip : W.liquidatesTip(coll, debt),
      value:
        fall <= 0 ? (
          W.pastLine
        ) : (
          <Prov {...figureReceipt(info, r.liqPriceDebtPerCol)}>
            {shares ? drop : `${said(r.liqPriceDebtPerCol, debt)} (${drop})`}
          </Prov>
        ),
    },
    {
      label: W.room,
      tip: W.roomTip(limit(r.collateralFactor)),
      ...(room == null
        ? { value: unavailableWords(true), unavailable: true as const }
        : { value: amount(room, debt, roomInfo) }),
    },
  ];
}

/** A peak inside the summary's sentence. */
const peakSaid = (n: number | null, sym: string, unread: boolean): ReactNode =>
  n != null ? said(n, sym) : unread ? <AmountUnread tokens={fluidUnread(sym)} /> : W.unstated;

/** The card as the overview reads it: a closed position's heads are its latest
 *  life's peaks. */
function overviewCard(
  card: PositionCardSlots,
  v: FluidPositionView,
  life: FluidLife | null,
  chain: FluidPositionChainResponse | null,
): PositionCardSlots {
  if (card.surface !== "detail") return card;
  if (card.outcome) {
    const peak = (
      id: string,
      label: string,
      n: number | null | undefined,
      sym: string,
      info: Provenance,
      unread: boolean | undefined,
    ) => ({
      id,
      label,
      value:
        n == null ? (
          unread ? (
            <AmountUnread tokens={fluidUnread(sym)} />
          ) : null
        ) : (
          <Prov info={info}>
            <AssetAmount value={n} symbol={sym} address={fluidLegAddress(sym)} />
          </Prov>
        ),
    });
    const P = FLUID_LIFE_PROV;
    const [coll, debt] = [fluidLegName(v, "supply", chain), fluidLegName(v, "borrow", chain)];
    return {
      ...card,
      heads: [
        peak(
          "peak-collateral",
          CARD_VOCAB.peakCollateral,
          life?.peakCollateral,
          coll,
          P.peakCollateral,
          life?.unread.supply,
        ),
        peak("peak-debt", CARD_VOCAB.peakDebt, life?.peakDebt, debt, P.peakDebt, life?.unread.borrow),
      ],
    };
  }
  return card;
}

/** Both sides at the price the oracle gives liquidations, as the ratio is.
 *  `chain` is null while the vault's read is out, which the slots draw as a
 *  wait, and where it failed. */
function glanceOf(chain: FluidPositionChainResponse | null): FirstViewGlance {
  if (chain?.ratio == null)
    return {
      label: W.glance,
      tip: W.glanceTip,
      ...(chain ? glanceShare(chain.supply > 0 ? null : 0, null) : GLANCE_NOT_READ),
      mark: null,
    };
  const mark = chain.liquidationThreshold > 0 ? Math.min(1, chain.liquidationThreshold) : null;
  return {
    label: W.glance,
    tip: mark != null ? W.glanceTipMark : W.glanceTip,
    share: Math.min(1, chain.ratio),
    mark,
  };
}

/** The ratio's tip: what it is, the vault's three limits, and the tick. */
const ratioTip = (r: FluidRiskRead) =>
  [
    W.ratioTip,
    W.limitsTip({
      borrow: limit(r.collateralFactor),
      liquidate: limit(r.liquidationThreshold),
      max: limit(r.liquidationMaxLimit),
      penalty: limit(r.liquidationPenalty),
    }),
    r.tick != null ? W.tickTip(r.tick.toLocaleString("en-US")) : null,
  ]
    .filter(Boolean)
    .join(" ");

/** Which of its legs are DEX pool shares, said once. */
function sharesSentence(v: FluidPositionView, r: FluidRiskRead | null): string | null {
  const [supply, borrow] = [v.supplySymbol == null, v.borrowSymbol == null];
  if (!supply && !borrow) return null;
  return `${W.shares[supply && borrow ? "both" : supply ? "supply" : "borrow"]}${r ? W.sharesRatio : ""}`;
}

/** A closed position's figures: its latest life's. */
function closedFigures(
  v: FluidPositionView,
  chain: FluidPositionChainResponse | null,
  life: FluidLife | null,
  liquidated: boolean,
  missing: string,
): FirstViewFigure[] {
  const dash = (label: string, tip: string): FirstViewFigure => ({ label, value: "—", tip });
  if (!life)
    return [dash(W.interest, missing), ...(liquidated ? [dash(W.seized, missing), dash(W.cleared, missing)] : [])];
  const P = FLUID_LIFE_PROV;
  const [coll, debt] = [fluidLegName(v, "supply", chain), fluidLegName(v, "borrow", chain)];
  return [
    // A debt in pool shares may grow by nothing.
    ...(life.peakDebt === 0 || (life.interest === 0 && v.borrowSymbol == null)
      ? []
      : [
          life.interest == null && life.unread.borrow
            ? { label: W.interest, value: <AmountUnread tokens={fluidUnread(debt)} />, tip: W.interestTip }
            : life.interest == null
              ? dash(W.interest, W.balancesUnread)
              : {
                  label: W.interest,
                  value: amount(life.interest, debt, P.interest(life.times.interest), life.digits.interest),
                  tip: W.interestTip,
                },
        ]),
    ...(life.liquidations > 0
      ? [
          {
            label: W.seized,
            value: orUnread(life.seized, coll, P.seized(life.times.liquidated), life.digits.seized),
            tip: W.seizedTip,
          },
          {
            label: W.cleared,
            value: orUnread(life.cleared, debt, P.cleared(life.times.liquidated), life.digits.cleared),
            tip: W.clearedTip,
          },
        ]
      : []),
  ];
}

/** Whether a closed position's latest life was liquidated: its rows' word
 *  where they end it, else the index's. */
export const fluidEndedLiquidated = (v: FluidPositionView, life: FluidLife | null): boolean =>
  v.status === "closed" && (life?.to != null ? life.liquidations > 0 : v.lastLifeLiquidated);

export interface FluidFirstViewProps {
  /** The served position. */
  v: FluidPositionView;
  /** The live read, null while it is out and where it failed. */
  chain: FluidPositionChainResponse | null;
  /** The live read is still out. */
  chainPending: boolean;
  /** The page's events, oldest first. */
  events: readonly BaseActivityEvent[];
  /** `events` are the position's whole history. */
  historyComplete: boolean;
  priceAssets: LatestPriceAsset[];
  /** A closed position's prices are its closing block's. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

export function FluidFirstView({
  v: served,
  chain: read,
  chainPending,
  events,
  historyComplete,
  priceAssets,
  pricesAt,
  menu,
}: FluidFirstViewProps) {
  const chain = read && read.found && !read.chainStale ? read : null;
  const v = useMemo(() => fluidLiveView(served, chain), [served, chain]);
  const open = v.status === "open";
  const rows = useMemo(() => events.filter(isFluidEvent), [events]);
  const { life, earlier } = useMemo(() => fluidLifeOf(rows, historyComplete, open), [rows, historyComplete, open]);
  // A closed position whose rows do not empty it tells its status and date
  // from the index alone.
  const told = open || life?.to != null ? life : null;
  const liquidated = fluidEndedLiquidated(v, life);
  const [coll, debt] = [fluidLegName(v, "supply", chain), fluidLegName(v, "borrow", chain)];
  const market = fluidPairText(v, chain);
  const risk = open ? riskOf(chain) : null;
  const basis = chain || v.settled ? "chain" : "flows";
  const heldText = chain?.supplyExact ?? fluidHeldNow(v, "supply");
  const owedText = chain?.borrowExact ?? fluidHeldNow(v, "borrow");
  const held = Number(heldText);
  const owed = Number(owedText);
  /** A side as the summary says it now. */
  const sideSaid = (text: string, n: number, sym: string): ReactNode =>
    fluidUnscaled(text) ? (
      <AmountUnread tokens={fluidUnread(sym)} why={chain ? undefined : fluidNotReadSince(v)} />
    ) : n > 0 ? (
      said(n, sym)
    ) : undefined;
  // An amount that does not parse is not known: it is neither held nor 0.
  const noDebt = Number.isFinite(owed) && !fluidLegHolds(owed, basis);
  const waiting = open && chainPending && !chain;
  const missing = historyComplete ? W.unended : W.unread;
  const slots = cardFirstViewSlots({
    card: overviewCard(fluidCardSlots({ v, surface: "detail", chain, chainPending: waiting }), v, told, chain),
    empty: [...(held <= 0 ? ["collateral"] : []), ...(owed <= 0 ? ["debt"] : [])],
    hook: "fluid-first-view",
    noun: POSITION_NOUN.fluid,
    heading: {
      protocol: { icon: "fluid", text: "Fluid", label: "Fluid", tip: W.protocolTip },
      market: { text: market, label: market, tip: W.marketTip(market) },
      id: { text: shortPositionId(v.nftId), label: W.idLabel, tip: W.idTip },
      menu,
    },
    glance: glanceOf(chain),
    // With the vault read and no ratio, its oracle's price is what is missing.
    why: (id) =>
      !chain || id === "borrow-rate" || chain.ratio != null
        ? undefined
        : chain.supply > 0
          ? true
          : NO_FIGURE_WHY.nothingCounts,
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    noDebt,
    figures: v.borrowSymbol == null ? SHARES_FIGURES : FIGURES,
    closedFigures: closedFigures(v, chain, told, liquidated, missing),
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
      const text =
        told.endedBy !== "owner"
          ? W.ended.liquidated
          : liquidated
            ? told.to && told.liquidatedAt && formatDate(told.to) === formatDate(told.liquidatedAt)
              ? W.ended.liquidatedAndClosed
              : W.ended.liquidatedThenClosed
            : told.peakDebt === 0
              ? W.ended.closedNoDebt
              : W.ended.closed;
      const on = (day: string) =>
        endedOn(day, told, told.reopened ? W.openForLastTip : W.openForTip, told.reopened && LAST_OPENING);
      const liquidatedOn = told.liquidatedAt ? formatDate(told.liquidatedAt) : "—";
      return fillNodes(
        told.reopened ? W.sinceReopened(text, told.from > 0) : text,
        {
          market,
          ended: on(told.to ? formatDate(told.to) : "—"),
          liquidated: told.endedBy !== "owner" ? on(liquidatedOn) : liquidatedOn,
          coll: peakSaid(told.peakCollateral, coll, told.unread.supply),
          debt: peakSaid(told.peakDebt, debt, told.unread.borrow),
        },
        NAME,
      );
    },
    foot: {
      readBlock: open ? (chain?.blockNumber ?? v.settled?.updatedBlock ?? null) : null,
      readAt: blockTimeOf(chain),
      prices: { assets: priceAssets, subject: POSITION_NOUN.fluid, ...(pricesAt ? { at: pricesAt } : {}) },
    },
  });
  if (!slots) return null;

  /** The sentences under the summary, each with its id (`data-fluid-note`). */
  const notes: [string, ReactNode][] = [];
  if (open && noDebt && told?.peakCollateral && held <= told.peakCollateral * DUST_SHARE) notes.push(["dust", W.dust]);
  if (open && told && told.liquidations > 0 && told.liquidatedAt != null) {
    const on = formatDate(told.liquidatedAt);
    notes.push([
      "liquidated",
      told.liquidations === 1 ? W.liquidatedOnce(on) : W.liquidatedOften(told.liquidations, on),
    ]);
  }
  if (
    open &&
    rows.some(({ context: { data: d }, wallet }) =>
      actedByOther({ txFrom: d.txFrom, poolCaller: d.initiator }, d.ownerAt ?? wallet),
    )
  )
    notes.push(["operators", W.operators]);
  if (earlier) {
    const { count, when } = earlierTimes(earlier);
    notes.push(["earlier", W.before(`${count ?? ""}${when}`)]);
  }
  // Which life a liquidation belongs to is not known without the last one.
  if (!life && !earlier && v.wasLiquidated && !liquidated)
    notes.push(["liquidations", W.liquidatedTimes(Math.max(1, v.liquidationCount))]);
  const shares = sharesSentence(v, risk);
  if (shares) notes.push(["shares", shares]);
  const kept = told?.endedBy === "liquidated" || told?.endedBy === "absorbed" ? told.kept : 0;
  // A debt in pool shares was paid out as the pool's tokens.
  if ((kept == null || kept > 0) && v.borrowSymbol != null)
    notes.push([
      "kept",
      kept == null ? (
        // An amount not read: its dash in the secondary ink.
        <>
          {W.owner.split("{kept}")[0]}
          <span className="text-rb-500">—</span> {debt}
          {W.owner.split("{kept}")[1]}
        </>
      ) : (
        W.owner.replace("{kept}", said(kept, debt))
      ),
    ]);
  const note =
    notes.length > 0 ? (
      <p className="text-sm text-ink-body">
        {notes.map(([key, sentence], i) => (
          <span key={key} data-fluid-note={key}>
            {i > 0 && " "}
            {sentence}
          </span>
        ))}
      </p>
    ) : null;

  // The vault states no whole rate for collateral in pool shares.
  const supplyRate = v.supplySymbol != null ? (chain?.supplyRatePct ?? 0) : 0;
  const earns = supplyRate > 0 ? `${supplyRate.toFixed(2)}%` : null;
  const drawnRisk = risk ? riskFigures(v, risk) : [];
  const figure = (f: FirstViewFigure): FirstViewFigure => {
    if (waiting) return { label: f.label, value: null, pending: true };
    if (risk && f.label === W.ratio) return { ...f, tip: ratioTip(risk) };
    return drawnRisk.find((r) => r.label === f.label) ?? f;
  };
  const drawn: FirstViewSlots = open
    ? {
        ...slots,
        figures: slots.figures.map(figure),
        headlines: slots.headlines.map((h) => ({
          ...h,
          ...(h.hook === "collateral" && earns
            ? { tip: [h.tip, W.supplyRateTip(earns)].filter(Boolean).join(" ") }
            : {}),
          said: h.hook === "debt" ? sideSaid(owedText, owed, debt) : sideSaid(heldText, held, coll),
        })),
      }
    : {
        ...slots,
        outcome: slots.outcome && {
          ...slots.outcome,
          word: liquidated ? "Liquidated" : "Closed",
          tone: liquidated ? ("danger" as const) : ("muted" as const),
          ...(liquidated ? { tip: told?.endedBy === "absorbed" ? W.absorbedTip : W.liquidatedTip } : {}),
        },
        ...(told ? {} : lifeUnread(slots, slots.summary, missing)),
      };
  const fall = risk ? fallOf(risk) : null;
  const line =
    fall == null
      ? null
      : fall <= 0
        ? W.past
        : fillNodes(W.fall, { coll, debt, fall: `${(fall * 100).toFixed(1)}%` }, NAME);
  return (
    <FirstViewWithReceipts
      slots={{
        ...drawn,
        ...(open
          ? {
              summary: (
                <>
                  <FirstViewSummary slots={{ ...drawn, figures: drawn.figures.slice(0, 1) }} />
                  {line && <> {line}</>}
                </>
              ),
            }
          : {}),
        ...(note ? { note } : {}),
      }}
    />
  );
}
