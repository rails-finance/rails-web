"use client";

// The Liquity family's position overview (the shared first view,
// components/shared/first-view/) for the deployments whose Trove card is
// the family's: the Liquity V2 forks (liquity-fork-first-view.tsx) and
// Liquity V1 (liquity-v1-first-view.tsx). Each hands its card's slots, its
// names and the glance's three numbers; the slots come from the card
// (`firstViewFromCard`), so every figure keeps the card's receipt. The map
// is the position page's Map tab, so the overview draws no map row.

import type { ReactNode } from "react";
import { FirstView, FirstViewSummary } from "@/components/shared/first-view/first-view";
import {
  firstViewFromCard,
  type FirstViewFigure,
  type FirstViewHistoryFact,
  type FirstViewOutcome,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov, ProvReceiptsScope, useReceiptRegistry, type Provenance } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import type { FamilyFirstViewWords } from "@/lib/liquity/family-first-view-words";
import type { FamilyLife, LifeEvent } from "@/lib/liquity/family-life";
import { fillNodes } from "@/lib/liquity/trove-nodes";
import {
  troveBorrowingFeesProv,
  troveCollSeizedProv,
  troveDelegateJoinsProv,
  troveEndedProv,
  troveInterestPaidProv,
  troveInterestToDateProv,
  troveOpenedProv,
  troveOpenForProv,
  troveRateChangesProv,
  troveRedemptionCountProv,
  troveRedemptionDebtProvFor,
  troveRedemptionsProvFor,
} from "@/lib/liquity/economics-provenance";
import { formatExact } from "@/lib/utils/format";

/** A figure the overview states: the card's head or panel row by its id,
 *  and the label it carries while the row is not read. */
export interface FamilyFigure {
  id: string;
  label: string;
}

export interface LiquityFamilyFirstViewProps {
  /** The family's card slots on the detail surface. */
  card: PositionCardSlots;
  words: FamilyFirstViewWords;
  /** The root's `data-<hook>`. */
  hook: string;
  noun: string;
  protocol: { icon: string; name: string };
  /** The collateral's symbol, which names the market where there is one. */
  collSymbol: string;
  /** The headlines' symbols for the summary, where the card's figure
   *  leaves its asset to the icon; null where the figure names it. */
  said: { coll: string; debt: string } | null;
  /** Whether the heading names a market (a branch). */
  market: boolean;
  /** The Trove's ID; null where the wallet names the Trove (Liquity V1). */
  troveId: string | null;
  shortId?: (id: string) => string;
  /** The glance's sides in USD and the limit's place on the track (1 ÷
   *  MCR), with the limit as printed for its tip. */
  glance: { collUsd: number | null; debtUsd: number | null; mark: number | null; limit: string | null };
  /** The open Trove's figures, in order. */
  figures: FamilyFigure[];
  /** How the Trove ended, null while it is open; with its peaks, for the
   *  summary. */
  ending: "closed" | "liquidated" | "redeemed" | null;
  peaks: { coll: number; debt: number };
  /** The receipts of the peaks, for the history's peak sentence. */
  peakProvs: { coll: Provenance; debt: Provenance };
  debtSymbol: string;
  /** Liquity V1 charges no interest: its charge is the borrowing fees. */
  interestFree?: boolean;
  /** The Trove's life from its whole history (`familyLife`), with the
   *  number of events it was told from; null while the page has not read
   *  the whole history. */
  life: { life: FamilyLife; events: number } | null;
  /** An open Trove's amounts today, for the peak sentence. */
  now?: { coll: number; debt: number };
  priceAssets: LatestPriceAsset[];
  priceReason?: string;
  /** A closed Trove's prices are its closing row's. */
  pricesAt?: PricesAt;
  readBlock: number | null;
  /** The Trove's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}

/** The overview's slots, from the card and the deployment's words. */
export function liquityFamilyFirstViewSlots(p: LiquityFamilyFirstViewProps): FirstViewSlots | null {
  const { card, words, collSymbol, troveId } = p;
  if (card.surface !== "detail") return null;
  const ended = p.ending != null && card.outcome != null;
  const slots = firstViewFromCard(card, {
    hook: p.hook,
    noun: p.noun,
    heading: {
      protocol: { icon: p.protocol.icon, text: p.protocol.name, label: p.protocol.name, tip: words.protocolTip },
      market: p.market
        ? { text: collSymbol, label: words.marketLabel(collSymbol), tip: words.marketTip(collSymbol) }
        : null,
      id: troveId
        ? { text: p.shortId?.(troveId) ?? `${troveId.slice(0, 6)}…`, label: words.idLabel, tip: words.idTip(troveId) }
        : null,
      menu: p.menu,
    },
    glance: ended
      ? null
      : {
          label: words.glance,
          tip: words.glanceTip(p.glance.mark != null ? p.glance.limit : null),
          share:
            p.glance.collUsd != null && p.glance.collUsd > 0 && p.glance.debtUsd != null
              ? Math.min(1, Math.max(0, p.glance.debtUsd / p.glance.collUsd))
              : null,
          mark: p.glance.mark,
        },
    outcome: ended ? outcomeOf(card, words) : null,
    headlines: ended ? ["peak-collateral", "peak-debt"] : ["collateral", "debt"],
    figures: ended ? [] : p.figures.map((f) => f.id),
    map: null,
    foot: {
      readBlock: p.readBlock,
      prices: {
        assets: p.priceAssets,
        reason: p.priceReason,
        subject: p.noun,
        ...(p.pricesAt ? { at: p.pricesAt } : {}),
      },
    },
  });
  const told = p.life;
  // How much of the history the summary tells.
  const coverage = told
    ? words.history.whole(told.events)
    : ended
      ? words.history.notReadClosed
      : words.history.notRead;
  if (ended) {
    // A closed Trove's peaks stand in the muted ink, four lifetime figures
    // take the open figures' places, and the summary says how it ended.
    const at = card.outcome?.dates?.[0]?.at;
    const base = {
      ...slots,
      headlines: slots.headlines.map((h) => ({ ...h, muted: true })),
      figures: lifeFigures(p, told?.life ?? null),
      note: coverage,
    };
    const ending = told ? endingNode(p, told.life) : null;
    if (told && ending) return { ...base, history: { facts: historyFacts(p, told.life, false), close: ending } };
    return {
      ...base,
      summary: words.endedSummary({
        status: p.ending ?? "closed",
        coll: collSymbol,
        collPeak: formatHeadlineAmount(p.peaks.coll, collSymbol),
        debtPeak: formatHeadlineAmount(p.peaks.debt),
        ended: at ? formatDate(at) : null,
      }),
    };
  }
  // The summary says each amount with its asset, as the card's icon shows it.
  const said = p.said;
  const headlines = said
    ? slots.headlines.map((h) => ({
        ...h,
        said: (
          <>
            {h.value} {h.hook === "debt" ? said.debt : said.coll}
          </>
        ),
      }))
    : slots.headlines;
  // A figure the page has not read keeps its place with "—";
  // `firstViewFromCard` keeps the order it was asked for and drops those.
  const present = new Set([...card.heads.map((h) => h.id), ...(card.panel ?? []).flat().map((r) => r.id)]);
  let k = 0;
  const figures = p.figures.map((f) => (present.has(f.id) ? slots.figures[k++] : { label: f.label, value: "—" }));
  const open: FirstViewSlots = { ...slots, headlines, figures, note: coverage };
  if (!told) return open;
  // The history, ending on today's values.
  return {
    ...open,
    history: { facts: historyFacts(p, told.life, true), close: <FirstViewSummary slots={open} following /> },
  };
}

const coordsOf = (e: LifeEvent) => ({ txHash: e.txHash, blockNumber: e.blockNumber });

/** How long a Trove was open, on one scale: days to 90, months to two
 *  years, then years. */
function openFor(from: number, to: number): string {
  const days = Math.max(0, Math.round((to - from) / 86400));
  if (days < 90) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} months`;
  return `${(days / 365.25).toFixed(1)} years`;
}

const amount = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 });

/** A closed Trove's four lifetime figures: how long it was open, its last
 *  rate (Liquity V1: none, so its redemptions lead), its redemptions or
 *  the collateral seized, and the interest or fees it paid. "—" with the
 *  reason while the whole history is not read. */
function lifeFigures(p: LiquityFamilyFirstViewProps, life: FamilyLife | null): FirstViewFigure[] {
  const w = p.words.life;
  const unread = (label: string): FirstViewFigure => ({ label, value: "—", tip: w.unread });
  const debt = p.debtSymbol;
  const coll = p.collSymbol;
  if (!life) {
    return [
      unread(w.openFor),
      ...(p.interestFree ? [] : [unread(w.lastRate)]),
      unread(p.ending === "liquidated" ? w.seized : w.redemptions),
      unread(w.charged),
    ];
  }
  const opened = formatDate(life.opened.at);
  const closed = formatDate(life.last.timestamp);
  const figures: FirstViewFigure[] = [
    {
      label: w.openFor,
      value: <Prov info={troveOpenForProv(opened, closed)}>{openFor(life.opened.at, life.last.timestamp)}</Prov>,
      tip: w.openForTip(opened, closed),
    },
  ];
  if (!p.interestFree)
    figures.push({
      label: w.lastRate,
      value: life.lastRate ? (
        <Prov info={troveRateProv(life.lastRate.event)} value={formatExact(life.lastRate.rate)}>
          {`${life.lastRate.rate.toFixed(1)}%`}
        </Prov>
      ) : (
        "—"
      ),
      tip: w.lastRateTip,
    });
  const liq = life.liquidated;
  figures.push(
    p.ending === "liquidated" && liq
      ? {
          label: w.seized,
          value: (
            <Prov info={troveCollSeizedProv} value={formatExact(liq.collSeized)} symbol={coll}>
              {formatHeadlineAmount(liq.collSeized, coll)} {coll}
            </Prov>
          ),
          tip: liq.surplus > 0 ? w.seizedSurplusTip(formatHeadlineAmount(liq.surplus, coll), coll) : w.seizedTip,
        }
      : {
          label: w.redemptions,
          value:
            life.redeemed.count === 0 ? (
              <Prov info={troveRedemptionCountProv} value="0">
                {w.redemptionsNone}
              </Prov>
            ) : (
              <Prov info={troveRedemptionsProvFor(debt)}>
                {life.redeemed.count} · {amount(life.redeemed.debtCleared)} {debt}
              </Prov>
            ),
          tip: w.redemptionsTip,
        },
  );
  const charged = p.interestFree ? life.fees : life.charged;
  figures.push({
    label: w.charged,
    value:
      charged != null ? (
        <Prov
          info={p.interestFree ? troveBorrowingFeesProv : troveInterestPaidProv}
          value={formatExact(charged)}
          symbol={debt}
        >
          {amount(charged)} {debt}
        </Prov>
      ) : (
        "—"
      ),
    tip: w.chargedTip(life.fees ? amount(life.fees) : null),
  });
  return figures;
}

/** The rate an event set, read from it. */
const troveRateProv = (e: LifeEvent): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  summary: "Last rate. The yearly interest rate the trove's last rate-carrying event recorded.",
  ...(e.blockNumber != null ? { block: e.blockNumber } : {}),
  ...(e.txHash ? { tx: e.txHash } : {}),
});

/** The history's facts, each figure with its receipt. */
function historyFacts(p: LiquityFamilyFirstViewProps, life: FamilyLife, open: boolean): FirstViewHistoryFact[] {
  const h = p.words.history;
  const coll = p.collSymbol;
  const debt = p.debtSymbol;
  const n = (text: string, nodes: Record<string, ReactNode>) => fillNodes(text, nodes, "the family overview's history");
  const sum = (v: number, symbol: string) => `${formatHeadlineAmount(v, symbol)} ${symbol}`;
  const times = (k: number, info: Provenance) => (
    <Prov info={info} value={String(k)}>
      {h.times(k)}
    </Prov>
  );
  const { opened } = life;
  const c = coordsOf(opened.event);
  const peak = p.peaks;
  const peakShown = (a: number, b: number) => formatHeadlineAmount(a) === formatHeadlineAmount(b);
  // The peaks say nothing new where they print as the opening's amounts or
  // as an open Trove's amounts today.
  const peakIsOpening = peakShown(peak.coll, opened.coll) && peakShown(peak.debt, opened.debt);
  const charged = p.interestFree ? life.fees : life.charged;
  const chargedNode =
    charged != null ? (
      <Prov
        info={p.interestFree ? troveBorrowingFeesProv : open ? troveInterestToDateProv : troveInterestPaidProv}
        value={formatExact(charged)}
        symbol={debt}
        echo={!open}
      >
        {sum(charged, debt)}
      </Prov>
    ) : null;
  const rate = times(life.rateChanges, troveRateChangesProv);
  const joins = times(life.delegateJoins, troveDelegateJoinsProv);
  return [
    {
      kind: "opened",
      present: true,
      said: n(h.opened, {
        where: p.market ? ` (${p.words.marketLabel(coll)})` : "",
        opened: <Prov info={troveOpenedProv(c.blockNumber, c.txHash)}>{formatDate(opened.at)}</Prov>,
        coll_open: sum(opened.coll, coll),
        debt_open: sum(opened.debt, debt),
      }),
    },
    {
      kind: "peak",
      present:
        !peakIsOpening && !(open && peakShown(peak.coll, p.now?.coll ?? -1) && peakShown(peak.debt, p.now?.debt ?? -1)),
      said: n(h.peak, {
        coll_peak: (
          <Prov info={p.peakProvs.coll} value={formatExact(peak.coll)} symbol={coll} echo={!open}>
            {sum(peak.coll, coll)}
          </Prov>
        ),
        debt_peak: (
          <Prov info={p.peakProvs.debt} value={formatExact(peak.debt)} symbol={debt} echo={!open}>
            {sum(peak.debt, debt)}
          </Prov>
        ),
      }),
    },
    {
      kind: "redeemed",
      present: life.redeemed.count > 0,
      said: n(h.redeemed, {
        times: times(life.redeemed.count, troveRedemptionCountProv),
        debt_cleared: (
          <Prov info={troveRedemptionDebtProvFor(debt)} value={formatExact(life.redeemed.debtCleared)} symbol={debt}>
            {sum(life.redeemed.debtCleared, debt)}
          </Prov>
        ),
      }),
    },
    {
      kind: "interest",
      present: chargedNode != null && (charged ?? 0) >= 0.005,
      said: n(open ? h.chargedOpen : h.chargedClosed, { charged: chargedNode }),
    },
    {
      kind: "rate-changes",
      present: life.rateChanges > 0,
      said: n(h.rateChanges, { times: rate }),
      joined: n(h.rateChangesJoined, { times: rate }),
    },
    {
      kind: "delegate-joins",
      present: life.delegateJoins > 0,
      said: n(h.delegateJoins, { times: joins }),
      joined: n(h.delegateJoinsJoined, { times: joins }),
    },
  ];
}

/** How a closed Trove ended, the history's close; null where the history
 *  holds no liquidation for a liquidated Trove. */
function endingNode(p: LiquityFamilyFirstViewProps, life: FamilyLife): ReactNode {
  const h = p.words.history;
  const n = (text: string, nodes: Record<string, ReactNode>) => fillNodes(text, nodes, "the family overview's ending");
  const end = life.liquidated?.event ?? life.last;
  const c = coordsOf(end);
  const closed = (
    <Prov info={troveEndedProv(c.blockNumber, c.txHash)} echo>
      {formatDate(end.timestamp)}
    </Prov>
  );
  if (p.ending === "closed") return n(h.closed, { closed });
  if (p.ending === "redeemed") return n(h.redeemedOut, { closed });
  const liq = life.liquidated;
  if (!liq) return null;
  const coll = p.collSymbol;
  const nodes = {
    closed,
    debt_cleared: `${formatHeadlineAmount(liq.debtCleared, p.debtSymbol)} ${p.debtSymbol}`,
    coll_seized: (
      <Prov info={troveCollSeizedProv} value={formatExact(liq.collSeized)} symbol={coll} echo>
        {formatHeadlineAmount(liq.collSeized, coll)} {coll}
      </Prov>
    ),
  };
  return liq.surplus > 0
    ? n(h.liquidatedSurplus, { ...nodes, surplus: `${formatHeadlineAmount(liq.surplus, coll)} ${coll}` })
    : n(h.liquidated, nodes);
}

/** The card's outcome in the glance's place: its word, the day it ended,
 *  and the status tag's tone. */
function outcomeOf(card: PositionCardSlots, words: FamilyFirstViewWords): FirstViewOutcome | null {
  if (card.surface !== "detail" || !card.outcome || !card.status) return null;
  const at = card.outcome.dates?.[0]?.at;
  return {
    label: words.outcome,
    word: card.outcome.word,
    tip: card.outcome.tip,
    date: at ? formatDate(at) : null,
    tone: card.status.tone,
  };
}

export function LiquityFamilyFirstView(props: LiquityFamilyFirstViewProps) {
  // The card's figures carry their receipts; the inspector reads them here.
  const registry = useReceiptRegistry();
  const slots = liquityFamilyFirstViewSlots(props);
  if (!slots) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <FirstView slots={slots} />
    </ProvReceiptsScope>
  );
}
