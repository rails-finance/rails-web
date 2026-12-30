"use client";

// A Moonwell account's position overview (the shared first view), on the
// pooled lending account's overview (components/protocol/aave-family/
// aave-family-first-view.tsx) from the Moonwell card's slots, so each figure
// keeps the card's receipt. The glance's sides and its mark come from the
// page's live Comptroller read; a closed account's figures from the last life
// in the page's Lifetime flows, as Compound V2's do.

import { UNREAD_FLOWS, useUnreadAtShow } from "@/components/shared/position-page/page-shown";
import { useMoonwellDeployment } from "@/lib/moonwell/deployment-context";
import { moonwellCollateralFactorProv } from "@/lib/moonwell/position-provenance";
import { serverReadOf, stampServerRead } from "@/lib/shared/server-head-read";
import type { ReactNode } from "react";
import { useMemo } from "react";
import {
  AaveFamilyHeadingMenuRows,
  aaveFamilyFirstViewSlots,
  emptySides,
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
  ctokenClosedFigures,
  ctokenClosedOn,
  ctokenLifeRead,
  ctokenOverviewSlots,
  sinceOpened,
  withAgain,
} from "@/components/shared/first-view/ctoken-overview";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { computeMoonwellCardCaptions, type MoonwellCardCaptions } from "@/lib/moonwell/economics";
import { gapShort } from "@/lib/moonwell/credit-gap";
import type { MoonwellChainResponse } from "@/lib/api/fetch-moonwell-position";
import { MOONWELL_FIRST_VIEW as W } from "@/lib/moonwell/first-view-words";
import {
  ctokenEndedInLiquidation,
  ctokenLastPeaks,
  ctokenLife,
  ctokenLifeProv,
  type CTokenFlows,
} from "@/lib/shared/ctoken-life";
import { pickMainAsset } from "@/lib/shared/main-asset";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { ctokenStatedDebts, unlistedDebts, type LoadedHistory } from "@/lib/shared/unlisted-debt";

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
  /** The page's loaded events, which a debt the read finds is looked for in. */
  history?: LoadedHistory;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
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

/** The debts the live read finds in markets the account's events show none in,
 *  as the account's rows have them. */
export function unlistedOf(v: MoonwellPositionView, live: MoonwellLiveRead, history: LoadedHistory | undefined) {
  const chain = moonwellLiveAnswer(live);
  if (!chain) return [];
  return unlistedDebts(
    chain.markets.map((m) => ({
      ...m,
      key: m.market,
      address: m.underlying,
      amount: m.borrowUnderlying,
      raw: m.borrowBalanceRaw,
      amountRaw: m.borrowBalanceRaw,
      live: true,
    })),
    v.borrows.map((b) => b.market),
    history,
    chain.blockNumber,
    ctokenStatedDebts,
  );
}

/** The borrow rate over every debt, at the read's rates and prices. */
function rateOver(v: MoonwellPositionView, markets: MoonwellChainResponse["markets"]) {
  return computeMoonwellCardCaptions({
    ...v,
    priceByAddress: Object.fromEntries(
      markets.flatMap((m) => (m.priceUsd != null ? [[m.underlying.toLowerCase(), m.priceUsd]] : [])),
    ),
    ratesByMarket: Object.fromEntries(
      markets.map((m) => [m.market, { borrowApr: m.borrowApr, supplyApr: m.supplyApr }]),
    ),
  }).borrowRate;
}

export function MoonwellFirstView({
  v: served,
  live,
  captions: listed,
  flows: loaded,
  history,
  priceAssets,
  pricesAt,
  menu,
}: MoonwellFirstViewProps) {
  const { kept, release } = useUnreadAtShow(
    loaded.read === "reading" && (served.status !== "open" || served.liquidationCount > 0),
    true,
  );
  const flows = kept ? UNREAD_FLOWS : loaded;
  const unlisted = unlistedOf(served, live, history);
  // An open account's debts are the live read's, those included: the headline
  // and the rate count them.
  const extra = served.status === "open" && unlisted.length > 0;
  const last = useMemo(() => (served.status === "open" ? null : ctokenLastPeaks(flows, served)), [flows, served]);
  const v = extra
    ? { ...served, borrows: [...served.borrows, ...unlisted] }
    : last
      ? { ...served, ...last.peaks }
      : served;
  const captions = extra && listed ? { ...listed, borrowRate: rateOver(v, moonwellLiveAnswer(live)!.markets) } : listed;
  const card = useMoonwellCardSlots({
    v,
    surface: "detail",
    live,
    captions,
    exports: null,
    flows: { read: flows.read, timeline: flows.timeline, ...(last ? { from: last.from } : {}) },
  });
  const chain = moonwellLiveAnswer(live);
  // The sides the read's totals cannot state: a market with no price, or none read.
  const unpriced = chain ? { held: chain.collateralValueUsd == null, owed: chain.debtValueUsd == null } : undefined;
  const gap = chain?.gap;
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
          empty: emptySides(v),
          words: last ? sinceOpened(W) : W,
          hook: "moonwell-first-view",
          noun,
          protocol: { icon: "moonwell", name: "Moonwell" },
          chain: chain
            ? {
                totalCollateralUsd: chain.collateralValueUsd ?? 0,
                totalDebtUsd: chain.debtValueUsd ?? 0,
                avgLiquidationThreshold:
                  chain.collateralCapacityUsd != null && (chain.collateralValueUsd ?? 0) > 0
                    ? chain.collateralCapacityUsd / chain.collateralValueUsd!
                    : 0,
                blockNumber: chain.blockNumber,
                head: chain.head,
                blockTimestamp: chain.blockTimestamp,
              }
            : null,
          unpriced,
          // Its debts are the read's, save one the read finds repaid.
          reader: "Moonwell",
          debts: v.borrows.length,
          unlisted: unlisted.map((debt) => ({
            debt,
            info: stampServerRead(dep.card.debt(debt, dep.market(debt.market, debt.symbol)), serverReadOf(chain)),
          })),
          why: (id) =>
            gap
              ? id === "borrow-rate" && gap.kind === "error"
                ? undefined
                : gapShort(gap)
              : chain && !((chain.collateralCapacityUsd ?? 0) > 0)
                ? NO_FIGURE_WHY.nothingCounts
                : undefined,
          limitInfo,
          figures: FIGURES,
          said: saidSides(v, card),
          closedHeadlines: PEAKS,
          peakUnpriced: headUnpriced(card, PEAKS),
          closedOn: ctokenClosedOn(r, W),
          closedFigures: ctokenClosedFigures(r, v.peakBorrows.length > 0, W, ctokenLifeProv("Moonwell")),
          borrowedAtPeak: v.peakBorrows.length > 0,
          liquidated: r.liquidated,
          priceAssets,
          pricesAt,
          pricesPending: v.status === "open" && live === null,
          menu,
        })
      : null;
  return (
    <FirstViewWithReceipts
      slots={withAgain(
        ctokenOverviewSlots(slots, r, v.status, W, note, "the Moonwell overview's summary", last != null),
        kept ? release : undefined,
      )}
    />
  );
}
