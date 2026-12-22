"use client";

// The Aave V3 listing's rows as one table, in the house table
// (rails-ops reference/app-anatomy.md, region D). A row states only what the
// index stores: whose position it is, what it supplies and owes, its status
// and when it last moved. The dollars are the ones the sort ranks by, valued at the
// last refresh and marked ≈ (rails-ops decisions/0041). "Supplied" is every
// supply, whether or not it backs the borrowing: which of them do is a chain
// read, made on the position page.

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
import { MountedAge } from "@/components/shared/mounted-age";
import { StatusDot, type DotTone } from "@/components/shared/status-dot";
import { useEnsName } from "@/lib/ens/use-ens-names";
import { markNavStart } from "@/lib/perf/settle-marks";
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
  raw: "supplyBalanceRaw" | "debtBalanceRaw";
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
  const [only] = held;
  let words: ReactNode = `${held.length} assets`;
  if (held.length === 1)
    words = only.decimalsUnread ? only.symbol : `${amountText(only[raw], only.decimals)} ${only.symbol}`;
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
        <StatusDot tone={status.tone} />
        {row.status === "open" ? <span className="sr-only">Open</span> : status.word}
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
    <DataTable caption="Aave V3 positions" stacked compact tableClassName="text-sm" data-positions-table="">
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
                <Side
                  held={row.reserves.filter((r) => r.supplyBalanceRaw !== "0")}
                  raw="supplyBalanceRaw"
                  usd={row.supplyUsd}
                  side="supplied"
                />
              </DataTableCell>
              <DataTableCell label="Debt" valign="middle" data-col="debt" className="max-sm:basis-[calc(50%-6px)]">
                <Side
                  held={row.reserves.filter((r) => r.debtBalanceRaw !== "0")}
                  raw="debtBalanceRaw"
                  usd={row.debtUsd}
                  side="debt"
                />
              </DataTableCell>
              <DataTableCell label="Status" valign="middle" data-col="status" className="max-sm:hidden!">
                <span
                  className="inline-flex items-center gap-1.5 whitespace-nowrap"
                  data-card-status-dot={status.tone}
                  title={status.word}
                >
                  <StatusDot tone={status.tone} />
                  {status.word}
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
