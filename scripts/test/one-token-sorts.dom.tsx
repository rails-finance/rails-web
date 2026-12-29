// The browser entry one-token-sorts.test.mjs bundles: Fluid's and Morpho's
// Ethereum listings over made-up rows, the address bar theirs, and every
// request they make.
import { createElement as h, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { FluidListing } from "@/app/(app)/ethereum/fluid/(views)/fluid-listing";
import { MorphoListing } from "@/app/(app)/ethereum/morpho/(views)/morpho-listing";

const OWNER = "0x00000000000000000000000000000000000000";
const a = (c: string) => `0x${c.repeat(40)}`;
const fluidRow = (n: number, supply: string | null, coll: string, borrow: string | null, debt: string) => ({
  nftId: String(n),
  vault: a("9"),
  vaultId: String(n),
  vaultType: supply == null ? 20000 : 10000,
  supplySymbol: supply,
  borrowSymbol: borrow,
  supplyPoolPair: supply == null ? ["wstETH", "ETH"] : null,
  borrowPoolPair: null,
  supplyDecimals: 18,
  borrowDecimals: 6,
  owner: `${OWNER}${10 + n}`,
  status: "open",
  wasLiquidated: false,
  lastLifeLiquidated: false,
  fullyLiquidated: false,
  colNet: coll,
  debtNet: debt,
  settled: { supply: coll, borrow: debt, updatedBlock: 9 },
  unread: false,
  eventCount: 3,
  txCount: 3,
  liquidationCount: 0,
  lastLiquidationAt: null,
  firstActivityAt: 1_790_000_000,
  lastActivityAt: 1_790_000_000 - n * 86_400,
  lastBlockNumber: 9,
  lastTxHash: null,
  peakCol: coll,
  peakDebt: debt,
  peakBasis: "chain",
});
const FLUID = [
  fluidRow(1, "ETH", "120.5", "USDC", "151000"),
  fluidRow(2, "ETH", "14.2", "USDC", "20400.55"),
  fluidRow(3, null, "0.82", "USDC", "1650"),
];
const TOKENS = {
  supply: [
    { address: a("e"), symbol: "ETH" },
    { address: a("b"), symbol: "WBTC" },
    { address: a("d"), symbol: "DUP" },
    { address: a("c"), symbol: "DUP" },
  ],
  borrow: [
    { address: a("1"), symbol: "USDC" },
    { address: a("2"), symbol: "USDT" },
  ],
};
const market = (id: string, loan: [string, string], coll: [string, string], positions: number) => ({
  marketId: `0x${id.repeat(64)}`,
  label: `${loan[0]} / ${coll[0]}`,
  loanSymbol: loan[0],
  collateralSymbol: coll[0],
  loanToken: loan[1],
  collateralToken: coll[1],
  lltvFraction: 0.86,
  positions,
  openPositions: positions,
});
const ROSTER = {
  markets: [
    market("1", ["USDC", a("1")], ["WETH", a("3")], 900),
    market("2", ["USDC", a("2")], ["WETH", a("3")], 4),
    market("3", ["USDT", a("4")], ["WBTC", a("5")], 80),
    // A contract that calls itself USDT, as collateral: not the loan side's.
    market("4", ["USDT", a("4")], ["USDT", a("6")], 1),
  ],
  tokens: { USDC: [a("1"), a("2")], WETH: [a("3")], USDT: [a("4"), a("6")], WBTC: [a("5")] },
  total: 4,
};

const morphoRow = (
  n: number,
  id: string,
  loan: string,
  loanToken: string,
  coll: string,
  held: number,
  debt: number,
) => ({
  positionId: `${id.repeat(64)}-${OWNER}${10 + n}`,
  marketId: `0x${id.repeat(64)}`,
  marketLabel: `${loan} / ${coll}`,
  loanSymbol: loan,
  collateralSymbol: coll,
  loanToken,
  collateralToken: a("3"),
  isIdle: false,
  owner: `${OWNER}${10 + n}`,
  status: "open",
  collateral: { amount: held, amountRaw: `${held}`, symbol: coll },
  borrowed: { amount: debt, amountRaw: `${debt}`, symbol: loan },
  peak: { collateral: held, collateralRaw: `${held}`, borrowed: debt, borrowedRaw: `${debt}` },
  borrowSharesRaw: "9",
  currentDebt: null,
  lltv: 0.86,
  everLiquidated: false,
  badDebt: 0,
  activity: { firstBlock: 1, lastBlock: 9, eventCount: 2, txCount: 2, lastTs: 1_790_000_000 - n * 86_400 },
});
const MORPHO = [
  morphoRow(1, "3", "USDT", a("4"), "WBTC", 3.5, 180000),
  morphoRow(2, "3", "USDT", a("4"), "WBTC", 0.4, 21000.5),
];

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const asked: string[] = [];

(window as unknown as { probe: unknown }).probe = {
  asked,
  /** `down`: the tokens and the roster don't answer. */
  mount(family: "fluid" | "morpho", search: string, down = false) {
    window.fetch = async (input) => {
      const url = String(input);
      asked.push(url);
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
      const no = new Response("", { status: 503 });
      if (url.includes("/fluid/tokens")) return down ? no : json(TOKENS);
      if (url.includes("/market-roster")) return down ? no : json(ROSTER);
      if (url.includes("/fluid/positions"))
        return json({ success: true, data: FLUID, pagination: { total: 3, limit: 20, offset: 0 } });
      if (url.includes("/morpho/positions"))
        return json({ success: true, data: MORPHO, pagination: { total: 2, limit: 20, offset: 0 } });
      return new Response("", { status: 404 });
    };
    const path = `/ethereum/${family}`;
    history.replaceState(null, "", search ? `${path}?${search}` : path);
    const within = [
      [AppRouterContext.Provider, router],
      [PathnameContext.Provider, path],
      [SearchParamsContext.Provider, new URLSearchParams(search)],
      [PathParamsContext.Provider, {}],
    ] as [never, unknown][];
    const listing =
      family === "fluid" ? h(FluidListing, { initialSearch: search }) : h(MorphoListing, { initialSearch: search });
    createRoot(document.getElementById("root")!).render(
      within.reduceRight((inner, [Provider, value]) => h(Provider, { value } as never, inner), listing as ReactElement),
    );
  },
};
