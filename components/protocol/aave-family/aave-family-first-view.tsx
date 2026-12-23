"use client";

// The Aave family's position overview (the shared first view) for a pooled
// lending account: SparkLend's, and Aave V3's once its overview moves here.
// Built from the deployment's card slots (`firstViewFromCard`), so each
// figure keeps the card's receipt; the glance's sides and its threshold mark
// come from the page's live Pool read. A closed account shows its outcome,
// its peaks and how long it was open; the map is the page's Map tab.

import type { ReactNode } from "react";
import {
  cardFigureIds,
  cardFigures,
  FirstViewWithReceipts,
  outcomeFromCard,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import { firstViewFromCard, type FirstViewFigure, type FirstViewSlots } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { fillNodes } from "@/lib/liquity/trove-nodes";
import type { AaveFamilyFirstViewWords } from "@/lib/aave-family/first-view-words";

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
  priceAssets: LatestPriceAsset[];
  menu: ReactNode;
  /** The map row, on an overview that draws one. */
  map?: ReactNode;
}

const pct = (v: number) => `${(v * 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** How long, on one scale: days to 90, months to two years, then years. */
function span(seconds: number): string {
  const days = Math.max(0, Math.round(seconds / 86400));
  if (days < 90) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} months`;
  return `${(days / 365.25).toFixed(1)} years`;
}

const openForProv: Provenance = {
  kind: "derived",
  via: "added up across the account's events",
  summary:
    "Open for. The time from each of the account's openings to the event that left it holding nothing, added up over its lives.",
  formula: "Σ (emptied − opened)",
};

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
  if (!p.lives) return [{ label: w.openFor, value: "—", tip: w.unread }];
  const open = p.lives.reduce((t, l) => t + Math.max(0, (l.to ?? l.from) - l.from), 0);
  return [
    { label: w.openFor, value: <Prov info={openForProv}>{span(open)}</Prov>, tip: w.openForTip },
    ...(p.lives.length > 1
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
  const { card, words, chain } = p;
  if (card.surface !== "detail") return null;
  const ended = card.outcome != null;
  const coll = chain?.totalCollateralUsd ?? null;
  const debt = chain?.totalDebtUsd ?? null;
  const lt = chain && chain.avgLiquidationThreshold > 0 ? chain.avgLiquidationThreshold : null;
  // A position with no debt drops the debt side, the glance and the
  // figures that speak of a debt.
  const noDebt = !ended && !card.heads.some((h) => h.id === "debt" && h.value != null);
  const figures = noDebt ? p.figures.filter((f) => !f.debt) : p.figures;
  const slots = firstViewFromCard(card, {
    hook: p.hook,
    noun: p.noun,
    heading: {
      protocol: { icon: p.protocol.icon, text: p.protocol.name, label: p.protocol.name, tip: words.protocolTip },
      market: words.market ? { text: words.market.label, label: words.market.label, tip: words.market.tip } : null,
      // An account has no ID of its own: the wallet above names it.
      id: null,
      menu: p.menu,
    },
    // A position with no debt draws its collateral alone, the track
    // undimmed; a closed one its outcome.
    glance:
      ended || noDebt
        ? null
        : {
            label: words.glance,
            tip: words.glanceTip(lt != null ? pct(lt) : null),
            share: coll != null && coll > 0 && debt != null ? Math.min(1, Math.max(0, debt / coll)) : null,
            mark: lt,
          },
    outcome: ended ? outcomeFromCard(card, words.outcome) : null,
    headlines: ended ? ["peak-supplied", "peak-debt"] : noDebt ? ["collateral"] : ["collateral", "debt"],
    figures: ended ? [] : cardFigureIds(figures),
    map: p.map ?? null,
    foot: { readBlock: chain?.blockNumber ?? null, prices: { assets: p.priceAssets, subject: p.noun } },
  });
  if (ended) {
    const [supplied, owed] = slots.headlines;
    const at = card.outcome?.dates?.[0]?.at;
    return {
      ...slots,
      headlines: slots.headlines.map((h) => ({ ...h, muted: true })),
      figures: closedFigures(p),
      summary: fillNodes(
        card.status?.tone === "danger" ? words.ended.liquidated : words.ended.closed,
        { ended: at ? formatDate(at) : "—", supplied: supplied?.value ?? "—", debt: owed?.value ?? "—" },
        "the Aave family overview's summary",
      ),
    };
  }
  return { ...slots, figures: cardFigures(card, slots, figures) };
}

export function AaveFamilyFirstView(props: AaveFamilyFirstViewProps) {
  return <FirstViewWithReceipts slots={aaveFamilyFirstViewSlots(props)} />;
}
