// The house table's linked rows as their callers draw the name cell, for
// row-opens.test.mjs.
import { createRoot } from "react-dom/client";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
  DataTableRowLink,
} from "@/components/shared/data-table/data-table";
import { PositionsTable } from "@/components/shared/positions-table";
import { HoldersTable } from "@/components/shared/product/position-entry";
import { AAVE_V3_POSITIONS_TABLE } from "@/components/protocol/aave-v3/positions-table";

const LONG = "Gauntlet USDC Prime Institutional Reinvestment Vault, Series Two";
const WALLETS = ["0x1111111111111111111111111111111111111111", "0x2222222222222222222222222222222222222222"];

const icon = <span className="size-7 shrink-0 rounded-full bg-rb-200" />;
/** Each roster's name cell: its link's classes and what stands round it. */
const CELLS: Record<string, (name: string) => React.ReactNode> = {
  // vault-index-table.tsx, pendle-roster.tsx
  roster: (name) => (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 sm:flex-nowrap">
      {icon}
      <DataTableRowLink
        href="/x"
        className="min-w-0 flex-1 text-sm font-semibold break-words sm:min-w-[7rem] sm:flex-initial sm:truncate"
      >
        {name}
      </DataTableRowLink>
    </div>
  ),
  // vault-steward-record.tsx, protocol-index.tsx
  steward: (name) => (
    <span className="flex min-w-0 items-center gap-2">
      {icon}
      <DataTableRowLink href="/x" className="min-w-0 truncate text-sm font-semibold">
        {name}
      </DataTableRowLink>
    </span>
  ),
  // bookmark-list.tsx
  bookmark: (name) => (
    <span className="flex min-w-0 items-center gap-2">
      <DataTableRowLink href="/x" className="flex min-w-0 items-center gap-2 sm:gap-3">
        {icon}
        <span className="truncate text-sm font-bold">{name}</span>
      </DataTableRowLink>
    </span>
  ),
  // supplied-by-vaults.tsx, grouped-table.tsx
  inline: (name) => (
    <span className="block text-foreground sm:truncate">
      <DataTableRowLink href="/x">{name}</DataTableRowLink>
    </span>
  ),
};

const stacked = (cell: (name: string) => React.ReactNode) => (
  <DataTable label="Rows" stacked tableClassName="text-sm">
    <DataTableHead>
      <DataTableHeader label="Name" />
      <DataTableHeader label="Assets" align="right" />
    </DataTableHead>
    <DataTableBody>
      {["WETH", LONG].map((name) => (
        <DataTableRow key={name} href="/x" data-name={name}>
          <DataTableCell rowHeader className="sm:w-full sm:max-w-0">
            {cell(name)}
          </DataTableCell>
          <DataTableCell label="Assets" align="right">
            12.5M
          </DataTableCell>
        </DataTableRow>
      ))}
      <DataTableRow data-name="Off Rails">
        <DataTableCell rowHeader>Off Rails</DataTableCell>
        <DataTableCell label="Assets" align="right">
          1.2M
        </DataTableCell>
      </DataTableRow>
    </DataTableBody>
  </DataTable>
);

const row = (wallet: string) => ({
  wallet,
  market: "etherfi",
  status: "open",
  reserves: [{ symbol: "WETH", address: "0x1", decimals: 0, supplyBalanceRaw: "12", debtBalanceRaw: "0" }],
  peakReserves: [],
  supplyUsd: 40_000,
  debtUsd: null,
  liquidationCount: 0,
  txCount: 3,
  lastActivityAt: 1_700_000_000,
});

const VIEWS: Record<string, () => React.ReactNode> = {
  ...Object.fromEntries(Object.entries(CELLS).map(([k, cell]) => [k, () => stacked(cell)])),
  holders: () => (
    <HoldersTable
      side="suppliers"
      rows={WALLETS.map((wallet, i) => ({ wallet, rank: i + 1, href: "/x", amount: "1,234.5" }))}
      amountLabel="Supplied"
      unit={{ symbol: "USDC", address: WALLETS[0] }}
      refreshedAt={null}
      leftOut={0}
    />
  ),
  positions: () => (
    <PositionsTable
      rows={WALLETS.map(row) as never[]}
      parts={AAVE_V3_POSITIONS_TABLE as never}
      // The second row has no page.
      hrefFor={(r: { wallet: string }) => (r.wallet === WALLETS[0] ? "/x" : null)}
      keyFor={(r: { wallet: string }) => r.wallet}
    />
  ),
};

const root = createRoot(document.getElementById("root") as HTMLElement);
const probe = {
  names: Object.keys(VIEWS),
  render: (name: string) =>
    root.render(
      <main key={name} className="px-4 pt-4">
        {VIEWS[name]()}
      </main>,
    ),
};
(window as unknown as { probe: typeof probe }).probe = probe;
