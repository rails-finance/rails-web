"use client";

// What a family's overview adds to `firstViewFromCard` (./slots.ts) when it
// builds from its position card: the figures in a fixed order with "—"
// where the page has not read a row, and a closed card's outcome in the
// glance's place; and the first view inside its receipts scope.

import type { PositionCardSlots } from "@/components/shared/position-card";
import type { FirstViewFigure, FirstViewOutcome, FirstViewSlots } from "@/components/shared/first-view/slots";
import { FirstView } from "@/components/shared/first-view/first-view";
import { ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";

/** A figure the overview states: the card's head or panel row by its id,
 *  or the first of several the card draws one of ("liquidates-at" or
 *  "liquidates-on-drop"), and the label it carries while the row is not
 *  read. */
export interface CardFigure {
  id: string | readonly string[];
  label: string;
  /** Says something only about a debt: left out where the position has
   *  none. */
  debt?: boolean;
}

/** The ids to hand `firstViewFromCard` for `wanted`. */
export const cardFigureIds = (wanted: readonly CardFigure[]): string[] =>
  wanted.flatMap((f) => (typeof f.id === "string" ? [f.id] : [...f.id]));

/** The overview's figures in `wanted`'s order, a row the card does not hold
 *  keeping its place with "—". `slots` was built with `figures` set to
 *  `wanted`'s ids: `firstViewFromCard` keeps their order and drops the
 *  missing ones (`cardFigureIds`). */
export function cardFigures(
  card: PositionCardSlots,
  slots: FirstViewSlots,
  wanted: readonly CardFigure[],
): FirstViewFigure[] {
  if (card.surface !== "detail") return slots.figures;
  const present = new Set([...card.heads.map((h) => h.id), ...(card.panel ?? []).flat().map((r) => r.id)]);
  let k = 0;
  return wanted.map((f) => {
    const ids = typeof f.id === "string" ? [f.id] : f.id;
    const held = ids.filter((id) => present.has(id)).length;
    if (held === 0) return { label: f.label, value: "—" };
    const figure = slots.figures[k];
    k += held;
    return figure;
  });
}

/** A closed card's outcome in the glance's place: its word, the day it
 *  ended, and the status tag's tone. Null for a live position. */
export function outcomeFromCard(card: PositionCardSlots, label: string): FirstViewOutcome | null {
  if (card.surface !== "detail" || !card.outcome || !card.status) return null;
  const at = card.outcome.dates?.[0]?.at;
  return {
    label,
    word: card.outcome.word,
    tip: card.outcome.tip,
    date: at ? formatDate(at) : null,
    tone: card.status.tone,
  };
}

/** The first view with the card's receipts gathered for the inspector. */
export function FirstViewWithReceipts({ slots }: { slots: FirstViewSlots | null }) {
  const registry = useReceiptRegistry();
  if (!slots) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <FirstView slots={slots} />
    </ProvReceiptsScope>
  );
}
