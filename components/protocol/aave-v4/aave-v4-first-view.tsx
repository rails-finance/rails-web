"use client";

// An Aave V4 spoke position's overview (the shared first view), on the
// pooled lending account's overview (components/protocol/aave-family/
// aave-family-first-view.tsx) from the spoke card's slots, so each figure
// keeps the card's receipt. A closed position's figures are its last life's
// (lib/aave-v4/life.ts). Whether it is open is the card's (lib/aave-v4/holds.ts);
// where nothing answers, the overview gives the peaks and says so.

import type { ReactNode } from "react";
import { BalanceDate } from "@/components/shared/balance-date";
import {
  AaveFamilyHeadingMenuRows,
  aaveFamilyFirstViewSlots,
  headUnpriced,
} from "@/components/protocol/aave-family/aave-family-first-view";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import { useAaveV4SpokeCardSlots } from "@/components/protocol/aave-v4/aave-v4-spoke-card";
import {
  FirstViewWithReceipts,
  lifePending,
  liquidationNote,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import {
  ctokenClosedFigures,
  ctokenClosedOn,
  ctokenLifeRead,
  ctokenOverviewSlots,
  sinceOpened,
} from "@/components/shared/first-view/ctoken-overview";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import type { FirstViewHeadline, FirstViewSlots } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { aaveV4FirstViewWords } from "@/lib/aave-v4/first-view-words";
import { AAVE_V4_LIFE_PROV, aaveV4LifeOf, aaveV4Liquidations } from "@/lib/aave-v4/life";
import { AAVE_V4_PEAK_WHAT } from "@/lib/aave-v4/price-notes";
import { rateSymbolLabel, type AaveSpokeCardInfo } from "@/lib/aave-v4/spoke-cards";
import { aaveV4SpokeSideUsd } from "@/lib/aave-v4/spoke-usd";
import { aaveV4PeakState } from "@/lib/aave-v4/usd-receipt";
import type { AaveV4SpokePositionChainResponse } from "@/lib/api/fetch-aave-v4-spoke-position";
import { asOfWords, type AsOf } from "@/lib/shared/as-of";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { ratioLabel } from "@/lib/shared/card-vocab";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the Aave V4 overview's summary";
const BALANCES = ["supplied", "collateral", "debt"];
const PEAKS = ["peak-collateral", "peak-debt"] as const;
/** The card's one liquidation read, by what the position holds. */
const LIQUIDATION = ["liquidates-at", "liquidation-drop", "liquidation", "health-bucket"];
const FIGURES: CardFigure[] = [
  { id: "health-factor", label: ratioLabel("pooled"), debt: true },
  { id: "borrow-rate", label: "Borrow APY", debt: true },
  { id: "liquidation-threshold", label: "Collateral factor", debt: true },
  { id: LIQUIDATION, label: "Liquidates at", debt: true },
];

const HF_TIP =
  "The spoke's health factor for the position: the collateral, each asset counted at its collateral factor, divided by the debt. Below 1 the position can be liquidated.";
/** What opens under a headline: the interest since that balance last started
 *  from zero, and what the debt costs a year. */
const BESIDES = {
  supplied: ["supply-interest"],
  collateral: ["not-collateral", "supply-interest"],
  debt: ["borrow-interest", "yearly-cost"],
};

/** The figures, the rate naming its asset where the position has borrowed
 *  several. */
const figuresOf = (spoke: AaveSpokeCardInfo): CardFigure[] =>
  FIGURES.map((f) => (f.id === "borrow-rate" ? { ...f, label: `${rateSymbolLabel(spoke)}Borrow APY` } : f));

/** The spoke's position read: null while it is out, "failed" where it ended
 *  with no answer. */
export type AaveV4LiveRead = AaveV4SpokePositionChainResponse | null | "failed";

/** The open card as the overview reads it. The health factor, the collateral
 *  factor and the liquidation read rest on the spoke's read: a bar in each
 *  while it is out and "—" where it failed, since without it the card weighs
 *  the collateral at a fallback factor. The two that weigh dollars wait for
 *  the prices too. `unseen`: it owes and no row supplied anything (a
 *  liquidator can take collateral as shares, which no event states), so its
 *  collateral is the read's to say. */
function onLiveRead(
  card: PositionCardSlots,
  live: AaveV4LiveRead,
  prices: "pending" | "failed" | "answered",
  unseen: boolean,
  asOf: AsOf | undefined,
): PositionCardSlots {
  if (card.surface !== "detail" || !card.panel) return card;
  const spokeRead = live === null ? "pending" : live === "failed" ? "failed" : "answered";
  const weighed = spokeRead === "answered" ? prices : spokeRead;
  const dated = spokeRead === "failed" ? asOf : undefined;
  const isDated = (id: string) => BALANCES.includes(id) && !(unseen && id === "collateral");
  const waiting = ["liquidation-threshold", "liquidation"];
  const labelled = (id: string) => FIGURES.find((f) => [f.id].flat().includes(id))?.label ?? id;
  return {
    ...card,
    heads: card.heads.map((h) => ({
      ...h,
      ...(h.id === "health-factor" ? { labelTip: HF_TIP } : {}),
      // The supplies that are not collateral, under the collateral, then the
      // date of a balance that is not today's.
      ...(h.sub != null || (dated && isDated(h.id))
        ? {
            below: (
              <>
                {h.sub}
                {dated && isDated(h.id) && <BalanceDate asOf={dated} />}
              </>
            ),
          }
        : {}),
      // The card's bar stands for a price: it ends when the price read does.
      ...(h.pending && prices !== "pending" ? { pending: false } : {}),
      // A balance holds its place while the read is out: the last event's is
      // smaller by the interest since.
      ...(BALANCES.includes(h.id) && spokeRead === "pending" ? { value: null, usd: undefined, pending: true } : {}),
      ...(h.id === "health-factor" && spokeRead !== "answered"
        ? { value: null, pending: spokeRead === "pending" }
        : {}),
      ...(h.id === "collateral" && unseen ? { value: null, pending: spokeRead === "pending" } : {}),
    })),
    panel:
      weighed === "answered"
        ? card.panel
        : [
            card.panel[0].filter((r) => !waiting.includes(r.id)),
            [
              ...card.panel[1].filter((r) => !LIQUIDATION.includes(r.id)),
              ...(weighed === "pending"
                ? waiting.map((id) => ({ id, label: labelled(id), value: null, pending: true }))
                : []),
            ],
          ],
  };
}

/** The rows of the page's ⋯ menu, the status the overview's. */
export function AaveV4HeadingMenuRows({
  spoke,
  ...rest
}: { spoke: AaveSpokeCardInfo } & Omit<Parameters<typeof AaveFamilyHeadingMenuRows>[0], "status" | "id">) {
  if (spoke.openUnknown)
    return <FirstViewMenuRows {...rest} id={null} status={{ key: "unread", word: "Status not read", tone: "muted" }} />;
  return (
    <AaveFamilyHeadingMenuRows
      {...rest}
      status={!spoke.isClosed ? "open" : spoke.ending.liquidated ? "liquidated" : "closed"}
    />
  );
}

export interface AaveV4FirstViewProps {
  /** The page's spoke card, its figures the spoke's read's where it landed. */
  spoke: AaveSpokeCardInfo;
  live: AaveV4LiveRead;
  /** The position's events, oldest first (`isAaveV4PositionEvent`). */
  events: readonly BaseActivityEvent[];
  /** `events` are the position's whole history. */
  historyComplete: boolean;
  /** The whole life's transactions where `events` are a window of it. */
  txCount?: number | null;
  /** The risk premium the spoke charges, as a fraction. */
  riskPremium?: number | null;
  /** The wallet, for the position's name. */
  owner?: string;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

export function AaveV4FirstView({
  spoke: served,
  live,
  events,
  historyComplete,
  txCount,
  riskPremium,
  owner,
  priceAssets,
  pricesAt,
  menu,
}: AaveV4FirstViewProps) {
  const chain = live && live !== "failed" && !live.chainStale ? live : null;
  const holds = !served.isClosed;
  const status = holds ? "open" : served.ending.liquidated ? "liquidated" : "closed";
  const life = aaveV4LifeOf(served.lastLife, holds);
  const r = ctokenLifeRead(status, life, life ? "done" : "withheld");
  // The life told decides the peaks, their labels and the date together.
  const last = r.told?.reopened ? served.lastLifePeaks : undefined;
  const spoke = last ? { ...served, ...last } : served;
  const { owes } = spoke;
  const known = !spoke.openUnknown;
  const card = useAaveV4SpokeCardSlots({ spoke, showInfo: false, owner, txCount, riskPremium, exports: null });
  const words = aaveV4FirstViewWords(spoke.name);
  const W = { ...words, unread: historyComplete ? words.unstated : words.unread };
  if (card.surface !== "detail") return null;

  const { liquidations, endedDebt } = aaveV4Liquidations(events);
  const note = liquidationNote(
    {
      open: holds,
      // A debt its owner repaid did not end in the last liquidation.
      owes: owes || !known || !endedDebt,
      everLiquidated: spoke.wasLiquidated,
      // Counted over the events the page holds.
      liquidationCount: historyComplete ? spoke.liquidationCount : null,
      liquidations,
      outcomeLiquidated: r.liquidated,
    },
    r.told,
    W,
  );
  const endedAt = (r.liquidated ? liquidations.at(-1)?.at : r.told?.to) ?? spoke.lastActivityAt;
  const borrowedEver = spoke.debtReserveHistory.length > 0;
  const oracle = spoke.oracleRead ?? null;
  const prices = !oracle ? "pending" : oracle.failed ? "failed" : "answered";
  const collateral = aaveV4SpokeSideUsd(spoke, "collateral");
  const debt = aaveV4SpokeSideUsd(spoke, "debt");
  const weighed = collateral?.prov != null && debt?.prov != null;
  const unseen = !chain && owes && spoke.supplyingSymbols.length === 0 && spoke.totalSupplyUsd <= 0;
  // Whether its supplies are collateral is the read's to say too, where the
  // events leave one token on on one hub and off on another.
  const unsaid = unseen || (!chain && owes && spoke.collateralUnclear === true);
  const slots = aaveFamilyFirstViewSlots({
    card: card.outcome
      ? { ...card, outcome: { ...card.outcome, dates: [{ at: endedAt }] } }
      : onLiveRead(card, live !== null && !chain ? "failed" : live, prices, unsaid, spoke.balancesAsOf),
    empty: [
      // Which supplies are collateral is the read's to say.
      ...(chain && spoke.supplyBreakdown.collateralSymbols.length === 0 ? ["collateral"] : []),
      ...(!unseen && spoke.supplyingSymbols.length === 0 ? ["supplied"] : []),
      ...(spoke.borrowingSymbols.length === 0 ? ["debt"] : []),
    ],
    words: last && r.told ? sinceOpened(W) : W,
    hook: "aave-v4-first-view",
    noun: POSITION_NOUN["aave-v4"],
    protocol: { icon: "aave-v4", name: "Aave V4" },
    chain: chain && {
      totalCollateralUsd: collateral?.usd ?? 0,
      totalDebtUsd: debt?.usd ?? 0,
      avgLiquidationThreshold: weighed ? (spoke.blendedLt ?? 0) : 0,
      blockNumber: chain.blockNumber,
    },
    unpriced: {
      held: collateral != null && collateral.prov == null,
      owed: debt != null && debt.prov == null,
    },
    unread: debt != null && prices === "failed",
    figures: known ? figuresOf(spoke) : [],
    besides: BESIDES,
    openHeadlines: !known ? ["peak-collateral", "peak-debt"] : [owes ? "collateral" : "supplied", "debt"],
    closedHeadlines: PEAKS,
    peakUnpriced:
      headUnpriced(card, PEAKS) ||
      [
        aaveV4PeakState(
          AAVE_V4_PEAK_WHAT.supply,
          "supply",
          spoke.peakSupply,
          spoke.peakSupplyUnpriced,
          spoke.peakSupplyWithheld,
        ),
        aaveV4PeakState(AAVE_V4_PEAK_WHAT.debt, "debt", spoke.peakDebt, spoke.peakDebtUnpriced, spoke.peakDebtWithheld),
      ].some((s) => s != null && s.prov == null),
    closedOn: ctokenClosedOn(r, W),
    closedFigures: ctokenClosedFigures(r, borrowedEver, W, AAVE_V4_LIFE_PROV),
    borrowedAtPeak: last ? spoke.lastLife?.borrowed === true : borrowedEver,
    liquidated: r.liquidated,
    priceAssets,
    pricesAt,
    pricesPending: holds && prices === "pending",
    menu,
  });
  if (!slots) return null;
  if (!holds)
    return <FirstViewWithReceipts slots={ctokenOverviewSlots(slots, r, status, W, note, NAME, last != null)} />;

  if (!known) {
    const waiting = live === null;
    return (
      <FirstViewWithReceipts
        slots={{
          ...slots,
          glance: null,
          ...(waiting ? lifePending(slots, "") : { summary: W.openUnread }),
          ...(note ? { note: <p className="text-sm text-ink-body">{note}</p> } : {}),
        }}
      />
    );
  }

  // A side of several assets with no total keeps its place in the sentence;
  // a side of one states its amount.
  const unpriced = ({ hook, usd }: FirstViewHeadline) => {
    if (usd !== undefined) return false;
    const side = aaveV4SpokeSideUsd(spoke, hook === "supplied" ? "supply" : hook === "debt" ? "debt" : "collateral");
    return side != null && side.prov == null && side.state !== "pending";
  };
  const said: FirstViewSlots = {
    ...slots,
    headlines: slots.headlines.map((h) => (!h.none && unpriced(h) ? { ...h, said: W.unpricedAmount } : h)),
  };
  const [supplied] = said.headlines;
  const debtSaid = said.headlines.find((h) => h.hook === "debt" && !h.pending);
  const summary = unsaid ? (
    debtSaid && <>{fillNodes(W.owesOnly, { debt: debtSaid.said ?? debtSaid.value }, NAME)}</>
  ) : owes || !supplied || supplied.pending ? (
    <FirstViewSummary slots={said} />
  ) : (
    fillNodes(W.suppliedOnly, { supplied: supplied.said ?? supplied.value }, NAME)
  );
  return (
    <FirstViewWithReceipts
      slots={{
        ...said,
        summary:
          summary && live !== null && !chain && spoke.balancesAsOf ? (
            <>
              {summary} {W.balancesAsOf(asOfWords(spoke.balancesAsOf), spoke.balancesAsOf.basis === "chain", unsaid)}
              {unsaid && ` ${W.collateralUnread}`}
            </>
          ) : unsaid && live !== null && summary ? (
            <>
              {summary} {W.collateralUnread}
            </>
          ) : (
            summary
          ),
        ...(unseen && live !== null ? { glance: null } : {}),
        ...(note ? { note: <p className="text-sm text-ink-body">{note}</p> } : {}),
      }}
    />
  );
}
