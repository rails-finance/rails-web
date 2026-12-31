"use client";

// The Liquity family's position overview (the shared first view,
// components/shared/first-view/) for the deployments whose Trove card is
// the family's: the Liquity V2 forks (liquity-fork-first-view.tsx) and
// Liquity V1 (liquity-v1-first-view.tsx). Each hands its card's slots, its
// names and the glance's three numbers; the slots come from the card
// (`firstViewFromCard`), so every figure keeps the card's receipt. The map
// is the position page's Map tab, so the overview draws no map row.

import { FAMILY_NOTES } from "@/lib/liquity/family-notes";
import type { ReactNode } from "react";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import {
  GLANCE_NOT_READ,
  glanceShare,
  firstViewFromCard,
  type FirstViewFigure,
  type FirstViewHistoryFact,
  type FirstViewSlots,
  type FirstViewTipFigure,
} from "@/components/shared/first-view/slots";
import {
  LAST_OPENING,
  afterSpan,
  cardFigureIds,
  cardFigures,
  FirstViewWithReceipts,
  outcomeFromCard,
  spanWords,
  type CardFigure,
  NO_FIGURE_WHY,
} from "@/components/shared/first-view/card-extras";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import type { FamilyFirstViewWords } from "@/lib/liquity/family-first-view-words";
import type { FamilyLife } from "@/lib/liquity/family-life";
import type { LiquityFlowEvent } from "@/lib/shared/liquity-flows";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import {
  collClaimableProv,
  troveBorrowingFeesProv,
  troveCollLeftProv,
  troveCollSeizedProv,
  troveDelegateJoinsProv,
  troveEndedProv,
  troveInterestReplayedProv,
  troveLiquidatedDebtProvFor,
  troveOpenedProv,
  troveOpenForProv,
  troveRateChangesProv,
  troveRedemptionCountProv,
  troveRedemptionDebtProvFor,
  troveRedemptionsProvFor,
} from "@/lib/liquity/economics-provenance";
import { formatExact, numberText, orTiny } from "@/lib/utils/format";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { printCount } from "@/lib/shared/plural";

// check:prov reads this.
const PROV_EXEMPT =
  "a family's overview: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope";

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
  /** The headlines' symbols for the summary: the card's figure leaves its
   *  asset to the icon. */
  said: { coll: string; debt: string };
  /** Whether the heading names a market (a branch). */
  market: boolean;
  /** The Trove's ID; null where the wallet names the Trove (Liquity V1). */
  troveId: string | null;
  shortId?: (id: string) => string;
  /** The glance's sides in USD and the limit's place on the track (1 ÷
   *  MCR), with the limit as printed for its tip and, where the page holds
   *  it, the limit's receipt, listed under the tip. `unread`: the read the
   *  sides come from is not in. */
  glance: {
    collUsd: number | null;
    debtUsd: number | null;
    unread?: boolean;
    mark: number | null;
    limit: string | null;
    limitInfo?: Provenance;
  };
  /** The branch is shut down: its card states no yearly cost, and no
   *  liquidation price where the pools were emptied. */
  shutDown?: boolean;
  /** The open Trove's figures, in order. */
  figures: CardFigure[];
  /** Figures listed under a figure's tip, by its id. */
  tipFigures?: Record<string, FirstViewTipFigure[]>;
  /** How the Trove ended, null while it is open; with its peaks, for the
   *  summary. */
  ending: "closed" | "liquidated" | "redeemed" | null;
  peaks: { coll: number; debt: number };
  /** The receipts of the peaks, for the history's peak sentence. */
  peakProvs: { coll: Provenance; debt: Provenance };
  debtSymbol: string;
  /** Liquity V1 charges no interest: its charge is the borrowing fees. */
  interestFree?: boolean;
  /** The Trove's last life from its whole history (`familyLife`); null
   *  while the page has not read the whole history. */
  life: FamilyLife | null;
  /** An open Trove's amounts today, for the peak sentence. */
  now?: { coll: number; debt: number };
  priceAssets: LatestPriceAsset[];
  /** `priceAssets` are still being read. */
  pricesPending?: boolean;
  priceReason?: string;
  /** A closed Trove's prices are its closing row's. */
  pricesAt?: PricesAt;
  /** What an ended Trove left its owner, said after how it ended. */
  kept?: ReactNode;
  readBlock: number | null;
  readAt?: number | null;
  /** The Trove's ⋯ menu (`DetailMenu` with `pill`). */
  menu: ReactNode;
}

/** The overview's slots, from the card and the deployment's words. */
export function liquityFamilyFirstViewSlots(p: LiquityFamilyFirstViewProps): FirstViewSlots | null {
  const { words, collSymbol, troveId } = p;
  if (p.card.surface !== "detail") return null;
  const noDebt = p.ending == null && p.glance.debtUsd === 0;
  // The card's ratio is a dash with no debt; the overview says why.
  const card = noDebt
    ? { ...p.card, heads: p.card.heads.map((h) => (h.id === "collateral-ratio" ? { ...h, value: null } : h)) }
    : p.card;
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
          ...(p.glance.unread ? GLANCE_NOT_READ : glanceShare(p.glance.collUsd, p.glance.debtUsd)),
          ...(p.glance.mark != null && p.glance.limit != null && p.glance.limitInfo
            ? { tipFigures: [{ label: words.glanceLimit, value: p.glance.limit, info: p.glance.limitInfo }] }
            : {}),
          mark: p.glance.mark,
        },
    // The outcome's day is the emptying event's where the history is read.
    outcome: ended ? outcomeFromCard(card, words.outcome, p.life ? endOf(p.life).ts : undefined) : null,
    headlines: ended ? ["peak-collateral", "peak-debt"] : ["collateral", "debt"],
    figures: ended ? [] : cardFigureIds(p.figures),
    tipFigures: p.tipFigures,
    map: null,
    foot: {
      readBlock: p.readBlock,
      readAt: p.readAt,
      prices: {
        assets: p.priceAssets,
        pending: p.pricesPending,
        reason: p.priceReason,
        subject: p.noun,
        ...(p.pricesAt ? { at: p.pricesAt } : {}),
      },
    },
  });
  const told = p.life;
  // How much of the history the summary tells.
  const coverage = told
    ? words.history.whole(told.events, told.total, told.reopened)
    : ended
      ? words.history.notReadClosed
      : words.history.notRead;
  if (ended) {
    // A closed Trove's peaks stand near-black like any figure, their labels
    // naming them; four lifetime figures take the open figures' places, and
    // the summary says how it ended.
    const at = card.outcome?.dates?.[0]?.at;
    const base = {
      ...slots,
      headlines: slots.headlines.map((h) => ({ ...h, muted: true })),
      figures: lifeFigures(p, told),
      note: coverage,
    };
    const ending = told ? endingNode(p, told) : null;
    if (told && ending) {
      const close = p.kept ? (
        <>
          {ending} {p.kept}
        </>
      ) : (
        ending
      );
      return { ...base, history: { facts: historyFacts(p, told, false), close } };
    }
    return {
      ...base,
      summary: words.endedSummary({
        status: p.ending ?? "closed",
        coll: collSymbol,
        collPeak: formatHeadlineAmount(p.peaks.coll, collSymbol),
        debtPeak: formatHeadlineAmount(p.peaks.debt),
        ended: at ? formatDate(at) : null,
        openingRead: told != null,
      }),
    };
  }
  // The summary says each amount with its asset, as the card's icon shows it.
  const said = p.said;
  const headlines = slots.headlines.map((h) => ({
    ...h,
    none: h.hook === "debt" ? noDebt : p.glance.collUsd === 0,
    said: (
      <>
        {h.value} {h.hook === "debt" ? said.debt : said.coll}
      </>
    ),
  }));
  const figures = cardFigures(card, slots, p.figures, {
    glance: slots.glance?.unavailable,
    // A shut-down branch's card drops its costs, and a Trove redeemed to no
    // debt has no ratio, cost or liquidation price.
    why: () => (noDebt ? NO_FIGURE_WHY.noDebt : p.shutDown ? NO_FIGURE_WHY.shutDown : undefined),
  });
  const open: FirstViewSlots = { ...slots, headlines, figures, note: coverage };
  if (!told) return open;
  // The history, ending on today's values.
  return {
    ...open,
    history: { facts: historyFacts(p, told, true), close: <FirstViewSummary slots={open} following /> },
  };
}

/** The event that ended a life: its liquidation, else the emptying. */
const endOf = (life: FamilyLife) => life.liquidated?.event ?? life.emptied ?? life.last;

const coordsOf = (e: LiquityFlowEvent) => ({ txHash: e.tx, blockNumber: e.block });

const amount = (v: number) => orTiny(v, numberText(v, { maximumFractionDigits: v >= 100 ? 0 : 2 }));

/** A closed Trove's four lifetime figures: its last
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
      ...(p.interestFree ? [] : [unread(w.lastRate)]),
      unread(p.ending === "liquidated" ? w.seized : w.redemptions),
      unread(w.charged),
    ];
  }
  const figures: FirstViewFigure[] = [];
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
    p.ending === "liquidated" && liq?.collSeized === null
      ? { label: w.seized, value: "—", tip: w.seizedUnread }
      : p.ending === "liquidated" && liq?.collSeized != null
        ? {
            label: w.seized,
            value: (
              <Prov
                {...figureReceipt(troveCollSeizedProv(life.digits), liq.collSeized, life.digits.seized)}
                symbol={coll}
              >
                {formatHeadlineAmount(liq.collSeized, coll)} {coll}
              </Prov>
            ),
            tip: liq.surplus ? w.seizedSurplusTip(formatHeadlineAmount(liq.surplus, coll), coll) : w.seizedTip,
          }
        : {
            label: w.redemptions,
            value:
              life.redeemed.count === 0 ? (
                <Prov info={troveRedemptionCountProv(0, [])} value="0">
                  {w.redemptionsNone}
                </Prov>
              ) : life.redeemed.debtCleared == null ? (
                <Prov
                  info={troveRedemptionCountProv(life.redeemed.count, life.times.redeemed)}
                  value={printCount(life.redeemed.count)}
                >
                  {printCount(life.redeemed.count)}
                </Prov>
              ) : (
                <Prov info={troveRedemptionsProvFor(debt, life.redeemed.count, life.times.redeemed)}>
                  {printCount(life.redeemed.count)} · {amount(life.redeemed.debtCleared)} {debt}
                </Prov>
              ),
            tip: w.redemptionsTip,
          },
  );
  const charged = p.interestFree ? life.fees : life.interest;
  figures.push({
    label: w.charged,
    value:
      charged != null ? (
        <Prov
          {...(p.interestFree
            ? figureReceipt(troveBorrowingFeesProv(life.times.fees), charged, life.digits.fees)
            : figureReceipt(troveInterestReplayedProv(false, life.times.interest), charged))}
          symbol={debt}
        >
          {amount(charged)} {debt}
        </Prov>
      ) : (
        "—"
      ),
    tip:
      charged != null
        ? w.chargedTip(life.fees ? amount(life.fees) : null)
        : p.interestFree
          ? life.feesNotAsked
            ? w.feesNotAsked
            : w.feesUnread
          : w.unsplit,
  });
  return figures;
}

/** The rate an event set, read from it. */
const troveRateProv = (e: LiquityFlowEvent): Provenance => ({
  kind: "chain",
  pclass: "indexed",
  words: FAMILY_NOTES.lastRate,
  summary: "Last rate. The yearly interest rate the trove's last rate-carrying event recorded.",
  ...(e.block != null ? { block: e.block } : {}),
  ...(e.tx ? { tx: e.tx } : {}),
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
  const charged = p.interestFree ? life.fees : life.interest;
  const chargedNode =
    charged != null ? (
      <Prov
        {...(p.interestFree
          ? figureReceipt(troveBorrowingFeesProv(life.times.fees), charged, life.digits.fees)
          : figureReceipt(troveInterestReplayedProv(open, life.times.interest), charged))}
        symbol={debt}
        echo={!open}
      >
        {sum(charged, debt)}
      </Prov>
    ) : null;
  const rate = times(life.rateChanges, troveRateChangesProv(life.times.rateChanges));
  const joins = times(life.delegateJoins, troveDelegateJoinsProv(life.times.delegateJoins));
  return [
    {
      kind: "opened",
      present: true,
      said: n(h.opened, {
        where: p.market ? ` (${p.words.marketLabel(coll)})` : "",
        opened: <Prov info={troveOpenedProv(c.blockNumber, c.txHash)}>{formatDate(opened.event.ts)}</Prov>,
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
          <Prov {...figureReceipt(p.peakProvs.coll, peak.coll)} symbol={coll} echo={!open}>
            {sum(peak.coll, coll)}
          </Prov>
        ),
        debt_peak: (
          <Prov {...figureReceipt(p.peakProvs.debt, peak.debt)} symbol={debt} echo={!open}>
            {sum(peak.debt, debt)}
          </Prov>
        ),
      }),
    },
    {
      kind: "redeemed",
      present: life.redeemed.count > 0,
      said:
        life.redeemed.debtCleared == null
          ? n(h.redeemedCount, {
              times: times(life.redeemed.count, troveRedemptionCountProv(life.redeemed.count, life.times.redeemed)),
            })
          : n(h.redeemed, {
              times: times(life.redeemed.count, troveRedemptionCountProv(life.redeemed.count, life.times.redeemed)),
              debt_cleared: (
                <Prov
                  {...figureReceipt(
                    troveRedemptionDebtProvFor(debt, life.redeemed.count, life.times.redeemed),
                    life.redeemed.debtCleared,
                    life.digits.redeemed,
                  )}
                  symbol={debt}
                >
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
  const end = endOf(life);
  const c = coordsOf(end);
  const from = life.opened.event.ts;
  const [opened, ended] = [formatDate(from), formatDate(end.ts)];
  const closed = (
    <>
      <Prov info={troveEndedProv(c.blockNumber, c.txHash)} echo>
        {ended}
      </Prov>
      {afterSpan(
        <Prov info={troveOpenForProv(opened, ended, life.reopened)}>{spanWords(end.ts - from)}</Prov>,
        life.reopened && LAST_OPENING,
      )}
    </>
  );
  if (p.ending === "closed") return n(h.closed, { closed });
  if (p.ending === "redeemed") return n(h.redeemedOut, { closed });
  const liq = life.liquidated;
  if (!liq) return null;
  const coll = p.collSymbol;
  const debt = p.debtSymbol;
  const nodes = {
    closed,
    ...(liq.collSeized != null
      ? {
          coll_seized: (
            <Prov
              {...figureReceipt(troveCollSeizedProv(life.digits), liq.collSeized, life.digits.seized)}
              symbol={coll}
              echo
            >
              {formatHeadlineAmount(liq.collSeized, coll)} {coll}
            </Prov>
          ),
        }
      : {
          coll_left: (
            <Prov {...figureReceipt(troveCollLeftProv(life.digits), liq.collLeft, life.digits.taken)} symbol={coll}>
              {formatHeadlineAmount(liq.collLeft, coll)} {coll}
            </Prov>
          ),
        }),
    ...(liq.surplus
      ? {
          surplus: (
            <Prov {...figureReceipt(collClaimableProv([liq.event.ts]), liq.surplus, life.digits.surplus)} symbol={coll}>
              {formatHeadlineAmount(liq.surplus, coll)} {coll}
            </Prov>
          ),
        }
      : {}),
  };
  // A liquidation with no operation row states what it seized alone.
  if (liq.debtCleared == null)
    return n(liq.collSeized == null ? h.closed : liq.surplus ? h.liquidatedSeizedSurplus : h.liquidatedSeized, nodes);
  const cleared = (
    <Prov
      {...figureReceipt(
        troveLiquidatedDebtProvFor(debt, liq.event.exact?.debtOp),
        liq.debtCleared,
        life.digits.cleared,
      )}
      symbol={debt}
      echo
    >
      {formatHeadlineAmount(liq.debtCleared, debt)} {debt}
    </Prov>
  );
  return n(liq.collSeized == null ? h.liquidatedUnread : liq.surplus ? h.liquidatedSurplus : h.liquidated, {
    ...nodes,
    debt_cleared: cleared,
  });
}

export function LiquityFamilyFirstView(props: LiquityFamilyFirstViewProps) {
  return <FirstViewWithReceipts slots={liquityFamilyFirstViewSlots(props)} />;
}
