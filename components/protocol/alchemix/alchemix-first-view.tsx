"use client";

// An Alchemist position's overview (the shared first view), from the card's
// slots, so each figure keeps the card's receipt. The position is an NFT that
// outlives what it holds, so the figures, the status and the summary are its
// latest life's (lib/alchemix/life.ts). A close with the collateral is the
// owner's own act, which Alchemix calls a self-liquidation: it reads Closed,
// and Liquidated is kept for a liquidator's.

import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import type { ComponentProps, ReactNode } from "react";
import { alchemixChip } from "@/components/protocol/alchemix/alchemix-position-card";
import {
  type CardFigure,
  cardFirstViewSlots,
  LAST_OPENING,
  endedOn,
  FirstViewWithReceipts,
  lifeUnread,
  spanWords,
} from "@/components/shared/first-view/card-extras";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import {
  GLANCE_NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewGlance,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardHead, PositionCardSlots, PositionPanelRow } from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { amountOf } from "@/lib/alchemix/amount";
import { ltvProv } from "@/lib/alchemix/event-provenance";
import { ALCHEMIX_FIRST_VIEW as W } from "@/lib/alchemix/first-view-words";
import { ALCHEMIX_LIFE_PROV as P, type AlchemixLife } from "@/lib/alchemix/life";
import { ltvOfCollateralization, ltvPrint } from "@/lib/alchemix/ltv";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import type { ChainId } from "@/lib/shared/chains";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { formatExact } from "@/lib/utils/format";
import type { AlchemixLiveState, AlchemixPositionSummary } from "@/types/api/alchemix";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the Alchemix overview's summary";

const FIGURES: CardFigure[] = [
  { id: "ltv", label: W.ltv, debt: true },
  { id: "liquidates-on-drop", label: W.drop, debt: true },
  { id: "redeemed", label: W.redeemed },
  { id: "earmarked", label: W.earmarked, debt: true },
];

/** An amount as a sentence says it. */
export const said = (n: number, sym: string): string =>
  n === 0 ? `0 ${sym}` : `${formatHeadlineAmount(n, sym)} ${sym}`;

/** The same with its receipt. */
export const receipted = (n: number, sym: string, info: Provenance, digits?: DecimalSum): ReactNode => (
  <Prov {...figureReceipt(info, n, digits)} symbol={sym}>
    {said(n, sym)}
  </Prov>
);

/** Whether the position is empty: the live read's word, else the index's. */
export function alchemixEnded(position: AlchemixPositionSummary, live: AlchemixLiveState | null): boolean {
  if (live?.debt) return live.collateral.raw === "0" && live.debt.raw === "0";
  return position.status === "closed";
}

export type AlchemixEndedHow = keyof typeof W.word;

/** How the latest life ended; a liquidation in it is its word. */
export const alchemixEndedHow = (life: AlchemixLife | null): AlchemixEndedHow =>
  !life?.ending ? "unread" : life.liquidations.length > 0 ? "liquidated" : life.ending;

/** Both sides in the underlying as the market counts them: the LTV is the
 *  debt's share of the deposit, and the mark is the liquidation threshold. */
function glanceOf(live: AlchemixLiveState | null, sym: string, under: string): FirstViewGlance {
  const h = live?.health;
  const [held, owed] = [h?.collateralValueRaw, live?.debt?.raw];
  return {
    label: W.glance,
    tip: W.glanceTip(sym, under),
    ...(held == null || owed == null ? GLANCE_NOT_READ : glanceShare(Number(held), Number(owed))),
    mark: h ? ltvOfCollateralization(h.collateralizationLowerBoundRaw) : null,
  };
}

/** What redemptions have cleared since the position opened, and over how
 *  long: the past, with no pace drawn from it. */
function redeemedRow(life: AlchemixLife | null, sym: string, now: number): PositionPanelRow {
  const value =
    life?.redeemed == null ? null : (
      <>
        {receipted(life.redeemed, sym, P.redeemed(life.times.redeemed), life.digits.redeemed)} in{" "}
        {spanWords(now - life.from)}
      </>
    );
  return { id: "redeemed", label: W.redeemed, value, tip: value ? W.redeemedTip : life ? W.redeemedUnread : W.unread };
}

/** The card as the overview reads it: an open position's LTV beside its
 *  maximum and the redemptions' figure among its rows; a closed one's heads
 *  are its latest life's peaks. */
function overviewCard(
  card: PositionCardSlots,
  o: {
    ended: AlchemixEndedHow | null;
    life: AlchemixLife | null;
    live: AlchemixLiveState | null;
    sym: string;
    under: string;
    myt: string;
    waiting: boolean;
    now: number;
  },
): PositionCardSlots {
  if (card.surface !== "detail" || card.outcome) return card;
  const { life, sym, under } = o;
  if (o.ended) {
    const peak = (
      id: string,
      label: string,
      tip: string,
      n: number | null | undefined,
      s: string,
      info: Provenance | undefined,
    ) => ({
      id,
      label,
      labelTip: tip,
      value: n === null ? <Prov info={P.noPeakDeposit}>—</Prov> : n == null || !info ? null : receiptedBare(n, s, info),
      assets: n == null ? undefined : alchemixChip(s),
    });
    return {
      ...card,
      status: { word: W.word[o.ended], tone: o.ended === "liquidated" ? "danger" : "muted" },
      heads: [
        peak(
          "peak-deposit",
          W.peakDeposit,
          W.peakDepositTip(under, life?.depositDaysLeftOut ?? 0),
          life?.peakDeposit,
          under,
          life ? P.peakDeposit(life.peakAt.deposit, o.myt, under, life.depositDaysLeftOut) : undefined,
        ),
        peak(
          "peak-debt",
          W.peakDebt,
          W.peakDebtTip,
          life?.peakDebt,
          sym,
          life ? P.peakDebt(life.peakAt.debt, sym) : undefined,
        ),
      ],
      panel: undefined,
      outcome: { word: W.word[o.ended], tip: W.outcomeTip[o.ended] },
    };
  }
  const rows = (card.panel ?? []).flat();
  const row = (id: string) => rows.find((r) => r.id === id);
  const [ltv, max, drop, earmarked] = ["ltv", "max-ltv", "liquidates-on-drop", "earmarked"].map(row);
  // A bar while the live read is out; no row where it stated none.
  const figures = [
    {
      ...ltv,
      id: "ltv",
      label: W.ltv,
      tip: W.ltvTip,
      pending: o.waiting,
      value:
        ltv && max ? (
          <>
            {ltv.value} <span className="text-sm font-normal text-rb-500">{W.ltvMax}</span> {max.value}
          </>
        ) : null,
    },
    {
      ...drop,
      id: "liquidates-on-drop",
      label: W.drop,
      tip: W.dropTip,
      pending: o.waiting,
      value: drop?.value ?? null,
    },
    redeemedRow(life, sym, o.now),
    {
      ...earmarked,
      id: "earmarked",
      label: W.earmarked,
      tip: W.earmarkedTip,
      pending: o.waiting,
      value: earmarked?.value ?? null,
    },
  ].filter((r) => r.pending || r.id === "redeemed" || r.value != null);
  const tips: Record<string, string> = { deposited: W.depositTip(o.myt, under), debt: W.debtTip(sym) };
  return {
    ...card,
    heads: card.heads.map(
      (h): PositionCardHead => ({
        ...h,
        labelTip: tips[h.id],
        // The share count under the worth.
        ...(h.sub != null ? { below: h.sub } : {}),
      }),
    ),
    panel: [figures, []],
  };
}

/** A headline's amount, its asset beside it as an icon. */
const receiptedBare = (n: number, sym: string, info: Provenance): ReactNode => (
  <Prov {...figureReceipt(info, n)} symbol={sym}>
    <span className="tabular-nums">{n === 0 ? "0" : formatHeadlineAmount(n, sym)}</span>
  </Prov>
);

function endedFigures(life: AlchemixLife | null, sym: string): FirstViewFigure[] {
  const row = (
    label: string,
    tip: string,
    n: number | null | undefined,
    info: Provenance,
    digits?: DecimalSum,
  ): FirstViewFigure =>
    n == null
      ? { label, value: "—", tip: life ? W.unstated : W.unread }
      : { label, tip, value: receipted(n, sym, info, digits) };
  return [
    row(W.minted, W.mintedTip, life?.minted, P.minted(life?.times.minted ?? []), life?.digits.minted),
    row(W.paid, W.paidTip, life?.paid, P.paid(life?.times.paid ?? []), life?.digits.paid),
    // The note tells the redemptions of a position that was liquidated.
    life?.liquidations.length
      ? row(W.liquidated, W.liquidatedTip, life.liquidated, P.liquidated(life.times.liquidated), life.digits.liquidated)
      : row(W.redeemed, W.redeemedTip, life?.redeemed, P.redeemed(life?.times.redeemed ?? []), life?.digits.redeemed),
  ];
}

export interface AlchemixFirstViewProps {
  position: AlchemixPositionSummary;
  live: AlchemixLiveState | null;
  livePending: boolean;
  /** The position card's slots (hooks/useAlchemistPosition.tsx). */
  card: PositionCardSlots;
  life: AlchemixLife | null;
  mytSymbol: string;
  underlyingSymbol: string;
  /** Unix seconds: the live read's time, else the newest row's. */
  now: number;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  priceReason: string | undefined;
  menu: ReactNode;
  note: ReactNode;
}

export function AlchemixFirstView({
  position,
  live,
  livePending,
  card,
  life,
  mytSymbol,
  underlyingSymbol: under,
  now,
  priceAssets,
  pricesAt,
  priceReason,
  menu,
  note,
}: AlchemixFirstViewProps) {
  const sym = position.syntheticSymbol;
  const ended = alchemixEnded(position, live) ? alchemixEndedHow(life) : null;
  const noDebt = live?.debt?.raw === "0";
  const lastLiquidation = life?.liquidations.at(-1);
  const slots = cardFirstViewSlots({
    card: overviewCard(card, { ended, life, live, sym, under, myt: mytSymbol, waiting: !live && livePending, now }),
    // The card draws a stated 0 as one, and the summary is the family's.
    empty: noDebt ? ["debt"] : [],
    hook: "alchemix-first-view",
    noun: POSITION_NOUN.alchemix,
    heading: {
      protocol: { icon: "alchemix", text: "Alchemix", label: "Alchemix", tip: W.protocolTip },
      market: { text: sym, label: sym, tip: W.marketTip(sym, under) },
      id: { text: `#${position.tokenId}`, label: W.idLabel, tip: W.idTip },
      menu,
    },
    glance: glanceOf(live, sym, under),
    headlines: { open: ["deposited", "debt"], closed: ["peak-deposit", "peak-debt"] },
    noDebt,
    figures: FIGURES,
    closedFigures: endedFigures(life, sym),
    outcomeLabel: W.outcome,
    liquidated: ended === "liquidated",
    endedAt: (ended === "liquidated" ? lastLiquidation : life?.to) ?? undefined,
    endedSummary: () => {
      if (!life?.ending || life.to == null)
        return fillNodes(life ? W.ended.undated : W.ended.unread, { market: sym }, NAME);
      const on = (day: string) =>
        endedOn(
          day,
          life,
          life.reopenedAfter != null ? W.openForLastTip : W.openForTip,
          life.reopenedAfter != null && LAST_OPENING,
        );
      const liquidatedOn = lastLiquidation != null ? formatDate(lastLiquidation) : "—";
      const text =
        life.liquidations.length > 0
          ? life.ending === "liquidated"
            ? W.ended.liquidated
            : life.ending === "redeemed"
              ? W.ended.liquidatedThenRedeemed
              : W.ended.liquidatedThenClosed
          : life.ending === "repaid" && life.peakDebt === 0
            ? W.ended.withdrawn
            : W.ended[life.ending];
      return fillNodes(
        text +
          (life.peakDeposit == null
            ? life.peakDebt > 0
              ? W.peakDebtAlone
              : ""
            : life.peakDebt > 0
              ? life.depositDaysLeftOut > 0
                ? W.peaksPart
                : W.peaks
              : life.depositDaysLeftOut > 0
                ? W.peakCollPart
                : W.peakColl),
        {
          market: sym,
          ended: on(formatDate(life.to)),
          liquidated: life.ending === "liquidated" ? on(liquidatedOn) : liquidatedOn,
          coll: life.peakDeposit == null ? "—" : said(life.peakDeposit, under),
          debt: said(life.peakDebt, sym),
        },
        NAME,
      );
    },
    foot: {
      readBlock: live?.asOfBlock ?? null,
      prices: {
        assets: priceAssets,
        reason: priceReason,
        subject: POSITION_NOUN.alchemix,
        ...(pricesAt ? { at: pricesAt } : {}),
      },
    },
  });
  if (!slots) return null;
  const extra = note ? { note } : {};
  if (ended)
    return (
      <FirstViewWithReceipts
        slots={{ ...slots, ...(life ? {} : lifeUnread(slots, slots.summary, W.unread)), ...extra }}
      />
    );
  return (
    <FirstViewWithReceipts
      slots={{ ...slots, summary: openSummary({ position, live, life, now, under, mytSymbol }), ...extra }}
    />
  );
}

/** What the position holds and owes, its LTV and what redemptions have
 *  cleared; an amount not read is not said. */
function openSummary({
  position,
  live,
  life,
  now,
  under,
  mytSymbol,
}: {
  position: AlchemixPositionSummary;
  live: AlchemixLiveState | null;
  life: AlchemixLife | null;
  now: number;
  under: string;
  mytSymbol: string;
}): ReactNode {
  const sym = position.syntheticSymbol;
  if (!live?.debt) return fillNodes(W.unsettled, { market: sym }, NAME);
  const u = live.collateral.underlying;
  const h = live.health;
  const ltv = h ? ltvOfCollateralization(h.collateralizationRaw) : null;
  const redeemed = life?.redeemed ?? 0;
  return fillNodes(
    (live.debt.raw === "0" ? W.holdsNoDebt : W.holds) +
      (ltv != null && h?.collateralValueRaw != null ? W.ltvIs : "") +
      (redeemed > 0 ? W.cleared : ""),
    {
      market: sym,
      coll: u ? said(amountOf(u), u.symbol ?? under) : said(amountOf(live.collateral), mytSymbol),
      debt: said(amountOf(live.debt), sym),
      ltv:
        ltv != null && h?.collateralValueRaw != null ? (
          <Prov
            info={ltvProv(h.collateralValueRaw, live.debt.raw, h.asOfBlock, {
              chainId: position.chainId as ChainId,
              lineKey: position.lineKey,
              tokenId: position.tokenId,
            })}
            value={String(ltv * 100)}
          >
            {ltvPrint(ltv)}
          </Prov>
        ) : (
          "—"
        ),
      amount: receipted(redeemed, sym, P.redeemed(life?.times.redeemed ?? []), life?.digits.redeemed),
      span: life ? spanWords(now - life.from) : "—",
    },
    NAME,
  );
}

/** The rows of the page's ⋯ menu (`FirstViewMenuRows`), its status the
 *  overview's. */
export function AlchemixHeadingMenuRows({
  position,
  live,
  life,
  ...rest
}: Pick<AlchemixFirstViewProps, "position" | "live" | "life"> &
  Pick<ComponentProps<typeof FirstViewMenuRows>, "pagePath" | "identityText" | "name">) {
  const how = alchemixEnded(position, live) ? alchemixEndedHow(life) : null;
  const unread = !live && (position.status === "refused" || position.status === "unknown");
  return (
    <FirstViewMenuRows
      {...rest}
      noun={POSITION_NOUN.alchemix}
      wallet={position.owner}
      id={{ full: position.tokenId, short: `#${position.tokenId}` }}
      status={
        how
          ? {
              key: how === "liquidated" ? "liquidated" : "closed",
              word: W.word[how],
              tone: how === "liquidated" ? "danger" : "muted",
            }
          : unread
            ? { key: "unread", word: "No current reading", tone: "muted" }
            : { key: "open", word: "Open", tone: "live" }
      }
    />
  );
}
