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
// amount. The frame never scrolls, so a tip on the first row shows whole
// (scripts/test/positions-table-phone.test.mjs measures it on a phone), save
// under sm where a protocol's `phone` asks for the table of one-line rows that
// scrolls sideways (positions-table-phone.tsx): its cells stand in the same
// rows, which globals.css shows on a phone in place of these.

import type { ReactNode } from "react";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
  DataTableRowPicture,
  DataTableRowLink,
  type DataTableDir,
} from "@/components/shared/data-table/data-table";
import { Facehash } from "@/components/shared/facehash";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { MountedAge } from "@/components/shared/mounted-age";
import { OldPriceLabel } from "@/components/shared/old-price-label";
import {
  countText,
  PastLiquidations,
  REDEMPTIONS,
  Redemptions,
  shortAddress,
} from "@/components/shared/positions-table-marks";
import { CARET_FIRST, PHONE_CELL, PhoneHeading, phoneColumns } from "@/components/shared/positions-table-phone";
import { PhoneScroll } from "@/components/shared/data-table/phone-scroll";
import { PositionTag } from "@/components/shared/position-tag";
import { RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot, type DotTone } from "@/components/shared/status-dot";
import type { ReceiptNote } from "@/components/shared/provenance";
import { HeadingMark, HeadingNotes, NotedHeading } from "@/components/shared/noted-heading";
import { TipLabel } from "@/components/shared/tip-label";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { markNavStart } from "@/lib/perf/settle-marks";
import { featureOn, type Feature } from "@/lib/shared/feature-off";
import { heldOn, heldText, readSide, usdText } from "@/lib/shared/positions-table-side";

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
  /** What an open position's amounts leave out, or when they are from, where
   *  they are not the balance now ("interest left out", "as of 7 Dec 2026");
   *  null where they are. Drawn by the value. */
  leavesOut?: (row: T) => string | null;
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
  /** The words beside the amount on a phone, where a press opens the whole
   *  ("Supplied"). */
  short: string;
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

export type SortedColumn =
  | "supplied"
  | "supplied-usd"
  | "debt"
  | "debt-usd"
  | "measure"
  | "transactions"
  | "last-activity";

/** The listing's sort, which the headings and its Sort button both set. */
export interface PositionsTableSort {
  by: string;
  order: DataTableDir;
  /** The sorts this listing's server takes. */
  options: readonly { value: string }[];
  onChange: (by: string, order: DataTableDir) => void;
}

export interface PositionsTableParts<T> {
  /** Read before the table ("Aave V3 positions"). */
  caption: string;
  /** Under sm, one-line rows that scroll sideways in place of the cards. `tags`
   *  heads the column each of the row's tags takes there, in their order
   *  ("Market", "LLTV"); null leaves out a tag the collateral's icon states. */
  phone?: { tags: readonly (string | null)[] };
  /** The listing's sort that orders by the figure a column prints: that
   *  column's heading is then a button for it. A sort whose figure is not the
   *  column's is left out. */
  sorts?: Partial<Record<SortedColumn, string>>;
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
  measure: Feature<{
    label: string;
    /** The heading on a phone, where the label is wider than its figures. */
    short?: string;
    /** It counts events, and stands beside the transactions on a phone. */
    isCount?: true;
    note?: ReceiptNote;
    of: (row: T) => { text: string; title?: string } | null;
  }>;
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
}) {
  const { ended } = status;
  const lone = col === "supplied" ? alone : null;
  const { held, label, peakTitle, noFigure, valued, usd, usdTitle, old, short } = readSide(side, row, {
    status,
    lone,
    recorded,
  });
  const unstated = ended || status.unread;
  const oldPrice = old && <OldPriceLabel note={{ word: "Old price", lines: [old] }} />;

  let value: ReactNode = null;
  if (lone) value = <span data-alone="">{lone.words}</span>;
  else if (ended) value = <span title={peakTitle}>{label}</span>;
  else if (valued)
    value = (
      <span title={usdTitle} {...{ [valued.keptPrice ? "data-kept-price-usd" : "data-stored-usd"]: usd ?? "none" }}>
        {usdText(usd)}
      </span>
    );

  return (
    <>
      <DataTableCell
        label={lone ? undefined : side.label}
        valign="middle"
        data-col={col}
        data-dt-stack-hidden={alone && !lone ? "" : undefined}
        className={`${lone ? "max-lg:basis-full" : "max-lg:basis-[calc(50%-6px)]"} max-lg:self-start xl:w-px xl:pr-0!`}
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
          <span className="block whitespace-nowrap tabular-nums" data-peak-side={ended ? held.length : undefined}>
            <span className="flex items-center gap-2" title={ended ? undefined : held.map((a) => a.symbol).join(", ")}>
              <DataTableRowPicture label={held.map((a) => a.symbol).join(", ")}>
                <InlineAssetCluster assets={held} size={20} overlap={7} max={3} />
              </DataTableRowPicture>
              {held.length === 1 ? (
                <span
                  className="min-w-0 max-lg:whitespace-normal lg:max-w-[150px] lg:truncate xl:max-w-[200px]"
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
                  <span aria-hidden className={value ? undefined : "lg:hidden"}>
                    {value ? ` ${side.word}` : side.label}
                  </span>
                )}
                {short && (
                  <span className="max-lg:block max-lg:whitespace-normal">
                    {value && <span className="max-lg:hidden">, </span>}
                    {short}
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
          {short && (value ? `, ${short}` : short)}
        </span>
      </DataTableCell>
    </>
  );
}

const SUPPLIED: SortedColumn[] = ["supplied", "supplied-usd"];
const DEBT: SortedColumn[] = ["debt", "debt-usd"];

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

/** A tag this short shows whole ("LLTV 94.5%", an ID as "572289…5833"); a
 *  longer one gives way. */
const SHORT_TAG = 11;

function Name({
  owner,
  tags,
  href,
  status,
  past,
  at,
  wallet,
  noun = "Position",
  phone = false,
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
  /** The row is one line on a phone (`parts.phone`), whose other cells hold its
   *  name, tags, status and age. */
  phone?: boolean;
}) {
  const name = useEnsName(owner);
  const pills = wallet || owner ? tags : tags.slice(1);
  // Three short tags take a second line where one does not hold them.
  const wraps = pills.length > 2 && pills.every((t) => t.word.length <= SHORT_TAG);
  const drawn = pills.map((t) => (
    <PositionTag
      key={t.word}
      title={t.tip}
      className={`${t.word.length > SHORT_TAG ? "min-w-0 truncate lg:max-w-32" : "shrink-0"} ${phone ? "max-sm:hidden" : ""}`}
    >
      {t.word}
    </PositionTag>
  ));
  const link = {
    title: name ? `${name} · ${owner}` : (owner ?? undefined),
    className: wallet
      ? "flex min-w-0 flex-wrap items-center gap-2"
      : `${name || !owner ? "min-w-0 truncate" : "shrink-0"}`,
    "data-wallet-label": name ? "name" : owner ? "address" : undefined,
  };
  const label = wallet
    ? drawn.length > 0
      ? drawn
      : noun
    : (name ?? (owner ? <span className="font-mono text-[13px]">{shortAddress(owner)}</span> : tags[0]?.word));
  // A phone's first cell is the face alone, and its link is named in full.
  const linked = phone ? (
    <>
      <span className="sr-only sm:hidden">{link.title ?? label}</span>
      <span className="max-sm:hidden">{label}</span>
    </>
  ) : (
    label
  );
  return (
    // A phone's line takes what fits of these whole, and the rest wrap under it.
    <span
      className={`flex min-w-0 items-center gap-x-2 gap-y-1 ${phone ? "max-sm:gap-0 sm:max-lg:flex-wrap" : "max-lg:flex-wrap"} lg:overflow-x-clip ${wraps ? "lg:flex-wrap" : ""}`}
    >
      {owner && <Facehash address={owner} size={20} />}
      {href ? (
        <DataTableRowLink href={href} {...link}>
          {linked}
        </DataTableRowLink>
      ) : (
        <span {...link}>{linked}</span>
      )}
      {!wallet && drawn}
      {/* On a phone the status and the age close the first line, in place of their cells. */}
      <span
        className={`ml-auto inline-flex shrink-0 items-center gap-1.5 text-xs text-rb-500 lg:hidden ${phone ? "max-sm:hidden" : ""}`}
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
  sort,
  bodyKey,
  bodyClassName,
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
  sort?: PositionsTableSort;
  /** A new key draws the rows again with `bodyClassName` (the listing's fade);
   *  the heading and the sideways place stay. */
  bodyKey?: string;
  bodyClassName?: string;
}) {
  /** The first press puts the largest or the newest first; the next turns it. */
  const sortOf = (...columns: SortedColumn[]) => {
    const by = columns.map((c) => parts.sorts?.[c]).find((v) => v && sort?.options.some((o) => o.value === v));
    if (!sort || !by) return undefined;
    const dir = sort.by === by ? sort.order : null;
    return {
      dir,
      onSort: () => sort.onChange(by, dir === "desc" ? "asc" : "desc"),
    };
  };
  /** A heading's words, and what opens its note or tip: the words where they
   *  are text, a mark beside them where they sort. */
  const heading = (label: string, { note, tip }: { note?: ReceiptNote; tip?: string }, ...columns: SortedColumn[]) => {
    const sorted = sortOf(...columns);
    if (sorted) return { label, sort: sorted, after: <HeadingMark text={label} note={note} tip={tip} /> };
    return { label: note ? <NotedHeading text={label} note={note} /> : <TipLabel text={label} tip={tip} /> };
  };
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
  const noted = [...parts.sides, risk, measure].flatMap((c) => (c?.note ? [{ label: c.label, note: c.note }] : []));
  const phone = !wallet && parts.phone ? phoneColumns(parts, parts.phone) : null;
  const table = (
    <>
      <HeadingNotes notes={noted} className={`lg:hidden ${phone ? "max-sm:px-4" : ""}`} />
      <DataTable
        caption={parts.caption}
        stacked
        stackBelow="lg"
        compact
        phoneScroll={phone != null}
        className={phone ? "sm:overflow-visible!" : "overflow-visible!"}
        data-dt-frame=""
        tableClassName="text-sm"
        data-positions-table=""
        // A row's receipts are on its position's page. The listings mount no receipts scope; the wallet page does.
        data-prov-exempt={wallet ? "" : undefined}
      >
        <DataTableHead>
          <DataTableHeader
            label={phone ? <span className="max-sm:sr-only">Position</span> : "Position"}
            className={phone ? "dt-phone-pin" : ""}
          />
          {phone?.map(
            (c, i) =>
              !c.dollars && (
                <PhoneHeading
                  key={c.id}
                  column={c}
                  sort={c.sorted && sortOf(c.sorted)}
                  pairSort={c.pair && sortOf(c.pair)}
                  last={i === phone.length - 1}
                />
              ),
          )}
          {parts.sides.map((s) => (
            <DataTableHeader
              key={s.label}
              {...heading(s.label, s, ...(s === parts.sides[0] ? SUPPLIED : DEBT))}
              colSpan={2}
            />
          ))}
          {risk && <DataTableHeader label={<NotedHeading text={risk.label} note={risk.note} />} />}
          {measure && <DataTableHeader {...heading(measure.label, measure, "measure")} />}
          {transactions && (
            <DataTableHeader
              {...heading(transactions.label, transactions, "transactions")}
              align="right"
              className={`${COUNT_FROM} ${CARET_FIRST}`}
            />
          )}
          {redemptionsOf && <DataTableHeader label={REDEMPTIONS} align="right" className={redemptionsFrom} />}
          <DataTableHeader label="Status" />
          {activityOf && (
            <DataTableHeader {...heading("Last activity", {}, "last-activity")} align="right" className={CARET_FIRST} />
          )}
        </DataTableHead>
        <DataTableBody key={bodyKey} className={bodyClassName}>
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
                  className={`${phone ? "dt-phone-pin max-sm:pl-4 max-sm:w-11 sm:max-lg:pr-0!" : "max-lg:pr-0!"} lg:h-12 lg:w-[32%] lg:max-w-0 xl:w-[27%]`}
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
                    phone={phone != null}
                  />
                </DataTableCell>
                {phone?.map((c, i) => (
                  <DataTableCell
                    key={c.id}
                    label={c.said ?? c.label}
                    align={c.right ? "right" : "left"}
                    valign="middle"
                    data-phone-col={c.id}
                    data-prov-exempt=""
                    className={`${PHONE_CELL} ${c.flush ? "pl-0!" : ""} ${i === phone.length - 1 ? "pr-4" : ""}`}
                  >
                    {c.cell({ row, owner, opens: href != null, status, past, at, movedAt, alone, recorded })}
                  </DataTableCell>
                ))}
                {parts.sides.map((side, i) => (
                  <SideCells
                    key={side.label}
                    row={row}
                    side={side}
                    col={i === 0 ? "supplied" : "debt"}
                    status={status}
                    alone={alone}
                    recorded={recorded}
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
                    className={`whitespace-nowrap tabular-nums ${COUNT_FROM}`}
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
                    <span className="whitespace-nowrap max-lg:hidden">
                      {at == null ? "—" : <MountedAge from={at} suffix=" ago" short />}
                    </span>
                    {movedAt != null && (
                      <span
                        className="block text-[11px] leading-tight lg:whitespace-nowrap"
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
  return phone ? <PhoneScroll>{table}</PhoneScroll> : table;
}
