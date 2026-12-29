// lib/cow/export.ts (ui-jobs 988): the CoW account card's Copy for an LLM and
// Download CSV, from the adapter-trade dev fixture (lib/cow/dev-adapter-trade-fixture.json:
// one Aave V3 collateral swap through Aave's adapter).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const { cowWalletMarkdown, cowTradesCsv, cowTradesCsvName, utcText } = await import("../../lib/cow/export.ts");
const { cowTradeEventPath, cowTradeCursor, isCowTradeId } = await import("../../lib/cow/landing.ts");

const FIX = JSON.parse(readFileSync(new URL("../../lib/cow/dev-adapter-trade-fixture.json", import.meta.url), "utf8"));
const wallet = Object.keys(FIX)[0];
const page = FIX[wallet];
const input = {
  wallet,
  summary: {
    trades: 3,
    firstBlock: 26_000_000,
    firstTimestamp: 1_780_000_000,
    lastBlock: 26_494_623,
    lastTimestamp: 1_795_638_947,
  },
  tokens: [
    { address: "0xdac17f958d2ee523a2206206994597c13d831ec7", trades: 3, symbol: "USDT", decimals: 6 },
    { address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", trades: 3, symbol: "WETH", decimals: 18 },
  ],
  asOf: { block: 26_500_000, source: "sieve-checkpoint" },
  trades: page.trades.slice(0, 1),
  label: (a) => page.tokens[a] ?? { symbol: null, decimals: null },
  matched: 3,
  narrowed: [],
  origin: "https://rails.example",
};

test("the Markdown states the counts, the tokens, the loaded trades and ends on the read line", () => {
  const md = cowWalletMarkdown(input);
  assert.match(md, /^# CoW Protocol trades of 0xbcdd/);
  assert.match(md, /\| Trades \| 3 \|/);
  assert.match(md, /\| Tokens traded \| 2 \|/);
  assert.match(md, /\| USDT \| `0xdac17f958d2ee523a2206206994597c13d831ec7` \| 3 \|/);
  assert.match(md, /The newest of this wallet's 3 trades loaded on the page\./);
  assert.match(md, /\| 3 USDT \| 0\.001697559038511389 WETH \|/, "exact amounts");
  assert.match(md, /\[Collateral swap on Aave V3\]\(https:\/\/rails\.example\/ethereum\/aave-v3\/0xbcdd/);
  assert.match(
    md,
    /\(https:\/\/rails\.example\/ethereum\/cow\/0xbcdd0f64a5901745f5bf28f11f6ac84e73469e44\/event\/26494623-86-7\)/,
  );
  assert.ok(
    md.endsWith("Read from the Trade logs of CoW Protocol's settlement contract on Ethereum at block 26,500,000."),
  );
});

test("the CSV holds the loaded trades only, and its name says so", () => {
  const csv = cowTradesCsv(input).split("\n");
  assert.equal(csv.length, 2, "a head and one trade");
  assert.match(csv[0], /^time_utc,block,tx_hash/);
  assert.match(csv[1], /,3,0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2,WETH,0\.001697559038511389,/);
  assert.equal(cowTradesCsvName(wallet, 1, 26_500_000), "cow-0xbcdd0f64-loaded-1-trades-block-26500000.csv");
});

test("times are UTC", () => {
  assert.equal(utcText(0), "1970-01-01 00:00 UTC");
});

test("a trade's event page path and the cursor that reads it", () => {
  assert.equal(cowTradeEventPath("0xABC", "1-2-3"), "/ethereum/cow/0xabc/event/1-2-3");
  assert.equal(cowTradeCursor("26494623-86-7"), "26494623-86-8");
  assert.equal(cowTradeCursor("nope"), null);
  assert.equal(isCowTradeId("26494623-86-7"), true);
  assert.equal(isCowTradeId("26494623-86"), false);
});

const { cowTradeMarkdown } = await import("../../lib/cow/event-markdown.ts");
const SETTLE = JSON.parse(
  readFileSync(
    new URL(
      "../fixtures/cow-settlement/0x1fc438bb77a22c1d9200f55d52730975812364127ace1e9906af02553c8ac793.json",
      import.meta.url,
    ),
    "utf8",
  ),
);

test("a trade's Markdown states its surplus and fee and the settlement's trades", () => {
  const st = SETTLE.trades.find((t) => t.owner.startsWith("0x854dea"));
  const trade = {
    id: `${SETTLE.blockNumber}-0-${st.logIndex}`,
    blockNumber: SETTLE.blockNumber,
    timestamp: 1_795_000_000,
    txHash: SETTLE.txHash,
    txIndex: 0,
    logIndex: st.logIndex,
    txFrom: "0x",
    sellToken: st.sellToken,
    buyToken: st.buyToken,
    sellAmount: st.sellAmount,
    buyAmount: st.buyAmount,
    feeAmount: st.feeAmount,
    orderUid: st.orderUid,
    validTo: null,
    settlementTrades: SETTLE.trades.length,
  };
  const md = cowTradeMarkdown({
    wallet: st.owner,
    trade,
    label: (a) => SETTLE.tokens[a.toLowerCase()] ?? { symbol: null, decimals: null },
    block: SETTLE.blockNumber + 10,
    settlement: SETTLE,
    origin: "https://rails.example",
  });
  assert.match(md, /^# CoW Protocol trade: Sold 49\.050751 USDT for 48\.575837 USDC/);
  assert.match(md, /- Received 0\.579167 USDC more than the sell order’s limit of 47\.99667 USDC/);
  assert.match(md, /- Fee 0\.435749 USDC, included in the price · 88\.91 bp/);
  assert.match(md, /The settlement transaction carried 4 trades; the table below lists each, this trade marked\./);
  assert.match(md, /\| This trade \| 49\.050751 USDT/);
  assert.match(md, /\?at=26434894-0-/);
});

test("a trade whose settlement was not read says so", () => {
  const md = cowTradeMarkdown({
    wallet,
    trade: page.trades[0],
    label: (a) => page.tokens[a],
    block: 1,
    settlement: null,
    origin: "",
  });
  assert.match(md, /The settlement transaction was not read/);
  assert.match(md, /\| Placed by \| Aave's adapter, for this wallet \|/);
});

const { mdCell } = await import("../../lib/cow/export.ts");
const { csvCell } = await import("../../lib/shared/csv.ts");

test("a CSV cell that opens like a formula is read as text", () => {
  for (const v of ["=HYPERLINK(1)", "+A1", "-A1", "@SUM(A1)", "\tx", "\rx"])
    assert.ok(csvCell(v).replace(/^"/, "").startsWith("'"), v);
  assert.equal(csvCell("a\rb"), '"a\rb"');
  assert.equal(csvCell("USDC"), "USDC");
  assert.equal(csvCell(12), "12");
  const evil = { ...input, label: (a) => ({ ...page.tokens[a], symbol: "=cmd|' /C calc'!A0" }) };
  assert.match(cowTradesCsv(evil), /,'=cmd\|' \/C calc'!A0,/);
});

test("a token symbol cannot break a Markdown table", () => {
  assert.equal(mdCell("A|B\nC"), "A\\|B C");
  const evil = { ...input, label: (a) => ({ ...page.tokens[a], symbol: "X|Y\nZ" }) };
  const md = cowWalletMarkdown(evil);
  assert.doesNotMatch(md, /X\|Y/);
  assert.match(md, /X\\\|Y Z/);
});

test("a narrowed list names its tokens; one trade reads in the singular", () => {
  const one = { ...input, trades: input.trades.slice(0, 1), matched: 7, narrowed: ["USDC", "WETH"], pair: true };
  assert.match(
    cowWalletMarkdown(one),
    /The newest of this wallet's 7 trades between USDC and WETH loaded on the page\./,
  );
  const alone = { ...input, trades: input.trades.slice(0, 1), matched: 1, narrowed: [] };
  assert.match(cowWalletMarkdown(alone), /^The trade loaded on the page\.$/m);
});

test("Focus is named where it narrows, and a pair it halves reads 'in'", () => {
  const base = { ...input, trades: input.trades.slice(0, 1), matched: 9 };
  assert.match(
    cowWalletMarkdown({ ...base, narrowed: ["USDC", "WETH"], focus: true, chosen: false }),
    /The newest of this wallet's 9 trades under Focus: USDC, WETH loaded on the page\./,
  );
  assert.match(
    cowWalletMarkdown({ ...base, narrowed: ["USDC"], pair: true, focus: true, chosen: true }),
    /9 trades in USDC under Focus loaded/,
  );
  assert.match(cowWalletMarkdown({ ...base, narrowed: ["A|B"] }), /trades in A\\\|B loaded/);
});
