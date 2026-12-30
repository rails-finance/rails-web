"use client";

// A Compound V3 account's position overview: the shared overview built from
// the account card's slots (`cardFirstViewSlots`), so each figure keeps the
// card's receipt. The glance is the collateral's value against the borrow
// balance at the Comet's price feeds, with the Liquidation CFs marked; a
// closed account's lifetime figures come from the page's Lifetime flows
// (`compoundLife`).

import { AmountUnread } from "@/components/shared/not-loaded";
import { withAgain } from "@/components/shared/first-view/ctoken-overview";
import { UNREAD_FLOWS, useUnreadAtShow } from "@/components/shared/position-page/page-shown";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import { cvCollateralFactorProv } from "@/lib/compound/markets-provenance";
import { serverReadOf } from "@/lib/shared/server-head-read";
import type { ReactNode } from "react";
import { Fragment, useMemo } from "react";
import {
  cardSideUsd,
  useCompoundCardSlots,
  type CompoundPositionView,
} from "@/components/protocol/compound/compound-position-card";
import { saidAmounts } from "@/components/protocol/compound/said-amounts";
import { compoundLiveAnswer, type CompoundLiveRead } from "@/components/protocol/compound/compound-risk-slot";
import {
  cardFirstViewSlots,
  LAST_OPENING,
  endedOn,
  FirstViewWithReceipts,
  lastLifePeaks,
  lifePending,
  lifeUnread,
  liquidationNote,
  NO_FIGURE_WHY,
  roomForAllTime,
  wholeHistoryPeaks,
} from "@/components/shared/first-view/card-extras";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import {
  GLANCE_NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewGlance,
  type FirstViewHeadline,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { scaleCompoundChainBalance, type CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import { COMPOUND_FIRST_VIEW as W } from "@/lib/compound/first-view-words";
import {
  clearedProv,
  compoundEndedInAbsorb,
  compoundLastPeaks,
  compoundLifeOf,
  earnedProv,
  paidProv,
  seizedProv,
  type CompoundLife,
  type CompoundLifeFlows,
} from "@/lib/compound/life";
import { formatDate } from "@/lib/date";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { pickMainAsset } from "@/lib/shared/main-asset";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatExact } from "@/lib/utils/format";
import { currentBaseProv } from "@/lib/compound/event-provenance";
import { unlistedDebts, type LoadedHistory } from "@/lib/shared/unlisted-debt";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

// The rate is the card's row on the account's side, a lender's Supply APR or
// a borrower's Borrow APR; the drop gives way to the liquidation point where
// the account is at or past it.
const FIGURES = [
  { id: "borrowing-limit-used", label: "Borrowing capacity used", debt: true },
  { id: ["borrow-apr", "supply-apr"], label: "APR", unpriced: true },
  { id: "room-to-borrow", label: "Room to borrow", debt: true },
  { id: ["liquidates-on-drop", "absorbed-at"], label: "Liquidates on a drop of", debt: true },
];

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** The glance from the live Comet read, every value in the market's quote
 *  unit: the collateral at its price feeds, the borrow balance at the
 *  base's, and the liquidation capacity over the collateral as the mark. */
function glanceOf(chain: CompoundMarketChainResponse | null): FirstViewGlance {
  if (!chain) return { label: W.glance, tip: W.glanceTip, ...GLANCE_NOT_READ, mark: null };
  const held = chain.collateral;
  const unpriced = held.some((c) => !(c.price > 0));
  // The debt's value is 0 on a base with no price, whatever is borrowed.
  const owed = BigInt(chain.borrowBalanceRaw) > BigInt(0) && !(chain.basePrice > 0) ? null : chain.debtValue;
  const value = held.reduce((t, c) => t + scaleCompoundChainBalance(c.balanceRaw, c.decimals) * c.price, 0);
  if (unpriced || !(value > 0))
    return { label: W.glance, tip: W.glanceTip, ...glanceShare(unpriced ? null : value, owed), mark: null };
  const mark = Math.min(1, chain.liquidationCapacity / value);
  const one = held.length === 1 ? held[0] : null;
  return {
    label: W.glance,
    tip: one ? W.glanceTipOne(one.symbol, pct(mark)) : W.glanceTipMany(pct(mark)),
    // One asset's factor is the Comet's getAssetInfo read; a weighted
    // factor over several has no receipt, so that tip lists no figure.
    ...(one
      ? {
          tipFigures: [
            {
              label: W.glanceLimit,
              value: pct(one.liquidateCollateralFactor),
              info: cvCollateralFactorProv("liquidate", {
                comet: chain.comet,
                blockNumber: chain.blockNumber,
                baseSymbol: chain.baseSymbol,
                quoteUnit: chain.quoteUnit,
                collateralSymbol: one.symbol,
                collateralAsset: one.address,
                readBy: serverReadOf(chain),
              }),
            },
          ],
        }
      : {}),
    ...glanceShare(value, owed),
    mark,
  };
}

const amount = (n: number, sym: string, info: Provenance, digits?: DecimalSum) => (
  <Prov {...figureReceipt(info, n, digits)} symbol={sym}>
    {formatHeadlineAmount(n, sym)} {sym}
  </Prov>
);

/** A side's amounts as the summary says them, in words where the headline
 *  draws the token's icon: one asset, or several with no dollar total. The
 *  headline carries the receipt. Null where its dollars are said. */
function saidSides(v: CompoundPositionView): Record<string, ReactNode> {
  const say = (legs: { amount: number; symbol: string; decimalsUnread?: true }[], priced: boolean) =>
    legs.some((l) => l.decimalsUnread) || (legs.length > 1 && priced) ? null : saidAmounts(legs);
  const base = v.current?.amount ?? v.base.amount;
  const of = (amount: number) => (amount > 0 ? [{ amount, symbol: v.base.symbol }] : []);
  // The peak its headline leads with.
  const posted = v.peak.collateral;
  const lead =
    posted.length > 1
      ? pickMainAsset(
          posted.map((c) => ({ ...c, key: c.address })),
          v.priceByAddress,
        )?.main
      : posted[0];
  return {
    "peak-collateral": say(posted.length > 0 ? (lead ? [lead] : []) : of(v.peak.lentBase), false),
    collateral: say([...of(base), ...v.collateral], cardSideUsd(v).supplyUsd != null),
    debt: say(of(-base), true),
    "peak-debt": say(of(v.peak.borrowedBase), true),
  };
}

/** A closed account's lifetime figures: a bar while the history is read,
 *  "—" with why where it is not read or a figure is not stated. */
function closedFigures(v: CompoundPositionView, life: CompoundLife | null, reading: boolean): FirstViewFigure[] {
  const sym = v.base.symbol;
  const dash = (label: string, tip: string): FirstViewFigure =>
    reading && !life ? { label, value: null, pending: true } : { label, value: "—", tip };
  const absorbed = v.everLiquidated;
  if (!life)
    return [
      ...(v.peak.borrowedBase > 0 ? [dash(W.paid, W.unread)] : []),
      ...(v.peak.lentBase > 0 ? [dash(W.earned, W.unread)] : []),
      ...(absorbed ? [dash(W.seized, W.unread), dash(W.cleared, W.unread)] : []),
    ];
  const interest = (
    label: string,
    n: number | null,
    info: Provenance,
    tip: string,
    digits?: DecimalSum,
  ): FirstViewFigure =>
    n == null ? dash(label, W.interestUnstated) : { label, value: amount(n, sym, info, digits), tip };
  return [
    ...(life.borrowed
      ? [interest(W.paid, life.paid, paidProv(life.times.paid), W.paidTip(sym), life.digits.paid)]
      : []),
    ...(life.lent
      ? [interest(W.earned, life.earned, earnedProv(life.times.earned), W.earnedTip(sym), life.digits.earned)]
      : []),
    ...(life.absorbs > 0
      ? [
          {
            label: W.seized,
            value:
              life.seized.length === 0
                ? "—"
                : life.seized.map((s, i) => (
                    <Fragment key={s.token}>
                      {i > 0 && ", "}
                      {s.unread ? (
                        <AmountUnread tokens={[{ symbol: s.symbol, noDecimals: s.unread.noDecimals }]} />
                      ) : (
                        amount(s.amount, s.symbol, seizedProv(s.times), s.digits)
                      )}
                    </Fragment>
                  )),
            tip: W.seizedTip,
          },
          {
            label: W.cleared,
            value: amount(life.cleared, sym, clearedProv(life.times.cleared), life.digits.cleared),
            tip: W.clearedTip,
          },
        ]
      : []),
  ];
}

/** Whether the account ended in an absorb: the status is the last life's, so
 *  an absorb before it does not count. */
const endedLiquidated = (v: CompoundPositionView, life: CompoundLife | null): boolean =>
  v.status === "liquidated" && (life?.to == null || life.absorbs > 0);

/** The rows of the page's ⋯ menu (`FirstViewMenuRows`), the status the
 *  overview's. The wallet and the market name the account, so it has no ID. */
export function CompoundHeadingMenuRows({
  v,
  flows,
  ...rest
}: Pick<CompoundFirstViewProps, "v" | "flows"> &
  Pick<Parameters<typeof FirstViewMenuRows>[0], "noun" | "wallet" | "pagePath" | "identityText" | "name">) {
  const life = useMemo(() => compoundLifeOf(flows), [flows]);
  const status =
    v.status === "open"
      ? ({ key: "open", word: "Open", tone: "live" } as const)
      : endedLiquidated(v, life)
        ? ({ key: "liquidated", word: "Liquidated", tone: "danger" } as const)
        : ({ key: "closed", word: "Closed", tone: "muted" } as const);
  return <FirstViewMenuRows {...rest} id={null} status={status} />;
}

/** The debt the live read finds that the account's events do not show. An
 *  account whose events leave a balance behind has it in them. */
export function unlistedOf(
  v: CompoundPositionView,
  live: CompoundLiveRead,
  history: LoadedHistory | undefined,
  life: ReturnType<typeof compoundLifeOf>,
) {
  const chain = compoundLiveAnswer(live);
  return chain && !(v.status !== "open" && life != null && life.to == null)
    ? unlistedDebts(
        [
          {
            key: "base",
            symbol: v.base.symbol,
            amount: scaleCompoundChainBalance(chain.borrowBalanceRaw || "0", chain.baseDecimals),
            raw: chain.borrowBalanceRaw || "0",
            decimals: chain.baseDecimals,
            priceUsd: chain.quoteUnit === "USD" ? chain.basePrice : null,
          },
        ],
        v.status === "open" && v.side === "borrow" ? ["base"] : [],
        history,
        chain.blockNumber,
        (d) => [["base", d.baseAfter == null ? null : -Number(d.baseAfter)]],
      )
    : [];
}

export interface CompoundFirstViewProps {
  /** The page's account view, its balance the live read's where it landed. */
  v: CompoundPositionView;
  /** The live Comet read: null while it is out, "failed" where it ended
   *  with no answer. */
  live: CompoundLiveRead;
  /** The page's Lifetime flows (`useCompoundFlows`'s result). */
  flows: CompoundLifeFlows;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  menu: ReactNode;
  /** The page's loaded events, which a debt the read finds is looked for in. */
  history?: LoadedHistory;
}

export function CompoundFirstView({
  v: served,
  live,
  flows: loaded,
  history,
  priceAssets,
  pricesAt,
  menu,
}: CompoundFirstViewProps) {
  const { kept, release } = useUnreadAtShow(
    loaded.read === "reading" && (served.status !== "open" || served.everLiquidated),
    true,
  );
  const flows = kept ? UNREAD_FLOWS : loaded;
  const last = useMemo(
    () => (served.status === "open" ? null : compoundLastPeaks(flows, served.peak, served.base.decimals)),
    [flows, served],
  );
  const v = last ? { ...served, peak: last.peak } : served;
  const card = useCompoundCardSlots({ v, surface: "detail", live, exports: null, peaksFrom: last?.from });
  const life = useMemo(() => compoundLifeOf(flows), [flows]);
  const reading = flows.read === "reading" && life == null;
  const unread = life == null && (flows.read === "failed" || flows.read === "withheld");
  // A closed account whose last life no event emptied (its replay keeps more
  // than dust) tells its status and note from the index alone.
  const told = v.status !== "open" && life?.to == null ? null : life;
  const chain = compoundLiveAnswer(live);
  const noun = POSITION_NOUN.compound;
  const borrowedAtPeak = v.peak.borrowedBase > 0;
  const liquidated = endedLiquidated(v, life);
  // The last absorption can leave a balance that a later event empties.
  const closedAt = life?.to ?? null;
  const absorbedAt = liquidated && closedAt != null && life ? life.absorbedAt : null;
  const thenClosed = (text: string) =>
    absorbedAt != null && closedAt != null && !life?.endedInAbsorb
      ? W.thenClosed(text, formatDate(absorbedAt) === formatDate(closedAt))
      : text;
  const note = liquidationNote(
    {
      open: v.status === "open",
      // Until the history says a liquidation ended the borrowing, the note
      // dates the last one.
      owes: v.side === "borrow" || !compoundEndedInAbsorb(flows),
      everLiquidated: v.everLiquidated,
      liquidationCount: v.liquidationCount,
      ...(v.lastLiquidationAt != null ? { liquidations: [{ at: v.lastLiquidationAt }] } : {}),
    },
    told,
    W,
  );
  const said = saidSides(v);
  // The live read's side where it landed: a borrow may follow the index's last row.
  const side = v.current?.side ?? v.side;
  const tips: Record<string, string> = {
    debt: W.debtTip(v.base.symbol, chain != null),
    "peak-collateral": W.peakTip,
    "peak-debt": W.peakTip,
    ...(side === "lend"
      ? {
          collateral:
            v.collateral.length > 0
              ? W.suppliedBesideTip(v.base.symbol, chain != null, cardSideUsd(v).supplyUsd != null)
              : W.suppliedTip(v.base.symbol, chain != null),
        }
      : {}),
  };
  const worded = (h: FirstViewHeadline) => ({
    ...h,
    ...(said[h.hook] ? { said: said[h.hook] } : {}),
    ...(tips[h.hook] ? { tip: tips[h.hook] } : {}),
  });
  // An open account's headline is the read's debt already; the events may still
  // not show it.
  const unlisted = unlistedOf(v, live, history, life);
  const slots = cardFirstViewSlots({
    card,
    empty: [
      ...(side !== "lend" && v.collateral.length === 0 ? ["collateral"] : []),
      ...(side !== "borrow" ? ["debt"] : []),
    ],
    hook: "compound-first-view",
    noun,
    heading: {
      protocol: { icon: "compound", text: "Compound V3", label: "Compound V3", tip: W.protocolTip },
      market: { text: v.marketLabel, label: v.marketLabel, tip: W.marketTip(v.marketLabel) },
      // The wallet above names the account.
      id: null,
      menu,
    },
    glance: glanceOf(chain),
    live: chain && {
      reader: "The Comet",
      block: chain.blockNumber,
      ...(side === "borrow" ? { holds: chain.collateral.some((c) => BigInt(c.balanceRaw) > BigInt(0)) } : {}),
      owes: BigInt(chain.borrowBalanceRaw) > BigInt(0),
      unlisted: unlisted.map((debt) => ({
        debt,
        info: currentBaseProv(
          debt.symbol,
          "borrow",
          { comet: v.comet, marketLabel: v.marketLabel, asset: v.base.address },
          chain.blockNumber,
        ),
      })),
    },
    why: (id) =>
      chain && id !== "borrow-apr" && id !== "supply-apr" && chain.basePrice > 0 && !(chain.borrowCapacity > 0)
        ? NO_FIGURE_WHY.nothingCounts
        : undefined,
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    figures: FIGURES,
    // The liquidation point and the share of it reached open under the borrow
    // balance; with no drop left to state, the point is a figure already.
    besides: {
      debt: [...((chain?.healthFactor ?? 0) > 1 ? ["absorbed-at"] : []), "absorb-line-reached"],
    },
    closedFigures: closedFigures(v, life, reading),
    outcomeLabel: W.outcome,
    liquidated,
    ...(closedAt != null ? { endedAt: absorbedAt ?? closedAt } : {}),
    endedSummary: ({ coll, debt, ended, liquidated }) =>
      fillNodes(
        thenClosed(
          last
            ? W.lastPeaks(liquidated ? W.ended.liquidatedUnread : W.ended.closedUnread, borrowedAtPeak)
            : told?.reopened
              ? liquidated
                ? W.ended.liquidatedUnread
                : W.ended.closedUnread
              : liquidated
                ? W.ended.liquidated
                : borrowedAtPeak
                  ? W.ended.closed
                  : W.ended.closedNoDebt,
        ),
        {
          market: v.marketLabel,
          ended: ((day: string) =>
            reading && !life ? day : endedOn(day, life, W.openForTip, life?.reopened && LAST_OPENING))(
            closedAt != null ? formatDate(closedAt) : (ended ?? "—"),
          ),
          liquidated: absorbedAt != null ? formatDate(absorbedAt) : "—",
          coll: said["peak-collateral"] ?? coll,
          debt: said["peak-debt"] ?? debt,
        },
        "the Compound V3 overview's summary",
      ),
    foot: {
      readBlock: chain?.blockNumber ?? null,
      readAt: blockTimeOf(chain),
      prices: {
        assets: priceAssets,
        pending: v.status === "open" && live === null,
        subject: noun,
        ...(pricesAt ? { at: pricesAt } : {}),
      },
    },
  });
  // A lender's one headline is what it supplies; the shared sentence would
  // read "of supplied".
  const lending =
    slots && !slots.outcome && side === "lend" && v.collateral.length === 0 ? worded(slots.headlines[0]) : null;
  // An account the index calls liquidated whose last life ended without an
  // absorb reads closed.
  const outcome =
    slots?.outcome && v.status === "liquidated" && !liquidated && told != null
      ? { ...slots.outcome, word: "Closed", tone: "muted" as const }
      : slots?.outcome;
  const drawn: FirstViewSlots | null = slots && {
    ...slots,
    headlines: slots.headlines.map(worded),
    outcome,
    // One that emptied and filled again says whether its peaks are the last
    // life's or the whole history's (the index's).
    ...(slots.outcome && told?.reopened
      ? { headlines: (last ? lastLifePeaks : wholeHistoryPeaks)(slots.headlines.map(worded)) }
      : {}),
    // Until the history is read, whether it reopened is not known; where
    // the read ended without it, the peaks are "—" and the summary names none.
    ...(slots.outcome && reading ? lifePending(slots) : {}),
    ...(slots.outcome && unread
      ? lifeUnread(
          slots,
          fillNodes(
            liquidated ? W.ended.liquidatedUnread : W.ended.closedUnread,
            { market: v.marketLabel, ended: slots.outcome.date ?? "—" },
            "the Compound V3 overview's summary",
          ),
          W.unread,
        )
      : {}),
    ...(lending
      ? {
          summary: fillNodes(
            W.lending,
            { market: v.marketLabel, supplied: lending.said ?? lending.value },
            "the Compound V3 overview's lending summary",
          ),
        }
      : {}),
    ...(note
      ? {
          note: (
            <p
              className={`text-sm ${reading ? "text-rb-500" : "text-ink-body"}`}
              {...(reading ? { "data-first-view-pending": "life" } : {})}
            >
              {note}
            </p>
          ),
        }
      : {}),
  };
  return (
    <FirstViewWithReceipts
      slots={withAgain(
        drawn?.outcome
          ? { ...drawn, summaryRoom: true, headlines: roomForAllTime(slots!.headlines.map(worded), drawn.headlines) }
          : drawn,
        kept ? release : undefined,
      )}
    />
  );
}
