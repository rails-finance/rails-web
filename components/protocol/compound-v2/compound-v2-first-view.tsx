"use client";

// A Compound V2 account's position overview (the shared first view), on the
// pooled lending account's overview (components/protocol/aave-family/
// aave-family-first-view.tsx) from the Compound V2 card's slots, so each
// figure keeps the card's receipt. The glance's sides and its mark come from
// the page's live Comptroller read; a closed account's figures from the
// page's Lifetime flows.

import type { ReactNode } from "react";
import { useMemo } from "react";
import { aaveFamilyFirstViewSlots } from "@/components/protocol/aave-family/aave-family-first-view";
import {
  useCompoundV2CardSlots,
  type CompoundV2PositionView,
} from "@/components/protocol/compound-v2/compound-v2-position-card";
import { compoundV2LiveAnswer, type CompoundV2LiveRead } from "@/components/protocol/compound-v2/compound-v2-risk-slot";
import {
  FirstViewWithReceipts,
  liquidationNote,
  openForFigure,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import type { FirstViewFigure } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { CompoundV2CardCaptions } from "@/lib/compound-v2/economics";
import { COMPOUND_V2_FIRST_VIEW as W } from "@/lib/compound-v2/first-view-words";
import { formatDate } from "@/lib/date";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import {
  ctokenLife,
  ctokenLifeProv,
  type CTokenFlows,
  type CTokenLife,
  type CTokenTotal,
} from "@/lib/shared/ctoken-life";
import type { ClosedPeakFlows } from "@/components/shared/closed-peak";
import { formatCompactUsd } from "@/lib/shared/format-compact";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatUsdValue } from "@/lib/utils/format";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

// One collateral factor per market sets both the borrowing limit and the
// liquidation line, so one share stands for both.
const FIGURES: CardFigure[] = [
  { id: "liquidation-line-used", label: "Liquidation line used", debt: true },
  { id: "borrow-rate", label: "Borrow APY", debt: true },
  { id: "room-to-borrow", label: "Account liquidity", debt: true },
  { id: "liquidation-drop", label: "Liquidates on a drop of", debt: true },
];

/** The words a cToken-family account's closed figures take. */
type ClosedWords = Record<
  | "openFor"
  | "openForTip"
  | "dustLeft"
  | "unread"
  | "unpriced"
  | "paid"
  | "paidTip"
  | "earned"
  | "earnedTip"
  | "seized"
  | "seizedTip",
  string
>;

/** A closed cToken-family account's figures from its last life (Compound V2,
 *  Moonwell): how long it was open, the interest it paid and earned, and what
 *  liquidations seized. "—" with why while the history is not read or an
 *  event behind a figure has no price. `brand` names the oracle. */
export function ctokenClosedFigures(
  life: CTokenLife | null,
  borrowedEver: boolean,
  W: ClosedWords,
  brand: string,
): FirstViewFigure[] {
  const prov = ctokenLifeProv(brand);
  const figure = (label: string, tip: string, usd: CTokenTotal | undefined, info: Provenance): FirstViewFigure =>
    usd === undefined
      ? { label, value: "—", tip: W.unread }
      : usd === "unpriced"
        ? { label, value: "—", tip: W.unpriced }
        : {
            label,
            tip,
            value: (
              <Prov info={info} value={formatUsdValue(usd)}>
                {formatCompactUsd(usd)}
              </Prov>
            ),
          };
  if (!life)
    return [
      { label: W.openFor, value: "—", tip: W.unread },
      ...(borrowedEver ? [{ label: W.paid, value: "—", tip: W.unread }] : []),
      { label: W.earned, value: "—", tip: W.unread },
    ];
  return [
    // No event emptied the account: a market keeps a cent or more.
    life.to == null
      ? { label: W.openFor, value: "—", tip: W.dustLeft }
      : openForFigure([{ from: life.from, to: life.to }], { label: W.openFor, tip: W.openForTip, unread: W.unread }),
    ...(life.borrowed ? [figure(W.paid, W.paidTip, life.paid, prov.paid)] : []),
    figure(W.earned, W.earnedTip, life.earned, prov.earned),
    ...(life.liquidations > 0 ? [figure(W.seized, W.seizedTip, life.seized, prov.seized)] : []),
  ];
}

export interface CompoundV2FirstViewProps {
  /** The page's card view, its debts the live read's where it landed. */
  v: CompoundV2PositionView;
  /** The live Comptroller read: null while it is out, "failed" where it
   *  ended with no answer. */
  live: CompoundV2LiveRead;
  /** The card's borrow rate (`computeCompoundV2CardCaptions`). */
  captions?: CompoundV2CardCaptions;
  /** The page's Lifetime flows (`useCompoundV2Flows`'s result). */
  flows: CTokenFlows & ClosedPeakFlows;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
}

export function CompoundV2FirstView({ v, live, captions, flows, priceAssets, menu }: CompoundV2FirstViewProps) {
  const card = useCompoundV2CardSlots({
    v,
    surface: "detail",
    chain: live,
    captions,
    exports: null,
    flows: { read: flows.read, timeline: flows.timeline },
  });
  const chain = compoundV2LiveAnswer(live);
  const life = useMemo(() => ctokenLife(flows), [flows]);
  const open = v.status === "open";
  // The status is the last life's: a liquidation before it is the note's.
  const liquidated = v.status === "liquidated" && (life == null || life.liquidations > 0);
  const note = liquidationNote(
    {
      open,
      owes: v.borrows.length > 0,
      everLiquidated: v.everLiquidated,
      liquidationCount: v.liquidationCount,
      liquidations: v.liquidations,
    },
    life,
    W,
  );
  const noun = POSITION_NOUN["compound-v2"];
  const slots =
    card.surface === "detail"
      ? aaveFamilyFirstViewSlots({
          card,
          words: W,
          hook: "compound-v2-first-view",
          noun,
          protocol: { icon: "compound-v2", name: "Compound V2" },
          chain:
            chain && chain.collateralValueUsd > 0
              ? {
                  totalCollateralUsd: chain.collateralValueUsd,
                  totalDebtUsd: chain.debtValueUsd,
                  avgLiquidationThreshold: chain.collateralCapacityUsd / chain.collateralValueUsd,
                  blockNumber: chain.blockNumber,
                }
              : null,
          figures: FIGURES,
          lives: null,
          closedHeadlines: ["peak-collateral", "peak-debt"],
          closedFigures: ctokenClosedFigures(life, v.peakBorrows.length > 0, W, "Compound"),
          borrowedAtPeak: v.peakBorrows.length > 0,
          liquidated,
          priceAssets,
          menu,
        })
      : null;
  // The card heads its supplies "Supplied"; the summary says what they are.
  const named =
    slots && !slots.outcome
      ? {
          ...slots,
          headlines: slots.headlines.map((h) => (h.hook === "collateral" ? { ...h, label: W.suppliedTerm } : h)),
        }
      : null;
  // A wallet the index calls liquidated whose last life ended without one
  // reads closed, on the day that life ended.
  const reopened = slots?.outcome != null && life != null && life.before.length > 0;
  const outcome =
    slots?.outcome && v.status === "liquidated" && !liquidated && life?.to != null
      ? { ...slots.outcome, word: "Closed", tone: "muted" as const, date: formatDate(life.to) }
      : slots?.outcome;
  return (
    <FirstViewWithReceipts
      slots={
        slots && {
          ...slots,
          outcome,
          ...(named ? { summary: <FirstViewSummary slots={named} /> } : {}),
          // The peaks are the whole history's (the index's): an account that
          // emptied and filled again names none.
          ...(reopened
            ? {
                headlines: [],
                summary: fillNodes(
                  liquidated ? W.ended.liquidatedLast : W.ended.closedLast,
                  { ended: outcome?.date ?? "—" },
                  "the Compound V2 overview's summary",
                ),
              }
            : {}),
          ...(note ? { note: <p className="text-sm text-rb-500">{note}</p> } : {}),
        }
      }
    />
  );
}
