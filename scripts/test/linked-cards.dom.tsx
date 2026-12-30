// The browser entry linked-cards.test.mjs bundles: linked tables at the widths
// that draw their rows as cards.
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PositionsTable, type PositionsTableParts } from "@/components/shared/positions-table";
import { AAVE_V3_POSITIONS_TABLE } from "@/components/protocol/aave-v3/positions-table";
import { LIQUITY_V2_POSITIONS_TABLE } from "@/components/protocol/liquity/positions-table";
import { RevealTip } from "@/components/shared/reveal-tip";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableRow,
  DataTableRowLink,
  DataTableRowMenu,
} from "@/components/shared/data-table/data-table";

window.fetch = async () => new Response(JSON.stringify({ names: {} }));

const root = createRoot(document.getElementById("root") as HTMLElement);
/** A link's press, kept in the router's place before React hears it. */
const answer = (el: HTMLElement | null) => {
  el?.addEventListener("click", (e) => {
    const link = (e.target as Element).closest("a");
    // With a key held it is the browser's: a new tab.
    if (!link || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    probe.opened.push(link.getAttribute("href")!);
  });
};
const show = (node: ReactNode) =>
  flushSync(() =>
    root.render(
      <main className="px-4" ref={answer}>
        {node}
      </main>,
    ),
  );

/** A linked table as its source states it, for the props that place its cells. */
interface Drawn {
  table: { stackBelow?: "sm" | "lg"; compact?: boolean; className?: string; tableClassName?: string };
  row: string;
  name: { className?: string; sticky?: string; valign?: "top" | "middle" };
}

const at = Math.floor(Date.now() / 1000) - 3_600;
const troves = ["40", "41"].map((id, i) => ({
  id,
  status: "open",
  collateralType: "wstETH",
  owner: `0x${String(i).padStart(40, "a")}`,
  collateral: {
    symbol: "wstETH",
    amount: 12.5,
    peakAmount: 20,
    livePriceUsd: 4_000,
    livePriceAt: at,
    livePriceOld: true,
  },
  debt: { current: 20_000, peak: 30_000 },
  metrics: { interestRate: 12.55 },
  activity: { lastActivityAt: at, transactionCount: "12", redemptionCount: 0 },
}));

/** Five assets supplied, the last two behind a "+2", and one owed. */
const reserves = ["wstETH", "WBTC", "USDC", "DAI", "LINK"].map((symbol, i) => ({
  symbol,
  address: null,
  decimals: 18,
  supplyBalanceRaw: "12500000000000000000",
  debtBalanceRaw: i === 0 ? "12500000000000000000" : "0",
}));
const accounts = ["a", "b"].map((c) => ({
  wallet: `0x${c.repeat(40)}`,
  status: "open",
  txCount: 12,
  liquidationCount: 0,
  lastActivityAt: at,
  market: "core",
  reserves,
  peakReserves: [],
  supplyUsd: 1000,
  debtUsd: 500,
  lastBlockNumber: 1,
  latestEventBlock: 2,
}));

const probe = {
  opened: [] as string[],
  pressed: 0,
  draw: ({ table, row, name }: Drawn) =>
    show(
      <DataTable label="A linked table" stacked {...table}>
        <DataTableBody>
          {[1, 2].map((n) => (
            <DataTableRow key={n} href={`/page/${n}`} className={row}>
              <DataTableCell rowHeader {...name}>
                <DataTableRowLink href={`/page/${n}`}>{`Name ${n}`}</DataTableRowLink>
              </DataTableCell>
              <DataTableCell label="First">12</DataTableCell>
              <DataTableCell label="Second">34</DataTableCell>
              <DataTableCell label="Third">56</DataTableCell>
              <DataTableCell label="Fourth">78</DataTableCell>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>,
    ),
  /** The shared positions table, compact, with its assets' icons and an old price's clock. */
  positions: () =>
    show(
      <PositionsTable
        rows={troves}
        parts={LIQUITY_V2_POSITIONS_TABLE as unknown as PositionsTableParts<object>}
        hrefFor={(r) => `/page/${(r as { id: string }).id}`}
        keyFor={(r) => (r as { id: string }).id}
      />,
    ),
  /** The same table with several assets on a side. */
  several: () =>
    show(
      <PositionsTable
        rows={accounts}
        parts={AAVE_V3_POSITIONS_TABLE as unknown as PositionsTableParts<object>}
        hrefFor={(r) => `/page/${(r as { wallet: string }).wallet}`}
        keyFor={(r) => (r as { wallet: string }).wallet}
      />,
    ),
  /** A card on the plain grid with each kind of control a cell holds. */
  controls: () =>
    show(
      <DataTable label="A linked table" stacked>
        <DataTableBody>
          {[1, 2].map((n) => (
            <DataTableRow key={n} href={`/page/${n}`}>
              <DataTableCell rowHeader>
                <DataTableRowLink href={`/page/${n}`}>{`Name ${n}`}</DataTableRowLink>{" "}
                <button type="button" onClick={() => probe.pressed++}>
                  Star
                </button>
              </DataTableCell>
              <DataTableCell label="Supplied">
                <span data-words="">1,234 words</span>
              </DataTableCell>
              <DataTableCell label="Rate">
                <RevealTip tip="No rate was read." label="No rate was read." focusable>
                  —
                </RevealTip>
              </DataTableCell>
              <DataTableCell label="Alone on its line">12</DataTableCell>
              <DataTableCell className="dt-row-menu">
                <DataTableRowMenu
                  label={`Actions for ${n}`}
                  items={[{ key: "rename", label: "Rename", onSelect: () => {} }]}
                />
              </DataTableCell>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>,
    ),
};
(window as unknown as { probe: typeof probe }).probe = probe;
