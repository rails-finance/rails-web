"use client";

// What a family's overview adds to `firstViewFromCard` (./slots.ts) when it
// builds from its position card: the figures in a fixed order with "—"
// where the page has not read a row, and a closed card's outcome in the
// glance's place; and the first view inside its receipts scope.

import type { PositionCardSlots } from "@/components/shared/position-card";
import type { ReactNode } from "react";
import {
  firstViewFromCard,
  NOT_READ,
  type FirstViewFigure,
  type FirstViewFromCard,
  type FirstViewGlance,
  type FirstViewHeadline,
  type FirstViewOutcome,
  type FirstViewSlots,
} from "@/components/shared/first-view/slots";
import { liveDiffers, type LiveSides } from "@/components/shared/first-view/live-differs";
import { unavailableWords } from "@/components/shared/position-card-panel";
import { FirstView } from "@/components/shared/first-view/first-view";
import {
  Prov,
  ProvNote,
  ProvReceiptsScope,
  useReceiptRegistry,
  type ProvInput,
  type Provenance,
} from "@/components/shared/provenance";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { formatDate } from "@/lib/date";
import { SHELL_NOTES, spanNote } from "@/lib/shared/shell-notes";
import { pricedAtText } from "@/lib/shared/against-holding";
import type { LiquidationWords } from "@/lib/shared/liquidation-words";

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
  /** Needs no price, so a missing price is not why it has no value (a rate,
   *  a band). */
  unpriced?: boolean;
  /** With no value it keeps its "—": the card's row gives the reason in its
   *  tip. */
  tipSays?: boolean;
  /** A quiet line under its value, and what the figure's tip adds of it. */
  under?: ReactNode;
  underTip?: string;
}

/** Why a figure the read answered for has no value, in the figure's place. */
export const NO_FIGURE_WHY = {
  noDebt: "no debt",
  /** Its collateral counts for nothing toward the borrowing limit. */
  nothingCounts: "no collateral counts",
  pastLine: "past the line now",
  shutDown: "branch shut down",
} as const;

/** Why the figures with no value have none. */
export interface FigureWhys {
  /** The glance's reason: the read, or a price, that both rest on. */
  glance?: true | string;
  /** The family's word on one figure, by its id: null where its tip says why
   *  and it keeps its "—", undefined where the family has none. */
  why?: (id: string) => true | string | null | undefined;
  /** The live read disagrees with the balances: the line under them is every
   *  figure's reason. */
  told?: boolean;
}

/** The ids to hand `firstViewFromCard` for `wanted`. */
export const cardFigureIds = (wanted: readonly CardFigure[]): string[] =>
  wanted.flatMap((f) => (typeof f.id === "string" ? [f.id] : [...f.id]));

/** A part of the card is a bar: what it lacks may still come. */
const stillReads = (card: PositionCardSlots): boolean =>
  card.surface === "detail" && [...card.heads, ...(card.panel ?? []).flat()].some((x) => x.pending);

/** The overview's figures in `wanted`'s order, a row the card does not hold
 *  keeping its place. One with no value says why (`whys`): "—" alone tells a
 *  reader nothing. A missing row is a bar while the card still reads. `slots` was built with `figures` set to
 *  `wanted`'s ids: `firstViewFromCard` keeps their order and drops the
 *  missing ones (`cardFigureIds`). */
export function cardFigures(
  card: PositionCardSlots,
  slots: FirstViewSlots,
  wanted: readonly CardFigure[],
  whys: FigureWhys = {},
): FirstViewFigure[] {
  if (card.surface !== "detail") return slots.figures;
  const present = new Set([...card.heads.map((h) => h.id), ...(card.panel ?? []).flat().map((r) => r.id)]);
  const reading = stillReads(card);
  const told = (f: CardFigure, figure: FirstViewFigure): FirstViewFigure => {
    if (figure.value !== "—" || figure.pending || whys.told) return figure;
    const own = [f.id]
      .flat()
      .map((id) => whys.why?.(id))
      .find((w) => w !== undefined);
    if (own === null || (own === undefined && f.tipSays && figure.tip != null)) return figure;
    if (reading && !own) return { ...figure, value: null, pending: true };
    const why = own ?? (whys.glance === true && f.unpriced ? NOT_READ : (whys.glance ?? NOT_READ));
    return { ...figure, value: unavailableWords(why), unavailable: true };
  };
  let k = 0;
  return wanted.map((f) => {
    const ids = typeof f.id === "string" ? [f.id] : f.id;
    const held = ids.filter((id) => present.has(id)).length;
    if (held === 0) return told(f, { label: f.label, value: "—" });
    const figure = slots.figures[k];
    k += held;
    const tip = f.underTip ? [figure.tip, f.underTip].filter(Boolean).join(" ") : figure.tip;
    return told(f, f.under ? { ...figure, tip, under: f.under } : figure);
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
  if (days < 1) return "less than a day";
  if (days < 90) return `${days} ${days === 1 ? "day" : "days"}`;
  const months = Math.round(days / 30.44);
  if (months < 24) return `${months} months`;
  return `${(days / 365.25).toFixed(1)} years`;
}

const dateRow = (label: string, at: number, note?: string): ProvInput => ({
  label,
  value: pricedAtText(at),
  kind: "chain",
  pclass: "indexed",
  ...(note ? { note } : {}),
});

/** The figure is `spanWords`: whole days up to 90, then months of 30.44 days
 *  up to 24, then years of 365.25. */
const SPAN_NOTE = "Whole days up to 90, months of 30.44 days up to two years, then years of 365.25 days.";

/** A lower figure where there is nothing to state an amount of. */
export const NoAmount = () => <span className="text-rb-500">None</span>;

/** The opening a reopened position's days count from (`endedOn`'s `last`). */
export const LAST_OPENING = "it was last opened";

/** How long a closed position had been open, with its receipt: `tip` says which
 *  two events it is counted between. */
export function openSpan({ from, to }: { from: number; to: number }, tip: string): ReactNode {
  const info: Provenance = {
    kind: "derived",
    words: spanNote(tip),
    via: "from the dates of two of the position's events",
    summary: `How long it was open. ${tip} ${SPAN_NOTE}`,
    formula: "emptied − opened",
    inputs: [
      dateRow("opened", from, "the date of the event that opened it"),
      dateRow("emptied", to, "the date of the event that emptied it"),
    ],
  };
  return <Prov info={info}>{spanWords(to - from)}</Prov>;
}

/** The end of the day a position closed: ", after 21 days", or from `last`
 *  where it had an earlier life: ", 21 days after it was last opened". */
export const afterSpan = (span: ReactNode, last: string | false | undefined): ReactNode =>
  last ? (
    <>
      , {span} after {last}
    </>
  ) : (
    <>, after {span}</>
  );

/** The day a position closed, for the sentence that says so, with how long it
 *  had been open: "27 Dec 2026, after 21 days". `last` words the opening the days
 *  count from where the position had an earlier life: "27 Dec 2026, 21 days after
 *  it was last opened". Null `life`, or one with no date: the page has not read
 *  its opening. A life no event ended (`to` null) has the day alone. */
export function endedOn(
  day: ReactNode,
  life: { from: number; to: number | null } | null,
  tip: string,
  last: string | false | undefined = false,
): ReactNode {
  if (!life || life.from <= 0) return <>{day} (opening not read)</>;
  if (life.to == null) return day;
  return (
    <>
      {day}
      {afterSpan(openSpan({ from: life.from, to: life.to }, tip), last)}
    </>
  );
}

const firstToLastProv = (span: { from: number; to: number }): Provenance => ({
  kind: "derived",
  words: SHELL_NOTES.firstToLast,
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
  /** What the live read says of the two sides, where the page's balances are
   *  its events'. Left out on a family whose balances are the read's. */
  live?: LiveSides | null;
  /** Why a figure the read answered for has no value (`FigureWhys.why`). A
   *  family names each such case: one it does not name reads "not read". */
  why?: FigureWhys["why"];
  /** The open heads whose side a stated 0 says holds nothing, by id. A head
   *  with no value that is not here reads "not read". */
  empty: readonly string[];
  /** The position owes nothing, whatever the live read's state; unset, a debt
   *  head in `empty` says so while that read has not failed. */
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

const isBorrowRate = (f: CardFigure) => [f.id].flat().some((id) => id === "borrow-rate" || id === "borrow-apr");

/** A family's overview from its card: the amounts lead, the figures follow
 *  in order, one with no value saying why; a position with no debt drops the debt
 *  side, the glance and the debt's figures; a closed one shows its outcome
 *  in the glance's place, its peaks (near-black, their labels naming them), its lifetime figures and how it
 *  ended. The map is the page's Map tab. */
export function cardFirstViewSlots(spec: CardFirstViewSpec): FirstViewSlots | null {
  const { card } = spec;
  if (card.surface !== "detail") return null;
  const ended = card.outcome != null;
  const [collHead, debtHead] = spec.headlines.open;
  const noDebt = !ended && (spec.noDebt ?? spec.empty.includes(debtHead));
  // A debt the read alone finds has its figures, though no headline.
  const unlisted = !!spec.live?.unlisted?.length;
  const debtless = noDebt && !unlisted;
  // A head that says None states no balance for a read to disagree with.
  const states = (id: string) =>
    card.heads.some((h) => h.id === id && h.value != null && h.value !== "None" && !h.unavailable);
  const reading = card.heads.some((h) => h.pending);
  const differs =
    !spec.live || (reading && !ended)
      ? null
      : ended
        ? // A closed position shows no balance to differ: only a debt is said.
          liveDiffers({ ...spec.live, holds: undefined, owes: undefined }, { holds: false, owes: false })
        : liveDiffers(spec.live, { holds: states(collHead), owes: !noDebt && states(debtHead) });
  // The read finds the debt shown gone: the line under it says so, and the rate
  // of a debt no longer owed has no place in the figures or the summary.
  const repaid = differs?.stale === true && spec.live?.owes === false && !unlisted && states(debtHead);
  const figures = spec.figures.filter((f) => !(debtless && f.debt) && !(repaid && isBorrowRate(f)));
  // With no headline for the debt, the summary says there is none, or that a
  // read that failed leaves it unknown. It says neither where the read finds one.
  // A card with no debt head at all has not stated the debt.
  const unstated = !ended && !noDebt && !reading && !card.heads.some((h) => h.id === debtHead);
  const debtSide = unstated
    ? ("unread" as const)
    : !debtless || spec.live?.owes === true || (spec.noDebt !== true && stillReads(card))
      ? undefined
      : spec.noDebt === true || spec.glance?.unavailable !== NOT_READ
        ? ("none" as const)
        : ("unread" as const);
  const slots = firstViewFromCard(card, {
    ...(differs ? { notice: differs.line } : {}),
    hook: spec.hook,
    noun: spec.noun,
    heading: spec.heading,
    // The bars would weigh balances the read no longer finds.
    glance: ended || debtless || differs?.stale ? null : spec.glance,
    outcome: ended ? outcomeFromCard(card, spec.outcomeLabel, spec.endedAt) : null,
    ...(ended ? {} : { empty: spec.empty }),
    headlines: ended ? [...spec.headlines.closed] : noDebt ? [collHead] : [collHead, debtHead],
    figures: ended ? [] : cardFigureIds(figures),
    ...(spec.besides && !ended ? { besides: spec.besides } : {}),
    map: null,
    foot: spec.foot,
  });
  if (!ended)
    return {
      ...slots,
      ...(differs?.stale ? { past: true } : {}),
      ...(debtSide ? { debt: debtSide } : {}),
      headlines: slots.headlines.map((h) =>
        h.none && h.hook === collHead && spec.live?.holds === true
          ? { ...h, none: false, noticed: true }
          : h.value === "—" && !h.pending && !differs && spec.glance?.unavailable === NOT_READ
            ? stillReads(card)
              ? { ...h, value: null, pending: true }
              : { ...h, none: false, value: NOT_READ, unavailable: true as const }
            : h.value === "—" && !h.pending && !h.unavailable && !differs
              ? h.none
                ? { ...h, value: "None" }
                : { ...h, value: NOT_READ, unavailable: true as const }
              : h,
      ),
      figures: cardFigures(card, slots, figures, {
        glance: spec.glance?.unavailable,
        why: spec.why,
        told: differs?.stale,
      }),
    };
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
    /** How many times in all; null, or 0, where it is not known. */
    liquidationCount: number | null;
    liquidations?: readonly { at: number }[];
    /** Whether the outcome reads Liquidated. Given, a closed position whose
     *  lives are not known has its liquidations told here where the outcome
     *  does not tell them. */
    outcomeLiquidated?: boolean;
  },
  life: { from: number } | null,
  words: LiquidationWords,
): string | null {
  if (!p.everLiquidated) return null;
  const dates = (p.liquidations ?? []).map((l) => l.at);
  const last = dates.at(-1);
  // The index can be a row behind the page's.
  const n = p.liquidationCount ? Math.max(p.liquidationCount, dates.length) : null;
  if (p.open) {
    if (last == null) return n != null ? words.liquidatedTimes(n) : null;
    return (p.owes ? words.liquidatedOn : words.endedBorrowing)(formatDate(last), n);
  }
  // Closed: a liquidation inside the last life is the outcome's.
  if (!life) {
    if (p.outcomeLiquidated !== false) return null;
    if (n != null) return words.liquidatedTimes(n);
    return last != null ? words.liquidatedOn(formatDate(last), null) : null;
  }
  const earlier = dates.filter((at) => at < life.from).at(-1);
  return earlier != null ? words.liquidatedBefore(formatDate(earlier)) : null;
}

/** A closed overview's peaks and summary while the life they are told by is
 *  still being read: bars in their places (the summary's two lines, as a
 *  closed summary wraps), so whole-history peaks never stand in for a last
 *  life's, and little moves when the life lands. The page is not shown until it has
 *  (`life`), where `by` does not say it is a live read. */
export function lifePending(
  slots: FirstViewSlots,
  by: "life" | "" = "life",
): Pick<FirstViewSlots, "headlines" | "summary"> {
  return {
    headlines: slots.headlines.map((h) => ({ ...h, value: null, valueRoom: h.value, pending: true })),
    summary: (
      <span className="block" data-first-view-pending={by}>
        <SkeletonBar width="100%" height={28} className="flex" />
        <SkeletonBar width="60%" height={28} className="flex" />
      </span>
    ),
  };
}

const REOPENED =
  "The balance reached zero and the position was opened again, so this is the highest over its whole history.";

const LAST_OPENED = "The balance had reached zero before, so this is the highest since the position was last opened.";

const allTime = (label: string) => `${label}, all time`;

/** A closed overview's peaks with room for the longest label they can take, so
 *  the one the read brings moves nothing. */
export const roomForAllTime = (headlines: readonly FirstViewHeadline[], drawn = headlines): FirstViewHeadline[] => {
  const labelRoom = headlines.map((h) => allTime(h.label)).reduce((a, b) => (b.length > a.length ? b : a), "");
  return drawn.map((h) => ({ ...h, labelRoom }));
};

/** The peaks of a closed position that emptied and was opened again: the whole
 *  history's, which each label and receipt says. */
export const wholeHistoryPeaks = (headlines: readonly FirstViewHeadline[]) => notedPeaks(headlines, REOPENED, allTime);

/** The same position's peaks since it was last opened: each tip and receipt
 *  says so. */
export const lastLifePeaks = (headlines: readonly FirstViewHeadline[]) => notedPeaks(headlines, LAST_OPENED);

const notedPeaks = (
  headlines: readonly FirstViewHeadline[],
  note: string,
  label = (l: string) => l,
): FirstViewHeadline[] =>
  headlines.map((h) => {
    if (h.value === "—") return h;
    const noted = (x: ReactNode) => (x == null ? x : <ProvNote note={note}>{x}</ProvNote>);
    const part = h.assetsPart;
    const total = part?.peak?.total;
    return {
      ...h,
      label: label(h.label),
      tip: typeof h.tip === "string" ? `${h.tip} ${note}` : (h.tip ?? note),
      value: noted(h.value),
      ...(h.below != null ? { below: noted(h.below) } : {}),
      ...(part
        ? {
            assetsPart: {
              ...part,
              label: label(part.label),
              ...(part.list != null ? { list: noted(part.list) } : {}),
              ...(part.lead ? { lead: { ...part.lead, value: noted(part.lead.value) } } : {}),
              ...(total
                ? {
                    peak: {
                      ...part.peak,
                      total: { ...total, info: { ...total.info, summary: `${total.info.summary} ${note}` } },
                    },
                  }
                : {}),
            },
          }
        : {}),
    };
  });

/** A closed overview's peaks and summary where the read ended without its
 *  history: whether the account emptied and started again is not known, so
 *  each peak is "—" with `tip` and `summary` names none. */
export function lifeUnread(
  slots: FirstViewSlots,
  summary: ReactNode,
  tip: string,
): Pick<FirstViewSlots, "headlines" | "summary"> {
  return {
    // The reason stands once, under the first dash; the other dashes keep it
    // in their tips (ui-jobs 1193).
    headlines: slots.headlines.map(({ hook, label }, i) => ({
      hook,
      label,
      value: "—",
      unread: true,
      ...(i === 0 ? { below: <span className="max-w-xs whitespace-normal">{tip}</span> } : { tip }),
    })),
    summary,
  };
}
