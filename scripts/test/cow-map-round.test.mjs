// The CoW map round (ui-jobs 988): the rail adapter over the shapes of
// rails-server's cowRail.test.ts, the trades' numbering and loaded filters, the
// ETH-sell wording, the trades route's request builder (kind, since, until,
// numbered behind COW_TRADES_SERVER_FILTERS), the months and the trade page's
// place.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!existsSync(fileURLToPath(url)) || statSync(fileURLToPath(url)).isDirectory()) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { buildCowRailModel, cowRailGroups, cowRailFamily, cowNotCountedLines, cowGroupColours } = await import(
  ROOT + "lib/cow/rail-map.ts"
);
const { cowRailView } = await import(ROOT + "lib/cow/rail-map-layout.ts");
const { cowMonthDays } = await import(ROOT + "lib/cow/rail.ts");
const { cowRowNumber, cowFilterLoaded, cowLoadedFilterOn } = await import(ROOT + "lib/cow/timeline.ts");
const { cowTradeHeadWords, cowTradeCaption, COW_ACCOUNT_WORDS, cowLoadedFilterLine } = await import(
  ROOT + "lib/cow/terms.ts"
);
const { cowLogSellToken, cowTokenLabel, COW_WETH } = await import(ROOT + "lib/cow/trade.ts");
const { cowTradesCsv } = await import(ROOT + "lib/cow/export.ts");
const { cowTradesSearch, cowProxySearch, parseCowTradesQuery, cowServerFilters } = await import(
  ROOT + "lib/cow/trades-query.ts"
);
const { cowExplorer } = await import(ROOT + "lib/cow/explorer.ts");

const ETH = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";
const WALLET = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";

/** A rail answer shaped as rails-server's cowRail.test.ts builds it: two direct trades, one through Aave's
 *  adapter, two ETH sells, one of them to another address. */
const answer = (over = {}) => ({
  status: "ok",
  reason: null,
  address: WALLET,
  chain: 1,
  served_thru_block: {
    trades: 24_000_000,
    ethflow_below_seam: 23_000_000,
    ethflow_from_seam: 24_000_000,
    adapter_pairs: 24_000_000,
  },
  history_from: {
    trades: { block: 12_593_265, timestamp: 1_622_000_000, reason: null },
    ethflow: { block: 16_000_000, timestamp: 1_670_000_000, reason: null },
  },
  not_counted: ["receiver:direct", "aave-v4-clones", "pre-settlement"],
  not_counted_reason: {
    "receiver:direct": "a direct order's receiver is in calldata",
    "aave-v4-clones": "not paired yet",
    "pre-settlement": "trades before the settlement contract are not read",
  },
  adapter_trades: "read",
  ethflow_trades: "read",
  ethflow_unhashed: 0,
  route_totals: { direct: 2, aave_adapter: 1, ethflow: 2 },
  groups: [
    { id: "eth", label: "ETH · WETH", tokens: [ETH, COW_WETH], token_count: 2, trades: 4 },
    { id: USDC, label: "USDC", tokens: [USDC], token_count: 1, trades: 4 },
    { id: USDT, label: "USDT", tokens: [USDT], token_count: 1, trades: 1 },
  ],
  route_pairs: [
    { route: "direct", sell: USDC, buy: "eth", trades: 1 },
    { route: "direct", sell: "eth", buy: USDC, trades: 1 },
    { route: "aave_adapter", sell: USDT, buy: USDC, trades: 1 },
    { route: "ethflow", sell: "eth", buy: USDC, trades: 2 },
  ],
  receivers: [{ route: "ethflow", receiver: OTHER, trades: 1 }],
  signal_totals: { ethflow_refunded: 1, ethflow_invalidated: 0 },
  months: { "2024-01": 3, "2024-03": 2 },
  total_trades: 5,
  ...over,
});
const ctx = { timelineHref: (t) => `/ethereum/cow/${WALLET}?token=${t.join(",")}` };

test("rail: each group takes the routes whose trades touch it, in the map's order", () => {
  const g = cowRailGroups(answer());
  assert.deepEqual(
    g.map((x) => [x.key, x.routes]),
    [
      ["eth", ["direct", "ethflow"]],
      [USDC, ["direct", "aave_adapter", "ethflow"]],
      [USDT, ["aave_adapter"]],
    ],
  );
});

test("rail: a route counts its group's trades, its markers by side, its sections by counterpart", () => {
  const m = buildCowRailModel(answer(), ctx);
  assert.equal(m.total, 5);
  assert.equal(m.gap, null);
  const ethDirect = m.routes["direct:eth"];
  assert.equal(ethDirect.state, "used");
  assert.equal(ethDirect.count, "2 trades");
  assert.deepEqual(ethDirect.marks, [
    { kind: "from", n: 1 },
    { kind: "to", n: 1 },
  ]);
  assert.deepEqual(
    ethDirect.sections.map((s) => [s.kind, s.n, s.head]),
    [
      ["to", 1, "Sold ETH · WETH for USDC"],
      ["from", 1, "Bought ETH · WETH with USDC"],
    ],
  );
  assert.equal(ethDirect.timelineHref, `/ethereum/cow/${WALLET}?token=${ETH},${COW_WETH}`);
  const usdcFlow = m.routes[`ethflow:${USDC}`];
  assert.deepEqual(usdcFlow.marks, [{ kind: "from", n: 2 }]);
  assert.equal(m.routes[`aave_adapter:${USDT}`].marks[0].kind, "to");
  assert.match(m.routes["ethflow:eth"].notes.join(" "), /1 was refunded and 0 cancelled/);
  assert.deepEqual(m.txs ?? [], []);
});

test("rail: an ETH sell to another address is counted with its arrow; the others are dotted", () => {
  const m = buildCowRailModel(answer(), ctx);
  const out = m.routes["to-other-ethflow"];
  assert.equal(out.state, "used");
  assert.equal(out.count, "1 trade");
  assert.match(out.notes.join(" "), /one address/);
  assert.notEqual(m.routes["to-other-direct"].state, "used");
  assert.notEqual(m.routes["aave-v4"].state, "used");
  const fam = cowRailFamily(cowRailGroups(answer()));
  assert.equal(fam.notCounted["to-other-direct"].when, "always");
  assert.equal(fam.notCounted["aave-v4"].when, "always");
  const view = cowRailView(cowRailGroups(answer()), null);
  for (const id of ["to-other-ethflow", "to-other-direct", "aave-v4"])
    assert.ok(
      view.stations.some((s) => s.id === id),
      id,
    );
});

test("rail: unread ETH sells leave the receivers' route blind, and the subtitle counts trades", () => {
  const fam = cowRailFamily(cowRailGroups(answer()), { ethflowRead: false });
  assert.equal(fam.extraBlind("to-other-ethflow"), "ethflow-unread");
  assert.equal(
    cowRailFamily([]).words.total(1),
    "1 trade; each counts in the groups of the two tokens it sold and bought. ",
  );
});

test("rail: too heavy draws the gap and no route", () => {
  const m = buildCowRailModel(
    answer({ status: "too_heavy", groups: null, route_pairs: null, receivers: null, total_trades: null }),
    ctx,
  );
  assert.equal(m.gap, "too_heavy");
  assert.equal(m.total, 0);
  assert.ok(Object.values(m.routes).every((r) => r.state !== "used"));
});

test("rail: the lines under the map skip what the drawing shows dotted, as sentences", () => {
  assert.deepEqual(cowNotCountedLines(answer()), [
    { id: "pre-settlement", reason: "Trades before the settlement contract are not read." },
  ]);
});

test("rail: no two groups share a colour; a group's map draws a row per route", () => {
  const groups = cowRailGroups(answer());
  const c = cowGroupColours(groups);
  assert.equal(new Set(Object.values(c).map((x) => x.light)).size, groups.length);
  const v = cowRailView(groups, USDC);
  assert.deepEqual(
    v.stations.map((s) => s.id),
    ["direct", "aave_adapter", "ethflow"],
  );
});

test("months: each month on its first UTC day, empty and malformed months dropped", () => {
  const d = cowMonthDays({ "2024-01": 3, "2024-02": 0, bad: 4 });
  assert.deepEqual([...d], [[Date.UTC(2024, 0, 1) / 1000, 3]]);
  assert.equal(cowMonthDays(null).size, 0);
});

test("numbering: the server's n wins; a narrowed view draws none without it; the plain list counts down", () => {
  assert.equal(cowRowNumber({ n: 7 }, 100, 0, true), 7);
  assert.equal(cowRowNumber({ n: null }, 100, 0, true), undefined, "too heavy or unread: no number, no warning");
  assert.equal(cowRowNumber({}, 100, 0, false), 100);
  assert.equal(cowRowNumber({}, 100, 3, false), 97);
  assert.equal(cowRowNumber({}, null, 0, false), undefined);
});

test("loaded filters: kind and month narrow the loaded trades and the line says so", () => {
  const rows = [
    { timestamp: 100, kind: "direct" },
    { timestamp: 200, kind: "ethflow" },
    { timestamp: 300, kind: "ethflow" },
  ];
  const kindOf = (t) => t.kind;
  assert.equal(cowLoadedFilterOn({ kind: null, range: null }), false);
  assert.deepEqual(cowFilterLoaded(rows, { kind: "ethflow", range: null }, kindOf).length, 2);
  assert.deepEqual(cowFilterLoaded(rows, { kind: "ethflow", range: [150, 250] }, kindOf), [rows[1]]);
  assert.match(cowLoadedFilterLine(1, 3, true), /^1 of the 3 trades loaded/);
});

test("wording: an ETH sell sold ETH and settled as WETH, never a kind; the others' kind only where the row has it", () => {
  assert.equal(cowTradeHeadWords("ethflow", "WETH", "USDC"), "Sold ETH for USDC · settled as WETH");
  assert.equal(cowTradeHeadWords("ethflow", "WETH", "USDC", "sell"), "Sold ETH for USDC · settled as WETH");
  assert.equal(cowTradeHeadWords(null, "a", "b", "buy"), "Sold a for b · buy order");
  assert.equal(cowTradeHeadWords(null, "a", "b", null), "Sold a for b");
  assert.equal(cowTradeCaption("ethflow"), "ETH sell");
  assert.match(COW_ACCOUNT_WORDS.count("1 Jan 2024", 5, 3, true), /directly or as an ETH sell through the Eth-flow/);
  assert.doesNotMatch(COW_ACCOUNT_WORDS.count("1 Jan 2024", 5, 3, false), /ETH sell/);
});

test("an ETH sell keeps the log's token: WETH, labelled without a table row", () => {
  assert.equal(cowLogSellToken({ placedBy: "ethflow", kind: "ethflow", sellToken: ETH }), COW_WETH);
  assert.equal(cowLogSellToken({ placedBy: null, sellToken: USDC }), USDC);
  assert.equal(cowTokenLabel(COW_WETH, {}).symbol, "WETH");
  assert.equal(cowTokenLabel(COW_WETH, {}).decimals, 18);
});

test("export: the CSV names who placed each trade and sells the log's WETH", () => {
  const t = {
    id: "24000000-1-2",
    blockNumber: 24_000_000,
    timestamp: 1_700_000_000,
    txHash: "0x" + "ab".repeat(32),
    orderUid: "0x" + "cd".repeat(56),
    owner: WALLET,
    kind: "ethflow",
    placedBy: "ethflow",
    receiver: WALLET,
    sellToken: ETH,
    buyToken: USDC,
    sellAmount: "1000000000000000000",
    buyAmount: "3000000000",
    feeAmount: "0",
    validTo: null,
    settlementTrades: null,
  };
  const csv = cowTradesCsv({
    wallet: WALLET,
    summary: null,
    tokens: [],
    asOf: { block: 24_000_001, source: "sieve-checkpoint" },
    trades: [t],
    label: (a) => (a === USDC ? { symbol: "USDC", decimals: 6 } : { symbol: null, decimals: null }),
    matched: 1,
    narrowed: [],
    origin: "https://rails.example",
  }).split("\n");
  const head = csv[0].split(",");
  const row = csv[1].split(",");
  assert.equal(row[head.indexOf("placed_by")], "ethflow");
  assert.equal(row[head.indexOf("sell_token")], COW_WETH);
});

test("request: kind, since, until and numbered go upstream only behind the switch", () => {
  const q = { tokens: [USDC], pair: false, limit: 50, kinds: ["ethflow"], since: 10, until: 20, numbered: true };
  assert.equal(cowTradesSearch(q, false), `token=${USDC}&limit=50&ethflow=1`);
  assert.equal(cowTradesSearch(q, true), `token=${USDC}&limit=50&kind=ethflow&since=10&until=20&numbered=1&ethflow=1`);
  assert.equal(cowTradesSearch({ tokens: [], pair: false }, true), "ethflow=1");
  assert.equal(
    cowTradesSearch({ tokens: [], pair: false, kinds: ["ethflow", "direct", "aave_adapter"] }, true),
    "ethflow=1",
    "all three kinds is no filter",
  );
  assert.equal(
    cowTradesSearch({ tokens: [], pair: false, kinds: ["ethflow", "direct"] }, true),
    "kind=direct,ethflow&ethflow=1",
    "the server's order, commas readable",
  );
  assert.equal(cowTradesSearch({ tokens: [], pair: false, since: 5 }, true), "since=5&ethflow=1", "since alone");
  assert.equal(cowTradesSearch({ tokens: [], pair: false, since: 9, until: 5 }, true), "ethflow=1", "never a 400");
  assert.equal(cowProxySearch({ tokens: [], pair: false, until: 7 }, true), "until=7");
});

test("request: the proxy parses the params and drops the malformed", () => {
  const sp = new URLSearchParams("kind=ethflow,bogus,direct&since=10&until=5&numbered=1&before=1-2-3");
  const q = parseCowTradesQuery(sp);
  assert.deepEqual(q.kinds, ["direct", "ethflow"]);
  assert.equal(q.since, undefined, "since after until drops both");
  assert.equal(q.until, undefined);
  assert.equal(q.numbered, true);
  assert.equal(q.before, "1-2-3");
  assert.equal(parseCowTradesQuery(new URLSearchParams("since=-1")).since, undefined);
});

test("request: numbered=1 on a filtered view only", () => {
  assert.deepEqual(cowServerFilters({ kind: null, range: null }, false), {});
  assert.deepEqual(cowServerFilters({ kind: null, range: null }, true), { numbered: true });
  assert.deepEqual(cowServerFilters({ kind: "ethflow", range: [1, 2] }, false), {
    kinds: ["ethflow"],
    since: 1,
    until: 2,
    numbered: true,
  });
});

test("trade page: n of m where read; past the gate the arrows stay and the number goes", () => {
  const contract = (place) =>
    cowExplorer.eventPage({
      wallet: WALLET,
      trade: {
        id: "24000000-1-2",
        blockNumber: 24_000_000,
        timestamp: 1_700_000_000,
        txHash: "0x" + "ab".repeat(32),
        orderUid: "0x",
        sellToken: USDC,
        buyToken: USDT,
        sellAmount: "1",
        buyAmount: "1",
        feeAmount: "0",
        validTo: null,
        settlementTrades: 1,
      },
      sell: { address: USDC, symbol: "USDC", decimals: 6 },
      buy: { address: USDT, symbol: "USDT", decimals: 6 },
      place,
    });
  const read = contract({ id: "24000000-1-2", n: 3, of: 9, older: "1-1-1", newer: null });
  assert.equal(read.eventWord, "Trade");
  assert.equal(read.unnumbered, undefined);
  const heavy = contract({ id: "24000000-1-2", n: null, of: null, older: "1-1-1", newer: "2-2-2" });
  assert.equal(heavy.unnumbered, true);
});

test("newcomer r4: the closed card's settlement tag, the fee's unit in words, the order's kind", async () => {
  const { settlementTag, settlementWords } = await import(ROOT + "lib/cow/trade.ts");
  const { feeBpWords, feeBpText, BP_TITLE } = await import(ROOT + "lib/cow/surplus.ts");
  const { COW_ORDER_KIND_WORDS, COW_TERMS } = await import(ROOT + "lib/cow/terms.ts");
  assert.equal(settlementTag({ settlementTrades: 4 }), "One of 4 trades in this settlement");
  assert.equal(settlementTag({ settlementTrades: 1 }), null, "settled alone: no tag");
  assert.equal(settlementTag({ settlementTrades: null }), null);
  assert.equal(settlementWords({ settlementTrades: 1 }), "Settled alone");
  assert.equal(feeBpWords(9.4234), "9.42 basis points");
  assert.equal(feeBpText(9.4234), "9.42 bp");
  assert.match(BP_TITLE, /hundredths of a percent/);
  assert.equal(COW_ORDER_KIND_WORDS.buy, "A buy order: the amount to receive was set.");
  assert.equal(COW_TERMS.identity, "Wallet");
});

test("server filters on: the phone caption names a shared settlement on a plain trade only", async () => {
  const { cowPhoneCaption } = await import(ROOT + "lib/cow/trade.ts");
  const { COW_TRADES_SERVER_FILTERS } = await import(ROOT + "lib/cow/trades-query.ts");
  assert.equal(COW_TRADES_SERVER_FILTERS, true);
  assert.equal(cowPhoneCaption({ placedBy: null, settlementTrades: 3 }), "One of 3 trades in this settlement");
  assert.equal(cowPhoneCaption({ placedBy: null, settlementTrades: 1 }), "Trade");
  assert.equal(cowPhoneCaption({ placedBy: "ethflow", settlementTrades: 3 }), "ETH sell");
});

test("ETH-sell head (Miles): the trade page's heading and its Markdown say ETH, settled as WETH", async () => {
  const { cowTradeHeading, cowTradeDescription } = await import(ROOT + "lib/cow/explorer.ts");
  const { cowTradeHeadingText } = await import(ROOT + "lib/cow/event-markdown.ts");
  const t = {
    id: "16605638-102-2",
    kind: "ethflow",
    placedBy: "ethflow",
    sellToken: ETH,
    buyToken: USDC,
    sellAmount: "2100000000000000000",
    buyAmount: "3186837000",
    timestamp: 1_676_119_920,
  };
  const weth = { address: COW_WETH, symbol: "WETH", decimals: 18 };
  const usdc = { address: USDC, symbol: "USDC", decimals: 6 };
  assert.equal(cowTradeHeading(t, weth, usdc), "Sold 2.1 ETH Bought 3.2K USDC · settled as WETH");
  assert.match(cowTradeDescription(WALLET, t, weth, usdc), /ETH sold for USDC/);
  assert.equal(
    cowTradeHeadingText({ sold: "2.1 WETH", bought: "3,186.837 USDC" }, true),
    "Sold 2.1 ETH for 3,186.837 USDC · settled as WETH",
  );
});

test("review: a heavy wallet's Date grid is unshaded and still picks a month", async () => {
  const { cowMonthsRead, cowMonthRows } = await import(ROOT + "lib/cow/rail.ts");
  assert.deepEqual(cowMonthsRead(true, { success: true, status: "too_heavy", months: null }), { state: "heavy" });
  assert.equal(cowMonthsRead(true, { success: true, status: "ok", months: { "2024-01": 2 } }).state, "ok");
  assert.equal(cowMonthsRead(true, { success: true, status: "ok", months: null }).state, "failed");
  assert.equal(cowMonthsRead(false, null).state, "failed");
  const rows = cowMonthRows(Date.UTC(2024, 10, 5) / 1000, Date.UTC(2025, 1, 2) / 1000);
  assert.deepEqual(
    rows.map((r) => [r.year, r.months.filter((m) => m.within).length]),
    [
      [2024, 2],
      [2025, 2],
    ],
  );
  assert.equal(rows[0].months[10].within, true, "Nov 2024 is within");
  assert.equal(rows[0].months[9].within, false);
});

test("review: the empty line says what is set", async () => {
  const { cowEmptyLine } = await import(ROOT + "lib/cow/terms.ts");
  const base = { tokens: false, kind: null, when: null, ethflowHeavy: false };
  assert.equal(cowEmptyLine({ ...base, tokens: true }), "No trade of this wallet with the chosen tokens.");
  assert.equal(
    cowEmptyLine({ ...base, kind: "ethflow", when: "in Feb 2023" }),
    "No ETH sell of this wallet in Feb 2023.",
  );
  assert.equal(
    cowEmptyLine({ ...base, kind: "aave_adapter", tokens: true }),
    "No trade Aave’s adapter placed for this wallet with the chosen tokens.",
  );
  assert.match(cowEmptyLine({ ...base, kind: "ethflow", ethflowHeavy: true }), /more than 20,000 orders/);
  assert.equal(cowEmptyLine(base), "No trade of this wallet is listed.");
});

test("review: the proxies never cache a failure", async () => {
  const { cowProxyCacheControl, cowUpstreamNoStore } = await import(ROOT + "lib/cow/cache.ts");
  assert.equal(cowUpstreamNoStore("no-store"), true);
  assert.equal(cowUpstreamNoStore("public, max-age=60"), false);
  assert.equal(cowProxyCacheControl(false, { status: "ok", ethflow_trades: "read" }, 60), "private, max-age=60");
  assert.equal(cowProxyCacheControl(true, { status: "ok" }, 60), "no-store", "the server's no-store passes");
  assert.equal(cowProxyCacheControl(false, { numbered: "unread" }, 15), "no-store");
  assert.equal(cowProxyCacheControl(false, { numbered: "too_heavy" }, 15), "no-store");
  assert.equal(cowProxyCacheControl(false, { ethflowTrades: "unread" }, 15), "no-store");
  assert.equal(cowProxyCacheControl(false, { adapter_trades: "unread" }, 60), "no-store");
  assert.equal(cowProxyCacheControl(false, { numbered: "ok", ethflowTrades: "read" }, 15), "private, max-age=15");
});

test("review: a heavy wallet's map speaks of trades, the answer's reason first", async () => {
  const { cowGapLine } = await import(ROOT + "lib/cow/rail-map.ts");
  assert.equal(
    cowGapLine(),
    "This wallet has too many CoW Protocol trades for one read, so the map counts none of its routes.",
  );
  const m = buildCowRailModel(
    answer({ status: "too_heavy", groups: null, route_pairs: null, receivers: null, total_trades: null }),
    ctx,
  );
  for (const r of Object.values(m.routes)) assert.doesNotMatch(r.notes.join(" "), /transactions|rail is not stated/);
  const { cowMapState } = await import(ROOT + "lib/cow/rail-map-page.ts");
  if (cowMapState) {
    const st = cowMapState(
      WALLET,
      answer({ status: "too_heavy", reason: "rail is not stated", groups: null, route_pairs: null }),
    );
    assert.equal(st.gapLine, cowGapLine(), "the server's reason is never shown");
  }
});

test("review 2: a Date span in words, a whole month or a partial span", async () => {
  const { cowRangeWords } = await import(ROOT + "lib/cow/timeline.ts");
  assert.equal(cowRangeWords([Date.UTC(2023, 1, 1) / 1000, Date.UTC(2023, 2, 1) / 1000 - 1]), "in Feb 2023");
  assert.equal(
    cowRangeWords([Date.UTC(2023, 1, 3) / 1000, Date.UTC(2023, 1, 9, 23, 59, 59) / 1000]),
    "from 3 Feb to 9 Feb",
  );
  assert.equal(
    cowRangeWords([Date.UTC(2022, 11, 30) / 1000, Date.UTC(2023, 0, 2) / 1000]),
    "from 30 Dec 2022 to 2 Jan 2023",
  );
});
