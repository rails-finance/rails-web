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

/** One side of a position: its icons, the amount where it is one asset and the
 *  count where it is several, then its stored dollar value. On a phone the
 *  value sits under the amount, with the side's name after it. */
function Side({
  held,
  raw,
  usd,
  side,
}: {
  held: AaveV3ReserveSummary[];
  raw: RawSide;
  usd: number | null | undefined;
  side: "supplied" | "debt";
}) {
  if (held.length === 0)
    return (
      <span className="text-rb-500">
        <span aria-hidden className="max-sm:hidden">
          —
        </span>
        <span aria-hidden className="sm:hidden">
          {side === "debt" ? "No debt" : "Nothing supplied"}
        </span>
        <span className="sr-only">none</span>
      </span>
    );
  const words = held.length === 1 ? heldText(held[0], raw) : `${held.length} assets`;
  return (
    <span className="inline-flex gap-x-2 whitespace-nowrap tabular-nums max-sm:flex-col sm:items-center">
      <span className="inline-flex items-center gap-2" title={held.map((r) => r.symbol).join(", ")}>
        <InlineAssetCluster assets={held} size={20} overlap={7} max={3} />
        {words}
      </span>
      <span className="text-rb-500 max-sm:text-xs">
        <span
          title={
            usd == null ? "No price when this listing last refreshed." : "Valued when this listing last refreshed."
          }
          data-stored-usd={usd ?? "none"}
        >
          {usdText(usd)}
        </span>
        <span aria-hidden className="sm:hidden">
          {` ${side}`}
        </span>
      </span>
    </span>
  );
}

/** One side of an ended position: the most it held of each asset. Several
 *  assets read as a count that opens to the amounts, so the row keeps its
 *  height; no one of them leads, since ranking them takes a price. */
function PeakSide({ held, raw, label }: { held: AaveV3ReserveSummary[]; raw: RawSide; label: string }) {
  const amounts = held.map((r) => heldText(r, raw));
  return (
    <span
      className="inline-flex gap-x-2 whitespace-nowrap tabular-nums max-sm:flex-col sm:items-center"
      data-peak-side={held.length}
    >
      <span className="inline-flex items-center gap-2">
        <InlineAssetCluster assets={held} size={20} overlap={7} max={3} />
        {held.length === 1 ? (
          amounts[0]
        ) : (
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
        )}
      </span>
      <span className="text-rb-500 max-sm:text-xs" title="The highest balance this position recorded in each asset.">
        {label}
      </span>
    </span>
  );
}

/** An ended position with no peak on either side: the server records none for
 *  a router or another plumbing contract. */
function NoPeak({ label }: { label: string }) {
  return (
    <span className="inline-flex flex-col text-rb-500">
      <span aria-hidden>—</span>
      <span aria-hidden className="text-xs sm:hidden">
        {label}
      </span>
      <span className="sr-only">{`${label} ${NOT_RECORDED}`}</span>
    </span>
  );
}

function Amounts({ row, side }: { row: AaveV3PositionRow; side: "supplied" | "debt" }) {
  const raw: RawSide = side === "debt" ? "debtBalanceRaw" : "supplyBalanceRaw";
  const ended = row.status === "closed" || row.status === "liquidated";
  const held = (ended ? row.peakReserves : row.reserves).filter((r) => r[raw] !== "0");
  const label = side === "debt" ? CARD_VOCAB.peakDebt : CARD_VOCAB.peakSupplied;
  if (ended && row.peakReserves.length === 0) return <NoPeak label={label} />;
  if (ended && held.length > 0) return <PeakSide held={held} raw={raw} label={label} />;
  return <Side held={held} raw={raw} usd={side === "debt" ? row.debtUsd : row.supplyUsd} side={side} />;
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
        <DataTableHeader label="Supplied" />
        <DataTableHeader label="Debt" />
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
              <DataTableCell rowHeader valign="middle" className="max-sm:pr-0!">
                <Owner row={row} href={href} />
              </DataTableCell>
              <DataTableCell
                label="Supplied"
                valign="middle"
                data-col="supplied"
                className="max-sm:basis-[calc(50%-6px)]"
              >
                <Amounts row={row} side="supplied" />
              </DataTableCell>
              <DataTableCell label="Debt" valign="middle" data-col="debt" className="max-sm:basis-[calc(50%-6px)]">
                <Amounts row={row} side="debt" />
              </DataTableCell>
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
