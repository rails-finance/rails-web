"use client";

// A Dolomite account's position overview (the shared first view), on the
// pooled lending account's overview (components/protocol/aave-family/
// aave-family-first-view.tsx) from the Dolomite card's slots, so each figure
// keeps the card's receipt. The glance's sides are the core's adjusted
// values, which its margin ratio divides, and the mark is the account's own
// line; a closed account's figures are its last life's (lib/dolomite/life.ts).

import { UNREAD_FLOWS, useUnreadAtShow } from "@/components/shared/position-page/page-shown";
import type { ReactNode } from "react";
import { useMemo } from "react";
import {
  AaveFamilyHeadingMenuRows,
  aaveFamilyFirstViewSlots,
  emptySides,
  headUnpriced,
} from "@/components/protocol/aave-family/aave-family-first-view";
import { saidAmounts } from "@/components/protocol/compound/said-amounts";
import {
  dolomiteSaidLines,
  useDolomiteCardSlots,
  type DolomitePositionView,
} from "@/components/protocol/dolomite/dolomite-position-card";
import {
  dolomiteHasRisk,
  dolomitePastLine,
  dolomiteLiveAnswer,
  type DolomiteLiveRead,
} from "@/components/protocol/dolomite/dolomite-risk-slot";
import type { ClosedPeakFlows } from "@/components/shared/closed-peak";
import {
  FirstViewWithReceipts,
  liquidationNote,
  NO_FIGURE_WHY,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import {
  ctokenClosedFigures,
  ctokenClosedOn,
  ctokenLifeRead,
  ctokenOverviewSlots,
  sinceOpened,
  withAgain,
} from "@/components/shared/first-view/ctoken-overview";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { accountLabelTip, accountNumberId } from "@/lib/dolomite/asset-catalog";
import type { DolomiteCardCaptions } from "@/lib/dolomite/economics";
import { DOLOMITE_FIRST_VIEW as W } from "@/lib/dolomite/first-view-words";
import { DOLOMITE_LIFE_PROV, dolomiteLifeOf, type DolomiteLifeFlows } from "@/lib/dolomite/life";
import { pickMainAsset } from "@/lib/shared/main-asset";
import { shortPositionId } from "@/lib/shared/position-name";
import { dolomiteLastPeaks } from "@/lib/dolomite/closed-record";
import { serverReadOf } from "@/lib/shared/server-head-read";
import type { UnlistedDebt } from "@/lib/shared/unlisted-debt";
import { positionCurrentProv } from "@/lib/dolomite/event-provenance";
import { POSITION_NOUN } from "@/lib/shared/protocols";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const FIGURES: CardFigure[] = [
  { id: "margin-ratio", label: "Margin ratio", debt: true },
  { id: "borrow-rate", label: "Borrow rate", debt: true },
  { id: "liquidation-line", label: "Liquidation line", debt: true },
  { id: "liquidates-on-drop", label: "Liquidates on a drop of", debt: true },
];

export interface DolomiteFirstViewProps {
  /** The page's card view, its balances the live read's where it landed. */
  v: DolomitePositionView;
  /** The live core read: null while it is out, "failed" where it ended with
   *  no answer. */
  live: DolomiteLiveRead;
  /** The debts the read finds that the events do not show; `v` counts them. */
  unlisted?: readonly UnlistedDebt[];
  /** The card's borrow rate (`computeDolomiteCardCaptions`). */
  captions?: DolomiteCardCaptions;
  /** The page's Lifetime flows (`useDolomiteFlows`'s result). */
  flows: DolomiteLifeFlows & ClosedPeakFlows;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

const PEAKS = ["peak-collateral", "peak-debt"] as const;

/** A side as the summary says it: a closed one's largest market at its peak, an
 *  open one with no dollar total in its amounts. */
function saidSides(v: DolomitePositionView): Record<string, ReactNode> {
  const peak = (lines: DolomitePositionView["peakSupplies"]) => {
    const main = pickMainAsset(
      lines.filter((r) => r.tokens).map((r) => ({ ...r, key: String(r.marketId) })),
      v.priceByMarket,
    )?.main;
    return main ? saidAmounts([main]) : null;
  };
  const open = (lines: DolomitePositionView["supplies"]) => {
    const words = dolomiteSaidLines(v, lines);
    return words && <span data-prov-exempt="">{words}</span>;
  };
  return {
    collateral: open(v.supplies),
    debt: open(v.borrows),
    "peak-collateral": peak(v.peakSupplies),
    "peak-debt": peak(v.peakBorrows),
  };
}

/** The rows of the page's ⋯ menu, the status the overview's, with the account
 *  number to copy. */
export function DolomiteHeadingMenuRows({
  v,
  flows,
  ...rest
}: Pick<DolomiteFirstViewProps, "v" | "flows"> &
  Omit<Parameters<typeof AaveFamilyHeadingMenuRows>[0], "status" | "id">) {
  const { life } = useMemo(() => dolomiteLifeOf(flows), [flows]);
  const { liquidated } = ctokenLifeRead(v.status, life, flows.read);
  return (
    <AaveFamilyHeadingMenuRows
      {...rest}
      id={{ full: v.accountNumber, short: shortPositionId(accountNumberId(v.accountNumber)) }}
      status={v.status === "open" ? "open" : liquidated ? "liquidated" : "closed"}
    />
  );
}

export function DolomiteFirstView({
  v: served,
  live,
  unlisted = [],
  captions,
  flows: loaded,
  priceAssets,
  pricesAt,
  menu,
}: DolomiteFirstViewProps) {
  const { kept, release } = useUnreadAtShow(
    loaded.read === "reading" && (served.status !== "open" || served.everLiquidated),
    true,
  );
  const flows = kept ? UNREAD_FLOWS : loaded;
  const last = useMemo(() => (served.status === "open" ? null : dolomiteLastPeaks(flows, served)), [flows, served]);
  const v = last ? { ...served, ...last.peaks } : served;
  const chain = dolomiteLiveAnswer(live);
  const card = useDolomiteCardSlots({
    v,
    surface: "detail",
    chain,
    chainPending: live === null,
    holdsRisk: true,
    captions,
    flows: { read: flows.read, timeline: flows.timeline, ...(last ? { from: last.from } : {}) },
  });
  const { life, liquidations, endedDebt } = useMemo(() => dolomiteLifeOf(flows), [flows]);
  const r = ctokenLifeRead(v.status, life, flows.read);
  const dated = liquidations ?? v.liquidations;
  const note = liquidationNote(
    {
      open: v.status === "open",
      // A debt its owner repaid did not end in the last liquidation.
      owes: v.borrows.length > 0 || !endedDebt,
      everLiquidated: v.everLiquidated,
      liquidationCount: v.liquidationCount,
      liquidations: dated,
      // Told once the history's read has ended without it.
      ...(r.reading ? {} : { outcomeLiquidated: r.liquidated }),
    },
    r.told,
    W,
  );
  // The card dates a liquidated account by its last event where the page does
  // not hold its rows; the history says when it was liquidated.
  const liquidatedAt = v.status === "liquidated" && r.liquidated ? dated?.at(-1)?.at : undefined;
  const slots =
    card.surface === "detail"
      ? aaveFamilyFirstViewSlots({
          card:
            card.outcome && liquidatedAt != null
              ? { ...card, outcome: { ...card.outcome, dates: [{ at: liquidatedAt }] } }
              : card,
          empty: emptySides(v),
          words: last ? sinceOpened(W, last.from) : W,
          hook: "dolomite-first-view",
          noun: POSITION_NOUN.dolomite,
          protocol: { icon: "dolomite", name: "Dolomite" },
          chain: chain
            ? {
                totalCollateralUsd: chain.adjSupplyValueUsd,
                totalDebtUsd: chain.adjBorrowValueUsd,
                avgLiquidationThreshold:
                  dolomiteHasRisk(chain) && chain.requiredCollateralization != null
                    ? 1 / chain.requiredCollateralization
                    : 0,
                blockNumber: chain.blockNumber,
                head: chain.head,
              }
            : null,
          unpriced: chain
            ? {
                held: chain.balances.some((b) => b.wei > 0 && b.priceUsd == null),
                owed: chain.balances.some((b) => b.wei < 0 && b.priceUsd == null),
              }
            : undefined,
          ...(chain && unlisted.length > 0
            ? {
                reader: "The Dolomite core",
                debts: v.borrows.length,
                unlisted: unlisted.map((debt) => ({
                  debt,
                  info: positionCurrentProv(debt.symbol, "debt", serverReadOf(chain)),
                })),
              }
            : {}),
          figures: FIGURES,
          why: (id) =>
            id === "liquidates-on-drop" && chain && dolomitePastLine(chain) ? NO_FIGURE_WHY.pastLine : undefined,
          // The debt at which the account can be liquidated, in dollars.
          besides: { debt: ["liquidation-debt"] },
          closedHeadlines: PEAKS,
          said: saidSides(v),
          peakUnpriced: headUnpriced(card, PEAKS),
          closedOn: ctokenClosedOn(r, W),
          closedFigures: ctokenClosedFigures(r, v.peakBorrows.length > 0, W, DOLOMITE_LIFE_PROV),
          borrowedAtPeak: v.peakBorrows.length > 0,
          liquidated: r.liquidated,
          priceAssets,
          pricesAt,
          pricesPending: v.status === "open" && live === null,
          menu,
        })
      : null;
  const told = withAgain(
    ctokenOverviewSlots(slots, r, v.status, W, note, "the Dolomite overview's summary", last != null),
    kept ? release : undefined,
  );
  return (
    <FirstViewWithReceipts
      slots={
        told && {
          ...told,
          heading: {
            ...told.heading,
            id: {
              text: shortPositionId(accountNumberId(v.accountNumber)),
              label: "Account number",
              tip: accountLabelTip(v.accountNumber),
            },
          },
        }
      }
    />
  );
}
