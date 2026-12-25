"use client";

// A Moonwell account's position overview (the shared first view), on the
// pooled lending account's overview (components/protocol/aave-family/
// aave-family-first-view.tsx) from the Moonwell card's slots, so each figure
// keeps the card's receipt. The glance's sides and its mark come from the
// page's live Comptroller read; a closed account's figures from the last life
// in the page's Lifetime flows, as Compound V2's do.

import { useMoonwellDeployment } from "@/lib/moonwell/deployment-context";
import { moonwellCollateralFactorProv } from "@/lib/moonwell/position-provenance";
import { serverReadOf } from "@/lib/shared/server-head-read";
import type { ReactNode } from "react";
import { useMemo } from "react";
import {
  AaveFamilyHeadingMenuRows,
  aaveFamilyFirstViewSlots,
  headUnpriced,
} from "@/components/protocol/aave-family/aave-family-first-view";
import { saidAmounts } from "@/components/protocol/compound/said-amounts";
import { useMoonwellCardSlots, type MoonwellPositionView } from "@/components/protocol/moonwell/moonwell-position-card";
import { moonwellLiveAnswer, type MoonwellLiveRead } from "@/components/protocol/moonwell/moonwell-risk-slot";
import type { ClosedPeakFlows } from "@/components/shared/closed-peak";
import {
  FirstViewWithReceipts,
  liquidationNote,
  NO_FIGURE_WHY,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import {
  ctokenUnpriced,
  ctokenClosedFigures,
  ctokenLifeRead,
  ctokenOverviewSlots,
} from "@/components/shared/first-view/ctoken-overview";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import type { MoonwellCardCaptions } from "@/lib/moonwell/economics";
import { MOONWELL_FIRST_VIEW as W } from "@/lib/moonwell/first-view-words";
import { ctokenEndedInLiquidation, ctokenLife, ctokenLifeProv, type CTokenFlows } from "@/lib/shared/ctoken-life";
import { pickMainAsset } from "@/lib/shared/main-asset";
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

const PEAKS = ["peak-collateral", "peak-debt"] as const;

/** A side's amounts as the summary says them: one asset, or several with no
 *  dollar total; a closed side's largest. A side with a total says its
 *  dollars. */
function saidSides(v: MoonwellPositionView, card: PositionCardSlots): Record<string, ReactNode> {
  const totalled = (id: string) => card.heads.some((h) => h.id === id && h.total);
  const say = (id: string, legs: { amount: number; symbol: string }[]) =>
    legs.length > 1 && totalled(id) ? null : saidAmounts(legs);
  const peak = (lines: MoonwellPositionView["peakSupplies"]) => {
    const main = pickMainAsset(
      lines.map((r) => ({ ...r, key: r.address })),
      v.priceByAddress,
    )?.main;
    return main ? saidAmounts([main]) : null;
  };
  return {
    collateral: say(
      "collateral",
      v.supplies.map((r) => ({ amount: r.current ?? r.principal, symbol: r.symbol })),
    ),
    debt: say("debt", v.borrows),
    "peak-collateral": peak(v.peakSupplies),
    "peak-debt": peak(v.peakBorrows),
  };
}

/** The rows of the page's ⋯ menu, the status the overview's. */
export function MoonwellHeadingMenuRows({
  v,
  flows,
  ...rest
}: Pick<MoonwellFirstViewProps, "v" | "flows"> & Omit<Parameters<typeof AaveFamilyHeadingMenuRows>[0], "status">) {
  const life = useMemo(() => ctokenLife(flows), [flows]);
  const { liquidated } = ctokenLifeRead(v.status, life, flows.read);
  return (
    <AaveFamilyHeadingMenuRows {...rest} status={v.status === "open" ? "open" : liquidated ? "liquidated" : "closed"} />
  );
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
  // One entered market with a supply: the weighted factor is that market's
  // own, so the tip lists it with the Comptroller read. Over several it is a
  // weighting with no receipt.
  const dep = useMoonwellDeployment();
  const backing = chain?.markets.filter((m) => m.entered && m.supplyUnderlying > 0) ?? [];
  const one = backing.length === 1 && backing[0].collateralFactor > 0 ? backing[0] : null;
  const limitInfo = one
    ? moonwellCollateralFactorProv(
        one.symbol,
        { comptroller: dep.comptroller, positionRoute: dep.positionRoute },
        serverReadOf(chain),
      )
    : undefined;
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
          // Its debts are the read's, save one the read finds repaid.
          reader: "Moonwell",
          why: () => (chain && !(chain.collateralCapacityUsd > 0) ? NO_FIGURE_WHY.nothingCounts : undefined),
          limitInfo,
          figures: FIGURES,
          said: saidSides(v, card),
          closedHeadlines: PEAKS,
          peakUnpriced: headUnpriced(card, PEAKS),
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
