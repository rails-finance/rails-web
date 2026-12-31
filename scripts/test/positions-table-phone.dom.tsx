// Every positions table with the longest names its family gives a row, for
// positions-table-phone.test.mjs: a wallet whose name is an address, one with
// a long name, each as an ended row and as an open one liquidated before.
// Tables come from each family's own parts, so a new tag or word is measured.
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { flushSync } from "react-dom";
import { PositionsTable, type PositionsTableParts, type PositionsTableSort } from "@/components/shared/positions-table";
import { AAVE_V3_POSITIONS_TABLE } from "@/components/protocol/aave-v3/positions-table";
import { AAVE_V4_POSITIONS_TABLE } from "@/components/protocol/aave-v4/positions-table";
import { ASYMMETRY_POSITIONS_TABLE } from "@/components/protocol/asymmetry/positions-table";
import { COMPOUND_V2_POSITIONS_TABLE } from "@/components/protocol/compound-v2/positions-table";
import { COMPOUND_POSITIONS_TABLE } from "@/components/protocol/compound/positions-table";
import { DOLOMITE_POSITIONS_TABLE } from "@/components/protocol/dolomite/positions-table";
import { EBISU_POSITIONS_TABLE } from "@/components/protocol/ebisu/positions-table";
import { FLUID_POSITIONS_TABLE } from "@/components/protocol/fluid/positions-table";
import { FRANKENCOIN_POSITIONS_TABLE } from "@/components/protocol/frankencoin/positions-table";
import { FX_POSITIONS_TABLE } from "@/components/protocol/fx/positions-table";
import { LIQUITY_V1_POSITIONS_TABLE } from "@/components/protocol/liquity-v1/positions-table";
import { LIQUITY_V2_POSITIONS_TABLE } from "@/components/protocol/liquity/positions-table";
import { LLAMALEND_POSITIONS_TABLE } from "@/components/protocol/llamalend/positions-table";
import { MAKER_POSITIONS_TABLE, makerIlkPositionsTable } from "@/components/protocol/makerdao/positions-table";
import { MOONWELL_POSITIONS_TABLE } from "@/components/protocol/moonwell/positions-table";
import { MORPHO_BASE_POSITIONS_TABLE } from "@/components/protocol/morpho-base/positions-table";
import { MORPHO_POSITIONS_TABLE } from "@/components/protocol/morpho/positions-table";
import { polarisPositionsTable } from "@/components/protocol/polaris/positions-table";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { SPARK_POSITIONS_TABLE } from "@/components/protocol/spark/positions-table";
import { MORPHO_BASE_VAULTS } from "@/lib/morpho-base/vault-catalog";

const ADDRESS = "0xd976ccb7179b389bdbb18911206562cbe4d95a41";
const NAMED = "0x5501fc30dd94b183a997d339ebd753c3ef2ef5d4";
window.fetch = async () =>
  new Response(JSON.stringify({ names: { [NAMED]: "englishbullterrier.treasury.eth" } }), {
    headers: { "content-type": "application/json" },
  });

const LONGEST_VAULT = [...MORPHO_BASE_VAULTS].sort((a, b) => b.name.length - a.name.length)[0].address;
const ID = "87142273507301491546594869769469556221191943811042234974226220181932990285269";
const PT = "PT-apxUSD-18JUN2026";
const AMOUNT = 188_333.826374276;
/** 18 days, the widest age the short scale gives. */
const at = Math.floor(Date.now() / 1000) - 18 * 86_400 - 3_600;
const lines = [{ symbol: "PT-sUSDE-27NOV2025", address: null, amount: AMOUNT, current: AMOUNT, tokens: true }];
const stable = [{ symbol: "syrupUSDC", address: null, amount: AMOUNT, current: AMOUNT, tokens: true }];
const reserves = [
  {
    symbol: "PT-sUSDE-27NOV2025",
    address: "0x1",
    decimals: 18,
    supplyBalanceRaw: "188333826374276000000000",
    debtBalanceRaw: "0",
    usdPrice: 1,
  },
  {
    symbol: "GHO",
    address: "0x2",
    decimals: 18,
    supplyBalanceRaw: "0",
    debtBalanceRaw: "188333826374276000000000",
    usdPrice: 1,
  },
];
const lending = {
  txCount: 12_345,
  liquidationCount: 128,
  lastActivityAt: at,
  stored: { supplyUsd: AMOUNT, debtUsd: AMOUNT },
  supplies: lines,
  borrows: stable,
  peakSupplies: lines,
  peakBorrows: stable,
};
const trove = {
  txCount: 12_345,
  redemptionCount: 1_234,
  id: ID,
  collateral: AMOUNT,
  debt: AMOUNT,
  peakCollateral: AMOUNT,
  peakDebt: AMOUNT,
  collateralUsd: AMOUNT,
  interestRate: 12.55,
  lastOwner: null,
  lastActivityAt: at,
  isZombie: false,
};
const moved = { movedAt: at };
const morpho = {
  marketLabel: `syrupUSDC / ${PT}`,
  lltv: 0.945,
  collateralSymbol: PT,
  loanSymbol: "syrupUSDC",
  loanToken: "0x2",
  collateral: { amount: AMOUNT },
  borrowed: { amount: AMOUNT },
  peak: { collateral: AMOUNT, borrowed: AMOUNT },
  everLiquidated: true,
  activity: { lastTs: at, txCount: 12_345, eventCount: 12_473 },
};
const maker = {
  cdpId: "28496",
  urn: "0x4ce66c6331da576f450678777bac4b7435f479cd",
  ilk: "GUNIV3DAIUSDC2-A",
  collateralSymbol: "wstETH",
  collateral: { amount: AMOUNT, valueUsd: AMOUNT },
  debt: { dai: AMOUNT, artRaw: "1" },
  peak: { collateral: AMOUNT, debtDai: AMOUNT },
  everLiquidated: true,
  activity: { lastEventAt: at, txCount: 12_345 },
};

type Status = "open" | "closed" | "liquidated";
/** A family's row for a wallet and a status: the fields its parts read. */
type Row = (who: string, status: Status) => object;
// Each row holds what its table reads and no more, so the parts are untyped here.
const table = (parts: unknown, row: Row) => ({ parts: parts as PositionsTableParts<object>, row });

const TABLES: Record<string, { parts: PositionsTableParts<object>; row: Row }> = {
  "aave-v3": table(AAVE_V3_POSITIONS_TABLE, (wallet, status) => ({
    ...lending,
    wallet,
    status,
    market: "etherfi",
    reserves,
    peakReserves: reserves,
    supplyUsd: AMOUNT,
    debtUsd: AMOUNT,
    lastBlockNumber: 1,
    latestEventBlock: 2,
  })),
  "aave-v4": table(AAVE_V4_POSITIONS_TABLE, (wallet, status) => ({
    ...lending,
    wallet,
    status,
    liquidationCount: status === "closed" ? 0 : 128,
    chainHfStale: true,
    spokeName: "Stablecoin Correlated",
    reserves,
  })),
  asymmetry: table(ASYMMETRY_POSITIONS_TABLE, (owner, status) => ({
    ...trove,
    owner,
    status,
    collateralType: "ysyBOLD",
  })),
  "compound-v2": table(COMPOUND_V2_POSITIONS_TABLE, (wallet, status) => ({ ...lending, wallet, status })),
  "compound-v3": table(COMPOUND_POSITIONS_TABLE, (account, status) => ({
    ...lending,
    account,
    status,
    marketLabel: "cWstETHv3",
    side: "borrow",
    base: { symbol: "wstETH", address: null, amount: AMOUNT },
    collateral: lines,
    peak: { lentBase: 0, borrowedBase: AMOUNT, collateral: lines },
  })),
  dolomite: table(DOLOMITE_POSITIONS_TABLE, (owner, status) => ({ ...lending, owner, status, accountNumber: ID })),
  "dolomite, account 0": table(DOLOMITE_POSITIONS_TABLE, (owner, status) => ({
    ...lending,
    owner,
    status,
    accountNumber: "0",
  })),
  ebisu: table(EBISU_POSITIONS_TABLE, (owner, status) => ({ ...trove, owner, status, collateralType: "weETH" })),
  fluid: table(FLUID_POSITIONS_TABLE, (owner, status) => ({
    owner,
    status,
    lastLifeLiquidated: status !== "closed",
    liquidationCount: 128,
    txCount: 12_345,
    lastActivityAt: at,
    nftId: "17243",
    supplyPoolPair: ["wstETH", "ETH"],
    borrowPoolPair: ["USDC", "USDT"],
    colNet: "188333.82",
    debtNet: "188333.82",
    peakCol: "188333.82",
    peakDebt: "188333.82",
  })),
  frankencoin: table(FRANKENCOIN_POSITIONS_TABLE, (owner, status) => ({
    owner,
    status: status === "liquidated" ? "denied" : status,
    position: ADDRESS,
    hub: "v2",
    collateralSymbol: "WFPS",
    collateral: AMOUNT,
    minted: AMOUNT,
    peakCollateral: AMOUNT,
    peakMinted: AMOUNT,
    challengeCount: 128,
    txCount: 12_345,
    lastActivityAt: at,
  })),
  fx: table(FX_POSITIONS_TABLE, (owner, status) => ({
    owner,
    status: status === "open" ? "open" : "closed",
    everLiquidated: status !== "closed",
    liquidationCount: status === "closed" ? 0 : 128,
    positionId: "2101",
    poolSymbol: "wstETH",
    normalizedSymbol: "stETH",
    settled: { colls: AMOUNT, debts: AMOUNT, debtRatio: 0.7234, collUsd: AMOUNT },
    oracle: { priceBlock: 1 },
    activity: { lastTs: at, txCount: 12_345, eventCount: 12_473 },
  })),
  "liquity-v1": table(LIQUITY_V1_POSITIONS_TABLE, (wallet, status) => ({
    ...trove,
    ...lending,
    wallet,
    status,
    redemptionCount: 1_234,
  })),
  "liquity-v2": table(LIQUITY_V2_POSITIONS_TABLE, (movedTo, status) => ({
    id: ID,
    status,
    collateralType: "wstETH",
    formerHold: { ...moved, movedTo },
    collateral: { symbol: "wstETH", amount: AMOUNT, peakAmount: AMOUNT, livePriceUsd: 4_000, livePriceAt: at },
    debt: { current: AMOUNT, peak: AMOUNT },
    metrics: { interestRate: 12.55 },
    activity: { lastActivityAt: at, transactionCount: "13579", redemptionCount: 1_234 },
  })),
  "liquity-v2, old price": table(LIQUITY_V2_POSITIONS_TABLE, (movedTo, status) => ({
    id: ID,
    status,
    collateralType: "wstETH",
    formerHold: { ...moved, movedTo },
    collateral: {
      symbol: "wstETH",
      amount: AMOUNT,
      peakAmount: AMOUNT,
      livePriceUsd: 4_000,
      livePriceAt: at,
      livePriceOld: true,
    },
    debt: { current: AMOUNT, peak: AMOUNT },
    metrics: { interestRate: 12.55 },
    activity: { lastActivityAt: at, transactionCount: "13579", redemptionCount: 1_234 },
  })),
  llamalend: table(LLAMALEND_POSITIONS_TABLE, (user, status) => ({
    ...lending,
    user,
    status,
    marketLabel: "sUSDe / crvUSD",
    collateralSymbol: "sreUSD",
    borrowedSymbol: "crvUSD",
    collateral: AMOUNT,
    debt: AMOUNT,
    convertedAtEvent: null,
  })),
  makerdao: table(MAKER_POSITIONS_TABLE, (owner, status) => ({ ...maker, owner, status })),
  "makerdao, lockstake": table(MAKER_POSITIONS_TABLE, (owner, status) => ({
    ...maker,
    owner,
    status,
    cdpId: null,
    ilk: "LSEV2-SKY-A",
    lse: true,
  })),
  "makerdao, one type": table(makerIlkPositionsTable("3"), (owner, status) => ({ ...maker, owner, status })),
  moonwell: table(MOONWELL_POSITIONS_TABLE, (wallet, status) => ({ ...lending, wallet, status })),
  morpho: table(MORPHO_POSITIONS_TABLE, (owner, status) => ({ ...morpho, owner, status })),
  "morpho, supply alone": table(MORPHO_POSITIONS_TABLE, (owner) => ({
    ...morpho,
    owner,
    status: "open",
    collateral: { amount: 0 },
    borrowed: { amount: 0 },
    supply: { amount: AMOUNT, index: { atHead: false, readAt: new Date(at * 1000).toISOString() } },
  })),
  // A position whose status did not load, and one whose amounts did not.
  "morpho, unread": table(MORPHO_POSITIONS_TABLE, (owner, status) => ({
    ...morpho,
    owner,
    status: status === "open" ? "open" : "unread",
    ...(status === "open" ? {} : { collateral: { amount: 0 }, borrowed: { amount: 0 } }),
    collateralDecimalsUnread: true,
    loanDecimalsUnread: true,
  })),
  "morpho, supply unread": table(MORPHO_POSITIONS_TABLE, (owner) => ({
    ...morpho,
    owner,
    status: "open",
    collateral: { amount: 0 },
    borrowed: { amount: 0 },
    supply: { amount: null, index: null },
  })),
  "morpho-base": table(MORPHO_BASE_POSITIONS_TABLE, (who, status) => ({
    ...morpho,
    owner: who === ADDRESS ? LONGEST_VAULT : who,
    status,
  })),
  polaris: table(polarisPositionsTable(POLARIS_2026_08), (movedTo, status) => ({
    market: "goldp",
    stableSymbol: "GOLDp",
    cdpId: "1284",
    formerHold: { ...moved, movedTo },
    status,
    coll: AMOUNT,
    debt: AMOUNT,
    peakColl: AMOUNT,
    peakDebt: AMOUNT,
    collUsd: AMOUNT,
    debtUsd: AMOUNT,
    lastTs: at,
    txCount: 12_345,
  })),
  spark: table(SPARK_POSITIONS_TABLE, (wallet, status) => ({ ...lending, wallet, status })),
};

const root = createRoot(document.getElementById("root") as HTMLElement);
const show = (node: ReactNode) => flushSync(() => root.render(node));
/** The table, its `count` first rows or all four, in the listing's gutter on a phone. */
const listing = (name: string, count = 4, sort?: PositionsTableSort, statuses?: Status[]) => {
  const { parts, row } = TABLES[name];
  const rows = statuses
    ? statuses.map((s) => row(ADDRESS, s))
    : [ADDRESS, NAMED].flatMap((who) => [row(who, "liquidated"), row(who, "open")]).slice(-count);
  return (
    <main className="px-4">
      <PositionsTable
        key={name}
        rows={rows}
        parts={parts}
        hrefFor={() => "/x"}
        keyFor={(r) => String(rows.indexOf(r))}
        sort={sort}
        bodyKey={sort && `${sort.by} ${sort.order}`}
      />
    </main>
  );
};
const probe = {
  names: Object.keys(TABLES),
  render: (name: string, count?: number) => show(listing(name, count)),
  /** One holder's rows, one for each status. */
  statuses: (name: string, statuses: Status[]) => show(listing(name, 0, undefined, statuses)),
  /** The listing's sort, as its headings set it; every sort the parts name is offered. */
  sort: (name: string, by = "", order: "asc" | "desc" = "desc") => {
    const options = Object.values(TABLES[name].parts.sorts ?? {}).map((value) => ({ value }));
    probe.sorted = { by, order };
    show(listing(name, 4, { by, order, options, onChange: (b, o) => probe.sort(name, b, o) }));
  },
  sorted: { by: "", order: "desc" },
  /** The server's markup. */
  markup: (name: string) => renderToString(listing(name)),
};
(window as unknown as { probe: typeof probe }).probe = probe;
