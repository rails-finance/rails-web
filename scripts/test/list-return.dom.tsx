// The browser entry list-return.test.mjs bundles: two lists whose rows open a
// page, on a history that keeps its entries as Next's router does.
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { PositionsTable, type PositionsTableParts } from "@/components/shared/positions-table";
import { AAVE_V3_POSITIONS_TABLE } from "@/components/protocol/aave-v3/positions-table";
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeader,
  DataTableRow,
  DataTableRowLink,
} from "@/components/shared/data-table/data-table";

window.fetch = async () => new Response(JSON.stringify({ names: {} }));

const at = Math.floor(Date.now() / 1000) - 3_600;
const reserves = [
  {
    symbol: "wstETH",
    address: null,
    decimals: 18,
    supplyBalanceRaw: "12500000000000000000",
    debtBalanceRaw: "12500000000000000000",
  },
];
const rows = Array.from({ length: 60 }, (_, i) => ({
  wallet: `0x${String(i).padStart(40, "a")}`,
  status: "open",
  txCount: 12,
  liquidationCount: 0,
  lastActivityAt: at,
  market: "core",
  reserves: [],
  peakReserves: [],
  supplyUsd: 1000,
  debtUsd: 500,
  lastBlockNumber: 1,
  latestEventBlock: 2,
}));

const root = createRoot(document.getElementById("root") as HTMLElement);
const probe = {
  draws: 0,
  /** What Next's wrapper takes for a change of address, and draws again for. */
  routed: 0,
  writes: 0,
  refuse: false,
  /** Rows the list has at first, and those left out of it. */
  from: 0,
  gone: "",
  /** Whether each row holds an asset, whose icon is drawn. */
  holds: false,
  /** Whether two tables with no name follow. */
  unnamed: false,
  /** From each frame since the list was drawn: its tables' sideways places. */
  frames: [] as number[],
  open: (href: string) => {
    window.history.pushState({ __NA: true, tree: href }, "", href);
    draw();
  },
  draw: () => draw(),
};
(window as unknown as { probe: typeof probe }).probe = probe;

const write = window.history.replaceState.bind(window.history);
window.history.replaceState = (data, unused, url) => {
  probe.writes++;
  if (probe.refuse) throw new DOMException("too many calls", "SecurityError");
  if (!data?.__NA || url) probe.routed++;
  write(data, unused, url);
};

function Counted({ children }: { children: string }) {
  probe.draws++;
  return children;
}
/** A row's link, answered in the router's place, before React hears it. */
const answer = (el: HTMLElement | null) => {
  el?.addEventListener("click", (e) => {
    const link = (e.target as Element).closest("a");
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    probe.open(link.getAttribute("href")!);
  });
};
function Lists() {
  probe.draws++;
  const held = rows
    .slice(probe.from)
    .filter((r) => r.wallet !== probe.gone)
    .map((r) => (probe.holds ? { ...r, reserves } : r));
  return (
    <main className="px-4" ref={answer}>
      <h1 style={{ height: 200 }}>Positions</h1>
      <PositionsTable
        rows={held}
        parts={AAVE_V3_POSITIONS_TABLE as unknown as PositionsTableParts<object>}
        hrefFor={(r) => `/position/${(r as { wallet: string }).wallet}`}
        keyFor={(r) => (r as { wallet: string }).wallet}
      />
      <DataTable label="Vaults" tableClassName="min-w-[1024px]">
        <DataTableHead>
          <DataTableHeader label="Vault" />
          <DataTableHeader label="Assets" />
        </DataTableHead>
        <DataTableBody>
          {[1, 2, 3].map((n) => (
            <DataTableRow key={n} href={`/vault/${n}`}>
              <DataTableCell rowHeader>
                <DataTableRowLink href={`/vault/${n}`}>{`Vault ${n}`}</DataTableRowLink>
              </DataTableCell>
              <DataTableCell>
                <Counted>12</Counted>
              </DataTableCell>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>
      {probe.unnamed &&
        ["a", "b"].map((k) => (
          <DataTable key={k} tableClassName="min-w-[1024px]" data-unnamed={k}>
            <DataTableBody>
              <DataTableRow href={`/${k}`}>
                <DataTableCell rowHeader>
                  <DataTableRowLink href={`/${k}`}>{k}</DataTableRowLink>
                </DataTableCell>
              </DataTableRow>
            </DataTableBody>
          </DataTable>
        ))}
    </main>
  );
}
const listed = () => window.location.pathname === "/";
function draw() {
  flushSync(() => root.render(listed() ? <Lists /> : <main style={{ height: 3000 }}>A position</main>));
  probe.frames = [];
  const look = () => {
    const frame = document.querySelector("[data-dt-frame]");
    if (!frame || probe.frames.length > 90) return;
    probe.frames.push(Math.round(frame.scrollLeft));
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}
window.history.replaceState({ __NA: true, tree: "list" }, "");
probe.writes = 0;
window.addEventListener("popstate", draw);
draw();
