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
  openForFigure,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import { FirstViewMenuRows } from "@/components/shared/first-view/menu-rows";
import type { FirstViewFigure, FirstViewSlots } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { AAVE_FAMILY_STATUS_WORD, type AaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";

// check:prov reads this.
const PROV_EXEMPT =
  "a family's overview: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope";

/** What the overview reads of the live Pool read (getUserAccountData). */
export interface AaveFamilyAccountRead {
  totalCollateralUsd: number;
  totalDebtUsd: number;
  /** A fraction (0.825). */
  avgLiquidationThreshold: number;
  blockNumber: number;
}

export interface AaveFamilyFirstViewProps {
  card: PositionCardSlots;
  words: AaveFamilyFirstViewWords;
  hook: string;
  noun: string;
  protocol: { icon: string; name: string };
  /** Null until the page's Pool read lands. */
  chain: AaveFamilyAccountRead | null;
  /** The open account's figures, in order. */
  figures: CardFigure[];
  /** The account's lives, oldest first (`to` null while open); null while
   *  the whole history is not read. */
  lives: readonly { from: number; to: number | null }[] | null;
  /** The account's first event, where `lives` is null and the page still knows
   *  its date (unix seconds). */
  openedAt?: number | null;
  /** The account ended in a liquidation. */
  liquidated: boolean;
  /** No supply of the open account backs borrowing: its first head is what it
   *  supplies, and the summary says so. */
  suppliedOnly?: boolean;
  /** A line under the summary. */
  note?: ReactNode;
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
  /** The map row, on an overview that draws one. */
  map?: ReactNode;
  /** The card's closed heads, where they are not `peak-supplied` and
   *  `peak-debt` (Compound V2's `peak-collateral`). */
  closedHeadlines?: readonly [string, string];
  /** A closed account's figures, in place of how long it was open and how
   *  many times (a family whose flows state its lifetime interest). */
  closedFigures?: FirstViewFigure[];
  /** Panel rows that open under a headline's press, by the head's id, beside
   *  the supplies that back no borrowing. */
  besides?: Partial<Record<string, readonly string[]>>;
  /** Each headline's amount as the summary says it, by the head's id, where
   *  the headline leaves its asset to an icon. */
  said?: Readonly<Record<string, ReactNode>>;
  /** False where the closed account never borrowed: its summary names no
   *  debt (`words.ended.closedNoDebt`). */
  borrowedAtPeak?: boolean;
}

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

const livesProv: Provenance = {
  kind: "derived",
  via: "counted across the account's events",
  summary: "Times opened. How many times the account started from nothing, counted across its events.",
  formula: "count(lives)",
};

/** A closed account's figures: how long it was open and, where it emptied
 *  and started again, how many times. */
function closedFigures(p: AaveFamilyFirstViewProps): FirstViewFigure[] {
  const w = p.words;
  const closedAt = p.card.outcome?.dates?.[0]?.at;
  return [
    !p.lives && p.openedAt != null && closedAt != null && closedAt >= p.openedAt
      ? firstToLastFigure({ from: p.openedAt, to: closedAt }, { label: w.firstToLast, tip: w.firstToLastTip })
      : openForFigure(p.lives, { label: w.openFor, tip: w.openForTip, unread: w.unread }),
    ...(p.lives && p.lives.length > 1
      ? [
          {
            label: w.lives,
            value: (
              <Prov info={livesProv} value={String(p.lives.length)}>
                {p.lives.length}
              </Prov>
            ),
            tip: w.livesTip,
          },
        ]
      : []),
  ];
}

export function aaveFamilyFirstViewSlots(p: AaveFamilyFirstViewProps): FirstViewSlots | null {
  const { words, chain, said } = p;
  const [closedColl, closedDebt] = p.closedHeadlines ?? ["peak-supplied", "peak-debt"];
  const coll = chain?.totalCollateralUsd ?? null;
  const debt = chain?.totalDebtUsd ?? null;
  const lt = chain && chain.avgLiquidationThreshold > 0 ? chain.avgLiquidationThreshold : null;
  const slots = cardFirstViewSlots({
    card: p.card,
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
      share: coll != null && coll > 0 && debt != null ? Math.min(1, Math.max(0, debt / coll)) : null,
      mark: lt,
    },
    headlines: { open: ["collateral", "debt"], closed: [closedColl, closedDebt] },
    // The supplies that back no borrowing open under Collateral.
    besides: { collateral: ["not-collateral"], ...p.besides },
    figures: p.figures,
    closedFigures: p.closedFigures ?? closedFigures(p),
    outcomeLabel: words.outcome,
    liquidated: p.liquidated,
    endedSummary: ({ coll, debt, ended, liquidated }) =>
      fillNodes(
        liquidated
          ? words.ended.liquidated
          : p.borrowedAtPeak === false && words.ended.closedNoDebt
            ? words.ended.closedNoDebt
            : words.ended.closed,
        { ended: ended ?? "—", supplied: said?.[closedColl] ?? coll, debt: said?.[closedDebt] ?? debt },
        "the Aave family overview's summary",
      ),
    foot: { readBlock: chain?.blockNumber ?? null, prices: { assets: p.priceAssets, subject: p.noun } },
  });
  return slots && said
    ? { ...slots, headlines: slots.headlines.map((h) => (said[h.hook] ? { ...h, said: said[h.hook] } : h)) }
    : slots;
}

export function AaveFamilyFirstView(props: AaveFamilyFirstViewProps) {
  const slots = aaveFamilyFirstViewSlots(props);
  if (!slots) return null;
  const { words, suppliedOnly, note, map } = props;
  const summary = suppliedOnly
    ? fillNodes(
        words.suppliedOnly,
        { supplied: slots.headlines[0]?.value ?? "—" },
        "the Aave family overview's summary",
      )
    : slots.summary;
  return <FirstViewWithReceipts slots={{ ...slots, summary, note, map: map ?? null }} />;
}

/** The rows of the page's ⋯ menu (`FirstViewMenuRows`): the position's status
 *  and save, and the page's link. An account has no ID: the wallet and the
 *  market name it. */
export function AaveFamilyHeadingMenuRows({
  status,
  ...rest
}: { status: keyof typeof AAVE_FAMILY_STATUS_WORD } & Pick<
  Parameters<typeof FirstViewMenuRows>[0],
  "noun" | "wallet" | "pagePath" | "identityText" | "name"
>) {
  return (
    <FirstViewMenuRows
      {...rest}
      id={null}
      status={{
        key: status,
        word: AAVE_FAMILY_STATUS_WORD[status],
        tone: status === "open" ? "live" : status === "liquidated" ? "danger" : "muted",
      }}
    />
  );
}
