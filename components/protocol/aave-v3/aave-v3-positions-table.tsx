"use client";

// The Aave V3 listing's rows as one table, in the house table
// (rails-ops reference/app-anatomy.md, region D). A row states only what the
// index stores: whose position it is, what it supplies and owes, its status
// and when it last moved. The dollars are the ones the sort ranks by, valued at the
// last refresh and marked ≈ (rails-ops decisions/0041). "Supplied" is every
// supply, whether or not it backs the borrowing: which of them do is a chain
// read, made on the position page. An ended position shows its peaks, named
// "Peak supplied" and "Peak debt" beside the amount and with no dollars
// (rails-ops standards/lexicon.md, "Number abbreviations").

import type { ReactNode } from "react";
import type { AaveV3PositionRow, AaveV3ReserveSummary } from "@/lib/api/fetch-aave-v3-positions";
import { AAVE_V3_CHANGED_SINCE_REFRESH } from "@/lib/aave-v3/listing-visibility";
import { ETHEREUM_CARD_DEPLOYMENT } from "@/lib/aave-v3/card-deployment";
import {
  DATA_TABLE_PILL,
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
import { RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot, type DotTone } from "@/components/shared/status-dot";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { markNavStart } from "@/lib/perf/settle-marks";
import { CARD_VOCAB, NOT_RECORDED } from "@/lib/shared/card-vocab";
import { formatTinyNonZero, formatUnitsExact, TINY_AMOUNT_FLOOR } from "@/lib/utils/format";

const STATUS: Record<AaveV3PositionRow["status"], { word: string; tone: DotTone }> = {
  open: { word: "Open", tone: "open" },
  closed: { word: "Closed", tone: "muted" },
  liquidated: { word: "Liquidated", tone: "danger" },
  unread: { word: "Not loaded", tone: "muted" },
};

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 4 });

function amountText(raw: string, decimals: number): string {
  const n = Number(formatUnitsExact(raw, decimals).replace(/,/g, ""));
  return n > 0 && n < TINY_AMOUNT_FLOOR ? formatTinyNonZero(n) : compact.format(n);
}

type RawSide = "supplyBalanceRaw" | "debtBalanceRaw";

/** "19.65K USDC", or the symbol alone where the token's decimals did not load. */
const heldText = (r: AaveV3ReserveSummary, raw: RawSide): string =>
  r.decimalsUnread ? r.symbol : `${amountText(r[raw], r.decimals)} ${r.symbol}`;

const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumSignificantDigits: 3,
});

/** A stored dollar value: under a dollar "<$1", and "—" where the holding has no price. */
const usdText = (n: number | null | undefined): string => {
  if (n == null) return "—";
  return n < 1 ? "<$1" : `≈\u00a0${usdCompact.format(n)}`;
};

/** What an ended position held of several assets at its peaks: a count that
 *  opens to the amounts, so the row keeps its height. No one asset leads, since
 *  ranking them takes a price. */
function PeakCount({ held, raw, label }: { held: AaveV3ReserveSummary[]; raw: RawSide; label: string }) {
  const amounts = held.map((r) => heldText(r, raw));
  return (
    <RevealTip
      focusable
      label={`${label}, ${held.length} assets: ${amounts.join(", ")}`}
      tip={amounts.map((a, i) => (
        <span key={held[i].address} className="block">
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
 *  every row. On a phone the second line of one cell holds both. */
function SideCells({ row, side }: { row: AaveV3PositionRow; side: "supplied" | "debt" }) {
  const debt = side === "debt";
  const raw: RawSide = debt ? "debtBalanceRaw" : "supplyBalanceRaw";
  const usd = debt ? row.debtUsd : row.supplyUsd;
  const ended = row.status === "closed" || row.status === "liquidated";
  // No peak on either side: the server records none for a router or another
  // plumbing contract.
  const unrecorded = ended && row.peakReserves.length === 0;
  const held = (ended ? row.peakReserves : row.reserves).filter((r) => r[raw] !== "0");
  const peakLabel = debt ? CARD_VOCAB.peakDebt : CARD_VOCAB.peakSupplied;

  const value = ended ? (
    <span title="The highest balance this position recorded in each asset.">{peakLabel}</span>
  ) : (
    <span
      title={usd == null ? "No price when this listing last refreshed." : "Valued when this listing last refreshed."}
      data-stored-usd={usd ?? "none"}
    >
      {usdText(usd)}
    </span>
  );

  let amount: ReactNode;
  if (unrecorded)
    amount = (
      <span className="text-rb-500">
        <span aria-hidden>—</span>
        <span aria-hidden className="block text-xs sm:hidden">
          {peakLabel}
        </span>
        <span className="sr-only">{`${peakLabel} ${NOT_RECORDED}`}</span>
      </span>
    );
  else if (held.length === 0)
    amount = (
      <span className="text-rb-500">
        <span aria-hidden className="max-sm:hidden">
          —
        </span>
        <span aria-hidden className="sm:hidden">
          {debt ? "No debt" : "Nothing supplied"}
        </span>
        <span className="sr-only">none</span>
      </span>
    );
  else
    amount = (
      <span className="block whitespace-nowrap tabular-nums" data-peak-side={ended ? held.length : undefined}>
        <span className="flex items-center gap-2" title={ended ? undefined : held.map((r) => r.symbol).join(", ")}>
          <InlineAssetCluster assets={held} size={20} overlap={7} max={3} />
          {held.length === 1 ? (
            heldText(held[0], raw)
          ) : ended ? (
            <PeakCount held={held} raw={raw} label={peakLabel} />
          ) : (
            `${held.length} assets`
          )}
        </span>
        <span className="block text-xs text-rb-500 sm:hidden">
          {value}
          {!ended && <span aria-hidden>{` ${side}`}</span>}
        </span>
      </span>
    );

  return (
    <>
      <DataTableCell
        label={debt ? "Debt" : "Supplied"}
        valign="middle"
        data-col={side}
        className="max-sm:basis-[calc(50%-6px)] sm:w-px sm:pr-0!"
      >
        {amount}
      </DataTableCell>
      <DataTableCell
        valign="middle"
        data-col={`${side}-value`}
        className="whitespace-nowrap tabular-nums text-rb-500 max-sm:hidden!"
      >
        {held.length > 0 && value}
      </DataTableCell>
    </>
  );
}

/** The card's mark on an open position liquidated before. */
function PastLiquidations({ row }: { row: AaveV3PositionRow }) {
  return row.status === "open" && row.liquidationCount > 0 ? <LiquidatedBadge count={row.liquidationCount} /> : null;
}

function Owner({ row, href }: { row: AaveV3PositionRow; href: string }) {
  const name = useEnsName(row.wallet);
  const market = ETHEREUM_CARD_DEPLOYMENT.marketLabel(row.market);
  const status = STATUS[row.status];
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Facehash address={row.wallet} size={20} />
      <DataTableRowLink
        href={href}
        prefetch={null}
        title={name ? `${name} · ${row.wallet}` : row.wallet}
        className="min-w-0 truncate"
        data-wallet-label={name ? "name" : "address"}
      >
        {name ?? <span className="font-mono text-[13px]">{`${row.wallet.slice(0, 6)}…${row.wallet.slice(-4)}`}</span>}
      </DataTableRowLink>
      {market && <span className={`${DATA_TABLE_PILL} shrink-0 px-1.5 py-0.5 text-[11px]`}>{market}</span>}
      {/* On a phone the status and the age close the first line, in place of their cells. */}
      <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 text-xs text-rb-500 sm:hidden">
        <PastLiquidations row={row} />
        <StatusDot tone={status.tone} />
        <span className={row.status === "open" ? "sr-only" : undefined}>{status.word}</span>
        <MountedAge from={row.lastActivityAt} short />
      </span>
    </span>
  );
}

export function AaveV3PositionsTable({
  rows,
  hrefFor,
}: {
  rows: AaveV3PositionRow[];
  hrefFor: (row: AaveV3PositionRow) => string;
}) {
  return (
    // The frame scrolls sideways only between sm and xl, where the table can be
    // the wider; elsewhere it clips nothing, so a tip on the first row shows whole.
    <DataTable
      caption="Aave V3 positions"
      stacked
      compact
      className="max-sm:overflow-visible! xl:overflow-visible!"
      tableClassName="text-sm"
      data-positions-table=""
    >
      <DataTableHead>
        <DataTableHeader label="Position" />
        <DataTableHeader label="Supplied" colSpan={2} />
        <DataTableHeader label="Debt" colSpan={2} />
        <DataTableHeader label="Status" />
        <DataTableHeader label="Last activity" align="right" />
      </DataTableHead>
      <DataTableBody>
        {rows.map((row) => {
          const href = hrefFor(row);
          const status = STATUS[row.status];
          const changed = row.latestEventBlock != null && row.latestEventBlock > row.lastBlockNumber;
          return (
            <DataTableRow
              key={`${row.wallet}|${row.market}`}
              href={href}
              data-position-row={row.wallet}
              onClickCapture={() => markNavStart(href)}
            >
              <DataTableCell rowHeader valign="middle" className="max-sm:pr-0! sm:h-12">
                <Owner row={row} href={href} />
              </DataTableCell>
              <SideCells row={row} side="supplied" />
              <SideCells row={row} side="debt" />
              <DataTableCell label="Status" valign="middle" data-col="status" className="max-sm:hidden!">
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap"
                  data-card-status-dot={status.tone}
                  title={status.word}
                >
                  <StatusDot tone={status.tone} />
                  {status.word}
                  <PastLiquidations row={row} />
                </span>
              </DataTableCell>
              <DataTableCell
                label="Last activity"
                align="right"
                valign="middle"
                data-col="last-activity"
                className={`text-rb-500 max-sm:basis-full max-sm:text-left ${changed ? "" : "max-sm:hidden!"}`}
              >
                <span className="whitespace-nowrap max-sm:hidden">
                  <MountedAge from={row.lastActivityAt} suffix=" ago" short />
                </span>
                {changed && (
                  <span className="block text-[11px] leading-tight" data-row-changed-after={row.latestEventBlock}>
                    {AAVE_V3_CHANGED_SINCE_REFRESH}
                  </span>
                )}
              </DataTableCell>
            </DataTableRow>
          );
        })}
      </DataTableBody>
    </DataTable>
  );
}
