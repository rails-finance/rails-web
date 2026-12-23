"use client";

// A Moonwell account's position overview (the shared first view), on the
// pooled lending account's overview (components/protocol/aave-family/
// aave-family-first-view.tsx) from the Moonwell card's slots, so each figure
// keeps the card's receipt. The glance's sides and its mark come from the
// page's live Comptroller read; a closed account's figures from the last life
// in the page's Lifetime flows, as Compound V2's do.

import type { ReactNode } from "react";
import { useMemo } from "react";
import { aaveFamilyFirstViewSlots } from "@/components/protocol/aave-family/aave-family-first-view";
import { useMoonwellCardSlots, type MoonwellPositionView } from "@/components/protocol/moonwell/moonwell-position-card";
import { moonwellLiveAnswer, type MoonwellLiveRead } from "@/components/protocol/moonwell/moonwell-risk-slot";
import type { ClosedPeakFlows } from "@/components/shared/closed-peak";
import { FirstViewWithReceipts, liquidationNote, type CardFigure } from "@/components/shared/first-view/card-extras";
import {
  ctokenUnpriced,
  ctokenClosedFigures,
  ctokenLifeRead,
  ctokenOverviewSlots,
} from "@/components/shared/first-view/ctoken-overview";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { MoonwellCardCaptions } from "@/lib/moonwell/economics";
import { MOONWELL_FIRST_VIEW as W } from "@/lib/moonwell/first-view-words";
import { ctokenEndedInLiquidation, ctokenLife, ctokenLifeProv, type CTokenFlows } from "@/lib/shared/ctoken-life";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

// The docs' credit words: the share of the credit limit still unborrowed,
// the rate, and the limit. The card's second "Credit remaining", in dollars,
// says the headline's share again.
const FIGURES: CardFigure[] = [
  { id: "credit-remaining", label: "Credit remaining", debt: true },
  { id: "borrow-rate", label: "Borrow APY", debt: true },
  { id: "credit-limit", label: "Credit limit", debt: true },
];

export interface MoonwellFirstViewProps {
  /** The page's card view, its debts the live read's where it landed. */
  v: MoonwellPositionView;
  /** The live Comptroller read: null while it is out, "failed" where it
   *  ended with no answer. */
  live: MoonwellLiveRead;
  /** The card's borrow rate (`computeMoonwellCardCaptions`). */
  captions?: MoonwellCardCaptions;
  /** The page's Lifetime flows (`useMoonwellFlows`'s result). */
  flows: CTokenFlows & ClosedPeakFlows;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
}

export function MoonwellFirstView({ v, live, captions, flows, priceAssets, menu }: MoonwellFirstViewProps) {
  const card = useMoonwellCardSlots({
    v,
    surface: "detail",
    live,
    captions,
    exports: null,
    flows: { read: flows.read, timeline: flows.timeline },
  });
  const chain = moonwellLiveAnswer(live);
  const unpriced = chain ? ctokenUnpriced(chain.markets) : undefined;
  const life = useMemo(() => ctokenLife(flows), [flows]);
  const r = ctokenLifeRead(v.status, life, flows.read);
  const note = liquidationNote(
    {
      open: v.status === "open",
      // Until the history says a liquidation ended the borrowing, the note
      // dates the last one.
      owes: v.borrows.length > 0 || !ctokenEndedInLiquidation(flows),
      everLiquidated: v.liquidationCount > 0,
      liquidationCount: v.liquidationCount,
      liquidations: v.liquidations,
    },
    r.told,
    W,
  );
  const noun = POSITION_NOUN.moonwell;
  const slots =
    card.surface === "detail"
      ? aaveFamilyFirstViewSlots({
          card,
          words: W,
          hook: "moonwell-first-view",
          noun,
          protocol: { icon: "moonwell", name: "Moonwell" },
          chain: chain
            ? {
                totalCollateralUsd: chain.collateralValueUsd,
                totalDebtUsd: chain.debtValueUsd,
                avgLiquidationThreshold:
                  !unpriced?.held && chain.collateralValueUsd > 0
                    ? chain.collateralCapacityUsd / chain.collateralValueUsd
                    : 0,
                blockNumber: chain.blockNumber,
              }
            : null,
          unpriced,
          figures: FIGURES,
          closedHeadlines: ["peak-collateral", "peak-debt"],
          closedFigures: ctokenClosedFigures(r, v.peakBorrows.length > 0, W, ctokenLifeProv("Moonwell")),
          borrowedAtPeak: v.peakBorrows.length > 0,
          liquidated: r.liquidated,
          priceAssets,
          menu,
        })
      : null;
  return (
    <FirstViewWithReceipts
      slots={ctokenOverviewSlots(slots, r, v.status, W, note, "the Moonwell overview's summary")}
    />
  );
}
