"use client";

// A LlamaLend position's overview (the shared first view), from the card's
// slots, so each figure keeps the card's receipt. The Controller keys a
// position by market and borrower, so a borrower's loans share one page: a
// closed position's figures, status and summary are its latest loan's
// (lib/llamalend/life.ts), and an earlier loan's liquidations are the note's.

import { figureReceipt } from "@/lib/shared/figure-receipt";
import type { DecimalSum } from "@/lib/utils/format";
import { priceFallText } from "@/lib/shared/price-fall";
import { Fragment, useMemo, type ComponentProps, type ReactNode } from "react";
import { Check, Hash } from "lucide-react";
import { LlamalendOwnerOutcomeLine } from "@/components/protocol/llamalend/llamalend-owner-outcome";
import {
  useLlamalendCardSlots,
  type LlamalendPositionView,
} from "@/components/protocol/llamalend/llamalend-position-card";
import { llamalendHasRisk } from "@/components/protocol/llamalend/llamalend-risk-slot";
import { AssetAmount } from "@/components/shared/asset-amount";
import {
  type CardFigure,
  cardFirstViewSlots,
  endedOn,
  FirstViewWithReceipts,
  lifeUnread,
} from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import {
  GLANCE_NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewGlance,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { FirstViewMenuRows, useCopied } from "@/components/shared/first-view/menu-rows";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import type { LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import { formatDate } from "@/lib/date";
import { llamalendConverted } from "@/lib/llamalend/held-usd";
import { LLAMALEND_FIRST_VIEW as W } from "@/lib/llamalend/first-view-words";
import { LLAMALEND_LIFE_PROV, llamalendLifeOf, type LlamalendLife } from "@/lib/llamalend/life";
import { llamalendBandDistanceProv } from "@/lib/llamalend/live-provenance";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { earlierTimes } from "@/lib/shared/latest-life";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { serverReadOf, stampServerRead } from "@/lib/shared/server-head-read";
import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { shortAddr } from "@/lib/shared/format-event";
import { formatExact } from "@/lib/utils/format";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the LlamaLend overview's summary";
const FIGURES: CardFigure[] = [
  { id: "health", label: "Health" },
  { id: "band-state", label: "Band state", unpriced: true },
  { id: "bands", label: "Bands", unpriced: true },
  { id: "converted", label: "Converted" },
];

const said = (n: number, sym: string) => (n === 0 ? `0 ${sym}` : `${formatHeadlineAmount(n, sym)} ${sym}`);

const amount = (n: number, sym: string, info: Provenance, digits?: DecimalSum) => (
  <Prov {...figureReceipt(info, n, digits)} symbol={sym}>
    {said(n, sym)}
  </Prov>
);

/** The card as the overview reads it: a closed position's heads are its
 *  latest loan's peaks, and an open one's panel figures are bars while the
 *  live read is out. */
function overviewCard(
  card: PositionCardSlots,
  v: LlamalendPositionView,
  life: LlamalendLife | null,
  waiting: boolean,
): PositionCardSlots {
  if (card.surface !== "detail") return card;
  if (card.outcome) {
    const peak = (id: string, label: string, n: number | null | undefined, sym: string, info: Provenance) => ({
      id,
      label,
      value:
        n == null ? null : (
          <Prov info={info}>
            <AssetAmount value={n} symbol={sym} />
          </Prov>
        ),
    });
    const P = LLAMALEND_LIFE_PROV;
    return {
      ...card,
      heads: [
        peak("peak-collateral", CARD_VOCAB.peakCollateral, life?.peakCollateral, v.collateralSymbol, P.peakCollateral),
        peak("peak-debt", CARD_VOCAB.peakDebt, life?.peakDebt, v.borrowedSymbol, P.peakDebt),
      ],
    };
  }
  if (!waiting) return card;
  const rows = FIGURES.slice(1).map((f) => ({ id: String(f.id), label: f.label, value: null, pending: true }));
  return { ...card, panel: [rows, []] };
}

/** Both sides in the borrowed token at the AMM's oracle price; the mark is
 *  the debt that would bring health to 0. The Controller's health is what the
 *  bands are worth to it over the debt, less 1, so that worth is the debt
 *  times 1 + health. */
function glanceOf(chain: LlamalendChainResponse | null, borrowed: string): FirstViewGlance {
  const { collateral, converted, debt, priceOracle, healthFull } = chain ?? {};
  const blank = { label: W.glance, tip: W.glanceTip(borrowed), mark: null };
  if (collateral == null || converted == null || debt == null) return { ...blank, ...GLANCE_NOT_READ };
  // Collateral the AMM has wholly converted needs no price.
  const value = collateral === 0 ? converted : priceOracle != null ? collateral * priceOracle + converted : null;
  if (!value) return { ...blank, ...glanceShare(value, debt) };
  const share = debt / value;
  const mark = healthFull != null ? Math.min(1, Math.max(0, share * (1 + healthFull))) : null;
  return {
    label: W.glance,
    tip: mark != null ? W.glanceTipMark(borrowed) : W.glanceTip(borrowed),
    ...glanceShare(value, debt),
    mark,
  };
}

/** The summary of an open position the AMM has converted collateral of: both
 *  amounts, and their worth together in the borrowed token at the AMM's
 *  oracle price, as the glance counts them. Null where nothing is converted. */
function convertedSummary(
  chain: LlamalendChainResponse | null,
  v: LlamalendPositionView,
  health: ReactNode,
): ReactNode | null {
  const { collateral, priceOracle: price } = chain ?? {};
  const converted = llamalendConverted(chain?.converted ?? null);
  if (!chain || collateral == null || converted === 0) return null;
  const sym = v.borrowedSymbol;
  const total = price != null ? collateral * price + converted : null;
  return fillNodes(
    (collateral === 0 ? W.allConverted : W.partConverted.replace("{together}", total != null ? W.together : "")) +
      (health != null ? W.health : ""),
    {
      market: v.marketLabel,
      asset: v.collateralSymbol,
      coll: said(collateral, v.collateralSymbol),
      converted: said(converted, sym),
      total: total != null ? said(total, sym) : "—",
      debt: said(v.debt, sym),
      health,
    },
    NAME,
  );
}

/** Where the oracle price stands against the position's bands, in words. */
function bandSentence(chain: LlamalendChainResponse | null): ReactNode {
  const { priceOracle: price, pUp, pDown } = chain ?? {};
  if (!chain || price == null || pUp == null || pDown == null || !(pUp > 0)) return null;
  // A summary that says all of it is converted leaves only the price to state.
  if (price <= pDown) return chain.collateral === 0 && llamalendConverted(chain.converted) > 0 ? W.belowBands : W.below;
  if (price <= pUp) return W.inside;
  return fillNodes(
    W.above,
    {
      fall: (
        <Prov info={stampServerRead(llamalendBandDistanceProv(chain), serverReadOf(chain))}>
          {priceFallText(price, pUp)}
        </Prov>
      ),
    },
    NAME,
  );
}

/** A closed position's figures: its latest loan's. */
function closedFigures(
  v: LlamalendPositionView,
  life: LlamalendLife | null,
  liquidated: boolean,
  missing: string,
): FirstViewFigure[] {
  const dash = (label: string): FirstViewFigure => ({ label, value: "—", tip: missing });
  if (!life) return [dash(W.paid), ...(liquidated ? [dash(W.seized), dash(W.cleared)] : [])];
  const P = LLAMALEND_LIFE_PROV;
  const taken = [
    { n: life.seized, sym: v.collateralSymbol, digits: life.digits.seized },
    { n: llamalendConverted(life.convertedTaken), sym: v.borrowedSymbol, digits: life.digits.convertedTaken },
  ].filter((t) => t.n > 0);
  return [
    life.interest == null
      ? dash(W.paid)
      : {
          label: W.paid,
          value: amount(life.interest, v.borrowedSymbol, P.interest(life, v.borrowedSymbol), life.digits.interest),
          tip: W.paidTip,
        },
    ...(life.liquidations.length > 0
      ? [
          {
            label: W.seized,
            value:
              taken.length === 0
                ? "—"
                : taken.map((t, i) => (
                    <Fragment key={t.sym}>
                      {i > 0 && ", "}
                      {amount(t.n, t.sym, P.seized(life.times.taken), t.digits)}
                    </Fragment>
                  )),
            tip: W.seizedTip,
          },
          {
            label: W.cleared,
            value: amount(life.cleared, v.borrowedSymbol, P.cleared(life.times.taken), life.digits.cleared),
            tip: W.clearedTip,
          },
        ]
      : []),
  ];
}

/** The rows of the page's ⋯ menu (`FirstViewMenuRows`): the status is the
 *  overview's, and the market's Controller, half of what names the position,
 *  can be copied. */
export function LlamalendHeadingMenuRows({
  v,
  events,
  historyComplete,
  ...rest
}: Pick<LlamalendFirstViewProps, "v" | "events" | "historyComplete"> &
  Pick<ComponentProps<typeof FirstViewMenuRows>, "noun" | "wallet" | "pagePath" | "identityText" | "name">) {
  const [copied, copy] = useCopied();
  const open = v.status === "open";
  const { life } = useMemo(() => llamalendLifeOf(events, historyComplete, open), [events, historyComplete, open]);
  const status = open
    ? ({ key: "open", word: "Open", tone: "live" } as const)
    : endedLiquidated(v, life)
      ? ({ key: "liquidated", word: "Liquidated", tone: "danger" } as const)
      : ({ key: "closed", word: "Closed", tone: "muted" } as const);
  return (
    <FirstViewMenuRows {...rest} id={null} status={status}>
      <ToolsMenuItem
        icon={copied === "controller" ? <Check size={16} /> : <Hash size={16} />}
        title={copied === "controller" ? "Copied" : "Copy the market's Controller"}
        subtitle={shortAddr(v.controller)}
        onClick={() => copy("controller", v.controller)}
      />
    </FirstViewMenuRows>
  );
}

/** Whether a closed position's latest loan was liquidated: its rows' word
 *  where they end it, else the index's. */
const endedLiquidated = (v: LlamalendPositionView, life: LlamalendLife | null): boolean =>
  v.status !== "open" && (life?.to != null ? life.liquidations.length > 0 : v.status === "liquidated");

export interface LlamalendFirstViewProps {
  /** The page's card view, its balances the live read's where it landed. */
  v: LlamalendPositionView;
  /** The live read, null while it is out and where it failed. */
  chain: LlamalendChainResponse | null;
  /** The live read is still out. */
  chainPending: boolean;
  /** The page's events, oldest first. */
  events: readonly BaseActivityEvent[];
  /** `events` are the position's whole history. */
  historyComplete: boolean;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  menu: ReactNode;
}

export function LlamalendFirstView({
  v,
  chain: read,
  chainPending,
  events,
  historyComplete,
  priceAssets,
  pricesAt,
  menu,
}: LlamalendFirstViewProps) {
  const chain = read && llamalendHasRisk(read) ? read : null;
  const card = useLlamalendCardSlots({ v, surface: "detail", chain, chainPending });
  const open = v.status === "open";
  const { life, before } = useMemo(
    () => llamalendLifeOf(events, historyComplete, open),
    [events, historyComplete, open],
  );
  // A closed position whose rows do not end its loan tells its status and
  // date from the index alone.
  const told = open || life?.to != null ? life : null;
  const liquidated = endedLiquidated(v, life);
  // A row whose block has no time is stated without a date.
  const lastLiquidation = told?.liquidations.at(-1)?.at || null;
  const missing = historyComplete ? W.unended : W.unread;
  // The read and the events agree there is no loan.
  const noLoan = read != null && !read.chainStale && !read.hasLoan && v.debt <= 0;
  const slots = cardFirstViewSlots({
    card: overviewCard(card, v, told, chainPending && !chain),
    hook: "llamalend-first-view",
    noun: POSITION_NOUN.llamalend,
    heading: {
      protocol: { icon: "llamalend", text: "LlamaLend", label: "LlamaLend", tip: W.protocolTip },
      market: { text: v.marketLabel, label: v.marketLabel, tip: W.marketTip(v.marketLabel) },
      // The wallet above names the position.
      id: null,
      menu,
    },
    glance: glanceOf(chain, v.borrowedSymbol),
    // A read that found no loan carries no figure.
    live:
      read && !read.chainStale && !read.hasLoan && v.debt > 0
        ? { reader: "The Controller", block: read.blockNumber, owes: false }
        : null,
    empty: [...(v.collateral === 0 && !chain?.converted ? ["collateral"] : []), ...(noLoan ? ["debt"] : [])],
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    noDebt: false,
    figures: FIGURES,
    closedFigures: closedFigures(v, told, liquidated, missing),
    outcomeLabel: W.outcome,
    liquidated,
    endedAt: (liquidated ? lastLiquidation : told?.to) ?? undefined,
    endedSummary: ({ ended }) => {
      if (!told)
        return fillNodes(
          ended == null
            ? liquidated
              ? W.ended.liquidatedUndated
              : W.ended.closedUndated
            : liquidated
              ? W.ended.liquidatedUnread
              : W.ended.closedUnread,
          { market: v.marketLabel, ended: endedOn(ended ?? "—", null, W.openForTip) },
          NAME,
        );
      const text = told.endedByLiquidation
        ? W.ended.liquidated
        : liquidated
          ? W.ended.liquidatedThenClosed
          : W.ended.repaid;
      const on = (day: string) => endedOn(day, told, told.reopened ? W.openForLastTip : W.openForTip);
      const liquidatedOn = lastLiquidation != null ? formatDate(lastLiquidation) : "—";
      return fillNodes(
        told.reopened ? W.sinceReopened(text, told.from > 0) : text,
        {
          market: v.marketLabel,
          ended: on(told.to ? formatDate(told.to) : "—"),
          liquidated: told.endedByLiquidation ? on(liquidatedOn) : liquidatedOn,
          opened: formatDate(told.from),
          coll: told.peakCollateral != null ? said(told.peakCollateral, v.collateralSymbol) : W.unstated,
          debt: told.peakDebt != null ? said(told.peakDebt, v.borrowedSymbol) : W.unstated,
        },
        NAME,
      );
    },
    foot: {
      readBlock: chain?.blockNumber ?? null,
      readAt: blockTimeOf(chain),
      prices: {
        assets: priceAssets,
        pending: open && chainPending,
        subject: POSITION_NOUN.llamalend,
        ...(pricesAt ? { at: pricesAt } : {}),
      },
    },
  });
  if (!slots) return null;

  const notes: string[] = [];
  if (open) {
    const n = told?.liquidations.length ?? 0;
    if (n > 0 && lastLiquidation != null)
      notes.push(
        n === 1 ? W.liquidatedOnce(formatDate(lastLiquidation)) : W.liquidatedOften(n, formatDate(lastLiquidation)),
      );
  }
  if (before) {
    const { count, when } = earlierTimes(before);
    notes.push(W.before(before.loans, `${count ?? ""}${when}`));
  }
  // Which loan a liquidation belongs to is not known without the history.
  if (open && !historyComplete && v.everLiquidated) notes.push(W.liquidatedTimes(Math.max(1, v.liquidationCount)));
  const kept = told ? told.owner.borrowed - told.owner.repaid : 0;
  const lost = told ? told.owner.collateralAdded - told.owner.collateralWithdrawn : 0;
  const note =
    notes.length > 0 || (told?.endedByLiquidation && kept > 0 && lost > 0) ? (
      <div className="space-y-1">
        {notes.length > 0 && <p className="text-sm text-ink-body">{notes.join(" ")}</p>}
        {told?.endedByLiquidation && kept > 0 && lost > 0 && (
          <LlamalendOwnerOutcomeLine
            kept={kept}
            lost={lost}
            borrowedSymbol={v.borrowedSymbol}
            collateralSymbol={v.collateralSymbol}
            repaidAny={told.owner.repaid > 0}
            withdrewAny={told.owner.collateralWithdrawn > 0}
          />
        )}
      </div>
    ) : null;

  const drawn: FirstViewSlots = open
    ? {
        ...slots,
        headlines: slots.headlines.map((h) => ({
          ...h,
          ...(h.hook === "debt" && noLoan ? { value: "None", none: true, unavailable: undefined } : {}),
          said:
            h.hook === "debt"
              ? v.debt > 0
                ? said(v.debt, v.borrowedSymbol)
                : undefined
              : v.collateral != null
                ? said(v.collateral, v.collateralSymbol)
                : W.unstated,
        })),
      }
    : {
        ...slots,
        outcome: slots.outcome && {
          ...slots.outcome,
          word: liquidated ? "Liquidated" : "Closed",
          tone: liquidated ? ("danger" as const) : ("muted" as const),
          ...(liquidated ? { tip: W.liquidatedTip } : {}),
        },
        ...(told ? {} : lifeUnread(slots, slots.summary, missing)),
      };
  const bands = open ? bandSentence(chain) : null;
  const health = drawn.figures.find((f) => f.label === "Health" && !f.pending && !f.unavailable && f.value !== "—");
  const converted = open ? convertedSummary(chain, v, health?.said ?? health?.value ?? null) : null;
  return (
    <FirstViewWithReceipts
      slots={{
        ...drawn,
        ...(open
          ? {
              summary: (
                <>
                  {converted ?? <FirstViewSummary slots={{ ...drawn, figures: drawn.figures.slice(0, 1) }} />}
                  {bands && <> {bands}</>}
                </>
              ),
            }
          : {}),
        ...(note ? { note } : {}),
      }}
    />
  );
}
