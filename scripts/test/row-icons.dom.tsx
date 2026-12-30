// The browser entry row-icons.test.mjs bundles: the tables whose linked rows
// open with a token's icon, on tokens from the saved pages.
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { PendleRosterTable } from "@/components/protocol/pendle/pendle-roster";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableRow,
  DataTableRowLink,
} from "@/components/shared/data-table/data-table";
import { GroupedMarketsTable } from "@/components/shared/product/grouped-table";
import { ReserveTableSection } from "@/components/shared/product/market-page";
import { TokenPairIcons } from "@/components/shared/token-pair-icons";
import { polarisTokens } from "@/lib/polaris/contracts";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import type { PendleMarketTokens, PendleRosterEntry } from "@/lib/pendle/types";
import aaveV3 from "../fixtures/aave-v3-rail-map/sample.json";
import pendle from "../fixtures/pendle-position-page/sample.json";

const read = (o: unknown): { symbol: string; address: string }[] =>
  o == null || typeof o !== "object"
    ? []
    : "symbol" in o && "address" in o
      ? [o as { symbol: string; address: string }]
      : Object.values(o).flatMap(read);
const saved = read(aaveV3);
const PT = saved.find((t) => t.symbol.startsWith("PT-"))!;
const PLAIN = saved.find((t) => !t.symbol.startsWith("PT-"))!;
const tokens = pendle.data.positions[0].tokens as unknown as PendleMarketTokens;

const none = { columns: [], tools: {}, defaultSort: { key: "asset", dir: "asc" as const }, anatomy: "", title: "" };
const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };

const TABLES: Record<string, () => ReactNode> = {
  "a market's reserves": () => (
    <ReserveTableSection
      t={{
        ...none,
        scope: "reserves",
        label: "Reserves",
        assetLabel: "Asset",
        emptyFiltered: "",
        rows: [PLAIN, PT, polarisTokens(POLARIS_2026_08.contracts).vpeth].map((asset) => ({
          key: asset.symbol,
          href: `/reserve/${asset.symbol}`,
          asset,
          cells: {},
        })),
      }}
    />
  ),
  "markets in groups": () => (
    <GroupedMarketsTable
      t={{
        ...none,
        scope: "markets",
        nameLabel: "Market",
        groups: [
          {
            key: "g",
            label: "Markets",
            rows: [
              { key: "one", href: "/market/one", icons: { first: PT }, name: "One", sort: "One", cells: {} },
              {
                key: "two",
                href: "/market/two",
                icons: { first: PT, second: PLAIN },
                name: "Two",
                sort: "Two",
                cells: {},
              },
            ],
          },
        ],
      }}
    />
  ),
  // makerdao-system-view.tsx's name cell.
  "a token over its protocol": () => (
    <DataTable label="Ilks" stacked>
      <DataTableBody>
        <DataTableRow href="/ilk">
          <DataTableCell rowHeader className="min-w-0">
            <div className="flex items-center gap-2.5">
              <TokenPairIcons first={PLAIN} protocol="spark" fixed />
              <DataTableRowLink href="/ilk">DIRECT-SPARK-DAI</DataTableRowLink>
            </div>
          </DataTableCell>
        </DataTableRow>
      </DataTableBody>
    </DataTable>
  ),
  "Pendle's markets": () => (
    <PendleRosterTable
      roster={{
        chainId: 1,
        block: 24_000_000,
        markets: [
          {
            tokens,
            router: {} as PendleRosterEntry["router"],
            expired: false,
            impliedApy: 0.08,
            tvl: { sy: "1234567890000000000000000", asset: "1234567890000000000000000" },
            ptToSy: "1000000000000000000",
            syToAsset: "1000000000000000000",
          },
        ],
        notMarkets: [],
        provenance: {} as never,
      }}
      at={tokens.expiry - 86_400 * 100}
      initialSearch="?maturity=all"
    />
  ),
};

const root = createRoot(document.getElementById("root")!);
(window as unknown as { t: unknown }).t = {
  names: Object.keys(TABLES),
  draw: (name: string) =>
    flushSync(() =>
      root.render(
        <AppRouterContext.Provider value={router as never}>
          <PathnameContext.Provider value="/">
            <SearchParamsContext.Provider value={new URLSearchParams() as never}>
              <main key={name} className="px-4 pt-4">
                {TABLES[name]()}
              </main>
            </SearchParamsContext.Provider>
          </PathnameContext.Provider>
        </AppRouterContext.Provider>,
      ),
    ),
};
