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
import { FirstViewWithReceipts, openForFigure, type CardFigure } from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import type { FirstViewFigure } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { CompoundV2CardCaptions } from "@/lib/compound-v2/economics";
import { COMPOUND_V2_FIRST_VIEW as W } from "@/lib/compound-v2/first-view-words";
import {
  compoundV2Life,
  V2_EARNED_PROV,
  V2_PAID_PROV,
  V2_SEIZED_PROV,
  type CompoundV2Flows,
  type CompoundV2Life,
  type CompoundV2Total,
} from "@/lib/compound-v2/life";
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

/** A closed account's lifetime figures from the flows: how long it was open,
 *  the interest it paid and earned, and what liquidations seized. "—" with
 *  why while the history is not read or an event behind a figure has no
 *  price. */
function closedFigures(v: CompoundV2PositionView, life: CompoundV2Life | null): FirstViewFigure[] {
  const figure = (label: string, tip: string, usd: CompoundV2Total | undefined, info: Provenance): FirstViewFigure =>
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
  return [
    // No event emptied the account: a market keeps a cent or more.
    life && life.lives.at(-1)?.to === null
      ? { label: W.openFor, value: "—", tip: W.dustLeft }
      : openForFigure(life?.lives ?? null, { label: W.openFor, tip: W.openForTip, unread: W.unread }),
    ...(v.peakBorrows.length > 0 ? [figure(W.paid, W.paidTip, life?.paid, V2_PAID_PROV)] : []),
    figure(W.earned, W.earnedTip, life?.earned, V2_EARNED_PROV),
    ...(v.everLiquidated ? [figure(W.seized, W.seizedTip, life?.seized, V2_SEIZED_PROV)] : []),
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
  flows: CompoundV2Flows;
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
  const life = useMemo(() => compoundV2Life(flows), [flows]);
  const closed = closedFigures(v, life);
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
          closedFigures: closed,
          borrowedAtPeak: v.peakBorrows.length > 0,
          liquidated: v.status === "liquidated",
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
  return (
    <FirstViewWithReceipts slots={slots && named ? { ...slots, summary: <FirstViewSummary slots={named} /> } : slots} />
  );
}
