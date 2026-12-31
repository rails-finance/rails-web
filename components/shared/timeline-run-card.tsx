"use client";

import { AskAgain, WaitWords } from "@/components/shared/ask-again";
import { notYet, waitHook, type ReadWait } from "@/lib/shared/read-wait";
import { SheetSkeleton, sheetFigureValue } from "@/components/shared/event-sheet";
import { isDollarStable } from "@/lib/shared/usd-display";
import {
  addDecimal,
  type DecimalSum,
  decimalSumText,
  DIFFERENCE_NOTE,
  exactNumber,
  formatExact,
  numberText,
  placesHeld,
  toPlainDecimal,
} from "@/lib/utils/format";
import { signedCents } from "@/lib/shared/sheet-usd-rows";
import { ExactTip } from "@/components/shared/amount-text";
import { useUnreadTokenOf } from "@/components/shared/unread-tokens-context";
import { TokenAmountNotLoaded } from "@/components/shared/not-loaded";
import { Fragment, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Calculator } from "lucide-react";

import { EventCard, groupCardKey } from "@/components/shared/event-card";
import { useEndDiscOf } from "@/components/shared/spine-end-disc";
import { GroupEnds } from "@/components/shared/group-ends";
import { useGroupLate } from "@/components/shared/group-list";
import { GROUP_SHEET_MOST, type GroupEnd } from "@/lib/shared/group-ends";
import { GroupSheetCollector, type CollectedCard } from "@/components/shared/group-sheet";
import type { EventSheet, SheetFigure } from "@/components/shared/event-sheet";
import { ProseExplainer } from "@/lib/shared/explainer-prose";
import { eachWay, runLegs, type BothWays } from "@/lib/shared/run-legs";
import { RUN_PAST_TENSE, runPastTense, runRowsTitle, runSaysVerb } from "@/lib/shared/run-verbs";
import { RUN_PRICE_WORDS, runEffectivePrice, runPriceFigure } from "@/lib/shared/run-price";
import type { FlowSide } from "@/lib/shared/flows-timeline";
import type { EventCardPrice } from "@/components/shared/event-price-row";
import { SkeletonBlock } from "@/components/shared/skeleton-card";
import {
  type SpineColumnProps,
  type SpineIcon,
  type SpinePill,
  type SpineTokenRow,
} from "@/components/shared/spine-column";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import {
  endMembers,
  flatMembers,
  GroupFrame,
  GroupHeadRange,
  GroupNumbersContext,
  GroupTxContext,
  groupMenuWords,
  groupRangeText,
  GroupEndNumber,
  WholeRunContext,
} from "@/components/shared/group-frame";
import { fmtHeaderMagnitude, useHeaderValueHideClass } from "@/lib/shared/header-values";
import { shortDate, shortDateYear } from "@/lib/shared/format-event";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { spokenAmount } from "@/components/shared/mobile-spine";
import { formatDate, formatDaySpan } from "@/lib/date";
import { groupName, pluralNoun, type GroupCounts, printCount } from "@/lib/shared/plural";
import type { Tone } from "@/lib/shared/tone";
import { INPLACE_TEXT } from "@/lib/shared/ui-grammar";
import { groupPriceNote, SHELL_NOTES } from "@/lib/shared/shell-notes";

/**
 * Timeline run card — one row standing in for a stretch of consecutive
 * passive/third-party events (redemption touches on a heavily redeemed Trove,
 * a keeper's liquidation burst, an auction's slices, a queue's fills). It is
 * the same de-noising treatment the server applies to zero-delta "No change"
 * runs, but done client-side: because the member events are already in the
 * client's timeline payload, the row expands IN PLACE to the individual cards,
 * which the server-collapsed no-change run cannot.
 *
 * Unlike a no-change run, every member usually moved real value, so the row can
 * carry SUMMED magnitudes (`aggregates`) — each one a chain-derived Σ over the
 * members' own chain deltas, with a receipt that says so and points at the
 * members for the leaves. A run whose per-event figures are not the position's
 * own deltas (f(x)'s whole-tick rebalances) omits `aggregates` entirely and
 * renders count-only rather than misstate the position.
 *
 * The closed run is a row on the spine (ui-jobs 250 set B): its legs summed as
 * nodes, the kind word in T1, the date range in the time slot, and the list's
 * line dotted below it for the members not drawn; the group's pill under the
 * node, "48 ⌄", and the row's ⋮ ("Show 48 grouped events") show them
 * (`group-frame.tsx`). A click on the nodes or the head opens the
 * summary card: Explanation, the run in bullets, and Figures, the members' merged
 * sheet or the sums with their Σ receipts.
 *
 * ── TWO WAYS THE MEMBERS ARRIVE, ONE CARD
 *
 * Decision 0019's evening amendment moved grouping into the index for the
 * families whose rows carry their own running state, so the same card now
 * draws two things:
 *
 *   • a CLIENT-GROUPED run — `children`, the member cards already built,
 *     because their events are already in the page's payload. Fifteen
 *     families, unchanged;
 *   • a SERVED FOLDER — `onOpen` + `members`, where the header is all the page
 *     holds until the reader asks. The fetch may be genuinely slow and is
 *     designed for rather than against: the header has already answered the
 *     question, so an open is an audit and an audit can wait. `loading` draws
 *     a skeleton in the members' place, `error` draws one plain sentence, and
 *     the expanded area is NEVER empty — an empty area reads as "there was
 *     nothing here", which is never true of a folder.
 *
 * A collapse mid-flight does not abort the read: its result is cached by the
 * provider, so a re-open is instant and a slow read that lands into the cache
 * is exactly the point.
 */

/** One summed header pair — "Cleared 12.92 Ξ". The pair is hidden when the sum
 *  is 0, so a run that moved nothing on one leg shows only the other. */
export interface RunAggregate {
  /** Header verb: "Cleared", "Repaid", "Seized", "Sold", "Paid out". */
  verb: string;
  /** Σ of the members' magnitudes for this leg. */
  value: number;
  /** The sum's digits. Unset, they are the number's, to the places it holds. */
  digits?: string;
  /** The places after the point the digits hold, where the last are approximate. */
  approx?: number;
  /** Members whose amount could not be read: the sum leaves them out, and says so. */
  unread?: number;
  symbol: string;
  /** Resolve the icon under a different symbol — a receipt token wearing its
   *  underlying's mark (see TokenChipIcon's iconOverride). */
  iconSymbol?: string;
  /** The token's address, for its icon; with the name "ETH", NATIVE draws
   *  native ETH's mark. */
  address?: string;
  /** Subject of the Σ receipt, e.g. "Collateral seized". */
  provWhat: string;
  /** A sentence the Σ receipt adds after its own: what each member counts,
   *  where the family's figure has a rule the reader needs. */
  provNote?: string;
  /** The Σ runs over every row of the group, where the group counts one kind
   *  of its rows (`TimelineRunCardProps.rows`): the receipt names the rows. */
  overRows?: boolean;
  /** How many member events feed this verb group, rendered as a mini muted
   *  pill after the pair in the summary card: a mixed folder carries its
   *  per-kind counts this way.
   *  Bare count, no ×: beside a magnitude, "×25" would read as arithmetic. */
  count?: number;
  /** Where `value` is a net: what the asset moved each way. */
  bothWays?: BothWays;
}

export interface TimelineRunCardProps {
  /** How many members the group holds. */
  count: number;
  /** How many rows it opens to, where a member is several (a liquidation and
   *  its seizure). Unset, one each. */
  rows?: number;
  /** Singular noun for one member — "liquidation". Pluralized (+s) in the Σ
   *  receipt and the aria label. */
  memberNoun: string;
  /** Summed header pairs. Omit for a count-only row. */
  aggregates?: RunAggregate[];
  /** The T1 word's tone and the summed legs': "caution" for a change to the
   *  owner's position the owner did not make (redemptions, tick rebalances;
   *  color-grammar.md §5), "critical" for terminal ones (liquidation, auction
   *  settlement), "neutral" for runs that carry no adverse signal (custody
   *  transfers, with spineIcon="custody"). */
  tone?: Tone | "neutral";
  /** Spine glyph — "warning" for adverse runs, "external" for third-party
   *  actions that aren't a loss (keeper queue fills). */
  spineIcon?: SpineIcon;
  /** The kind's word T1 states ("Redemptions"), in the run's tone. Unset:
   *  the member noun, plural. */
  kindWord?: string;
  /** The name's counts, where it holds events besides the kind it counts:
   *  "3 liquidations + 2 other", "5 transfers and 1 liquidation fee". */
  named?: GroupCounts;
  /** Its name beside a pane. Unset: its count and the member noun. */
  groupWord?: string;
  /** Whether the members are the owner's actions. Unset: not where the run is
   *  adverse (redemptions, liquidations) or a third party's (`external`). */
  byOwner?: boolean;
  /** Drawn as a folder (`lib/shared/run-folders.tsx`): the summary card opens
   *  with the Σ glyph before the sums. */
  folder?: boolean;
  /** The event numbers the group holds, lowest and highest, where the caller
   *  knows them (a served folder's ordinals). Unset: `GroupNumbersContext`. */
  eventRange?: [number, number];
  /** The position across the group, for the summary card's sentence: each
   *  side's state before the first member and after the last ("the debt"
   *  first, then any other: "collateral"). */
  stateSpan?: { label: string; from: number; to: number; symbol: string }[];
  /** The member noun's plural, where it is not the noun with "s" ("touches"). */
  memberPlural?: string;
  /** A family's own lines for the group's Explanation (ui-jobs 404): `who`
   *  in place of the generic subject of the first line, `lines` after it,
   *  and `covers` the sides those lines state, so the members' merged sheet
   *  adds no second line for them. */
  explain?: { who?: ReactNode; lines?: ReactNode[]; covers?: FlowSide[] };
  /** Whether the Explanation may state the effective price of an adverse
   *  run that took one collateral asset (lib/shared/run-price.ts). Off for a
   *  Compound V3 absorb (ui-jobs 1013). Unset: on. */
  effectivePrice?: boolean;
  /** The family's own reading of the members' sheets for the Figures tab,
   *  where the shared merge does not read them as one (Polaris's touches). */
  mergeSheet?: (cards: CollectedCard[]) => EventSheet | null;
  /** Header content drawn before the aggregate pairs: a shape run's summary. */
  lead?: ReactNode;
  /** A muted line at the left of the opened card's sheet controls. */
  sheetLead?: ReactNode;
  /** Extra header content, rendered after the aggregate pairs. */
  extraHeader?: ReactNode;
  /** Chronological bounds of the run (either display order). */
  firstTimestamp: number;
  lastTimestamp: number;
  isLast?: boolean;
  /** Muted register (see EventCard.muted) — the collapsed run row renders at
   *  reduced opacity at rest. Pair with tone="neutral" for custody runs. */
  muted?: boolean;
  /** The run's member cards, rendered when expanded — the CLIENT-GROUPED
   *  path, where every member is already in the page's payload. Omit on a
   *  served folder and pass `members`/`onOpen` instead. */
  children?: ReactNode;
  /** The members of a SERVED folder, once their read has landed. UNDEFINED is
   *  the pending state — not yet asked for, or still in flight, which are the
   *  same thing to a reader looking at an open folder — and draws the
   *  skeleton. An EMPTY array is a different claim and is never sent: a folder
   *  with no members cannot exist. */
  members?: ReactNode[];
  /** Called on the FIRST open of a served folder — the members read. Never
   *  called again: the provider caches the answer, so a second open is a map
   *  lookup. */
  onOpen?: () => void;
  /** The members the Figures tab's sheet is read from: every one, whatever
   *  the filters hide. Null where the page does not hold them all. Unset,
   *  `members`. */
  sheetMembers?: ReactNode[] | null;
  /** The balances the index stores with the group's first and last events. */
  ends?: GroupEnd[];
  /** The cards of its first and last events, where both are held. */
  endCards?: { first: ReactNode; last: ReactNode } | null;
  /** A line over an open group's members. */
  membersNote?: ReactNode;
  /** The members read failed, or the route refused the key. The route's own
   *  sentence, drawn in the members' place — a refusal is a stated fact, never
   *  an empty area. */
  error?: string | null;
  /** Why the members are not here, where they can be asked for again: said
   *  over their place, which keeps its height. */
  wait?: ReadWait;
  /** Asks for the members again. */
  onRetry?: () => void;
  /** A step or a jump gave up waiting for the members. */
  onLate?: () => void;
  /** The position moved between the page's read and this open, so the members
   *  come from a newer grouping than the header above them. Drawn as one muted
   *  line ABOVE the members; the members themselves are never dropped on that
   *  account — they are true rows, just of a newer answer. */
  stale?: boolean;
  /** Open regardless of the reader's own click — a served folder a date filter
   *  left standing, or the one a permalink landed in. Never a display
   *  preference: a served page's folders are not a reader's choice (rails-ops
   *  decision 0021). */
  forceOpen?: boolean;
  /** The Σ was computed by the INDEX over members that are not on the page
   *  yet, rather than over the member cards below. Only the receipt's input
   *  note changes: the figure is the same chain-derived Σ either way, and the
   *  leaves arrive when the folder opens. */
  summedByIndex?: boolean;
  /** While a served folder's members are read, a line above the skeleton
   *  saying so ("Reading 12 deposits…"). Unset draws the skeleton alone. */
  readingLine?: boolean;
  /** The row names each token after its amount, as the family's event rows do. */
  namesTokens?: boolean;
}

/** True on the folder holding the event a `?at=` landing wants opened in
 *  place (`renderRunFolders` provides it): the folder opens as if clicked. */
export const RunLandingContext = createContext(false);

/** Roughly three member rows — what the skeleton reserves while a served
 *  folder's members are in flight, measured off a closed event card's own
 *  header panel (`px-5 pt-4 pb-3` around one row) plus the list's gap. */
const MEMBERS_SKELETON_HEIGHT = 200;

/** Verb color per tone — the amount itself stays foreground-bold. */
const VERB_CLASSES: Record<Tone | "neutral", string> = {
  caution: "text-tone-caution",
  critical: "text-tone-critical",
  neutral: "text-rb-500",
};

export function TimelineRunCard({
  count,
  rows = count,
  memberNoun,
  aggregates,
  tone = "caution",
  spineIcon = "warning",
  kindWord: kindWordProp,
  groupWord,
  byOwner,
  folder,
  lead,
  sheetLead,
  extraHeader,
  firstTimestamp,
  lastTimestamp,
  isLast,
  muted,
  children,
  members,
  onOpen,
  sheetMembers: sheetMembersProp,
  ends,
  endCards,
  error,
  wait,
  onRetry,
  onLate,
  stale,
  forceOpen,
  membersNote,
  summedByIndex,
  readingLine,
  namesTokens,
  eventRange,
  stateSpan,
  memberPlural: memberPluralProp,
  explain,
  effectivePrice = true,
  mergeSheet,
  named,
}: TimelineRunCardProps) {
  const [ownOpen, setOwnOpen] = useState(false);
  // One row that nothing opens (`WholeRunContext`).
  const whole = useContext(WholeRunContext) != null;
  const open = !whole && (ownOpen || !!forceOpen);
  const landing = useContext(RunLandingContext);
  useEffect(() => {
    if (landing) setOwnOpen(true);
  }, [landing]);
  // The members read fires once and only once — the provider caches the
  // answer, so re-opening is a map lookup and a collapse mid-flight loses
  // nothing.
  useEffect(() => {
    if (open) onOpen?.();
  }, [open, onOpen]);
  const hideVal = useHeaderValueHideClass();
  // The summary card's balance sheet, read from the members' own
  // (`group-sheet.tsx`) once it opens; null where they do not read as one.
  // Undefined until the members are read and collected: the summary then
  // stands as the sheet's skeleton, never the sums it may replace.
  // A group too large to read so, or held in part, states the index's sums.
  const sheetMembers =
    rows > GROUP_SHEET_MOST ? null : sheetMembersProp !== undefined ? sheetMembersProp : onOpen ? members : children;
  const [collected, setMerged] = useState<{ sheet: EventSheet; price?: EventCardPrice } | null | undefined>(undefined);
  const onSheet = useCallback(
    (m: { sheet: EventSheet; price?: EventCardPrice } | null | undefined) => setMerged(m),
    [],
  );

  const merged = sheetMembers === null || error ? null : collected;
  const asks = onOpen && !members && !error && sheetMembers !== null;

  const [fromTs, toTs] =
    firstTimestamp <= lastTimestamp ? [firstTimestamp, lastTimestamp] : [lastTimestamp, firstTimestamp];
  // The summary card's ids and the members' region name the run, not its
  // place in the tree (\`groupCardKey\`).
  const nameKey = groupCardKey(memberNoun, fromTs, toTs, count);
  const membersId = `grp-${nameKey}-members`;
  const late = useGroupLate(onLate);
  const sameDay = shortDate(fromTs) === shortDate(toTs) && shortDateYear(fromTs) === shortDateYear(toTs);
  const range = sameDay
    ? `${shortDate(fromTs)} ${shortDateYear(fromTs)}`
    : `${shortDate(fromTs)} ${shortDateYear(fromTs)} – ${shortDate(toTs)} ${shortDateYear(toTs)}`;

  const toggle = () => setOwnOpen((v) => !v);

  const memberPlural = memberPluralProp ?? pluralNoun(memberNoun);
  // Its members in words, a second named kind counted by its noun.
  const countText = groupName(named?.also ? named : { n: count, other: 0 }, memberNoun, memberPlural);

  // The summed figures are chain-derived aggregates: every addend is a member
  // event's own chain delta, each carrying its own receipt once the run is
  // expanded. The receipt states the aggregation; the members hold the leaves.
  //
  // ON A SERVED FOLDER THE ADDENDS ARE NOT ON THE PAGE YET, so the receipt says
  // where they are instead of pointing at leaves the reader does not have. It
  // stays `chain-derived` — the figure is the same Σ over the same per-event
  // chain deltas, computed by the index rather than by the browser, and
  // summing base units once is if anything more precise than the client's
  // scale-then-sum. It NEVER quotes the folder's id: that id is scoped to the
  // response it came in, and a receipt is a thing readers copy. The folder is
  // identified by its span and its count, which are durable facts.
  const runProv = (a: RunAggregate): Provenance => {
    const { provWhat: what, provNote, overRows } = a;
    // The figure's name, less what it is read from, which the summary says.
    const bare = what.replace(/\s*\([^()]*\)$/, "");
    const each = /^[A-Z][a-z' ]/.test(bare) ? bare.charAt(0).toLowerCase() + bare.slice(1) : bare;
    const summed = overRows
      ? `${printCount(rows)} events`
      : named?.also
        ? countText
        : `${printCount(count)} ${memberPlural}`;
    return {
      kind: "chain-derived",
      words: SHELL_NOTES.groupSum,
      summary: `${
        folder
          ? `${what} across this folder. The total over the ${summed} it holds.`
          : `${what} across this run. The total over the ${summed} in this row.`
      }${provNote ? ` ${provNote}` : ""} ${
        whole
          ? 'With "Group like events" off in the timeline settings, each event is a row with its receipt.'
          : folder
            ? "Opening the folder shows each event with its receipt."
            : "Expanding the run shows each event with its receipt."
      }${sumNotes([a])}`,
      formula: `Σ ${each}`,
      inputs: [
        {
          label: `${each}, each event`,
          value: `${summed}, ${range}`,
          kind: "chain",
          note: summedByIndex ? "each has a receipt; opening the folder loads them" : "each has a receipt",
        },
      ],
    };
  };
  // A leg in a token whose decimals did not load (the timeline provides the
  // run's members' tokens) states no sum.
  const unreadOf = useUnreadTokenOf();

  // ── The summed legs, as the spine's nodes ─────────────────────────────
  // A run of redemptions or liquidations draws its legs as set A's warning
  // nodes, the collateral below the debt, in the run's tone: the collateral
  // taken on the left ("← 12.41"), the debt cleared on the right ("37K →"),
  // as one member draws them (rails-ops TO-DO-ui-jobs.md item 408). Any other run
  // draws each asset on the side it moved to (lib/shared/run-legs.ts). A run
  // whose members moved no asset draws no node.
  const adverse = spineIcon === "warning" && tone !== "neutral";
  const legAggs = (aggregates ?? []).filter((agg) => agg.value > 0);
  const statedSums = eachWay(legAggs);
  const warningLegs = adverse
    ? [...legAggs]
        .sort((a, b) => Number(DEBT_LEG.test(a.verb)) - Number(DEBT_LEG.test(b.verb)))
        .map((agg) => ({
          label: agg.verb,
          value: agg.value,
          symbol: agg.symbol,
          // A cToken's leg draws its own mark here; the address is its underlying's.
          ...(agg.address && !agg.iconSymbol ? { address: agg.address } : {}),
          direction: DEBT_LEG.test(agg.verb) ? ("right" as const) : ("left" as const),
        }))
    : undefined;
  const tokenRows: SpineTokenRow[] =
    adverse || spineIcon === "custody"
      ? []
      : runLegs(legAggs).map(({ net, ...leg }) => ({
          ...leg,
          ...(namesTokens ? { unit: leg.symbol } : {}),
          // Said as a net too, where the row is read aloud.
          ...(net ? { display: `net ${fmtHeaderMagnitude(leg.value, leg.symbol)}`, verb: `net ${leg.verb}` } : {}),
        }));
  // The group opens from its pill or its row's ⋮ ("Show 48 grouped events")
  // and closes from a pill or a member's ⋮ ("Group 48 events"); the range of
  // event numbers rides the pill's name and the items' sub-line, and the
  // closed row's number column states its ends (group-frame.tsx).
  const contextRange = useContext(GroupNumbersContext);
  const groupTxs = useContext(GroupTxContext);
  const numberRange = eventRange ?? contextRange;
  const rangeText = groupRangeText(numberRange);
  const onToggle = () => !forceOpen && toggle();
  const words2 = groupMenuWords(rows, rangeText);
  const showMenu = { ...words2.show, show: () => !open && onToggle() };
  const hide = { ...words2.hide, hide: () => open && onToggle() };
  /** The closed row's column: the node, then the summed legs; the list's
   *  line runs dotted below it where the members were not the owner's
   *  actions (mobile decision 18). */
  const actedByOwner = byOwner ?? !(adverse || spineIcon === "external");
  const endDiscOf = useEndDiscOf();
  const legsColumn: SpineColumnProps = {
    ...(adverse
      ? {
          icon: "warning" as const,
          warningLegs,
          warningTone: tone === "critical" ? "critical" : "caution",
        }
      : spineIcon === "custody"
        ? // A custody run moved the asset between accounts: the plane, no
          // flank (a transfer is neither direction).
          { icon: "custody" as const }
        : tokenRows.length > 0
          ? { tokens: tokenRows }
          : // Nothing summed: the members' glyph alone, so the row's spine
            // is never empty (a run of batch rate changes draws their ⊜).
            { icon: spineIcon === "warning" ? ("none" as const) : spineIcon }),
    dotted: !actedByOwner,
    // The group's disc ends the line where the timeline has one; else its last
    // member does, once open.
    isLast: !!isLast && !open && endDiscOf == null,
  };
  // T1's word: the shape a served folder names, else the kind ("Redemptions",
  // "Transfers"), in the run's tone.
  const kindWord = kindWordProp ?? `${memberPlural.charAt(0).toUpperCase()}${memberPlural.slice(1)}`;
  // A run whose legs are summed draws them as its members' rows do: out on
  // the flanks, T1 led by the word in the run's tone with the actor's badge
  // (`groupPill`, event-card.tsx). A served shape's name, a custody run and
  // a run with nothing summed keep the glyph and the header's word.
  const groupPill: SpinePill | undefined =
    !lead && ((adverse && warningLegs?.length) || tokenRows.length > 0)
      ? { words: kindWord, tone: adverse ? (tone === "critical" ? "critical" : "caution") : "owner", adverse }
      : whole && !lead && spineIcon === "rate-change"
        ? // A run of rate changes draws the setting's mark, as its rows do.
          { words: kindWord, tone: "owner", mark: "rate" }
        : undefined;

  /** The sums, verb by verb: the summary card's body, and T1's legs where
   *  the spine does not carry them (a pinned page). */
  const sums = (hide: string, counts: boolean) =>
    aggregates &&
    eachWay(aggregates).map((agg, i) => {
      const unread = unreadOf(undefined, agg.symbol);
      if (unread)
        return (
          <span
            key={`${agg.verb}_${agg.symbol}_${i}`}
            className={`inline-flex items-center gap-1.5 text-sm ${hide}`}
            data-not-loaded=""
          >
            <span className="text-rb-500">{agg.verb}</span>
            <TokenAmountNotLoaded address={unread.address} label={unread.label} />
          </span>
        );
      return (
        agg.value > 0 && (
          <span key={`${agg.verb}_${agg.symbol}_${i}`} className={`inline-flex items-center gap-1.5 text-sm ${hide}`}>
            <span className="text-rb-500">{agg.verb}</span>
            <Prov value={sumExact(agg)} symbol={agg.symbol} info={runProv(agg)}>
              <span className="font-bold text-foreground">
                <ExactTip text={fmtHeaderMagnitude(agg.value, agg.symbol)} exact={sumExact(agg)} symbol={agg.symbol} />
              </span>
            </Prov>
            <TokenChipIcon symbol={agg.symbol} iconOverride={agg.iconSymbol} address={agg.address} size={16} />
            {/* A receipt token wearing its underlying's mark names itself,
                so 0.0675 mWETH does not read as 0.0675 WETH. */}
            {agg.iconSymbol && agg.iconSymbol !== agg.symbol && (
              <span className="text-xs text-rb-500">{agg.symbol}</span>
            )}
            {counts && agg.count != null && (
              // data-prov-exempt: a row count, the "event numbers" class.
              <span
                data-prov-exempt=""
                className="px-1.5 py-0.5 rounded-full text-[9px] font-bold leading-none whitespace-nowrap text-rb-500 bg-rb-500/10"
                title={runRowsTitle(agg.count, agg.verb)}
              >
                {agg.count.toLocaleString("en-US")}
              </span>
            )}
          </span>
        )
      );
    });
  // A one-row group always has its figures: with no sums they are its events'
  // sheet, and nothing else opens it.
  const hasSums = whole || legAggs.length > 0 || !!lead || !!sheetLead || !!extraHeader || !!explain;

  // The members the sheet reads: a client-grouped run's cards, or a served
  // folder's once read (the summary's open asks for them).
  const collector = sheetMembers != null && (
    <GroupSheetCollector
      members={sheetMembers}
      count={count}
      rows={rows}
      label={kindWord}
      merge={mergeSheet}
      onSheet={onSheet}
    />
  );

  // ── T3: the group's Explanation (rails-ops TO-DO-ui-jobs 372, decision
  // 0044). One generator for every family and run kind, as bullets, each
  // dropped where its data is missing: what happened (who, how many of what,
  // when, the sums verb by verb), the effective price where an adverse run
  // cleared a dollar debt against collateral, each side's before and after,
  // and where the members are. At most two figures to a bullet beyond the
  // count and the dates, and five bullets.
  const W = GROUP_EXPLANATION_WORDS;
  const saidLegs = statedSums.filter((a) => !unreadOf(undefined, a.symbol));
  const bold = (n: ReactNode) => <strong className="font-semibold text-foreground">{n}</strong>;
  // A leg whose verb is the one before it drops the verb: "borrowed 400 GHO
  // and 575 USDC".
  const sumClause = (a: RunAggregate, verb: boolean) => (
    <>
      {verb && `${runPastTense(a.verb)} `}
      <Prov echo value={sumExact(a)} symbol={a.symbol} info={runProv(a)}>
        {bold(<ExactTip text={fmtHeaderMagnitude(a.value, a.symbol)} exact={sumExact(a)} symbol={a.symbol} />)}
      </Prov>{" "}
      {a.symbol}
    </>
  );
  const joinAnd = (legs: RunAggregate[]) =>
    legs.map((a, i) => (
      <Fragment key={`${a.verb}_${a.symbol}`}>
        {i > 0 && ` ${W.and} `}
        {sumClause(a, runSaysVerb(legs, i))}
      </Fragment>
    ));
  const pairs: RunAggregate[][] = [];
  for (let i = 0; i < saidLegs.length; i += 2) pairs.push(saidLegs.slice(i, i + 2));
  const bullets: ReactNode[] = [];
  // The group's name counts every event it holds: its own kind, then the rest.
  const nameText = groupName(named ?? { n: count, other: 0 }, memberNoun, memberPlural);
  const span = spanWords(fromTs, toTs);
  // Who: the holder on an owner's run, a third party where the caller says
  // the members are another party's acts (`byOwner` false on an external
  // run: Maple's queue fills); a run of transfers, of the owner's losses or
  // of mixed events names its events alone.
  const who = explain?.who
    ? explain.who
    : actedByOwner && spineIcon !== "custody"
      ? W.holder
      : spineIcon === "external" && byOwner === false
        ? W.thirdParty
        : null;
  const shownPairs = pairs.slice(0, MAX_LEG_BULLETS);
  const unsaid = saidLegs.length - shownPairs.flat().length;
  bullets.push(
    who ? (
      <>
        {who} {countText} {span}
        {pairs[0] && (
          <>
            {" "}
            {W.inAll} {joinAnd(pairs[0])}
          </>
        )}
        .
      </>
    ) : (
      <>
        {countText} {span}
        {pairs[0] && <> {joinAnd(pairs[0])}</>}.
      </>
    ),
  );
  for (const pair of shownPairs.slice(1))
    bullets.push(
      <>
        {W.also} {joinAnd(pair)}.
      </>,
    );
  if (unsaid > 0) bullets.push(W.moreSums(unsaid));
  bullets.push(...(explain?.lines ?? []));
  const priced = adverse && effectivePrice ? runEffectivePrice(saidLegs) : null;
  if (priced) {
    bullets.push(
      <>
        {W.price}{" "}
        <Prov
          value={formatExact(priced.price)}
          symbol={isDollarStable(priced.debt.symbol) ? undefined : priced.debt.symbol}
          info={priceProv(priced.debt, priced.coll, count, memberPlural)}
        >
          {bold(runPriceFigure(priced))}
        </Prov>{" "}
        {W.per} {priced.coll.symbol}.
      </>,
    );
  }
  const sideOf = (label: string): FlowSide => (/debt/i.test(label) ? "debt" : "collateral");
  const covered = new Set<string>(explain?.covers ?? []);
  for (const st of stateSpan ?? []) {
    covered.add(sideOf(st.label));
    bullets.push(
      <>
        {capitalFirst(/^the /i.test(st.label) ? st.label : `the ${st.label}`)} {W.wentFrom} {bold(stateAmount(st.from))}{" "}
        {W.to} {bold(stateAmount(st.to))} {st.symbol}.
      </>,
    );
  }
  bullets.push(...sheetSideBullets(merged?.sheet, covered));
  // The collector and the folder's read sit in the Explanation too, so the
  // members are read and the sheet's sides reach the bullets while it is open.
  const explainer = groupExplainer(
    bullets,
    <>
      {hasSums && collector}
      {hasSums && asks && <AskMembers onOpen={onOpen} />}
    </>,
  );
  const clientRows = !onOpen && sheetMembers === null ? flatMembers(children) : null;
  /** The Figures tab: the members' merged sheet, its skeleton while they are
   *  collected, or the sums where the members draw no sheet (Liquity V2's
   *  redemption group draws its members' sheet alone). */
  const summary = merged ? (
    <div data-group-summary="" data-group-sheet="">
      {collector}
    </div>
  ) : merged === undefined && (sheetMembers != null || asks) ? (
    <div data-group-summary="">
      {collector}
      {asks && <AskMembers onOpen={onOpen} />}
      <div className="relative">
        <SheetSkeleton />
        {wait && <WaitNote wait={wait} ask={onRetry} />}
      </div>
    </div>
  ) : sheetMembers === null ? (
    <div data-group-summary="">
      <GroupEnds ends={ends} range={numberRange} members={clientRows ? endMembers(clientRows) : endCards} count={rows}>
        {sums("", true)}
        {extraHeader}
      </GroupEnds>
    </div>
  ) : (
    <div data-group-summary="">
      {collector}
      {asks && <AskMembers onOpen={onOpen} />}
      {/* The header above names the group (`lead`) and dates it: the strip
          states the sums and their counts. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 pt-3 pb-4">
        {folder && (
          <span data-prov-exempt="" className="inline-flex items-center text-rb-500">
            <Calculator size={15} strokeWidth={2} aria-label="Sums over the group" />
          </span>
        )}
        {sums("", true)}
        {extraHeader}
      </div>
    </div>
  );

  /** T1: the kind word in the run's tone, the sums where the spine does not
   *  carry them, the date range in the time slot. */
  const head = (
    <div data-anatomy="L6" className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-5 pt-4 pb-3">
      {lead ? (
        <span className="inline-flex items-center text-sm" data-group-word="">
          {lead}
        </span>
      ) : groupPill ? null : (
        <span
          className={`inline-flex items-center text-sm font-medium ${VERB_CLASSES[adverse ? tone : "neutral"]}`}
          data-group-word=""
        >
          {kindWord}
        </span>
      )}
      {sums(hideVal, false)}
      {extraHeader}
      <GroupHeadRange>
        <span className="evt-meta ml-auto inline-flex items-center gap-2 whitespace-nowrap">
          <span className="text-xs text-foreground">{range}</span>
        </span>
      </GroupHeadRange>
    </div>
  );

  // What sits under the header while it is open. A client-grouped run has its
  // members already; a served folder has them, or a skeleton, or one stated
  // sentence — and never nothing, because an empty expanded area reads as
  // "there was nothing here" and a folder is never empty.
  const staleLine = stale ? (
    <p key="stale" className="px-5 text-[11px] leading-relaxed text-rb-500">
      This position has moved since the page was opened; reload for the current history.
    </p>
  ) : null;
  // The frame draws its members as a list (`WindowedMembers`), so each line
  // that stands in their place carries a key.
  let body: ReactNode = children;
  const reading = {
    "data-anatomy": "L6.1",
    "data-group-page": "reading",
    "data-group-page-of": `${membersId} first`,
    ref: late,
  };
  if (onOpen) {
    if (error) {
      body = (
        <p
          key="error"
          data-anatomy="L6.1"
          data-group-page="failed"
          data-group-page-of={`${membersId} first`}
          className="px-5 text-[11px] leading-relaxed text-rb-500"
        >
          <span className="text-foreground">These events could not be loaded.</span> {error} The figures above are
          unchanged.
        </p>
      );
    } else if (members) {
      body = members;
    } else if (wait) {
      body = (
        <div key="reading" className="relative" {...reading} data-group-page={waitHook(wait)}>
          <SkeletonBlock height={MEMBERS_SKELETON_HEIGHT} bars={null} />
          <WaitNote wait={wait} ask={onRetry} />
        </div>
      );
    } else {
      // Undefined members and no error means the read is still out. There is
      // no spinner: a spinner implies a fast answer is coming, and a first
      // open on a cold position pays for the whole grouping pass.
      body = readingLine ? (
        <div key="reading" className="relative" aria-busy="true" {...reading}>
          <SkeletonBlock height={MEMBERS_SKELETON_HEIGHT} bars={null} />
          <p className="absolute inset-x-0 top-5 px-5 text-center text-xs text-rb-500" role="status">
            Reading {countText}&hellip;
            {rows > LARGE_GROUP && (
              <span className="block" data-group-large="">
                All {rows.toLocaleString("en-US")} events in this group load together, which can take a while.
              </span>
            )}
          </p>
        </div>
      ) : (
        <div key="reading" {...reading}>
          <SkeletonBlock height={MEMBERS_SKELETON_HEIGHT} />
        </div>
      );
    }
  }

  // The phone caption and the phone control's name: the word and the range
  // ("Redemptions · 1 Oct '25 – 12 Oct '25"); the count is the pill's.
  const spokenRange = sameDay ? formatDate(fromTs) : `${formatDate(fromTs)} to ${formatDate(toTs)}`;
  // A row with no pill says how many events it holds, where its name does not.
  const spokenSize = whole
    ? `${groupWord || rows !== count ? `, ${rows.toLocaleString("en-US")} events` : ""}${rangeText ? `, ${rangeText}` : ""}`
    : "";
  const spokenSums = statedSums
    .filter((agg) => !unreadOf(undefined, agg.symbol))
    .map((agg) => `${agg.verb.toLowerCase()} ${spokenAmount(agg.value)} ${agg.symbol}`);

  return (
    <GroupFrame
      open={open}
      canClose={!forceOpen}
      count={count}
      rows={rows}
      show={showMenu.show}
      hide={hide}
      membersId={membersId}
      range={numberRange}
      isLast={isLast}
      closed={
        <EventCard
          avatar={null}
          groupMenu={showMenu}
          groupPill={groupPill}
          groupWord={groupWord ?? nameText}
          numberSlot={numberRange ? <GroupEndNumber n={Math.max(numberRange[0], numberRange[1])} at="hi" /> : undefined}
          slots={{
            spine: legsColumn,
            head: { row: head },
            caption: "",
            cells: { none: "A run's figures are its members' sums, stated in the summary." },
            sheet: merged ? (sheetLead ? { ...merged.sheet, lead: sheetLead } : merged.sheet) : undefined,
            price: merged?.price,
            ledgers: { none: "A run's ledgers are its members'.", standard: "S129" },
            notes: hasSums ? summary : undefined,
            explainer,
            learnMore: { none: "A run's card has no learn-more modal.", standard: "S132" },
          }}
          phoneCaption={
            <>
              {kindWord} <span data-caption-sep="">&middot;</span>{" "}
              <span className="whitespace-nowrap text-foreground" data-caption-tail="">
                {range}
              </span>
            </>
          }
          spokenCaption={`${kindWord}, ${spokenRange}`}
          label={`${whole ? (groupWord ?? nameText) : nameText}${spokenSize}, ${spokenRange}${spokenSums.length ? `: ${spokenSums.join(", ")}` : ""}`}
          group="summary"
          nameKey={nameKey}
          muted={muted}
          columnDate={
            <span className="whitespace-nowrap text-xs text-foreground" title={spokenRange}>
              {formatDaySpan(fromTs, toTs)}
            </span>
          }
          columnTxs={groupTxs}
          columnEvents={rows}
        />
      }
      members={body}
      membersLead={onOpen && !error && members ? (membersNote ?? staleLine) : undefined}
    />
  );
}

/** Over the place of members not read: why, and the way to ask again. */
function WaitNote({ wait, ask }: { wait: ReadWait; ask?: () => void }) {
  return (
    <p
      className="absolute inset-x-0 top-5 z-10 px-5 text-center text-xs text-rb-500"
      data-prov-exempt=""
      data-group-wait-note=""
    >
      <span className="rounded bg-[var(--event-cell,var(--background))] px-2 py-1">
        <span role="status">
          <span className="text-foreground">
            {notYet(wait) ? "These events are not read yet." : "These events could not be loaded."}
          </span>{" "}
          <WaitWords wait={wait} />
        </span>{" "}
        {ask && <AskAgain wait={wait} ask={ask} />}
      </span>
    </p>
  );
}

/** A served folder's members read, started when its summary card opens. */
function AskMembers({ onOpen }: { onOpen: () => void }) {
  useEffect(() => onOpen(), [onOpen]);
  return null;
}

/** The group Explanation's words (rails-ops TO-DO-ui-jobs 372), the same on
 *  every family's. */
export const GROUP_EXPLANATION_WORDS = {
  holder: "The holder made",
  thirdParty: "A third party made",
  inAll: "and in all",
  and: "and",
  also: "They also",
  price: RUN_PRICE_WORDS.price,
  per: RUN_PRICE_WORDS.per,
  wentFrom: "went from",
  to: "to",
  side: { collateral: "The collateral", debt: "The debt" } as Record<FlowSide, string>,
  moreSums: (n: number) => `The Figures tab has the other ${n.toLocaleString("en-US")} sums.`,
  /** A header verb that is a participle, in the past tense a sentence takes
   *  (lib/shared/run-verbs.ts). */
  pastTense: RUN_PAST_TENSE,
};

const boldFig = (n: ReactNode) => <strong className="font-semibold text-foreground">{n}</strong>;

/** A sheet figure in an explanation bullet: bold, echoing the sheet's receipt. */
export function sheetFig(f: SheetFigure, symbol?: string): ReactNode {
  return f.info ? (
    <Prov echo info={f.info} value={sheetFigureValue(f)} symbol={symbol}>
      {boldFig(f.text)}
    </Prov>
  ) : (
    boldFig(f.text)
  );
}

/** "The debt went from X to Y BOLD." for each side of a group's merged sheet
 *  that states its before and after and is not in `covered` (side ids); a
 *  side the group left where it found it says nothing. Where the group moved a
 *  debt whose total is not known, the reason stands there. */
export function sheetSideBullets(sheet: EventSheet | undefined, covered: Set<string>): ReactNode[] {
  const W = GROUP_EXPLANATION_WORDS;
  // Dollar figures compare their cents: $2,000.80 and $2,001.10 both read $2,001.
  // Two under a cent have nothing to tell apart.
  const tiny = (f: SheetFigure) => f.exact != null && f.exact !== 0 && Math.abs(f.exact) < 0.01;
  const same = (x: SheetFigure, y: SheetFigure) =>
    x.value != null && y.value != null
      ? exactNumber(x.value) === exactNumber(y.value)
      : x.cents != null && y.cents != null
        ? x.cents === y.cents || (tiny(x) && x.text === y.text)
        : typeof x.text === "string" && x.text === y.text;
  const out: ReactNode[] = [];
  for (const s of sheet?.sides ?? []) {
    const key = s.id ?? s.side;
    if (covered.has(key)) continue;
    covered.add(key);
    const name = s.name ? `The ${s.name.toLowerCase()}` : W.side[s.side];
    if (s.unseen) {
      if (s.before && s.rows.length > 0 && s.totalTip) out.push(s.totalTip);
      continue;
    }
    const b = s.before?.amount;
    const a = s.totalAmount;
    const symbol = b?.symbol ?? a?.symbol;
    if (b && a && symbol) {
      if (!same(b, a))
        out.push(
          <>
            {name} {W.wentFrom} {sheetFig(b, symbol)} {W.to} {sheetFig(a, symbol)} {symbol}.
          </>,
        );
    } else if (s.before?.usd && "text" in s.total && !same(s.before.usd, s.total)) {
      // Two faces that read alike print their cents.
      const [from, to] =
        s.before.usd.text === s.total.text && s.before.usd.cents != null && s.total.cents != null
          ? [
              { ...s.before.usd, text: signedCents(s.before.usd.cents) },
              { ...s.total, text: signedCents(s.total.cents) },
            ]
          : [s.before.usd, s.total];
      out.push(
        <>
          {name} {W.wentFrom} {sheetFig(from)} {W.to} {sheetFig(to)}.
        </>,
      );
    }
  }
  return out;
}

/** A group's Explanation in the shell's slot: the first bullet as the teaser
 *  (`data-group-sentence`), the rest under it, at most five. It explains the
 *  position and carries no interface hint (Miles, 19 Oct 2026). `extra` mounts
 *  in the body and draws nothing (the sheet's collector). */
export function groupExplainer(bullets: ReactNode[], extra?: ReactNode) {
  const [first, ...rest] = bullets.slice(0, MAX_BULLETS);
  return {
    first: <span data-group-sentence="">{first}</span>,
    body: (
      <>
        {extra}
        <ProseExplainer items={rest} />
      </>
    ),
  };
}

/** Events past which a group that loads whole says its size while it loads. */
const LARGE_GROUP = 2_000;

/** The explanation's bullets at most (rails-ops standards/prose-limits-and-zones.md, Z2). */
export const MAX_BULLETS = 5;
/** The bullets the sums take at most, two to a bullet; the rest are counted. */
const MAX_LEG_BULLETS = 2;

function capitalFirst(s: string): string {
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
}

/** A sum as its receipt states it. */
const sumExact = (a: RunAggregate): string => decimalSumText(digitsOf(a));

/** A sum's digits; one held as a number alone has the places a double of its size holds. */
const digitsOf = (a: RunAggregate): DecimalSum =>
  (a.digits != null ? addDecimal(NO_DIGITS, a.digits, a.approx) : null) ??
  addDecimal(NO_DIGITS, toPlainDecimal(a.value), placesHeld(Math.abs(a.value))) ??
  NO_DIGITS;
const NO_DIGITS: DecimalSum = { digits: "0" };

/** What a receipt adds about its sums: digits that are approximate, and events left out. */
function sumNotes(sums: RunAggregate[]): string {
  const unread = Math.max(...sums.map((a) => a.unread ?? 0));
  return [
    sums.some((a) => digitsOf(a).approx != null) ? DIFFERENCE_NOTE : "",
    unread > 0
      ? `The total is incomplete: it leaves out ${printCount(unread)} ${unread === 1 ? "event whose amount" : "events whose amounts"} could not be read.`
      : "",
  ]
    .filter(Boolean)
    .map((s) => ` ${s}`)
    .join("");
}

/** The receipt of an adverse group's effective price: the debt it cleared
 *  over the collateral it took, both summed over the members. */
function priceProv(debt: RunAggregate, coll: RunAggregate, count: number, plural: string): Provenance {
  const d = debt.provWhat.toLowerCase();
  const c = coll.provWhat.toLowerCase();
  return {
    kind: "chain-derived",
    words: groupPriceNote(debt.provWhat, coll.provWhat),
    summary: `Effective price across this group. The ${d} divided by the ${c}, each summed over the ${printCount(count)} ${plural}. ${DIFFERENCE_NOTE}`,
    formula: `Σ ${d} ÷ Σ ${c}`,
    inputs: [
      { label: d, value: `${sumExact(debt)} ${debt.symbol}`, kind: "chain" },
      { label: c, value: `${sumExact(coll)} ${coll.symbol}`, kind: "chain" },
    ],
  };
}

/** A state figure as the card's grid states it: whole units from a thousand,
 *  two places below. */
function stateAmount(v: number): string {
  return numberText(v, { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 });
}

/** "between 1 and 12 Oct '25", "on 1 Sep '25", "between 28 Sep '25 and
 *  2 Oct '25". */
export function spanWords(a: number, b: number): string {
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  const d1 = shortDate(lo);
  const d2 = shortDate(hi);
  const y1 = shortDateYear(lo);
  const y2 = shortDateYear(hi);
  if (d1 === d2 && y1 === y2) return `on ${d1} ${y1}`;
  const [day1, mon1] = d1.split(" ");
  const [day2, mon2] = d2.split(" ");
  if (mon1 === mon2 && y1 === y2) return `between ${day1} and ${day2} ${mon2} ${y2}`;
  return `between ${d1} ${y1} and ${d2} ${y2}`;
}

/** A summed warning leg on the debt side: the debt cleared, repaid, written
 *  off, or the ZCHF an auction raised against it. Every other leg is the
 *  collateral taken. */
const DEBT_LEG = /^(cleared|repaid|repay|debt|liquidators repaid|written off|raised)/i;
