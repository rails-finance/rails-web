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
import { ctokenClosedFigures } from "@/components/protocol/compound-v2/compound-v2-first-view";
import { useMoonwellCardSlots, type MoonwellPositionView } from "@/components/protocol/moonwell/moonwell-position-card";
import { moonwellLiveAnswer, type MoonwellLiveRead } from "@/components/protocol/moonwell/moonwell-risk-slot";
import type { ClosedPeakFlows } from "@/components/shared/closed-peak";
import { FirstViewWithReceipts, liquidationNote, type CardFigure } from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import { formatDate } from "@/lib/date";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import type { MoonwellCardCaptions } from "@/lib/moonwell/economics";
import { MOONWELL_FIRST_VIEW as W } from "@/lib/moonwell/first-view-words";
import { ctokenLife, type CTokenFlows } from "@/lib/shared/ctoken-life";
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
  const life = useMemo(() => ctokenLife(flows), [flows]);
  // The status is the last life's: a liquidation before it is the note's.
  const liquidated = v.status === "liquidated" && (life == null || life.liquidations > 0);
  const note = liquidationNote(
    {
      open: v.status === "open",
      owes: v.borrows.length > 0,
      everLiquidated: v.liquidationCount > 0,
      liquidationCount: v.liquidationCount,
      liquidations: v.liquidations,
    },
    life,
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
          closedFigures: ctokenClosedFigures(life, v.peakBorrows.length > 0, W, "Moonwell"),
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
                  "the Moonwell overview's summary",
                ),
              }
            : {}),
          ...(note ? { note: <p className="text-sm text-rb-500">{note}</p> } : {}),
        }
      }
    />
  );
}
