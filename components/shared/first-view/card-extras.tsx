"use client";

// What a family's overview adds to `firstViewFromCard` (./slots.ts) when it
// builds from its position card: the figures in a fixed order with "—"
// where the page has not read a row, and a closed card's outcome in the
// glance's place; and the first view inside its receipts scope.

import type { PositionCardSlots } from "@/components/shared/position-card";
import type { ReactNode } from "react";
import {
  firstViewFromCard,
  type FirstViewFigure,
  type FirstViewFromCard,
  type FirstViewGlance,
  type FirstViewOutcome,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { FirstView } from "@/components/shared/first-view/first-view";
import {
  Prov,
  ProvReceiptsScope,
  useReceiptRegistry,
  type ProvInput,
  type Provenance,
} from "@/components/shared/provenance";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { formatDate } from "@/lib/date";
import { pricedAtText } from "@/lib/shared/against-holding";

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
export function outcomeFromCard(card: PositionCardSlots, label: string, endedAt?: number): FirstViewOutcome | null {
  if (card.surface !== "detail" || !card.outcome || !card.status) return null;
  const at = endedAt ?? card.outcome.dates?.[0]?.at;
  return {
    label,
    word: card.outcome.word,
    tip: card.outcome.tip,
    date: at ? formatDate(at) : null,
    tone: card.status.tone,
  };
}

/** How long, on one scale: days to 90, months to two years, then years. */
export function spanWords(seconds: number): string {
  const days = Math.max(0, Math.round(seconds / 86400));
  if (days < 90) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} months`;
  return `${(days / 365.25).toFixed(1)} years`;
}

type Life = { from: number; to: number | null };

const dateRow = (label: string, at: number | null): ProvInput => ({
  label,
  value: at != null ? pricedAtText(at) : "—",
  kind: "chain",
  pclass: "indexed",
});

/** The figure is `spanWords`: whole days up to 90, then months of 30.44 days
 *  up to 24, then years of 365.25. */
const SPAN_NOTE = "Whole days up to 90, months of 30.44 days up to two years, then years of 365.25 days.";

const openForProv = (lives: readonly Life[]): Provenance => {
  const one = lives.length === 1;
  return {
    kind: "derived",
    via: one ? "from the dates of the position's opening and end" : "added up across the position's events",
    summary: one
      ? `Open for. The time from the position's opening to the event that left it holding nothing. ${SPAN_NOTE}`
      : `Open for. The time from each opening of the position to the event that left it holding nothing, added up over its lives. ${SPAN_NOTE}`,
    formula: one ? "emptied − opened" : "Σ (emptied − opened)",
    inputs: lives.flatMap((l, i) => {
      const nth = one ? "" : ` (life ${i + 1})`;
      return [dateRow(`opened${nth}`, l.from), dateRow(`emptied${nth}`, l.to)];
    }),
  };
};

/** A closed position's "Open for": its lives (`to` null while open) added
 *  up; "—" with `unread` while the page has not read its whole history. */
export function openForFigure(
  lives: readonly Life[] | null,
  words: { label: string; tip: string; unread: string },
): FirstViewFigure {
  if (!lives) return { label: words.label, value: "—", tip: words.unread };
  const open = lives.reduce((t, l) => t + Math.max(0, (l.to ?? l.from) - l.from), 0);
  return { label: words.label, value: <Prov info={openForProv(lives)}>{spanWords(open)}</Prov>, tip: words.tip };
}

const firstToLastProv = (span: { from: number; to: number }): Provenance => ({
  kind: "derived",
  via: "from the dates of the position's first and last events",
  summary: `First to last event. The time from the position's first event to its last. Any time it stood empty in between is included. ${SPAN_NOTE}`,
  formula: "last event − first event",
  inputs: [dateRow("first event", span.from), dateRow("last event", span.to)],
});

/** The first event to the last, where a closed position's lives are not known. */
export function firstToLastFigure(
  span: { from: number; to: number },
  words: { label: string; tip: string },
): FirstViewFigure {
  return {
    label: words.label,
    value: <Prov info={firstToLastProv(span)}>{spanWords(span.to - span.from)}</Prov>,
    tip: words.tip,
  };
}

/** What a family hands `cardFirstViewSlots` beside its card. */
export interface CardFirstViewSpec {
  card: PositionCardSlots;
  hook: string;
  noun: string;
  heading: FirstViewFromCard["heading"];
  /** The open position's glance; dropped for a closed position or one with
   *  no debt. */
  glance: FirstViewGlance | null;
  /** The card's heads that lead, open and closed: the collateral's first,
   *  the debt's second. */
  headlines: { open: readonly [string, string]; closed: readonly [string, string] };
  /** The open position's figures, in order. */
  figures: readonly CardFigure[];
  /** The card's panel rows that belong to a headline's side, by the head's
   *  id, drawn after its assets in the dropdown its press opens ("Supplied,
   *  not collateral" under Collateral). */
  besides?: FirstViewFromCard["besides"];
  /** The position owes nothing, where the card states a zero debt; unset,
   *  a debt head with no value says so. */
  noDebt?: boolean;
  /** A closed position's figures, its lifetime facts. */
  closedFigures: FirstViewFigure[];
  outcomeLabel: string;
  /** The position ended in a liquidation: the family's status says so. */
  liquidated: boolean;
  /** Unix seconds of the row that emptied the position, where the page's
   *  replay found it; otherwise the card's outcome date stands. */
  endedAt?: number;
  /** A closed position's summary, from its peaks as the headlines state
   *  them and the day it ended. */
  endedSummary: (s: { coll: ReactNode; debt: ReactNode; ended: string | null; liquidated: boolean }) => ReactNode;
  foot: FirstViewFromCard["foot"];
}

/** A family's overview from its card: the amounts lead, the figures follow
 *  in order with "—" where unread; a position with no debt drops the debt
 *  side, the glance and the debt's figures; a closed one shows its outcome
 *  in the glance's place, its peaks muted, its lifetime figures and how it
 *  ended. The map is the page's Map tab. */
export function cardFirstViewSlots(spec: CardFirstViewSpec): FirstViewSlots | null {
  const { card } = spec;
  if (card.surface !== "detail") return null;
  const ended = card.outcome != null;
  const [collHead, debtHead] = spec.headlines.open;
  const noDebt = !ended && (spec.noDebt ?? !card.heads.some((h) => h.id === debtHead && h.value != null));
  const figures = noDebt ? spec.figures.filter((f) => !f.debt) : spec.figures;
  const slots = firstViewFromCard(card, {
    hook: spec.hook,
    noun: spec.noun,
    heading: spec.heading,
    glance: ended || noDebt ? null : spec.glance,
    outcome: ended ? outcomeFromCard(card, spec.outcomeLabel, spec.endedAt) : null,
    headlines: ended ? [...spec.headlines.closed] : noDebt ? [collHead] : [collHead, debtHead],
    figures: ended ? [] : cardFigureIds(figures),
    ...(spec.besides && !ended ? { besides: spec.besides } : {}),
    map: null,
    foot: spec.foot,
  });
  if (!ended) return { ...slots, figures: cardFigures(card, slots, figures) };
  const [coll, debt] = slots.headlines;
  const at = spec.endedAt ?? card.outcome?.dates?.[0]?.at;
  return {
    ...slots,
    headlines: slots.headlines.map((h) => ({ ...h, muted: true })),
    figures: spec.closedFigures,
    summary: spec.endedSummary({
      coll: coll?.said ?? coll?.value ?? "—",
      debt: debt?.said ?? debt?.value ?? "—",
      ended: at ? formatDate(at) : null,
      liquidated: spec.liquidated,
    }),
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

/** A position's liquidations as one line under the summary, where the
 *  figures do not tell them: an open position's, and a closed one's before
 *  its last life (`life.from`; the overview's status and figures are the last
 *  life's). Null where there is nothing to say. */
export function liquidationNote(
  p: {
    open: boolean;
    owes: boolean;
    everLiquidated: boolean;
    liquidationCount: number;
    liquidations?: readonly { at: number }[];
    /** Whether the outcome reads Liquidated. Given, a closed position whose
     *  lives are not known has its liquidations told here where the outcome
     *  does not tell them. */
    outcomeLiquidated?: boolean;
  },
  life: { from: number } | null,
  words: {
    endedBorrowing: (date: string) => string;
    liquidatedOn: (date: string) => string;
    liquidatedTimes: (n: number) => string;
    liquidatedBefore: (date: string) => string;
  },
): string | null {
  if (!p.everLiquidated) return null;
  const dates = (p.liquidations ?? []).map((l) => l.at);
  const last = dates.at(-1);
  if (p.open) {
    if (last == null) return words.liquidatedTimes(Math.max(1, p.liquidationCount));
    return p.owes ? words.liquidatedOn(formatDate(last)) : words.endedBorrowing(formatDate(last));
  }
  // Closed: a liquidation inside the last life is the outcome's.
  if (!life) return p.outcomeLiquidated === false ? words.liquidatedTimes(Math.max(1, p.liquidationCount)) : null;
  const earlier = dates.filter((at) => at < life.from).at(-1);
  return earlier != null ? words.liquidatedBefore(formatDate(earlier)) : null;
}

/** A closed overview's peaks and summary while the life they are told by is
 *  still being read: bars in their places (the summary's two lines, as a
 *  closed summary wraps), so whole-history peaks never stand in for a last
 *  life's, and little moves when the life lands. */
export function lifePending(slots: FirstViewSlots): Pick<FirstViewSlots, "headlines" | "summary"> {
  return {
    headlines: slots.headlines.map((h) => ({ ...h, value: null, pending: true })),
    summary: (
      <span className="block" data-first-view-pending="">
        <SkeletonBar width="100%" height={28} className="flex" />
        <SkeletonBar width="60%" height={28} className="flex" />
      </span>
    ),
  };
}

/** A closed overview's peaks and summary where the read ended without its
 *  history: whether the account emptied and started again is not known, so
 *  each peak is "—" with `tip` and `summary` names none. */
export function lifeUnread(
  slots: FirstViewSlots,
  summary: ReactNode,
  tip: string,
): Pick<FirstViewSlots, "headlines" | "summary"> {
  return {
    headlines: slots.headlines.map(({ hook, label }) => ({ hook, label, value: "—", tip, muted: true })),
    summary,
  };
}
