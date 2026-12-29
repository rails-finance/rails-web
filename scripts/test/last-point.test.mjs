// What the Lifetime flows chart's last point rests on, and the balances an
// Aave V4 position falls back to where the spoke was not read (ui-jobs 1269).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { buildFlowModel, estimatedNow, stateAt } = await import("../../lib/shared/flows-timeline.ts");
const { lastPointWords, lastPointKind, endStop } = await import("../../lib/shared/flows-last-point.ts");
const { aaveV3FlowSeriesTimeline } = await import("../../lib/aave-v3/flows-timeline.ts");
const { sparkFlowSeriesTimeline } = await import("../../lib/spark/flows-timeline.ts");
const { aaveV4FlowSeriesTimeline } = await import("../../lib/aave-v4/flows-timeline.ts");
const { computeAaveV3Economics } = await import("../../lib/aave-v3/chain-truth-tower.ts");
const { aaveV4Held, aaveV4LastBalances, aaveV4Owed } = await import("../../lib/aave-v4/last-balances.ts");
const { groupBySpoke, buildSpokeCards } = await import("../../lib/aave-v4/spoke-cards.ts");
const { TOKEN_ADDR } = await import("../../lib/aave/prices.ts");

const { laterEventLine, viewWithoutRead } = await import("../../lib/aave-family/index-lag.ts");

const DAY = 86_400;
const NOW = 20_010 * DAY;
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const ODD = "0x00000000000000000000000000000000000000aa";
const series = {
  buckets: ["deposited"],
  assets: { [WETH]: { symbol: "WETH" }, [ODD]: { symbol: "ODD" } },
  days: [[20_000, 1, "collateral", [3000], [["collateral", WETH, 1]], [[WETH, 3000, 20_000 * DAY]]]],
  prices: {
    [WETH]: {
      obs: [
        [20_000, 3000],
        [20_009, 4000],
      ],
    },
  },
  live: { collateralUsd: 4000, debtUsd: 0 },
  today: 20_010,
  totalEvents: 1,
};

test("no balance of today read: the chart ends at the last event, at that day's price", () => {
  for (const timeline of [aaveV3FlowSeriesTimeline, sparkFlowSeriesTimeline, aaveV4FlowSeriesTimeline]) {
    const m = buildFlowModel(timeline(series, null, undefined));
    const words = lastPointWords(m, NOW);
    assert.equal(lastPointKind(m), "event");
    assert.equal(words.date, "As of 4 Oct '24");
    assert.equal(words.end, "4 Oct '24");
    assert.equal(endStop(m), 0);
    assert.equal(m.liveStop, 1);
    assert.equal(m.live.collateralUsd, 3000);
    assert.equal(stateAt(m, m.liveStop).isLive, true);
  }
});

const view = (supplies) => ({
  wallet: "0x0000000000000000000000000000000000000003",
  market: "core",
  status: "open",
  supplies,
  borrows: [],
  peakSupplies: [],
  peakBorrows: [],
  priceByAddress: { [WETH]: 4000 },
  healthFactor: null,
});
const held = (symbol, address, amount) => ({
  symbol,
  address,
  decimals: 18,
  amount,
  amountRaw: `${amount}${"0".repeat(18)}`,
});

test("today's balances read: Today, and an asset with no price keeps the others' live amounts", () => {
  const tower = computeAaveV3Economics(view([held("WETH", WETH, 2), held("ODD", ODD, 5)]), []);
  const m = buildFlowModel(aaveV3FlowSeriesTimeline(series, tower, { [WETH]: 4000 }));
  assert.equal(lastPointKind(m), "read");
  assert.equal(lastPointWords(m, NOW).date, "Today");
  const all = [...m.liveHeld, ...(m.liveWithout ?? [])];
  assert.equal(all.find((r) => r.symbol === "WETH")?.amount, 2);
  assert.equal(all.find((r) => r.symbol === "ODD")?.amount, 5, "the asset left out is named");
  assert.equal(lastPointKind(buildFlowModel(aaveV3FlowSeriesTimeline(series, tower, undefined, false))), "event");
});

test("the Pool read failed: the index's balances carry their block, on the page and in the copy", () => {
  const v = { status: "open", supplies: [1], borrows: [1], atBlock: 100 };
  assert.deepEqual(viewWithoutRead(v, true, null).balancesAsOf, { block: 100 });
  assert.equal(viewWithoutRead(v, false, null).balancesAsOf, undefined, "the read is still out");
  assert.equal(viewWithoutRead({ ...v, status: "closed" }, true, null).balancesAsOf, undefined);
  assert.match(laterEventLine(viewWithoutRead(v, true, null))[0], /as of block 100; the Pool was not read/);
  // An Ethereum row names no read block: its date is the account's last event.
  const row = { ...v, atBlock: undefined, indexBlock: 26592760, lastActivityAt: 1796817600 };
  assert.match(
    laterEventLine(viewWithoutRead(row, true, null))[0],
    /not read today; includes events up to 9 Dec 2026, block 26,592,760; the latest interest may be left out/,
  );
});

test("an estimated balance keeps today's date and says so", () => {
  const t = aaveV4FlowSeriesTimeline(
    series,
    {
      collateralUsd: 4000,
      debtUsd: 0,
      assets: [{ side: "collateral", symbol: "WETH", amount: 1, usd: 4000, estimated: true }],
    },
    undefined,
  );
  const m = buildFlowModel(t);
  assert.equal(lastPointWords(m, NOW).date, "Today, estimated");
  assert.equal(endStop(m), null);
});

test("a side the live read did not state is estimated from the last event, where it held something", () => {
  const est = { lastFrom: "estimated" };
  assert.deepEqual(estimatedNow(true, [1, null], [2, null]), est);
  assert.deepEqual(estimatedNow(true, [1, 1], [2, undefined]), est, "one side alone");
  assert.deepEqual(estimatedNow(true, [1, 0], [0, null]), {}, "a read 0 is a figure, and nothing was owed");
  assert.deepEqual(estimatedNow(false, [1, null]), {}, "closed");
});

const W = "0x0000000000000000000000000000000000000001";
const ev = (n, data) => ({
  id: `e${n}`,
  protocol: "aave-v4",
  wallet: W,
  chainId: 1,
  txHash: `0x${n}`,
  blockNumber: 1000 + n,
  timestamp: (20_000 + n) * DAY,
  logIndex: 1,
  context: { protocol: "aave-v4", data: { spokeName: "Main", owner: W, balanceBasis: "chain", ...data } },
});
const supply = ev(0, {
  eventType: "supply",
  reserveSymbol: "WETH",
  amount: "1",
  allSupplies: [{ symbol: "WETH", amount: "1" }],
  allDebts: [],
});
const borrow = ev(1, {
  eventType: "borrow",
  reserveSymbol: "USDC",
  amount: "100",
  allSupplies: [{ symbol: "WETH", amount: "1.01" }],
  allDebts: [
    { symbol: "USDC", amount: "60", hub: "Core" },
    { symbol: "USDC", amount: "45", hub: "Prime" },
  ],
});

test("Aave V4 falls back to the last event's balances, interest included", () => {
  const [g] = groupBySpoke([supply, borrow]);
  const of = (s) => g.result.reserves.find((r) => r.symbol === s);
  assert.equal(aaveV4Owed(of("USDC")), 105, "a token on two hubs is one sum");
  assert.equal(aaveV4Held(of("WETH")), 1.01);
  assert.equal(aaveV4Owed({ ...of("USDC"), currentBorrowed: 110 }), 110, "the spoke's read comes first");
  assert.deepEqual(buildSpokeCards([g])[0].balancesAsOf, { at: 20_001 * DAY, block: 1001, basis: "chain" });
});

test("a window of the events still has every balance, one it never moved included", () => {
  const [g] = groupBySpoke([borrow]);
  const weth = g.result.reserves.find((r) => r.symbol === "WETH");
  assert.equal(aaveV4Held(weth), 1.01);
  assert.equal(weth.collateralUnclear, true);
});

test("an event with no lists leaves the sum, which has no interest", () => {
  const bare = ev(2, { eventType: "borrow", reserveSymbol: "USDC", amount: "10", balanceBasis: undefined });
  const last = aaveV4LastBalances([supply, borrow, bare]);
  assert.equal(last.stated, null);
  assert.equal(last.asOf.basis, "sum");
  const [g] = groupBySpoke([supply, borrow, bare]);
  assert.equal(aaveV4Owed(g.result.reserves.find((r) => r.symbol === "USDC")), 110);
});

test("the debt a liquidation wrote off is not owed", () => {
  const liq = ev(3, {
    eventType: "liquidation",
    supplyAfter: "0",
    allSupplies: [],
    allDebts: [{ symbol: "USDC", amount: "9" }],
  });
  assert.equal(aaveV4LastBalances([supply, borrow, liq]).stated.borrowed.size, 0);
});

test("Aave V4's card before its live read has no health factor where a counted asset has no price (ui-jobs 1324)", () => {
  const two = ev(2, {
    eventType: "borrow",
    reserveSymbol: "GHO",
    amount: "50",
    allSupplies: [{ symbol: "WETH", amount: "1" }],
    allDebts: [
      { symbol: "USDC", amount: "100" },
      { symbol: "GHO", amount: "50" },
    ],
  });
  const hf = (bySymbol) => {
    const prices = Object.fromEntries(Object.entries(bySymbol).map(([s, usd]) => [TOKEN_ADDR[s], usd]));
    const groups = groupBySpoke([supply, borrow, two], undefined, prices);
    for (const r of groups[0].result.reserves) r.lt = 0.8;
    return buildSpokeCards(groups, prices)[0].healthFactor;
  };
  assert.equal(hf({ WETH: 300, USDC: 1, GHO: 1 }), 1.6);
  assert.equal(hf({ WETH: 300, USDC: 1 }), null);
  assert.equal(hf({ USDC: 1, GHO: 1 }), null);
});
