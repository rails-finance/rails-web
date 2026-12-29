"use client";

// The Aave family's position overview (the shared first view) for a pooled
// lending account: SparkLend's and Aave V3's, with the rows of its ⋯ menu.
// Built from the deployment's card slots (`firstViewFromCard`), so each
// figure keeps the card's receipt; the glance's sides and its threshold mark
// come from the page's live Pool read. A closed account shows its outcome,
// its peaks and how long it was open; the map is the page's Map tab.

import type { ReactNode } from "react";
import {
  cardFirstViewSlots,
  FirstViewWithReceipts,
  firstToLastFigure,
  liquidationNote,
  LAST_OPENING,
  endedOn,
  type CardFigure,
  NO_FIGURE_WHY,
} from "@/components/shared/first-view/card-extras";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import {
  GLANCE_NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import type { Provenance } from "@/components/shared/provenance";
import type { AaveFamilyLife } from "@/lib/aave-family/last-life";
import { formatDate } from "@/lib/date";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import {
  AAVE_FAMILY_STATUS_WORD,
  type AaveFamilyFirstViewWords,
  type AaveFamilyLastLifeWords,
} from "@/lib/aave-family/first-view-words";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "a family's overview: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope";

/** What the overview reads of the live Pool read (getUserAccountData). */
export interface AaveFamilyAccountRead {
  /** Null where a read it needs did not answer. */
  totalCollateralUsd: number | null;
  totalDebtUsd: number | null;
  /** A fraction (0.825). */
  avgLiquidationThreshold: number;
  blockNumber: number;
  /** The block's time, where the answer names it (`blockTimeOf`). */
  head?: { blockTime: number } | null;
  blockTimestamp?: number | null;
  stored?: unknown;
}

interface AccountProps {
  card: PositionCardSlots;
  hook: string;
  noun: string;
  /** The open heads whose side the balances state as nothing, by id. */
  empty: readonly string[];
  protocol: { icon: string; name: string };
  /** Null until the page's Pool read lands. */
  chain: AaveFamilyAccountRead | null;
  /** The sides with an asset that has no price, which the read's totals leave
   *  out. */
  unpriced?: { held: boolean; owed: boolean };
  /** What was read, where the page's balances are its events' and can fall
   *  behind it ("The Pool"): a side the read no longer finds is said. */
  reader?: string;
  /** The debts the read finds that the events do not show, with receipts. */
  unlisted?: NonNullable<Parameters<typeof cardFirstViewSlots>[0]["live"]>["unlisted"];
  /** How many debts the account has, those included. */
  debts?: number;
  /** Why a figure the read answered for has no value. */
  why?: Parameters<typeof cardFirstViewSlots>[0]["why"];
  /** A read the glance's sides need, beside `chain`, ended with no answer. */
  unread?: boolean;
  /** The receipt of the liquidation threshold the glance marks, listed under
   *  its tip (`words.glanceLimit`); absent, the tip has words alone. */
  limitInfo?: Provenance;
  /** The open account's figures, in order. */
  figures: CardFigure[];
  /** The account's first event, where `life` is null and the page still knows
   *  its date (unix seconds). */
  openedAt?: number | null;
  /** Unix seconds of its newest event. */
  lastEventAt?: number;
  /** The status is Liquidated. */
  liquidated: boolean;
  /** How many times it was liquidated, and when, oldest first, as far as the
   *  page knows. */
  liquidationCount?: number;
  liquidations?: readonly { at: number }[];
  /** No supply of the open account backs borrowing: its first head is what it
   *  supplies, and the summary says so. */
  suppliedOnly?: boolean;
  /** The live read found debt and no supply behind it. */
  noCollateral?: boolean;
  /** A line under the summary. */
  note?: ReactNode;
  priceAssets: LatestPriceAsset[];
  /** Set on a closed position: its closing block, where `priceAssets` stood. */
  pricesAt?: PricesAt;
  /** `priceAssets` are still being read. */
  pricesPending?: boolean;
  menu: ReactNode;
  /** The map row, on an overview that draws one. */
  map?: ReactNode;
  /** The card's closed heads, where they are not `peak-supplied` and
   *  `peak-debt` (Compound V2's `peak-collateral`). */
  closedHeadlines?: readonly [string, string];
  /** A closed account's figures (a family whose flows state its lifetime interest). */
  closedFigures?: FirstViewFigure[];
  /** Panel rows that open under a headline's press, by the head's id, beside
   *  the supplies that back no borrowing. */
  besides?: Partial<Record<string, readonly string[]>>;
  /** Each headline's amount as the summary says it, by the head's id, where
   *  the headline leaves its asset to an icon. */
  said?: Readonly<Record<string, ReactNode>>;
  /** The assets of an open side with no amount read, by the head's id. */
  unreadAssets?: Readonly<Record<string, readonly string[]>>;
  /** False where the closed account never borrowed: its summary names no
   *  debt (`words.ended.closedNoDebt`). */
  borrowedAtPeak?: boolean;
  /** The open account's heads that lead, where they are not `collateral` and
   *  `debt` (Aave V4's `supplied` on a position that owes nothing). */
  openHeadlines?: readonly [string, string];
  /** A closed side's peak has no figure: the summary names no peak. */
  peakUnpriced?: boolean;
}

/** An overview told by the account's last life. */
export interface AaveFamilyFirstViewProps extends AccountProps {
  words: AaveFamilyFirstViewWords & AaveFamilyLastLifeWords;
  /** A closed account's last life; null while the whole history is not read. */
  life: AaveFamilyLife | null;
}

/** An overview whose family words its last life after the slots are built
 *  (`ctokenOverviewSlots`): the card's date and the plain ended words stand. */
export interface AaveFamilySlotsProps extends AccountProps {
  words: AaveFamilyFirstViewWords;
  life?: undefined;
  /** The day the account closed, as its sentence says it (`endedOn`). */
  closedOn: (day: string) => ReactNode;
}

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** The sides with a reserve the market's oracle gives no price, which the
 *  Pool's totals leave out. A price read that failed (no block and no price)
 *  says nothing of the oracle, so the totals stand. */
export function aaveFamilyUnpriced(
  v: {
    supplies: readonly { address: string }[];
    borrows: readonly { address: string }[];
    priceByAddress?: Record<string, number>;
    priceBlock?: number | null;
  },
  notCollateral?: ReadonlySet<string> | null,
): { held: boolean; owed: boolean } {
  const prices = v.priceByAddress ?? {};
  const read = v.priceBlock != null || Object.values(prices).some((p) => p > 0);
  const unpriced = (r: { address: string }) => read && !(prices[r.address.toLowerCase()] > 0);
  return {
    held: v.supplies.some((r) => !notCollateral?.has(r.address.toLowerCase()) && unpriced(r)),
    owed: v.borrows.some(unpriced),
  };
}

/** A closed account's figure where the page does not know its lives: its first
 *  event to its last. */
function closedFigures(p: AaveFamilyFirstViewProps): FirstViewFigure[] {
  const { words: w, life, openedAt, lastEventAt: last } = p;
  return !life && openedAt != null && last != null && last >= openedAt
    ? [firstToLastFigure({ from: openedAt, to: last }, { label: w.firstToLast, tip: w.firstToLastTip })]
    : [];
}

/** The day the account closed, and how long it had been open: the day alone
 *  where `closedFigures` states the span of its events. */
const closedOn = (p: AaveFamilyFirstViewProps, day: string): ReactNode =>
  !p.life && closedFigures(p).length > 0
    ? day
    : p.life && p.life.opened > 1
      ? endedOn(day, p.life, p.words.openForLastTip(p.life.opened), LAST_OPENING)
      : endedOn(day, p.life, p.words.openForTip);

/** How a closed account ended, in words: from its last life, else from the
 *  liquidations and the last event the page knows. */
function endedWords(p: AaveFamilyFirstViewProps): { text: string; ended?: number; liquidated?: number } {
  const { words: w, life, lastEventAt } = p;
  if (life) {
    const text = life.endedByLiquidation
      ? w.ended.liquidated
      : life.liquidatedAt != null
        ? w.liquidatedThenClosed
        : w.ended.closed;
    return {
      text: life.opened < 2 ? text : w.sinceReopened(text),
      ended: life.to,
      liquidated: life.liquidatedAt ?? undefined,
    };
  }
  if (!p.liquidated) return { text: w.ended.closed, ended: lastEventAt };
  const liquidated = p.liquidations?.at(-1)?.at;
  const text =
    liquidated == null ? w.liquidatedUndated : liquidated === lastEventAt ? w.ended.liquidated : w.liquidatedThenClosed;
  return { text, ended: lastEventAt, liquidated };
}

/** Whether a closed side leads with its assets' icons and no amount, having no
 *  price for them: a sentence cannot say it. */
export const headUnpriced = (card: PositionCardSlots, heads: readonly string[]): boolean =>
  card.heads.some((h) => heads.includes(h.id) && h.list != null && h.state == null);

/** The empty heads of a family whose balances are lists of what each side
 *  holds. An account with no state recorded, or whose balances are held back
 *  (`viewWithoutRead`), has empty lists that say nothing. */
export const emptySides = (v: {
  status: string;
  supplies: readonly unknown[];
  borrows: readonly unknown[];
  figuresHeld?: boolean;
}): string[] =>
  v.status === "unread" || v.figuresHeld
    ? []
    : [...(v.supplies.length === 0 ? ["collateral"] : []), ...(v.borrows.length === 0 ? ["debt"] : [])];

export function aaveFamilyFirstViewSlots(p: AaveFamilyFirstViewProps | AaveFamilySlotsProps): FirstViewSlots | null {
  const { words, chain, said } = p;
  const coll = chain?.totalCollateralUsd ?? null;
  const debt = chain?.totalDebtUsd ?? null;
  const [closedColl, closedDebt] = p.closedHeadlines ?? ["peak-supplied", "peak-debt"];
  const bare = p.liquidated ? words.ended.liquidatedUnread : words.ended.closedUnread;
  const lt = chain && chain.avgLiquidationThreshold > 0 ? chain.avgLiquidationThreshold : null;
  // Only a head that is collateral answers to the read's collateral, and an
  // asset with no price is in neither total.
  const backs = p.card.heads.some((h) => h.id === "collateral" && h.label === CARD_VOCAB.collateral);
  const live =
    p.reader && chain && !p.unread
      ? {
          reader: p.reader,
          block: chain.blockNumber,
          ...(backs && !p.noCollateral && !p.unpriced?.held && coll != null ? { holds: coll > 0 } : {}),
          ...(!p.unpriced?.owed && debt != null ? { owes: debt > 0 } : {}),
          unlisted: p.unlisted,
        }
      : null;
  const slots = cardFirstViewSlots({
    live,
    // A debt the read finds nothing behind has no room and no liquidation
    // price. The rate stands on its own read.
    why: (id) =>
      p.why?.(id) ??
      (id !== "borrow-rate" && chain && !p.unread && !p.unpriced?.held && coll === 0 && (debt ?? 0) > 0
        ? NO_FIGURE_WHY.nothingCounts
        : // The average weighs each debt by its price, and one the events do not
          // show can have none.
          id === "borrow-rate" && p.unlisted?.length && (p.debts ?? 0) > 1
          ? "price unavailable"
          : undefined),
    card: p.card,
    empty: p.empty,
    hook: p.hook,
    noun: p.noun,
    heading: {
      protocol: { icon: p.protocol.icon, text: p.protocol.name, label: p.protocol.name, tip: words.protocolTip },
      market: words.market ? { text: words.market.label, label: words.market.label, tip: words.market.tip } : null,
      // An account has no ID of its own: the wallet above names it.
      id: null,
      menu: p.menu,
    },
    glance: {
      label: words.glance,
      tip: words.glanceTip(lt != null ? pct(lt) : null),
      ...(chain && !p.unread
        ? glanceShare(p.unpriced?.held ? null : coll, p.unpriced?.owed ? null : debt)
        : GLANCE_NOT_READ),
      ...(lt != null && p.limitInfo && words.glanceLimit
        ? { tipFigures: [{ label: words.glanceLimit, value: pct(lt), info: p.limitInfo }] }
        : {}),
      mark: lt,
    },
    headlines: { open: p.openHeadlines ?? ["collateral", "debt"], closed: [closedColl, closedDebt] },
    // The supplies that back no borrowing open under Collateral.
    besides: { collateral: ["not-collateral"], ...p.besides },
    figures: p.figures,
    closedFigures: p.closedFigures ?? (p.life === undefined ? [] : closedFigures(p)),
    ...(p.life === undefined ? {} : { endedAt: p.liquidated ? p.liquidations?.at(-1)?.at : p.life?.to }),
    outcomeLabel: words.outcome,
    liquidated: p.liquidated,
    endedSummary: ({ coll, debt, ended, liquidated }) => {
      const how = p.life === undefined ? null : endedWords(p);
      const day = (at: number | undefined) => (at ? formatDate(at) : "—");
      return fillNodes(
        how?.text ??
          (p.peakUnpriced && bare
            ? bare
            : liquidated
              ? words.ended.liquidated
              : p.borrowedAtPeak === false && words.ended.closedNoDebt
                ? words.ended.closedNoDebt
                : words.ended.closed),
        {
          ended: p.life === undefined ? p.closedOn(ended ?? "—") : closedOn(p, day(how?.ended)),
          liquidated: day(how?.liquidated),
          supplied: said?.[closedColl] ?? coll,
          debt: said?.[closedDebt] ?? debt,
        },
        "the Aave family overview's summary",
      );
    },
    foot: {
      readBlock: chain?.blockNumber ?? null,
      readAt: blockTimeOf(chain),
      prices: {
        assets: p.priceAssets,
        pending: p.pricesPending,
        subject: p.noun,
        ...(p.pricesAt ? { at: p.pricesAt } : {}),
      },
    },
  });
  return slots && said
    ? {
        ...slots,
        headlines: slots.headlines.map((h) => ({
          ...h,
          ...(said[h.hook] ? { said: said[h.hook] } : {}),
          ...(p.unreadAssets?.[h.hook]?.length ? { unreadAssets: p.unreadAssets[h.hook] } : {}),
        })),
      }
    : slots;
}

export function AaveFamilyFirstView(props: AaveFamilyFirstViewProps) {
  const slots = aaveFamilyFirstViewSlots(props);
  if (!slots) return null;
  const { words, suppliedOnly, map, liquidations, life } = props;
  const open = props.card.outcome == null;
  const bare = open && props.noCollateral === true && words.noCollateral != null;
  const count = props.liquidationCount ?? 0;
  const liquidated = liquidationNote(
    // The page does not read whether a liquidation left the account owing.
    {
      open,
      owes: true,
      everLiquidated: count > 0,
      liquidationCount: count,
      liquidations,
      outcomeLiquidated: props.liquidated ?? false,
    },
    life,
    words,
  );
  const note =
    props.note || liquidated ? (
      <>
        {props.note}
        {liquidated && (
          <p className="text-sm text-ink-body" data-aave-liquidation-note="">
            {liquidated}
          </p>
        )}
      </>
    ) : undefined;
  const summary =
    suppliedOnly && !props.unlisted?.length
      ? fillNodes(
          words.suppliedOnly,
          { supplied: slots.headlines[0]?.value ?? "—" },
          "the Aave family overview's summary",
        )
      : bare
        ? fillNodes(
            words.noCollateral!,
            { debt: slots.headlines[1]?.said ?? slots.headlines[1]?.value ?? "—" },
            "the Aave family overview's summary",
          )
        : slots.summary;
  // A side with no figure stays out of the summary, and one the closed account
  // never held says so.
  const headlines = slots.headlines.map((h) =>
    h.value !== "—" || h.pending ? h : open ? { ...h, unavailable: true as const } : { ...h, value: "None" },
  );
  return <FirstViewWithReceipts slots={{ ...slots, headlines, summary, note, map: map ?? null }} />;
}

/** The rows of the page's ⋯ menu (`FirstViewMenuRows`): the position's status
 *  and save, and the page's link. An account has no ID, the wallet and the
 *  market name it, except on Dolomite, where a wallet numbers its accounts. */
export function AaveFamilyHeadingMenuRows({
  status,
  id = null,
  ...rest
}: { status: keyof typeof AAVE_FAMILY_STATUS_WORD; id?: Parameters<typeof FirstViewMenuRows>[0]["id"] } & Pick<
  Parameters<typeof FirstViewMenuRows>[0],
  "noun" | "wallet" | "pagePath" | "identityText" | "name"
>) {
  return (
    <FirstViewMenuRows
      {...rest}
      id={id}
      status={{
        key: status,
        word: AAVE_FAMILY_STATUS_WORD[status],
        tone: status === "open" ? "live" : status === "liquidated" ? "danger" : "muted",
      }}
    />
  );
}
