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
import { FirstViewWithReceipts, liquidationNote, type CardFigure } from "@/components/shared/first-view/card-extras";
import {
  ctokenUnpriced,
  ctokenClosedFigures,
  ctokenLifeRead,
  ctokenOverviewSlots,
} from "@/components/shared/first-view/ctoken-overview";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { CompoundV2CardCaptions } from "@/lib/compound-v2/economics";
import { COMPOUND_V2_FIRST_VIEW as W } from "@/lib/compound-v2/first-view-words";
import { ctokenEndedInLiquidation, ctokenLife, type CTokenFlows } from "@/lib/shared/ctoken-life";
import type { ClosedPeakFlows } from "@/components/shared/closed-peak";
import { POSITION_NOUN } from "@/lib/shared/protocols";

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
  const unpriced = chain != null && ctokenUnpriced(chain.markets);
  const life = useMemo(() => ctokenLife(flows), [flows]);
  const r = ctokenLifeRead(v.status, life, flows.read);
  const note = liquidationNote(
    {
      open: v.status === "open",
      // Until the history says a liquidation ended the borrowing, the note
      // dates the last one.
      owes: v.borrows.length > 0 || !ctokenEndedInLiquidation(flows),
      everLiquidated: v.everLiquidated,
      liquidationCount: v.liquidationCount,
      liquidations: v.liquidations,
    },
    r.told,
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
          chain: chain
            ? {
                totalCollateralUsd: chain.collateralValueUsd,
                totalDebtUsd: chain.debtValueUsd,
                avgLiquidationThreshold:
                  !unpriced && chain.collateralValueUsd > 0
                    ? chain.collateralCapacityUsd / chain.collateralValueUsd
                    : 0,
                blockNumber: chain.blockNumber,
              }
            : null,
          unpriced,
          figures: FIGURES,
          closedHeadlines: ["peak-collateral", "peak-debt"],
          closedFigures: ctokenClosedFigures(r, v.peakBorrows.length > 0, W, "Compound"),
          borrowedAtPeak: v.peakBorrows.length > 0,
          liquidated: r.liquidated,
          priceAssets,
          menu,
        })
      : null;
  return (
    <FirstViewWithReceipts
      slots={ctokenOverviewSlots(slots, r, v.status, W, note, "the Compound V2 overview's summary")}
    />
  );
}
