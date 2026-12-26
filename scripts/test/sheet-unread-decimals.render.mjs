// Run by scripts/test/sheet-unread-decimals.test.mjs through tsx: the event
// sheets of the families that flag a token whose decimals did not load, drawn
// with every token read and with one side's token unread. Prints JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const h = React.createElement;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { EventSheetView } = await import("@/components/shared/event-sheet");
const { EventPriceRow } = await import("@/components/shared/event-price-row");
const { UnreadTokensProvider } = await import("@/components/shared/unread-tokens-context");
const { aaveFamilySheet } = await import("@/components/protocol/aave-v3/aave-family-sheet");
const { morphoSheet } = await import("@/components/protocol/morpho/morpho-sheet");
const { morphoHealthMove } = await import("@/lib/morpho/use-market-at-block");
const { pwnSheet } = await import("@/components/protocol/pwn/pwn-sheet");
const { compoundEventSheet } = await import("@/components/protocol/compound/compound-event-sheet");
const V3 = await import("@/lib/compound/flows");
const { marketOf } = await import("@/lib/compound/asset-catalog");
const { rehydrateChainTimelineWire } = await import("@/lib/shared/timeline-wire");

const text = (el) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** The breakdown's sheet with `unread` tokens in scope. */
const drawn = (sheet, unread) =>
  text(h(UnreadTokensProvider, { tokens: unread }, h(EventSheetView, { sheet, breakdown: true })));
const states = (sheet, coll, loan) => ({
  read: drawn(sheet),
  collateral: coll && drawn(sheet, [coll]),
  debt: loan && drawn(sheet, [loan]),
});

const WETH = { address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", label: "WETH" };
const USDC = { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", label: "USDC" };
const lane = (before, after) => ({ before, after, scaledBefore: before, scaledAfter: after, index: "1", rate: "0" });
const account = (debt) => ({
  totalCollateralBase: "300000000000",
  totalDebtBase: `${debt}00000000`,
  ltvBps: 8000,
  liquidationThresholdBps: 8300,
  healthFactor: "2490000000000000000",
});
// 1 WETH at $3,000 held, 2,000 USDC owed, 500 repaid.
const aave = aaveFamilySheet({
  state: {
    wallet: "0x1",
    market: "0x2",
    marketKey: "core",
    block: 100,
    txHash: "0xaa",
    txIndex: 0,
    blockTimestamp: 1_769_000_000,
    complete: true,
    reserves: [
      [WETH, 18, 3000, lane("1000000000000000000", "1000000000000000000"), lane("0", "0")],
      [USDC, 6, 1, lane("0", "0"), lane("2000000000", "1500000000")],
    ].map(([t, decimals, price, supply, debt]) => ({
      symbol: t.label,
      reserve: t.address,
      decimals,
      supply,
      debt,
      collateral: { before: true, after: true },
      priceBase: String(price * 1e8),
      ltvBps: 8000,
      liquidationThresholdBps: 8300,
      inEmode: false,
    })),
    emode: null,
    account: { before: account(2000), after: account(1500) },
    sources: {
      balances: "scaled-deltas",
      settings: "pool-events",
      market: "chain-read-at-block",
      marketReadBlock: 100,
      poolRevision: 9,
    },
    notes: [],
  },
  prev: undefined,
  coords: { txHash: "0xaa", blockNumber: 100 },
  label: "Repay",
  eventType: "repay",
  unlisted: null,
});

const { chain, timeline } = JSON.parse(readFileSync("scripts/fixtures/morpho-position-page/sample.json", "utf8"));
const e = timeline.events.find((x) => x.blockNumber === 26557785);
const end = { price: 3268.4355, borrowApr: 0.02 };
const read = {
  status: "ok",
  marketId: chain.marketId,
  lltv: 0.86,
  lif: 1.04,
  prev: { ...end, block: 26557784 },
  at: { ...end, block: 26557785 },
};
const morpho = morphoSheet({
  ctx: e.context.data,
  coords: { txHash: e.txHash, blockNumber: e.blockNumber, marketId: chain.marketId },
  flows: e.flows,
  label: "Borrow",
  read,
  move: morphoHealthMove(e.context.data, read, e.blockNumber),
});

const loanSide = (symbol, before, after) => ({
  symbol,
  before,
  after,
  last: before,
  exact: { before: String(before), after: String(after), last: String(before) },
});
const pwn = pwnSheet({
  ctx: { eventType: "loan_created", collateralSymbol: "WETH", creditSymbol: "USDC", collateralCategory: "ERC20" },
  coords: { txHash: "0x1", blockNumber: 20_000_000 },
  sides: { collateral: loanSide("WETH", 0, 2), debt: loanSide("USDC", 0, 3000) },
  timestamp: 1_700_000_000,
});

// Compound V3: a row that moves collateral on an account that owes.
const comet = JSON.parse(readFileSync("scripts/verify/fixtures/compound-v3-flows.json", "utf8")).fixtures.find(
  (x) => !x.deployment && x.events.some((y) => Number(y.context.data.baseAfter) < -1),
);
const { events } = rehydrateChainTimelineWire({ events: comet.events, ...(comet.wire ? { wire: comet.wire } : {}) });
const m = marketOf(comet.market);
const rp = V3.compoundFlowReplay(
  V3.compoundFlowEvents(
    events,
    m.baseToken,
    m.baseDecimals,
    new Map(Object.entries(comet.prices).map(([b, p]) => [Number(b), p])),
  ),
  { ...m, now: 1_800_000_000, live: null },
);
const owing = events.find((y) => Number(y.context.data.baseAfter) < -1);
const compound = compoundEventSheet({
  rp,
  eventId: owing.id,
  ctx: owing.context.data,
  coords: {},
  label: "Withdraw",
  move: null,
  rates: null,
  absorb: null,
  unsettled: "",
  unlisted: null,
});
const held = compound.sides.find((s) => s.side === "collateral");
const { symbol: heldSymbol, address: heldAddress } = held.totalAmount;

const info = { kind: "derived", summary: "x" };
const price = {
  prices: [],
  gas: { eth: 0.001, usd: 3 },
  outcome: { pl: { usd: 1234, word: "Profit", info, value: "1234" }, word: { text: "Partially liquidated", info } },
};
const priceRow = (tokens) => text(h(UnreadTokensProvider, { tokens }, h(EventPriceRow, { price })));

process.stdout.write(
  JSON.stringify({
    aave: states(aave, WETH, USDC),
    morpho: states(morpho, { ...WETH, address: "0x7f39", label: "wstETH" }, USDC),
    pwn: states(pwn, WETH, USDC),
    compound: states(compound, { address: heldAddress.toLowerCase(), label: heldSymbol }),
    price: { read: priceRow(), unread: priceRow([WETH]) },
  }),
);
