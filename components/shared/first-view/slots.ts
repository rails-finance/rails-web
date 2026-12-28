// The position first view's contract (the decision draft is
// "the first view is one shell every family fills"). The shell
// (`FirstView`) owns which parts exist and where; a family hands it a
// `FirstViewSlots`, the figures and words only. `firstViewFromCard` builds
// one from the family's position card slots, so a family writes no second
// builder and the card's receipts come across with its figures.

import type { ReactNode } from "react";
import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { PositionCardMetaProps } from "@/components/shared/position-card-meta";
import type { PositionCardDetailSlots, PositionCardHead, PositionCardStatus } from "@/components/shared/position-card";
import type { PositionName } from "@/lib/shared/position-name";
import { unavailableWords, type PositionPanelRow } from "@/components/shared/position-card-panel";
import type { FirstViewHistoryKind } from "@/lib/shared/ui-grammar";
import type { AssetBreakdown, BreakdownSide } from "@/components/shared/asset-donut";
import type { PeakHeadFigure } from "@/components/shared/closed-peak";
import type { Provenance } from "@/components/shared/provenance";

/** The headline row is the glance and a two-column pair of headlines; a
 *  family with no glance still draws two. */
export const FIRST_VIEW_MAX_HEADLINES = 2;
export const FIRST_VIEW_MAX_FIGURES = 4;
/** Where the family names its figures: a third row (a Trove's place in the
 *  redemption queue). */
export const FIRST_VIEW_MAX_NAMED_FIGURES = 6;

/** The families' units that are names, capitalised in a sentence. */
export const FIRST_VIEW_NAMED_UNITS: ReadonlySet<string> = new Set(["Trove", "LQTY stake"]);

/** A figure a tip names (f(x)'s withdrawal limit, a market's LTV limit),
 *  listed under the tip's words with its receipt. `value` is the figure as it
 *  reads, so the tip's spoken label says it too; `echo` where the page draws
 *  the same figure elsewhere (`Prov`'s `echo`). */
export interface FirstViewTipFigure {
  label: string;
  value: string;
  info?: Provenance;
  echo?: boolean;
}

/** Words that explain themselves: a press opens `tip`. `label` names the
 *  part for a screen reader where `text` is short ("WETH" → "WETH branch"). */
export interface FirstViewTipped {
  text: ReactNode;
  label: string;
  tip?: string;
}

export interface FirstViewHeading {
  /** The protocol's glyph id (`ProtocolIcon`) and its name. */
  protocol: { icon: string } & FirstViewTipped;
  /** The market, branch or vault the position sits in. */
  market: FirstViewTipped | null;
  /** The position's ID, short; the menu copies the whole of it. */
  id: FirstViewTipped | null;
  /** The position's name, which the position heading reads into its segments
   *  as it reads a card's (`positionSegments`); `market` and `id` lend it
   *  their tips. */
  name?: PositionName;
  /** The status the menu's header states; `null` for a live position. */
  status: PositionCardStatus | null;
  /** The share button after the ID (`DetailMenu` with `pill`). */
  menu: ReactNode;
}

/** The glance: the position's two sides as bars on one scale, the first the
 *  whole track, and a mark where the protocol acts (Liquity's Max LTV). */
export interface FirstViewGlance {
  label: string;
  tip?: string;
  tipFigures?: FirstViewTipFigure[];
  /** The second side as a share of the first, 0 to 1; `null` draws the track
   *  with no bar on it, since a first side alone reads as no debt. */
  share: number | null;
  /** The share waits on a read: a placeholder on each side's track.
   *  `firstViewFromCard` sets it while the card has a figure still waiting. */
  pending?: boolean;
  /** Why there is no share, as `PositionCardHead.unavailable`: `true` reads
   *  "price unavailable" under the empty track. */
  unavailable?: true | string;
  /** The share in figures beside the label, with its receipt: where the second
   *  side is a part of the first and no headline states it. */
  figure?: { value: string; info: Provenance };
  /** The mark's place on the track, 0 to 1; `null` draws none. */
  mark: number | null;
}

/** A share's figure beside a glance's label: "1.3%", "0.55%" under one, and
 *  "<0.1%" for a smaller part than that. */
export const glanceSharePct = (share: number): string =>
  share === 0
    ? "0%"
    : share < 0.001
      ? "<0.1%"
      : // exponent-safe: toPrecision runs on 0.1 to 1 only
        `${share < 0.01 ? (share * 100).toPrecision(2) : (share * 100).toFixed(1)}%`;

/** The glance's share from its two sides' values, `null` for a side whose
 *  total leaves an asset with no price out. With nothing owed the first side
 *  is whole whatever it is worth; with nothing held there is no share. */
export function glanceShare(held: number | null, owed: number | null): Pick<FirstViewGlance, "share" | "unavailable"> {
  if (held === 0) return { share: null };
  if (owed === 0) return { share: 0 };
  if (held == null || owed == null) return { share: null, unavailable: true };
  return { share: Math.min(1, Math.max(0, owed / held)) };
}

/** What a figure says where the read it needs ended with no answer. */
export const NOT_READ = "not read";

/** The glance where the live read its sides come from ended with no answer. */
export const GLANCE_NOT_READ: Pick<FirstViewGlance, "share" | "unavailable"> = { share: null, unavailable: NOT_READ };

/** A closed position's outcome, in the glance's place (Miles, 17 Dec 2026):
 *  how it ended, large, and the day under it. The tone is the position
 *  card's status tag's (`POSITION_TAG_TONE`): muted for an ending the owner
 *  chose, danger for a forced exit, caution for a third party's ending. */
export interface FirstViewOutcome {
  label: string;
  tip?: string;
  tipFigures?: FirstViewTipFigure[];
  /** "Closed", "Liquidated". */
  word: string;
  /** The day it ended, as the page says dates ("25 Sep 2025"). */
  date: ReactNode | null;
  tone: "muted" | "danger" | "caution";
}

/** The day an open position runs to, in the glance's place: its market's
 *  maturity. Drawn as an outcome in the page's ink, and the position still has
 *  a latest reading. */
export type FirstViewTerm = Omit<FirstViewOutcome, "tone">;

/** Where a price stands against the range a position works in, in the
 *  glance's place: the word, then the range on a track with the price on it. */
export interface FirstViewRange {
  label: string;
  tip?: string;
  /** "In range", "Out of range". */
  word: string;
  /** The range's two ends and the price, each 0 to 1 along the track; `null`
   *  draws no track (a range with no ends). */
  track: { from: number; to: number; price: number } | null;
  /** Whether the price is inside, which gives the range its colour. */
  inside: boolean;
  /** The ends and the price in figures. */
  under: ReactNode;
}

/** A headline: the amount large, its asset beside it, its USD under it. */
export interface FirstViewHeadline {
  /** `data-first-view-headline`, and the React key. */
  hook: string;
  label: string;
  /** Words, or the card's tip as the card draws it (a figure with its receipt in it). */
  tip?: ReactNode;
  tipFigures?: FirstViewTipFigure[];
  /** The longest words the label can become: its place keeps their height. */
  labelRoom?: string;
  value: ReactNode;
  assets?: ReactNode;
  /** The USD line; absent or `null` draws none. */
  usd?: ReactNode | null;
  /** The amount as the summary says it, where `value` leaves its asset to
   *  the icon ("25.76 WETH"); absent, `value`. */
  said?: ReactNode;
  /** The side's assets, where none of them has an amount that was read: the
   *  headline keeps their names beside a dash, and the summary says the side
   *  was not read. */
  unreadAssets?: readonly string[];
  /** A closed position's peak, a past amount: drawn as any figure, its
   *  label and the outcome saying what it is (ui-jobs 1193). */
  muted?: boolean;
  /** A dash for an amount not read: the secondary ink, never brighter than
   *  a figure that was read. */
  unread?: boolean;
  /** The amount waits on a read: a placeholder bar stands in its place
   *  until the read ends (the card's `PositionCardHead.pending`). */
  pending?: boolean;
  /** The amount the bar stands for, where the page has one: its place keeps
   *  that height. */
  valueRoom?: ReactNode;
  /** The read ended without it: `value` says why, and the summary takes
   *  `said` alone. */
  unavailable?: true;
  /** The side holds nothing, and the page knows it: the summary says so in
   *  words. A side whose amount is not known leaves it unset. */
  none?: boolean;
  /** The notice says what the read finds on this side, so the summary leaves
   *  it out. */
  noticed?: boolean;
  /** A small line under the amount: a closed side's other assets. */
  below?: ReactNode;
  /** The assets behind the amount, opened by a press on it. */
  assetsPart?: FirstViewAssetsPart;
}

/** The assets behind a headline (the card's C19 dropdown): an open side's
 *  breakdown, each asset's amount and value with its receipt and the dust
 *  behind "Show dust", or a closed side's peaks per asset; a side the card
 *  gives no breakdown (one asset, or several unpriced ones it lists line by
 *  line) leads with its figure as the headline states it. Then the card's
 *  rows that belong to the side, each under its label with its figure. */
export interface FirstViewAssetsPart {
  /** The dropdown's heading: the side's label, a closed side's peak label. */
  label: string;
  side: BreakdownSide;
  /** The assets the press opens, for its name. */
  count: number;
  /** Why a closed side's figure leads, for the button's name where the
   *  side has no total ("largest by value at the oracle price"). */
  state?: string;
  /** The side's dollar total and its receipt, exact in the heading. */
  total?: { usd: number; info: Provenance };
  breakdown?: AssetBreakdown;
  list?: ReactNode;
  peak?: PeakHeadFigure;
  /** A side with no breakdown: its figure, icons and dollar line. */
  lead?: { value: ReactNode; assets?: ReactNode; usd?: ReactNode | null };
  besides: {
    id: string;
    label: string;
    /** The card row's tip, on the label. */
    tip?: ReactNode;
    /** The row's dollar total and its receipt, where its assets open a
     *  breakdown of their own (the body). */
    total?: { usd: number; info: Provenance };
    body: ReactNode;
    /** The row waits on a read: a placeholder bar in the body's place. */
    pending?: boolean;
  }[];
}

/** One of the figures beside the summary. */
export interface FirstViewFigure {
  label: string;
  /** Words, or the card's tip as the card draws it (a figure with its receipt in it). */
  tip?: ReactNode;
  tipFigures?: FirstViewTipFigure[];
  /** A quiet line under the value: who sets it. */
  under?: ReactNode;
  value: ReactNode;
  /** The value as the summary says it (an echo of its receipt); absent,
   *  `value`. */
  said?: ReactNode;
  /** The value waits on a read: a placeholder bar until the read ends, and
   *  the summary leaves it out. */
  pending?: boolean;
  /** The read ended without it: `value` says why, and the summary takes
   *  `said` alone. */
  unavailable?: true;
}

/** One fact of a position's history, for the summary. */
export interface FirstViewHistoryFact {
  kind: FirstViewHistoryKind;
  /** False leaves the fact out: a count or a sum of nothing. */
  present: boolean;
  /** The fact as the clause that opens its sentence, with no full stop. */
  said: ReactNode;
  /** The fact as a clause after another in its sentence ("changed its rate
   *  5 times"); absent, `said`. */
  joined?: ReactNode;
}

/** A position's history, said before its today's values: the facts the
 *  shell orders and joins (`FIRST_VIEW_HISTORY_ORDER`), then the close.
 *  The opening fact names the position; the others and the close say
 *  "it". */
export interface FirstViewHistory {
  facts: FirstViewHistoryFact[];
  /** Today's values (`FirstViewSummary` with `following`), or how and when
   *  the position ended. */
  close: ReactNode;
}

/** The info bar under the headline: the read's block and the price strip at
 *  the left, the activity counters at the right. */
export interface FirstViewFoot {
  readBlock: number | null;
  /** When that block was made, unix seconds, where the family's answer says so
   *  (`blockTimeOf`); else the page's served read may (`useReadBlockTime`). */
  readAt?: number | null;
  /** When Rails read that block, unix seconds, where the answer names this and
   *  not the block's time: "read 14 minutes ago" beside the number. Drawn only
   *  while the block's time is unknown. */
  takenAt?: number | null;
  /** `at`: a closed position's prices at its closing row, drawn muted.
   *  `pending`: the page is still reading them, on a family whose prices can
   *  land after the first draw. */
  prices: { assets: LatestPriceAsset[]; pending?: boolean; reason?: string; subject: string; at?: PricesAt };
  counters: PositionCardMetaProps | null;
}

export interface FirstViewSlots {
  /** The root's `data-<hook>` (the Trove's `trove-first-view`). */
  hook: string;
  /** The family's unit, capitalised ("Trove", "Position"), for the shared
   *  summary. */
  noun: string;
  heading: FirstViewHeading;
  /** `null` where a position has no two sides to compare. */
  glance: FirstViewGlance | null;
  /** A closed position's outcome, drawn in the glance's place. */
  outcome?: FirstViewOutcome | null;
  /** The day an open position runs to, in the glance's place. */
  term?: FirstViewTerm | null;
  /** A price against the position's range, in the glance's place. */
  range?: FirstViewRange | null;
  /** Up to two; the glance sits beside them. */
  headlines: FirstViewHeadline[];
  /** The debt where no headline states it: nothing owed, or not read. Unset
   *  while it is being read, or where the notice says it. */
  debt?: "none" | "unread";
  /** What a reader must know of the balances, directly under them: the card's
   *  notice, or that the live read no longer finds them. */
  notice?: ReactNode;
  /** The live read no longer finds a balance shown: the summary says them as
   *  the last event's. */
  past?: boolean;
  /** The summary's place keeps the lines a closed summary takes at each
   *  width, so the one a read brings moves nothing. */
  summaryRoom?: true;
  /** The family's own summary, in place of the shared one
   *  (`FirstViewSummary`); absent, the shared one. */
  summary?: ReactNode;
  /** The position's history, told in the summary's place before its
   *  close; absent, `summary` or the shared one. */
  history?: FirstViewHistory;
  /** Two a row: up to four, or six where the family names them. */
  figures: FirstViewFigure[];
  /** The figures past those, as the family's own table: under them in the
   *  latest reading's Figures, and in the overview of a closed position, which
   *  has no latest reading. */
  more?: ReactNode;
  /** A line under the summary (the Trove's "Against holding"). */
  note?: ReactNode;
  foot: FirstViewFoot;
  /** The map row (`FirstViewMapRow`). */
  map: ReactNode;
}

/** What the card does not hold, for `firstViewFromCard`. */
export interface FirstViewFromCard extends Omit<FirstViewSlots, "headlines" | "figures" | "heading" | "foot"> {
  heading: Omit<FirstViewHeading, "status">;
  foot: Omit<FirstViewFoot, "counters">;
  /** The card's heads that lead, by id. Absent, its amounts lead. */
  headlines?: string[];
  /** The heads whose side a stated 0 says holds nothing, by id. A head with no
   *  value that is not here is one whose amount is not known. */
  empty?: readonly string[];
  /** The figures, by head or panel-row id, in order. Absent, the heads
   *  that do not lead, then the panel's rows, column by column. */
  figures?: string[];
  /** Panel rows that belong to a leading head's side, by the head's id:
   *  drawn after its assets in the dropdown its press opens. */
  besides?: Partial<Record<string, readonly string[]>>;
  /** Figures under a head's or panel row's tip, by its id. */
  tipFigures?: Partial<Record<string, FirstViewTipFigure[]>>;
}

/** A card's tip as the card draws it; `false`, `null` and "" draw none. */
const tipOf = (t: ReactNode): ReactNode => (t == null || t === false || t === "" ? undefined : t);

/** A head is an amount by its tier, or, unset, by carrying an asset, a USD
 *  line or a breakdown (`PositionCardHead.tier`). */
const isAmount = (h: PositionCardHead) =>
  h.tier ? h.tier === "amount" : h.assets != null || h.usd !== undefined || h.breakdown != null;

const shown = (v: ReactNode | null, unavailable?: true | string): ReactNode =>
  unavailable ? unavailableWords(unavailable) : (v ?? "—");

/** A head or row still waiting on its read carries the wait over: the
 *  shell draws the card's bar for it, and "—" only once the read ends. One
 *  whose read ended without it says why (`unavailable`). */
const waits = (x: { pending?: boolean; unavailable?: true | string }): { pending?: true; unavailable?: true } => ({
  ...(x.pending ? { pending: true as const } : {}),
  ...(x.unavailable ? { unavailable: true as const } : {}),
});

/** A headline's assets part, where the side holds two or more assets or
 *  rows of the card belong to it; none while its figure waits on a read or
 *  the read failed, as the card draws no button then. */
function partOf(
  card: PositionCardDetailSlots,
  h: PositionCardHead,
  rowIds: readonly string[],
): { assetsPart?: FirstViewAssetsPart } {
  if (h.pending || h.unavailable || h.value == null) return {};
  const rows = (card.panel ?? []).flat().filter((r) => rowIds.includes(r.id));
  // A side with no breakdown counts as one: the card lists unpriced assets
  // line by line in its figure, which the lead draws whole.
  const count = h.list?.count ?? h.breakdown?.assets.length ?? 1;
  if (count < 2 && rows.length === 0) return {};
  const several = count > 1;
  return {
    assetsPart: {
      label: h.list?.label ?? h.label,
      side: h.id === "debt" ? "debt" : "collateral",
      count,
      ...(h.state ? { state: h.state } : {}),
      ...(h.total ? { total: h.total } : {}),
      ...(several && h.list ? { list: h.list.panel, ...(h.peak ? { peak: h.peak } : {}) } : {}),
      ...(several && !h.list && h.breakdown ? { breakdown: h.breakdown } : {}),
      ...(several ? {} : { lead: { value: h.value, assets: h.assets, usd: h.usd } }),
      besides: rows.map((r) => ({
        id: r.id,
        label: r.label,
        ...(tipOf(r.tip) != null ? { tip: tipOf(r.tip) } : {}),
        ...(r.breakdown?.total ? { total: r.breakdown.total } : {}),
        body: r.breakdown ? r.breakdown.panel : shown(r.value, r.unavailable),
        ...waits(r),
      })),
    },
  };
}

/** A first view from the family's position card: its heads lead, its
 *  measures and panel rows become the figures, its status heads the menu
 *  and its counters end the info bar. */
export function firstViewFromCard(card: PositionCardDetailSlots, rest: FirstViewFromCard): FirstViewSlots {
  const { headlines: leadIds, empty = [], figures: figureIds, besides, tipFigures, heading, foot, ...own } = rest;
  const tipped = (id: string) => (tipFigures?.[id]?.length ? { tipFigures: tipFigures[id] } : {});
  const lead = (leadIds ? card.heads.filter((h) => leadIds.includes(h.id)) : card.heads.filter(isAmount)).slice(
    0,
    FIRST_VIEW_MAX_HEADLINES,
  );
  const pool: { id: string; figure: FirstViewFigure }[] = [
    ...card.heads
      .filter((h) => !lead.includes(h))
      .map((h) => ({
        id: h.id,
        figure: {
          label: h.label,
          tip: tipOf(h.labelTip),
          ...tipped(h.id),
          value: shown(h.value, h.unavailable),
          ...waits(h),
        },
      })),
    ...(card.panel ?? []).flat().map((r: PositionPanelRow) => ({
      id: r.id,
      figure: {
        label: r.label,
        tip: tipOf(r.tip),
        ...tipped(r.id),
        value: shown(r.value, r.unavailable),
        ...waits(r),
      },
    })),
  ];
  const figures = figureIds
    ? figureIds.flatMap((id) => pool.filter((p) => p.id === id).map((p) => p.figure))
    : pool.map((p) => p.figure);
  const { extra: _extra, ...counters } = card.counters ?? {};
  const nothing = (h: PositionCardHead) => !h.pending && !h.unavailable && (h.value === "None" || empty.includes(h.id));
  const reading = card.heads.some((h) => h.pending) || (card.panel ?? []).flat().some((r) => r.pending);
  return {
    ...own,
    ...(own.glance?.unavailable && reading ? { glance: { ...own.glance, unavailable: undefined, pending: true } } : {}),
    ...(own.notice === undefined && card.notice ? { notice: card.notice } : {}),
    heading: { name: card.name, ...heading, status: card.status },
    headlines: lead.map((h) => ({
      hook: h.id,
      label: h.label,
      tip: tipOf(h.labelTip),
      ...tipped(h.id),
      value: nothing(h) && h.value !== "None" ? "—" : shown(h.value, h.unavailable),
      ...(nothing(h) ? { none: true } : {}),
      assets: h.assets,
      usd: nothing(h) ? undefined : h.usd,
      ...(h.below != null ? { below: h.below } : {}),
      ...waits(h),
      ...partOf(card, h, besides?.[h.id] ?? []),
    })),
    figures: figures.slice(0, figureIds ? FIRST_VIEW_MAX_NAMED_FIGURES : FIRST_VIEW_MAX_FIGURES),
    foot: { ...foot, counters: card.counters ? counters : null },
  };
}
