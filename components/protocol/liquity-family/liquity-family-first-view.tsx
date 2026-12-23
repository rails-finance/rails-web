"use client";

// The Liquity family's position overview (the shared first view,
// components/shared/first-view/) for the deployments whose Trove card is
// the family's: the Liquity V2 forks (liquity-fork-first-view.tsx) and
// Liquity V1 (liquity-v1-first-view.tsx). Each hands its card's slots, its
// names and the glance's three numbers; the slots come from the card
// (`firstViewFromCard`), so every figure keeps the card's receipt. The map
// is the position page's Map tab, so the overview draws no map row.

import type { ReactNode } from "react";
import { FirstView } from "@/components/shared/first-view/first-view";
import { firstViewFromCard, type FirstViewOutcome, type FirstViewSlots } from "@/components/shared/first-view/slots";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import type { FamilyFirstViewWords } from "@/lib/liquity/family-first-view-words";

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
  if (ended) {
    // A closed Trove's peaks stand in the muted ink, and the summary says
    // how it ended.
    const at = card.outcome?.dates?.[0]?.at;
    return {
      ...slots,
      headlines: slots.headlines.map((h) => ({ ...h, muted: true })),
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
  return { ...slots, headlines, figures };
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
