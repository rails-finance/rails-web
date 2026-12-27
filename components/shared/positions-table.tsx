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
// live read (rails-ops decisions/0041). An ended position shows its peaks,
// named beside the amount and with no dollars (rails-ops
// standards/lexicon.md, "Number abbreviations").
//
// Below lg each row is a card of two or three lines, where a long name, tag or
// amount wraps whole; from lg it gives way. Below xl a value sits under its
// amount. The frame never scrolls, so a tip on the first row shows whole
// (scripts/test/positions-table-phone.test.mjs measures it on a phone).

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
import { Facehash } from "@/components/shared/facehash";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { LiquidatedBadge } from "@/components/shared/liquidated-badge";
import { MountedAge } from "@/components/shared/mounted-age";
import { PositionTag } from "@/components/shared/position-tag";
import { RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot, type DotTone } from "@/components/shared/status-dot";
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
  }>;
  /** What an ended position held at its height, under the side's peak name. */
  peak: Feature<{ label: string; held: (row: T) => HeldAsset[] }>;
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
  /** The position holds nothing now, so its sides are its peaks. */
  ended: boolean;
  /** The position's figures did not load, so an empty side says nothing of
   *  what it holds. */
  unread?: boolean;
}

/** A tag beside the holder: its word, or a word with a tip of its own. */
export type PositionsTableTag = string | { word: string; tip: string };

export interface PositionsTableParts<T> {
  /** Read before the table ("Aave V3 positions"). */
  caption: string;
  /** The position's holder; null where the index names none, and the row is
   *  then named by its first tag. */
  owner: (row: T) => string | null;
  /** What tells the holder's positions apart: a market, a vault's number. */
  tags: Feature<(row: T) => (PositionsTableTag | null | undefined | false)[]>;
  sides: readonly [PositionsTableSide<T>, PositionsTableSide<T>];
  /** What an open position whose figures loaded holds where both its sides are
   *  empty (what a Morpho borrower supplies), drawn in the first side's place;
   *  null where it holds nothing else. A protocol that lists no such position
   *  leaves it out. */
  alone?: (row: T) => PositionsTableAlone | null;
  /** One more figure a listing states in a column of its own, before the
   *  status (a vault's share of its type's debt); null draws "—". */
  measure: Feature<{ label: string; of: (row: T) => { text: string; title?: string } | null }>;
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
function heldText({ amount, symbol }: HeldAsset): string {
  if (amount == null) return `— ${symbol}`;
  return `${amount > 0 && amount < TINY_AMOUNT_FLOOR ? formatTinyNonZero(amount) : compact.format(amount)} ${symbol}`;
}

/** A stored dollar value: under a dollar "<$1", and "—" where the holding has no price. */
const usdText = (n: number | null | undefined): string => {
  if (n == null) return "—";
  return n < 1 ? "<$1" : `≈\u00a0${usdCompact.format(n)}`;
};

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
}: {
  row: T;
  side: PositionsTableSide<T>;
  col: string;
  status: PositionsTableStatus;
  /** Set on a row that holds this alone: the first side draws it, and a phone
   *  leaves the second out. */
  alone: PositionsTableAlone | null;
}) {
  const { ended } = status;
  const peak = featureOn(side.peak);
  const valued = featureOn(side.value);
  const lone = col === "supplied" ? alone : null;
  const held = lone ? [lone.held] : heldOn(side, row, ended);
  const label = (ended && peak?.label) || side.label;
  const unstated = ended || status.unread;
  const usd = valued?.of(row);

  let value: ReactNode = null;
  const usdTitle = typeof valued?.title === "function" ? valued.title(row) : valued?.title;
  const missing = typeof valued?.missing === "function" ? valued.missing(row) : valued?.missing;
  if (lone) value = <span data-alone="">{lone.words}</span>;
  else if (ended) value = <span title="The highest balance this position recorded in each asset.">{label}</span>;
  else if (valued)
    value = (
      <span
        title={usd === undefined ? "Not loaded." : usd === null ? missing : usdTitle}
        data-stored-usd={usd ?? "none"}
      >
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
          <span className="text-rb-500">
            <span aria-hidden className={unstated ? undefined : "max-lg:hidden"}>
              —
            </span>
            <span aria-hidden className={unstated ? "block text-xs xl:hidden" : "lg:hidden"}>
              {unstated ? label : side.empty}
            </span>
            <span className="sr-only">
              {ended ? `${label}: none recorded` : status.unread ? `${label}: not loaded` : "none"}
            </span>
          </span>
        ) : (
          <span className="block whitespace-nowrap tabular-nums" data-peak-side={ended ? held.length : undefined}>
            <span className="flex items-center gap-2" title={ended ? undefined : held.map((a) => a.symbol).join(", ")}>
              <InlineAssetCluster assets={held} size={20} overlap={7} max={3} />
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
            <span className="block text-xs text-rb-500 xl:hidden">
              {value}
              {!ended && !lone && (
                <span aria-hidden className={value ? undefined : "lg:hidden"}>
                  {value ? ` ${side.word}` : side.label}
                </span>
              )}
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
        <span className="max-xl:hidden">{held.length > 0 && value}</span>
      </DataTableCell>
    </>
  );
}

function MeasureCell({ label, figure }: { label: string; figure: { text: string; title?: string } | null }) {
  return (
    <DataTableCell
      label={label}
      valign="middle"
      data-col="measure"
      data-dt-stack-hidden={figure ? undefined : ""}
      className="whitespace-nowrap tabular-nums max-lg:basis-full max-lg:text-xs max-lg:text-rb-500"
    >
      <span aria-hidden className="lg:hidden">{`${label} `}</span>
      <span title={figure?.title}>{figure?.text ?? "—"}</span>
    </DataTableCell>
  );
}

/** The card's mark on an open position liquidated before. */
function PastLiquidations({ n }: { n: number | boolean }) {
  return n ? <LiquidatedBadge count={n === true ? undefined : n} /> : null;
}

/** A tag this short shows whole ("LLTV 94.5%"); a longer one gives way. */
const SHORT_TAG = 10;

const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function Name({
  owner,
  tags,
  href,
  status,
  past,
  at,
}: {
  owner: string | null;
  tags: { word: string; tip: string }[];
  href: string;
  status: PositionsTableStatus;
  past: number | boolean;
  at: number | null;
}) {
  const name = useEnsName(owner);
  const pills = owner ? tags : tags.slice(1);
  return (
    // A phone's line takes what fits of these whole, and the rest wrap under it.
    <span className="flex min-w-0 items-center gap-x-2 gap-y-1 max-lg:flex-wrap">
      {owner && <Facehash address={owner} size={20} />}
      <DataTableRowLink
        href={href}
        prefetch={null}
        title={name ? `${name} · ${owner}` : (owner ?? undefined)}
        className={name || !owner ? "min-w-0 truncate" : "shrink-0"}
        data-wallet-label={name ? "name" : owner ? "address" : undefined}
      >
        {name ?? (owner ? <span className="font-mono text-[13px]">{shortAddress(owner)}</span> : tags[0]?.word)}
      </DataTableRowLink>
      {pills.map((t) => (
        <PositionTag
          key={t.word}
          title={t.tip}
          className={t.word.length > SHORT_TAG ? "min-w-0 truncate lg:max-w-32" : "shrink-0"}
        >
          {t.word}
        </PositionTag>
      ))}
      {/* On a phone the status and the age close the first line, in place of their cells. */}
      <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-xs text-rb-500 lg:hidden">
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
}: {
  rows: T[];
  parts: PositionsTableParts<T>;
  hrefFor: (row: T) => string;
  keyFor: (row: T) => string;
}) {
  const tagsOf = featureOn(parts.tags);
  const measure = featureOn(parts.measure);
  const pastOf = featureOn(parts.pastLiquidations);
  const activityOf = featureOn(parts.lastActivity);
  const changed = featureOn(parts.changedSince);
  return (
    <DataTable
      caption={parts.caption}
      stacked
      stackBelow="lg"
      compact
      className="overflow-visible!"
      tableClassName="text-sm"
      data-positions-table=""
    >
      <DataTableHead>
        <DataTableHeader label="Position" />
        {parts.sides.map((s) => (
          <DataTableHeader key={s.label} label={s.label} colSpan={2} />
        ))}
        {measure && <DataTableHeader label={measure.label} />}
        <DataTableHeader label="Status" />
        {activityOf && <DataTableHeader label="Last activity" align="right" />}
      </DataTableHead>
      <DataTableBody>
        {rows.map((row) => {
          const href = hrefFor(row);
          const status = parts.status(row);
          const owner = parts.owner(row);
          const past = status.ended ? 0 : (pastOf?.(row) ?? 0);
          const at = activityOf?.(row) ?? null;
          const movedAt = changed?.block(row) ?? null;
          const alone =
            parts.alone && !status.ended && !status.unread && parts.sides.every((s) => s.held(row).length === 0)
              ? parts.alone(row)
              : null;
          return (
            <DataTableRow
              key={keyFor(row)}
              href={href}
              data-position-row={owner ?? keyFor(row)}
              onClickCapture={() => markNavStart(href)}
            >
              <DataTableCell
                rowHeader
                valign="middle"
                className="max-lg:pr-0! lg:h-12 lg:w-[30%] lg:max-w-0 xl:w-[27%]"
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
                />
              ))}
              {measure && <MeasureCell label={measure.label} figure={measure.of(row)} />}
              <DataTableCell label="Status" valign="middle" data-col="status" data-dt-stack-hidden="">
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap"
                  data-card-status-dot={status.tone}
                  title={status.word}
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
  );
}
