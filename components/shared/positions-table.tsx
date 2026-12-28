"use client";

// The rows of a position listing as one table, for every protocol whose
// position is one thing supplied against another owed (rails-ops
// reference/app-anatomy.md, region D). A protocol hands over its named parts
// (`PositionsTableParts`, one object per family in
// components/protocol/<family>/positions-table.tsx); this file owns the order
// of the columns, the phone form, the words and every class, and never asks
// which protocol it draws. A part a protocol lacks is a written reason
// (lib/shared/feature-off.ts), so a part added here asks every family for its
// answer.
//
// A row states what the index stores: whose position it is, its two sides, its
// status and when it last moved. Dollars are a stored value marked ≈, never a
// live read; Liquity V2's listing alone takes a price the api keeps
// (rails-ops decisions/0041, point 2). An ended position shows its peaks, named
// beside the amount and with no dollars (rails-ops standards/lexicon.md,
// "Number abbreviations").
//
// Below lg each row is a card of two or three lines, where a long name, tag or
// amount wraps whole; from lg it gives way. Below xl a value sits under its
// amount. The frame never scrolls, so a tip on the first row shows whole, save
// under sm in a table on trial there as one that scrolls sideways
// (`phoneScroll`, ui-jobs 1290): rows of one height, the first column pinned
// (scripts/test/positions-table-phone.test.mjs measures it on a phone).

import { Clock } from "lucide-react";
import type { ReactNode } from "react";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
  DataTableRowLink,
} from "@/components/shared/data-table/data-table";
import { PhoneScroll } from "@/components/shared/data-table/phone-scroll";
import { Icon } from "@/components/icons/icon";
import { Facehash } from "@/components/shared/facehash";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { LiquidatedBadge } from "@/components/shared/liquidated-badge";
import { MountedAge } from "@/components/shared/mounted-age";
import { OldPriceLabel } from "@/components/shared/old-price-label";
import { PositionTag } from "@/components/shared/position-tag";
import { RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot, type DotTone } from "@/components/shared/status-dot";
import type { ReceiptNote } from "@/components/shared/provenance";
import { HeadingNotes, NotedHeading } from "@/components/shared/noted-heading";
import { TipLabel } from "@/components/shared/tip-label";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { markNavStart } from "@/lib/perf/settle-marks";
import { featureOn, type Feature } from "@/lib/shared/feature-off";
import { formatTinyNonZero, TINY_AMOUNT_FLOOR } from "@/lib/utils/format";

/** One asset on a side. `amount` is null where the figure did not load: the row
 *  then reads "— USDC". */
export interface HeldAsset {
  symbol: string;
  address: string | null;
  amount: number | null;
  /** What the amount's tip adds: the block or the event the figure is from. */
  note?: string;
}

export interface PositionsTableSide<T> {
  /** The column's heading ("Supplied"). */
  label: string;
  /** What the heading opens with the inspector on: how the column is worked
   *  out, the same for every row. */
  note?: ReceiptNote;
  /** The phone's word after the value ("supplied"). */
  word: string;
  /** The phone's words where an open position holds nothing on the side. */
  empty: string;
  held: (row: T) => HeldAsset[];
  /** The side's stored dollar value; null where the holding has no price. */
  value: Feature<{
    of: (row: T) => number | null | undefined;
    title: string | ((row: T) => string);
    missing: string | ((row: T) => string);
    /** Whether the row's answer carries the figure at all; where it does not,
     *  the side draws no dollars. Left out, every row's does. */
    carried?: (row: T) => boolean;
    /** The figure is the amount at a price the server keeps, which
     *  `data-kept-price-usd` marks in place of `data-stored-usd`. */
    keptPrice?: true;
    /** When the figure's price is from, where it is old; null where it is not.
     *  It draws the site's "Old price" label, with this in the tip. */
    old?: (row: T) => string | null;
  }>;
  /** What an ended position held at its height, under the side's peak name; null
   *  where the row does not record it. */
  peak: Feature<{ label: string; title?: string; held: (row: T) => HeldAsset[] | null }>;
}

/** The holding, and the words that name it, since the column's heading does not
 *  ("Supplied, as of 20 Dec 2026"). */
export interface PositionsTableAlone {
  held: HeldAsset;
  words: string;
}

export interface PositionsTableStatus {
  word: string;
  tone: DotTone;
  /** What the word leaves out (where a passed-on position went). */
  tip?: string;
  /** The position holds nothing now, so its sides are its peaks. */
  ended: boolean;
  /** Why an ended position's peaks are left out, where its row has them. */
  peaksLeftOut?: string;
  /** The position's figures did not load, so an empty side says nothing of
   *  what it holds. */
  unread?: boolean;
}

/** A tag beside the holder: its word, or a word with a tip of its own. */
export type PositionsTableTag = string | { word: string; tip: string };

export interface PositionsTableParts<T> {
  /** Read before the table ("Aave V3 positions"). */
  caption: string;
  /** On trial (ui-jobs 1290): under sm the table scrolls sideways in place of
   *  the cards. */
  phoneScroll?: true;
  /** The position's holder; null where the index names none, and the row is
   *  then named by its first tag. */
  owner: (row: T) => string | null;
  /** What tells the holder's positions apart: a market, a vault's number. */
  tags: Feature<(row: T) => (PositionsTableTag | null | undefined | false)[]>;
  /** What names a row with no tag on its holder's own page ("Trove"). */
  noun?: string;
  sides: readonly [PositionsTableSide<T>, PositionsTableSide<T>];
  /** What an open position whose figures loaded holds where both its sides are
   *  empty (what a Morpho borrower supplies), drawn in the first side's place;
   *  null where it holds nothing else. A protocol that lists no such position
   *  leaves it out. */
  alone?: (row: T) => PositionsTableAlone | null;
  /** How near an open position is to liquidation, where the table's rows are
   *  sorted by it (the wallet page): a listing holds no current price. */
  risk?: { label: string; note?: ReceiptNote; of: (row: T) => { text: string; title?: string } | null };
  /** One more figure a listing states in a column of its own, before the
   *  status (a vault's share of its type's debt); null draws "—". */
  measure: Feature<{ label: string; note?: ReceiptNote; of: (row: T) => { text: string; title?: string } | null }>;
  /** How many times the position was used, under a heading that names what is
   *  counted; its tip says what the count leaves out. Null draws "—". */
  transactions: Feature<{ label: string; tip?: string; of: (row: T) => number | null | undefined }>;
  /** Redemptions against the position: null draws "—" and none a blank. */
  redemptions: Feature<(row: T) => number | null | undefined>;
  status: (row: T) => PositionsTableStatus;
  /** Past liquidations of a position still open: a count, or true where the
   *  index holds only that there was one. */
  pastLiquidations: Feature<(row: T) => number | boolean>;
  /** Unix seconds of the position's last event. */
  lastActivity: Feature<(row: T) => number | null>;
  /** Said under the age of a position that moved after the refresh its
   *  amounts are from: the block it moved at, or null. */
  changedSince: Feature<{ words: string; block: (row: T) => number | null }>;
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 4 });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});

/** "19.65K USDC", or "— USDC" where the amount did not load. */
export function heldText({ amount, symbol }: HeldAsset): string {
  if (amount == null) return `— ${symbol}`;
  return `${amount > 0 && amount < TINY_AMOUNT_FLOOR ? formatTinyNonZero(amount) : compact.format(amount)} ${symbol}`;
}

/** A stored dollar value: under a dollar "<$1", and "—" where the holding has no price. */
const usdText = (n: number | null | undefined): string => {
  if (n == null) return "—";
  return n < 1 ? "<$1" : `≈\u00a0${usdCompact.format(n)}`;
};

/** A side's cell where a phone scrolls the table: the icons, then the amount
 *  over its dollars. The count beside them says how many, so no "+N". */
const PHONE_SIDE =
  "max-sm:grid max-sm:grid-cols-[auto_1fr] max-sm:items-center max-sm:gap-x-1.5 max-sm:[&_[data-asset-cluster]>[data-prov-exempt]]:hidden";

/** A phone's words for dollars that are not there, which open to why. */
function NoValue({ word, why }: { word: string; why: string }) {
  return (
    <RevealTip focusable wrap label={`${word}: ${why}`} tip={why} className="focus-ring rounded-sm sm:hidden">
      <span className="tip-underline">{word}</span>
    </RevealTip>
  );
}

/** What an ended position held of several assets at its peaks: a count that
 *  opens to the amounts, so the row keeps its height. No one asset leads, since
 *  ranking them takes a price. */
function PeakCount({ held, label }: { held: HeldAsset[]; label: string }) {
  const amounts = held.map(heldText);
  return (
    <RevealTip
      focusable
      label={`${label}, ${held.length} assets: ${amounts.join(", ")}`}
      tip={amounts.map((a, i) => (
        <span key={held[i].address ?? i} className="block">
          {a}
        </span>
      ))}
      className="focus-ring rounded-sm"
    >
      <span className="tip-underline">{`${held.length} assets`}</span>
    </RevealTip>
  );
}

/** What the row shows on a side: the holding now, or an ended position's peaks. */
const heldOn = <T,>(side: PositionsTableSide<T>, row: T, ended: boolean): HeldAsset[] =>
  ended ? (featureOn(side.peak)?.held(row) ?? []) : side.held(row);

/** One side of a position, in two cells under one header: its icons with the
 *  amount (a count where it is several assets), then its stored dollar value,
 *  or the peak's name on an ended position, which starts at the same place on
 *  every row. Below xl the second line of the first cell holds both. "No debt"
 *  is said only of an open position whose figures loaded; an empty side of any
 *  other row is a dash. */
function SideCells<T>({
  row,
  side,
  col,
  status,
  alone,
  recorded,
  scroll,
}: {
  row: T;
  side: PositionsTableSide<T>;
  col: string;
  status: PositionsTableStatus;
  /** Set on a row that holds this alone: the first side draws it, and a phone
   *  leaves the second out. */
  alone: PositionsTableAlone | null;
  /** The row records a peak on one of its sides. */
  recorded: boolean;
  /** The table scrolls sideways on a phone (`phoneScroll`). */
  scroll: boolean;
}) {
  const { ended } = status;
  const peak = featureOn(side.peak);
  const stated = featureOn(side.value);
  const valued = stated?.carried?.(row) === false ? undefined : stated;
  const lone = col === "supplied" ? alone : null;
  const held = lone ? [lone.held] : heldOn(side, row, ended);
  const label = (ended && peak?.label) || side.label;
  const unstated = ended || status.unread;
  // Why an empty side of a row that is not open and read is a dash. A position
  // held something once, so one with no peak on either side has none recorded.
  const noFigure = ended
    ? (status.peaksLeftOut ??
      (!recorded || !peak
        ? "An ended position's highest amounts are not recorded here."
        : peak.held(row)
          ? "There was none."
          : "Not recorded here."))
    : status.unread
      ? "Not loaded."
      : undefined;
  const usd = valued?.of(row);
  const old = (!ended && !lone && usd != null && valued?.old?.(row)) || null;
  const oldPrice = old && <OldPriceLabel note={{ word: "Old price", lines: [old] }} />;

  let value: ReactNode = null;
  const usdTitle = typeof valued?.title === "function" ? valued.title(row) : valued?.title;
  const missing = typeof valued?.missing === "function" ? valued.missing(row) : valued?.missing;
  // A side of several assets has no total where one of them has no price.
  const whyNone =
    usd === undefined
      ? "Not loaded."
      : held.length > 1
        ? "At least one of these assets had no price when this listing last refreshed."
        : missing;
  if (lone) value = <span data-alone="">{lone.words}</span>;
  else if (ended)
    value = <span title={peak?.title ?? "The highest balance this position recorded in each asset."}>{label}</span>;
  else if (valued)
    value = (
      <span
        title={usd === undefined ? "Not loaded." : usd === null ? missing : usdTitle}
        {...{ [valued.keptPrice ? "data-kept-price-usd" : "data-stored-usd"]: usd ?? "none" }}
      >
        {scroll && usd == null && whyNone ? (
          <>
            <NoValue word={usd === undefined ? "Not loaded" : "No price"} why={whyNone} />
            <span className="max-sm:hidden">{usdText(usd)}</span>
          </>
        ) : (
          usdText(usd)
        )}
      </span>
    );

  return (
    <>
      <DataTableCell
        label={lone ? undefined : side.label}
        valign="middle"
        data-col={col}
        data-dt-stack-hidden={alone && !lone ? "" : undefined}
        className={`${lone ? "max-lg:basis-full" : "max-lg:basis-[calc(50%-6px)]"} max-lg:self-start xl:w-px xl:pr-0! ${scroll ? "max-sm:min-w-32" : ""}`}
      >
        {held.length === 0 ? (
          <span className="text-rb-500" title={noFigure}>
            <span aria-hidden className={unstated ? undefined : "max-lg:hidden"}>
              —
            </span>
            <span aria-hidden className={unstated ? "block text-xs xl:hidden" : "lg:hidden"}>
              {unstated ? label : side.empty}
            </span>
            <span className="sr-only">{noFigure ? `${label}: ${noFigure}` : "None"}</span>
          </span>
        ) : (
          <span
            className={`block whitespace-nowrap tabular-nums ${scroll ? PHONE_SIDE : ""}`}
            data-peak-side={ended ? held.length : undefined}
          >
            <span
              className={`flex items-center gap-2 ${scroll ? "max-sm:contents max-sm:[&>:first-child]:row-span-2" : ""}`}
              title={ended ? undefined : held.map((a) => a.symbol).join(", ")}
            >
              <InlineAssetCluster assets={held} size={20} overlap={7} max={3} />
              {held.length === 1 ? (
                <span
                  className={`min-w-0 ${scroll ? "max-sm:max-w-32 max-sm:truncate sm:max-lg:whitespace-normal" : "max-lg:whitespace-normal"} lg:max-w-[150px] lg:truncate xl:max-w-[200px]`}
                  title={held[0].note ? `${heldText(held[0])}. ${held[0].note}` : heldText(held[0])}
                >
                  {heldText(held[0])}
                </span>
              ) : ended ? (
                <PeakCount held={held} label={label} />
              ) : (
                `${held.length} assets`
              )}
            </span>
            <span
              className={`${oldPrice ? "flex flex-wrap items-center gap-x-1.5 gap-y-1" : "block"} text-xs text-rb-500 xl:hidden`}
            >
              <span>
                {value}
                {!ended && !lone && (
                  <span aria-hidden className={`${value ? "" : "lg:hidden"} ${scroll ? "max-sm:hidden" : ""}`}>
                    {value ? ` ${side.word}` : side.label}
                  </span>
                )}
              </span>
              {oldPrice}
            </span>
          </span>
        )}
      </DataTableCell>
      <DataTableCell
        valign="middle"
        data-col={`${col}-value`}
        data-dt-stack-hidden=""
        className="whitespace-nowrap tabular-nums text-rb-500 max-xl:p-0!"
      >
        <span className={`max-xl:hidden ${oldPrice ? "flex items-center gap-1.5" : ""}`}>
          {held.length > 0 && value}
          {held.length > 0 && oldPrice}
        </span>
      </DataTableCell>
    </>
  );
}

function MeasureCell({
  label,
  figure,
  col = "measure",
  half = false,
}: {
  label: string;
  figure: { text: string; title?: string } | null;
  col?: "measure" | "risk";
  /** Two such figures share a phone's line. */
  half?: boolean;
}) {
  return (
    <DataTableCell
      label={label}
      valign="middle"
      data-col={col}
      data-dt-stack-hidden={figure ? undefined : ""}
      className={`whitespace-nowrap tabular-nums max-lg:text-xs max-lg:text-rb-500 ${half ? "max-lg:basis-[calc(50%-6px)]" : "max-lg:basis-full"}`}
    >
      <span aria-hidden className="lg:hidden">{`${label} `}</span>
      <span title={figure?.title}>{figure?.text ?? "—"}</span>
    </DataTableCell>
  );
}

/** The count is the first column to go as the table narrows; a phone draws
 *  neither it nor the redemptions. */
const COUNT_FROM = "max-xl:hidden";
/** The same where a phone scrolls to it. */
const COUNT_SCROLLED = "sm:max-xl:hidden";

const REDEMPTIONS = "Redemptions";
const count = (n: number) => n.toLocaleString("en-US");
const countText = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : count(n));

/** The card's redemption triangle and count, blank where there were none. */
function Redemptions({ n }: { n: number | null | undefined }) {
  if (n == null) return "—";
  if (n === 0) return <span className="sr-only">None</span>;
  return (
    <span
      className="inline-flex items-center gap-1 text-caution-400"
      title={`Redeemed against ${count(n)} time${n === 1 ? "" : "s"}`}
    >
      <Icon name="triangle" size={12} />
      <span className="font-semibold">{count(n)}</span>
    </span>
  );
}

/** A phone's mark on a row whose amounts are from before its last event; the
 *  words open on a press. */
function ChangedMark({ words, block }: { words: string; block: number }) {
  const said = `${words[0].toUpperCase()}${words.slice(1)}, at block ${count(block)}. The amounts are from before that.`;
  return (
    <RevealTip
      focusable
      wrap
      label={said}
      tip={said}
      className="focus-ring -m-2 rounded-full p-2 text-rb-500 sm:hidden"
    >
      <Clock size={13} aria-hidden data-row-changed-mark="" />
    </RevealTip>
  );
}

/** The card's mark on an open position liquidated before. */
function PastLiquidations({ n }: { n: number | boolean }) {
  return n ? <LiquidatedBadge count={n === true ? undefined : n} /> : null;
}

/** A tag this short shows whole ("LLTV 94.5%", an ID as "572289…5833"); a
 *  longer one gives way. */
const SHORT_TAG = 11;

const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function Name({
  owner,
  tags,
  href,
  status,
  past,
  at,
  wallet,
  noun = "Position",
  mark,
}: {
  owner: string | null;
  tags: { word: string; tip: string }[];
  /** None on a row with no page: the name is text. */
  href: string | undefined;
  status: PositionsTableStatus;
  past: number | boolean;
  at: number | null;
  /** On the holder's own page: the tags alone name the row. */
  wallet: boolean;
  noun?: string;
  /** Set where the table scrolls sideways on a phone: the name over its tags
   *  and this mark, no status or age. */
  mark?: ReactNode;
}) {
  const scroll = mark !== undefined;
  const name = useEnsName(owner);
  const pills = wallet || owner ? tags : tags.slice(1);
  // Three short tags take a second line where one does not hold them.
  const wraps = pills.length > 2 && pills.every((t) => t.word.length <= SHORT_TAG);
  const drawn = pills.map((t) => (
    <PositionTag
      key={t.word}
      title={t.tip}
      className={t.word.length > SHORT_TAG ? "min-w-0 truncate lg:max-w-32" : "shrink-0"}
    >
      {t.word}
    </PositionTag>
  ));
  const link = {
    title: name ? `${name} · ${owner}` : (owner ?? undefined),
    className: wallet
      ? "flex min-w-0 flex-wrap items-center gap-2"
      : name || !owner
        ? `min-w-0 truncate ${scroll ? "max-w-full" : ""}`
        : "shrink-0",
    "data-wallet-label": name ? "name" : owner ? "address" : undefined,
  };
  const label = wallet
    ? drawn.length > 0
      ? drawn
      : noun
    : (name ?? (owner ? <span className="font-mono text-[13px]">{shortAddress(owner)}</span> : tags[0]?.word));
  const named = href ? (
    <DataTableRowLink href={href} {...link}>
      {label}
    </DataTableRowLink>
  ) : (
    <span {...link}>{label}</span>
  );
  return (
    // A phone's line takes what fits of these whole, and the rest wrap under it.
    <span
      className={`flex min-w-0 items-center gap-x-2 gap-y-1 ${scroll ? "max-sm:gap-x-1.5 sm:max-lg:flex-wrap" : "max-lg:flex-wrap"} lg:overflow-x-clip ${wraps ? "lg:flex-wrap" : ""}`}
    >
      {owner && <Facehash address={owner} size={20} />}
      {scroll ? (
        <span className="max-sm:flex max-sm:max-w-22 max-sm:min-w-0 max-sm:flex-col max-sm:items-start max-sm:gap-1 sm:contents">
          {named}
          <span className="max-sm:flex max-sm:max-w-full max-sm:items-center max-sm:gap-1.5 sm:contents">
            {!wallet && drawn}
            {mark}
          </span>
        </span>
      ) : (
        <>
          {named}
          {!wallet && drawn}
        </>
      )}
      {/* On a phone the status and the age close the first line, in place of their cells. */}
      <span
        className={`ml-auto inline-flex shrink-0 items-center gap-1.5 text-xs text-rb-500 lg:hidden ${scroll ? "max-sm:hidden" : ""}`}
      >
        <PastLiquidations n={past} />
        <StatusDot tone={status.tone} />
        <span className={status.word === "Open" ? "sr-only" : undefined}>{status.word}</span>
        {at != null && <MountedAge from={at} short />}
      </span>
    </span>
  );
}

export function PositionsTable<T>({
  rows,
  parts,
  hrefFor,
  keyFor,
  wallet = false,
  hooksFor,
}: {
  rows: T[];
  parts: PositionsTableParts<T>;
  /** Null for a row with no page. */
  hrefFor: (row: T) => string | null;
  keyFor: (row: T) => string;
  /** On the holder's own page: a row starts with its tags, and a column no row
   *  fills is left out. */
  wallet?: boolean;
  /** Attributes for the row, which the verifiers read. */
  hooksFor?: (row: T) => Record<`data-${string}`, string>;
}) {
  const filled = <F,>(part: F | undefined, has: (part: F) => boolean) =>
    part !== undefined && (!wallet || has(part)) ? part : undefined;
  const tagsOf = featureOn(parts.tags);
  const measure = filled(featureOn(parts.measure), (m) => rows.some((r) => m.of(r) != null));
  const risk = filled(parts.risk, (m) => rows.some((r) => m.of(r) != null));
  const redemptionsOf = filled(featureOn(parts.redemptions), (of) => rows.some((r) => of(r) !== 0));
  // A listing with both a figure and redemptions has no room for the count at
  // the page's widest: with ended rows, whose peaks are named, it would cut the
  // ID. No column depends on which rows are shown.
  const full = !wallet && measure !== undefined && redemptionsOf !== undefined;
  const transactions = full
    ? undefined
    : filled(featureOn(parts.transactions), (t) => rows.some((r) => t.of(r) != null));
  const redemptionsFrom = full ? "max-xl:hidden" : "";
  const pastOf = featureOn(parts.pastLiquidations);
  const activityOf = featureOn(parts.lastActivity);
  const changed = featureOn(parts.changedSince);
  const scroll = parts.phoneScroll === true;
  const countFrom = scroll ? COUNT_SCROLLED : COUNT_FROM;
  const noted = [...parts.sides, risk, measure].flatMap((c) => (c?.note ? [{ label: c.label, note: c.note }] : []));
  const table = (
    <>
      <HeadingNotes notes={noted} className="lg:hidden" />
      <DataTable
        caption={parts.caption}
        stacked
        stackBelow="lg"
        compact
        phoneScroll={scroll}
        className={scroll ? "sm:overflow-visible!" : "overflow-visible!"}
        data-dt-frame=""
        tableClassName="text-sm"
        data-positions-table=""
        // A row's receipts are on its position's page. The listings mount no receipts scope; the wallet page does.
        data-prov-exempt={wallet ? "" : undefined}
      >
        <DataTableHead>
          <DataTableHeader label="Position" />
          {parts.sides.map((s) => (
            <DataTableHeader key={s.label} label={<NotedHeading text={s.label} note={s.note} />} colSpan={2} />
          ))}
          {risk && <DataTableHeader label={<NotedHeading text={risk.label} note={risk.note} />} />}
          {measure && <DataTableHeader label={<NotedHeading text={measure.label} note={measure.note} />} />}
          {transactions && (
            <DataTableHeader
              label={<TipLabel text={transactions.label} tip={transactions.tip} />}
              align="right"
              className={countFrom}
            />
          )}
          {redemptionsOf && <DataTableHeader label={REDEMPTIONS} align="right" className={redemptionsFrom} />}
          <DataTableHeader label="Status" />
          {activityOf && <DataTableHeader label="Last activity" align="right" />}
        </DataTableHead>
        <DataTableBody>
          {rows.map((row) => {
            const href = hrefFor(row) ?? undefined;
            const status = parts.status(row);
            const owner = wallet ? null : parts.owner(row);
            const past = status.ended ? 0 : (pastOf?.(row) ?? 0);
            const at = activityOf?.(row) ?? null;
            const movedAt = changed?.block(row) ?? null;
            const alone =
              parts.alone && !status.ended && !status.unread && parts.sides.every((s) => s.held(row).length === 0)
                ? parts.alone(row)
                : null;
            const recorded = status.ended && parts.sides.some((s) => heldOn(s, row, true).length > 0);
            return (
              <DataTableRow
                key={keyFor(row)}
                href={href}
                data-position-row={owner ?? keyFor(row)}
                onClickCapture={href ? () => markNavStart(href) : undefined}
                {...hooksFor?.(row)}
              >
                <DataTableCell
                  rowHeader
                  valign="middle"
                  className={`${scroll ? "dt-phone-pin max-sm:pl-4 sm:max-lg:pr-0!" : "max-lg:pr-0!"} lg:h-12 lg:w-[32%] lg:max-w-0 xl:w-[27%]`}
                >
                  <Name
                    owner={owner}
                    tags={(tagsOf?.(row) ?? []).flatMap((t) =>
                      !t ? [] : typeof t === "string" ? { word: t, tip: t } : t,
                    )}
                    href={href}
                    status={status}
                    past={past}
                    at={at}
                    wallet={wallet}
                    noun={parts.noun}
                    mark={
                      !scroll ? undefined : changed && movedAt != null ? (
                        <ChangedMark words={changed.words} block={movedAt} />
                      ) : null
                    }
                  />
                </DataTableCell>
                {parts.sides.map((side, i) => (
                  <SideCells
                    key={side.label}
                    row={row}
                    side={side}
                    col={i === 0 ? "supplied" : "debt"}
                    status={status}
                    alone={alone}
                    recorded={recorded}
                    scroll={scroll}
                  />
                ))}
                {risk && <MeasureCell label={risk.label} figure={risk.of(row)} col="risk" half={measure != null} />}
                {measure && <MeasureCell label={measure.label} figure={measure.of(row)} half={risk != null} />}
                {transactions && (
                  <DataTableCell
                    label={transactions.label}
                    align="right"
                    valign="middle"
                    data-col="transactions"
                    data-dt-stack-hidden=""
                    data-prov-exempt=""
                    className={`whitespace-nowrap tabular-nums ${countFrom} ${scroll ? "max-sm:min-w-26" : ""}`}
                  >
                    {countText(transactions.of(row))}
                  </DataTableCell>
                )}
                {redemptionsOf && (
                  <DataTableCell
                    label={REDEMPTIONS}
                    align="right"
                    valign="middle"
                    data-col="redemptions"
                    data-dt-stack-hidden=""
                    data-prov-exempt=""
                    className={`whitespace-nowrap tabular-nums ${redemptionsFrom}`}
                  >
                    <Redemptions n={redemptionsOf(row)} />
                  </DataTableCell>
                )}
                <DataTableCell label="Status" valign="middle" data-col="status" data-dt-stack-hidden="">
                  <span
                    className="inline-flex items-center gap-1.5 whitespace-nowrap"
                    data-card-status-dot={status.tone}
                    title={status.tip ?? status.word}
                  >
                    <StatusDot tone={status.tone} />
                    {status.word}
                    <PastLiquidations n={past} />
                  </span>
                </DataTableCell>
                {activityOf && (
                  <DataTableCell
                    label="Last activity"
                    align="right"
                    valign="middle"
                    data-col="last-activity"
                    data-dt-stack-hidden={movedAt == null ? "" : undefined}
                    className="text-rb-500 max-lg:basis-full max-lg:text-left"
                  >
                    <span className={`whitespace-nowrap ${scroll ? "sm:max-lg:hidden" : "max-lg:hidden"}`}>
                      {at == null ? "—" : <MountedAge from={at} suffix=" ago" short />}
                    </span>
                    {movedAt != null && (
                      <span
                        className={`block text-[11px] leading-tight lg:whitespace-nowrap ${scroll ? "max-sm:hidden" : ""}`}
                        data-row-changed-after={movedAt}
                      >
                        {changed?.words}
                      </span>
                    )}
                  </DataTableCell>
                )}
              </DataTableRow>
            );
          })}
        </DataTableBody>
      </DataTable>
    </>
  );
  if (!scroll) return table;
  const columns = [
    { label: "Position" },
    ...parts.sides.map((s) => ({ label: s.label })),
    risk && { label: risk.label },
    measure && { label: measure.label },
    transactions && { label: transactions.label, tip: transactions.tip, right: true },
    redemptionsOf && { label: REDEMPTIONS, right: true },
    { label: "Status" },
    activityOf && { label: "Last activity" },
  ].filter((c) => c !== undefined);
  return <PhoneScroll columns={columns}>{table}</PhoneScroll>;
}
