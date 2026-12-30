"use client";

// A Compound V2 account's position overview (the shared first view), on the
// pooled lending account's overview (components/protocol/aave-family/
// aave-family-first-view.tsx) from the Compound V2 card's slots, so each
// figure keeps the card's receipt. The glance's sides and its mark come from
// the page's live Comptroller read; a closed account's figures from the
// page's Lifetime flows.

import { compoundV2CollateralFactorProv, compoundV2LiveDebtProv } from "@/lib/compound-v2/position-provenance";
import { serverReadOf } from "@/lib/shared/server-head-read";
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
  useCompoundV2CardSlots,
  type CompoundV2PositionView,
} from "@/components/protocol/compound-v2/compound-v2-position-card";
import { compoundV2LiveAnswer, type CompoundV2LiveRead } from "@/components/protocol/compound-v2/compound-v2-risk-slot";
import {
  FirstViewWithReceipts,
  liquidationNote,
  NO_FIGURE_WHY,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import {
  ctokenUnpriced,
  ctokenClosedFigures,
  ctokenClosedOn,
  ctokenLifeRead,
  ctokenOverviewSlots,
  sinceOpened,
  withAgain,
} from "@/components/shared/first-view/ctoken-overview";
import type { PositionCardSlots } from "@/components/shared/position-card";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { computeCompoundV2CardCaptions, type CompoundV2CardCaptions } from "@/lib/compound-v2/economics";
import type { CompoundV2ChainResponse } from "@/lib/api/fetch-compound-v2-position";
import { COMPOUND_V2_MARKET_BY_KEY } from "@/lib/compound-v2/asset-catalog";
import { COMPOUND_V2_FIRST_VIEW as W } from "@/lib/compound-v2/first-view-words";
import {
  ctokenEndedInLiquidation,
  ctokenLastPeaks,
  ctokenLife,
  ctokenLifeProv,
  type CTokenFlows,
} from "@/lib/shared/ctoken-life";
import { UNREAD_FLOWS, useUnreadAtShow } from "@/components/shared/position-page/page-shown";
import type { CompoundV2Told } from "@/hooks/useCompoundV2Flows";
import type { ClosedPeakFlows } from "@/components/shared/closed-peak";
import { pickMainAsset } from "@/lib/shared/main-asset";
import { formatDate } from "@/lib/date";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { ctokenStatedDebts, unlistedDebts, type LoadedHistory } from "@/lib/shared/unlisted-debt";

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

type Told = Pick<CompoundV2Told, "read" | "life" | "endedInLiquidation" | "peaks" | "lastPeaks"> &
  Partial<Pick<CompoundV2Told, "ask" | "asked" | "waited" | "wait">>;

/** What the overview reads of the life, from the history where the page has
 *  not worked it out. */
const toldOf = (flows: CompoundV2FirstViewProps["flows"]): Told =>
  flows.told ?? { read: flows.read, life: ctokenLife(flows), endedInLiquidation: ctokenEndedInLiquidation(flows) };

export interface CompoundV2FirstViewProps {
  /** The page's card view, its debts the live read's where it landed. */
  v: CompoundV2PositionView;
  /** The live Comptroller read: null while it is out, "failed" where it
   *  ended with no answer. */
  live: CompoundV2LiveRead;
  /** The card's borrow rate (`computeCompoundV2CardCaptions`). */
  captions?: CompoundV2CardCaptions;
  /** The page's Lifetime flows (`useCompoundV2Flows`'s result). */
  flows: CTokenFlows & ClosedPeakFlows & { told?: Told };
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
function saidSides(v: CompoundV2PositionView, card: PositionCardSlots): Record<string, ReactNode> {
  const totalled = (id: string) => card.heads.some((h) => h.id === id && h.total);
  const say = (id: string, legs: { amount: number | null; symbol: string }[]) =>
    legs.length > 1 && totalled(id) ? null : saidAmounts(legs);
  const peak = (lines: CompoundV2PositionView["peakSupplies"]) => {
    const main = pickMainAsset(
      lines.map((r) => ({ ...r, key: r.market })),
      v.priceByMarket,
    )?.main;
    return main ? saidAmounts([main]) : null;
  };
  return {
    collateral: say(
      "collateral",
      v.supplies.map((r) => ({ amount: r.unread ? null : (r.current ?? r.principal), symbol: r.symbol })),
    ),
    debt: say(
      "debt",
      v.borrows.map((r) => ({ amount: r.unread ? null : r.amount, symbol: r.symbol })),
    ),
    "peak-collateral": peak(v.peakSupplies),
    "peak-debt": peak(v.peakBorrows),
  };
}

/** The assets of a side none of whose amounts was read. */
const unreadSide = (legs: readonly { unread?: boolean; symbol: string }[]): string[] =>
  legs.every((l) => l.unread) ? legs.map((l) => l.symbol) : [];

/** The rows of the page's ⋯ menu, the status the overview's. */
export function CompoundV2HeadingMenuRows({
  v,
  flows,
  ...rest
}: Pick<CompoundV2FirstViewProps, "v" | "flows"> & Omit<Parameters<typeof AaveFamilyHeadingMenuRows>[0], "status">) {
  const told = useMemo(() => toldOf(flows), [flows]);
  const { liquidated } = ctokenLifeRead(v.status, told.life, told.read);
  return (
    <AaveFamilyHeadingMenuRows {...rest} status={v.status === "open" ? "open" : liquidated ? "liquidated" : "closed"} />
  );
}

/** The debts the live read finds in markets the account's events show none in. */
export function unlistedOf(v: CompoundV2PositionView, live: CompoundV2LiveRead, history: LoadedHistory | undefined) {
  const chain = compoundV2LiveAnswer(live);
  if (!chain) return [];
  return unlistedDebts(
    chain.markets.map((m) => ({
      ...m,
      key: m.market,
      amount: m.borrowUnderlying ?? 0,
      raw: m.borrowBalanceRaw ?? "0",
    })),
    v.borrows.map((b) => b.market),
    history,
    chain.blockNumber,
    ctokenStatedDebts,
  );
}

type Unlisted = ReturnType<typeof unlistedOf>;

const cSymbolOf = (market: string) => COMPOUND_V2_MARKET_BY_KEY[market]?.cSymbol ?? market;

/** An open account's debts are the live read's, those included: the headline
 *  and the rate count them. */
function withUnlisted(v: CompoundV2PositionView, unlisted: Unlisted): CompoundV2PositionView {
  return {
    ...v,
    borrows: [
      ...v.borrows,
      ...unlisted.map((d) => ({
        market: d.market,
        symbol: d.symbol,
        cSymbol: cSymbolOf(d.market),
        decimals: d.decimals,
        amount: d.amount,
        amountRaw: d.raw,
        live: true,
      })),
    ],
  };
}

/** The borrow rate over every debt, at the read's rates and prices. */
function rateOver(v: CompoundV2PositionView, markets: CompoundV2ChainResponse["markets"]) {
  return computeCompoundV2CardCaptions({
    ...v,
    priceByMarket: Object.fromEntries(markets.flatMap((m) => (m.priceUsd != null ? [[m.market, m.priceUsd]] : []))),
    ratesByMarket: Object.fromEntries(
      markets.map((m) => [
        m.market,
        { ...v.ratesByMarket?.[m.market], borrowApr: m.borrowApr, supplyApr: m.supplyApr },
      ]),
    ) as CompoundV2PositionView["ratesByMarket"],
  }).borrowRate;
}

export function CompoundV2FirstView({
  v: current,
  live,
  captions: listed,
  flows: loaded,
  history,
  priceAssets,
  pricesAt,
  menu,
}: CompoundV2FirstViewProps) {
  const landed = useMemo<Told>(() => {
    const got = toldOf(loaded);
    // Nothing on the page has asked for it.
    return got.read === "reading" && got.waited === false && got.asked === false ? { ...got, read: "failed" } : got;
  }, [loaded]);
  const { kept, release } = useUnreadAtShow(
    (landed.read === "reading" || landed.asked === false) &&
      landed.life == null &&
      (current.status !== "open" || current.everLiquidated),
    { told: landed, v: current },
  );
  const told = useMemo<Told>(() => (kept ? { ...kept.told, read: "failed" } : landed), [kept, landed]);
  const flows = kept ? UNREAD_FLOWS : loaded;
  const served = useMemo(
    () =>
      kept
        ? {
            ...current,
            liquidations: kept.v.liquidations,
            peakSupplies: kept.v.peakSupplies,
            peakBorrows: kept.v.peakBorrows,
          }
        : current,
    [kept, current],
  );
  const unlisted = unlistedOf(served, live, history);
  const extra = served.status === "open" && unlisted.length > 0;
  // The server's peaks where it has them, else those of the page's rows.
  const last = useMemo(
    () => (served.status === "open" || told.peaks !== undefined ? null : ctokenLastPeaks(flows, served)),
    [flows, served, told.peaks],
  );
  const v = extra ? withUnlisted(served, unlisted) : last ? { ...served, ...last.peaks } : served;
  const lastPeaks = told.lastPeaks === true || last != null;
  const captions =
    extra && listed ? { ...listed, borrowRate: rateOver(v, compoundV2LiveAnswer(live)!.markets) } : listed;
  const card = useCompoundV2CardSlots({
    v,
    surface: "detail",
    chain: live,
    captions,
    flows: { read: told.read, timeline: flows.timeline, peaks: told.peaks, ...(last ? { from: last.from } : {}) },
    peaksFrom: last?.from ?? (told.lastPeaks ? told.life?.from : undefined),
  });
  const chain = compoundV2LiveAnswer(live);
  const unpriced = chain ? ctokenUnpriced(chain.markets) : undefined;
  const r = ctokenLifeRead(v.status, told.life, told.read, told.waited);
  const note = liquidationNote(
    {
      open: v.status === "open",
      // Until the history says a liquidation ended the borrowing, the note
      // dates the last one.
      owes: v.borrows.length > 0 || !told.endedInLiquidation,
      everLiquidated: v.everLiquidated,
      liquidationCount: v.liquidationCount,
      liquidations: v.liquidations,
    },
    r.told,
    W,
  );
  // One entered market with a supply: the weighted factor is that market's
  // own, so the tip lists it with the Comptroller read. Over several it is a
  // weighting with no receipt.
  const backing = chain?.markets.filter((m) => m.entered && m.supplyUnderlying !== 0) ?? [];
  const one = backing.length === 1 && backing[0].collateralFactor != null ? backing[0] : null;
  const limitInfo = one ? compoundV2CollateralFactorProv(one.symbol, one.market, serverReadOf(chain)) : undefined;
  const cv = chain?.collateralValueUsd;
  const unread = chain != null && (chain.collateralCapacityUsd == null || chain.debtValueUsd == null);
  const noun = POSITION_NOUN["compound-v2"];
  const slots =
    card.surface === "detail"
      ? aaveFamilyFirstViewSlots({
          card,
          empty: emptySides(v),
          words: lastPeaks && r.told ? sinceOpened(W) : W,
          hook: "compound-v2-first-view",
          noun,
          protocol: { icon: "compound-v2", name: "Compound V2" },
          chain: chain
            ? {
                totalCollateralUsd: chain.collateralValueUsd,
                totalDebtUsd: chain.debtValueUsd,
                avgLiquidationThreshold:
                  !unpriced?.held && chain.collateralCapacityUsd != null && cv != null && cv > 0
                    ? chain.collateralCapacityUsd / cv
                    : 0,
                blockNumber: chain.blockNumber,
                head: chain.head,
              }
            : null,
          unpriced,
          unread,
          // Its debts are the read's, save one the read finds repaid.
          reader: "Compound V2",
          debts: v.borrows.length,
          unlisted: unlisted.map((debt) => ({
            debt,
            info: compoundV2LiveDebtProv(
              debt.symbol,
              cSymbolOf(debt.market),
              COMPOUND_V2_MARKET_BY_KEY[debt.market]?.ctoken,
              serverReadOf(chain),
            ),
          })),
          why: () =>
            cv != null && !unread && !(chain!.collateralCapacityUsd! > 0) ? NO_FIGURE_WHY.nothingCounts : undefined,
          limitInfo,
          figures: FIGURES,
          // The debt at which the account can be liquidated, in dollars.
          besides: { debt: ["liquidation-line"] },
          said: saidSides(v, card),
          unreadAssets: { collateral: unreadSide(v.supplies), debt: unreadSide(v.borrows) },
          closedHeadlines: PEAKS,
          peakUnpriced: v.peakWithheld || headUnpriced(card, PEAKS),
          closedOn: ctokenClosedOn(r, W),
          closedFigures: ctokenClosedFigures(r, v.peakBorrows.length > 0, W, ctokenLifeProv("Compound")),
          borrowedAtPeak: v.peakBorrows.length > 0,
          liquidated: r.liquidated,
          priceAssets,
          pricesAt,
          pricesPending: v.status === "open" && live === null,
          menu,
        })
      : null;
  const overview = ctokenOverviewSlots(slots, r, v.status, W, note, "the Compound V2 overview's summary", lastPeaks);
  // A closed account's peaks and figures come from the read that failed.
  const again =
    told.read !== "failed" || !told.ask
      ? undefined
      : () => {
          release();
          told.ask?.();
        };
  return <FirstViewWithReceipts slots={withAgain(overview, again, landed.wait)} />;
}
