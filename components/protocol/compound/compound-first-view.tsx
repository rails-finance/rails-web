"use client";

// A Compound V3 account's position overview: the shared overview built from
// the account card's slots (`cardFirstViewSlots`), so each figure keeps the
// card's receipt. The glance is the collateral's value against the borrow
// balance at the Comet's price feeds, with the Liquidation CFs marked; a
// closed account's lifetime figures come from the page's Lifetime flows
// (`compoundLife`).

import type { ReactNode } from "react";
import { Fragment, useMemo } from "react";
import { useCompoundCardSlots, type CompoundPositionView } from "@/components/protocol/compound/compound-position-card";
import { compoundLiveAnswer, type CompoundLiveRead } from "@/components/protocol/compound/compound-risk-slot";
import {
  cardFirstViewSlots,
  FirstViewWithReceipts,
  lifePending,
  lifeUnread,
  liquidationNote,
  openForFigure,
} from "@/components/shared/first-view/card-extras";
import type { FirstViewFigure, FirstViewGlance } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { scaleCompoundChainBalance, type CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { COMPOUND_FIRST_VIEW as W } from "@/lib/compound/first-view-words";
import {
  CLEARED_PROV,
  compoundEndedInAbsorb,
  compoundLifeOf,
  EARNED_PROV,
  PAID_PROV,
  SEIZED_PROV,
  type CompoundLife,
  type CompoundLifeFlows,
} from "@/lib/compound/life";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatExact } from "@/lib/utils/format";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

// The rate is the card's row on the account's side, a lender's Supply APR or
// a borrower's Borrow APR; the drop gives way to the liquidation point where
// the account is at or past it.
const FIGURES = [
  { id: "borrowing-limit-used", label: "Borrowing capacity used", debt: true },
  { id: ["borrow-apr", "supply-apr"], label: "APR" },
  { id: "room-to-borrow", label: "Room to borrow", debt: true },
  { id: ["liquidates-on-drop", "absorbed-at"], label: "Liquidates on a drop of", debt: true },
];

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** The glance from the live Comet read, every value in the market's quote
 *  unit: the collateral at its price feeds, the borrow balance at the
 *  base's, and the liquidation capacity over the collateral as the mark. */
function glanceOf(chain: CompoundMarketChainResponse | null): FirstViewGlance {
  const held = (chain?.collateral ?? []).filter((c) => c.price > 0);
  const value = held.reduce((t, c) => t + scaleCompoundChainBalance(c.balanceRaw, c.decimals) * c.price, 0);
  if (!chain || !(value > 0)) return { label: W.glance, tip: W.glanceTip, share: null, mark: null };
  const mark = Math.min(1, chain.liquidationCapacity / value);
  return {
    label: W.glance,
    tip: held.length === 1 ? W.glanceTipOne(held[0].symbol, pct(mark)) : W.glanceTipMany(pct(mark)),
    share: Math.min(1, Math.max(0, chain.debtValue / value)),
    mark,
  };
}

const amount = (n: number, sym: string, info: Provenance) => (
  <Prov info={info} value={formatExact(n)} symbol={sym}>
    {formatHeadlineAmount(n, sym)} {sym}
  </Prov>
);

/** A closed account's lifetime figures: a bar while the history is read,
 *  "—" with why where it is not read or a figure is not stated. */
function closedFigures(v: CompoundPositionView, life: CompoundLife | null, reading: boolean): FirstViewFigure[] {
  const sym = v.base.symbol;
  const dash = (label: string, tip: string): FirstViewFigure =>
    reading && !life ? { label, value: null, pending: true } : { label, value: "—", tip };
  const absorbed = v.everLiquidated;
  if (!life)
    return [
      dash(W.openFor, W.unread),
      ...(v.peak.borrowedBase > 0 ? [dash(W.paid, W.unread)] : []),
      ...(v.peak.lentBase > 0 ? [dash(W.earned, W.unread)] : []),
      ...(absorbed ? [dash(W.seized, W.unread), dash(W.cleared, W.unread)] : []),
    ];
  const interest = (label: string, n: number | null, info: Provenance, tip: string): FirstViewFigure =>
    n == null ? dash(label, W.interestUnstated) : { label, value: amount(n, sym, info), tip };
  return [
    life.to == null
      ? dash(W.openFor, W.dustLeft)
      : openForFigure([{ from: life.from, to: life.to }], { label: W.openFor, tip: W.openForTip, unread: W.unread }),
    ...(life.borrowed ? [interest(W.paid, life.paid, PAID_PROV, W.paidTip(sym))] : []),
    ...(life.lent ? [interest(W.earned, life.earned, EARNED_PROV, W.earnedTip(sym))] : []),
    ...(life.absorbs > 0
      ? [
          {
            label: W.seized,
            value:
              life.seized.length === 0
                ? "—"
                : life.seized.map((s, i) => (
                    <Fragment key={s.token}>
                      {i > 0 && ", "}
                      {amount(s.amount, s.symbol, SEIZED_PROV)}
                    </Fragment>
                  )),
            tip: W.seizedTip,
          },
          { label: W.cleared, value: amount(life.cleared, sym, CLEARED_PROV), tip: W.clearedTip },
        ]
      : []),
  ];
}

export interface CompoundFirstViewProps {
  /** The page's account view, its balance the live read's where it landed. */
  v: CompoundPositionView;
  /** The live Comet read: null while it is out, "failed" where it ended
   *  with no answer. */
  live: CompoundLiveRead;
  /** The page's Lifetime flows (`useCompoundFlows`'s result). */
  flows: CompoundLifeFlows;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
}

export function CompoundFirstView({ v, live, flows, priceAssets, menu }: CompoundFirstViewProps) {
  const card = useCompoundCardSlots({ v, surface: "detail", live, exports: null });
  const life = useMemo(() => compoundLifeOf(flows), [flows]);
  const reading = flows.read === "reading" && life == null;
  const unread = life == null && (flows.read === "failed" || flows.read === "withheld");
  // A closed account whose last life no event emptied (its replay keeps more
  // than dust) tells its status and note from the index alone.
  const told = v.status !== "open" && life?.to == null ? null : life;
  const chain = compoundLiveAnswer(live);
  const noun = POSITION_NOUN.compound;
  const borrowedAtPeak = v.peak.borrowedBase > 0;
  // The status is the last life's: an absorb before it is the note's.
  const liquidated = v.status === "liquidated" && (told == null || told.absorbs > 0);
  const note = liquidationNote(
    {
      open: v.status === "open",
      // Until the history says a liquidation ended the borrowing, the note
      // dates the last one.
      owes: v.side === "borrow" || !compoundEndedInAbsorb(flows),
      everLiquidated: v.everLiquidated,
      liquidationCount: v.liquidationCount,
      ...(v.lastLiquidationAt != null ? { liquidations: [{ at: v.lastLiquidationAt }] } : {}),
    },
    told,
    W,
  );
  const slots = cardFirstViewSlots({
    card,
    hook: "compound-first-view",
    noun,
    heading: {
      protocol: { icon: "compound", text: "Compound V3", label: "Compound V3", tip: W.protocolTip },
      market: { text: v.marketLabel, label: v.marketLabel, tip: W.marketTip(v.marketLabel) },
      // The wallet above names the account.
      id: null,
      menu,
    },
    glance: glanceOf(chain),
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    figures: FIGURES,
    closedFigures: closedFigures(v, life, reading),
    outcomeLabel: W.outcome,
    liquidated,
    ...(life?.to != null ? { endedAt: life.to } : {}),
    endedSummary: ({ coll, debt, ended, liquidated }) =>
      fillNodes(
        told?.reopened
          ? liquidated
            ? W.ended.liquidatedLast
            : W.ended.closedLast
          : liquidated
            ? W.ended.liquidated
            : borrowedAtPeak
              ? W.ended.closed
              : W.ended.closedNoDebt,
        { market: v.marketLabel, ended: ended ?? "—", coll, debt },
        "the Compound V3 overview's summary",
      ),
    foot: { readBlock: chain?.blockNumber ?? null, prices: { assets: priceAssets, subject: noun } },
  });
  // A lender's one headline is what it supplies; the shared sentence would
  // read "of supplied".
  const lending = slots && !slots.outcome && v.side === "lend" && v.collateral.length === 0 ? slots.headlines[0] : null;
  // An account the index calls liquidated whose last life ended without an
  // absorb reads closed.
  const outcome =
    slots?.outcome && v.status === "liquidated" && !liquidated && told != null
      ? { ...slots.outcome, word: "Closed", tone: "muted" as const }
      : slots?.outcome;
  return (
    <FirstViewWithReceipts
      slots={
        slots && {
          ...slots,
          outcome,
          // The peaks are the whole history's (the index's): an account that
          // emptied and filled again names none.
          ...(slots.outcome && told?.reopened ? { headlines: [] } : {}),
          // Until the history is read, whether it reopened is not known; where
          // the read ended without it, the peaks are "—" and the summary names none.
          ...(slots.outcome && reading ? lifePending(slots) : {}),
          ...(slots.outcome && unread
            ? lifeUnread(
                slots,
                fillNodes(
                  liquidated ? W.ended.liquidatedUnread : W.ended.closedUnread,
                  { market: v.marketLabel, ended: slots.outcome.date ?? "—" },
                  "the Compound V3 overview's summary",
                ),
                W.unread,
              )
            : {}),
          ...(lending
            ? {
                summary: fillNodes(
                  W.lending,
                  { market: v.marketLabel, supplied: lending.said ?? lending.value },
                  "the Compound V3 overview's lending summary",
                ),
              }
            : {}),
          ...(note ? { note: <p className="text-sm text-rb-500">{note}</p> } : {}),
        }
      }
    />
  );
}
