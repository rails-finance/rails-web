// Run by scripts/test/dolomite-index-unread.test.mjs through tsx: one account
// in two Dolomite markets, built over a client that reads both markets'
// indexes, over one whose first index fails, and over one with no answer.
// Prints its lines and what the card, the exports and the live view make of them.
import { A, h, markup, n, summaries, stub } from "./market-loaders.mjs";

const { resolveDolomiteMarketState } = await import("@/lib/sources/chain/dolomite-markets");
const { buildDolomitePositionRows } = await import("@/lib/sources/api/dolomite-positions");
const { DolomitePositionCard, viewFromSummary } = await import("@/components/protocol/dolomite/dolomite-position-card");
const { dolomitePositionToMarkdown } = await import("@/lib/dolomite/position-to-markdown");
const { dolomiteShareCardModel } = await import("@/lib/dolomite/share-card");
const { computeDolomiteCardCaptions } = await import("@/lib/dolomite/economics");
const { dolomiteLiveView } = await import("@/lib/dolomite/live-view");

const failed = () => {
  throw new Error("no answer");
};
const account = (balances) => ({
  owner: A(5),
  accountNumber: "0",
  isDolomiteBalance: true,
  status: "open",
  everLiquidated: false,
  supplyMarketCount: 1,
  borrowMarketCount: 1,
  balances: balances.map(([marketId, symbol, parRaw]) => ({ marketId, symbol, decimals: 18, parRaw })),
  lastActivityAt: 1_790_000_000,
  lastBlockNumber: 25_000_000,
  lastTxHash: null,
  eventCount: 2,
  txCount: 2,
  liquidationCount: 0,
  lastLiquidationAt: null,
});
const E18 = "000000000000000000";
const TWO = account([
  [0, "AAA", `10${E18}`],
  [1, "BBB", `20${E18}`],
  [0, "AAA", `-3${E18}`],
  [1, "BBB", `-4${E18}`],
]);
const ONE = account([[0, "AAA", `10${E18}`]]);
const index = { supply: n("1250000000000000001"), borrow: n("1500000000000000001"), lastUpdate: 1 };
const live = {
  chainStale: false,
  blockNumber: 25_000_001,
  balances: [{ marketId: 0, symbol: "AAA", decimals: 18, wei: 12.5, weiRaw: `125${E18.slice(1)}`, parRaw: `10${E18}` }],
};

const drawn = (view) => {
  const node = h(DolomitePositionCard, { v: view, surface: "detail" });
  return { receipts: summaries(node), text: markup(node).replace(/<[^>]*>/g, " ") };
};
const built = async (given, more) => {
  const raw = { ...ONE, balances: ONE.balances.map((b) => ({ ...b, ...more })) };
  const [row] = await buildDolomitePositionRows([raw], given);
  return row.supplies.map((l) => [l.currentRaw, l.indexUnread ?? false]);
};
const out = {};
for (const [k, first] of [
  ["read", index],
  ["failed", failed],
  ["down", null],
]) {
  stub({
    getNumMarkets: first ? n(2) : failed,
    getMarketTokenAddress: A(12),
    getMarketPrice: { value: n(`2${"0".repeat(30)}`) },
    getMarketCurrentIndex: (c) => (c.args[0] !== n(0) ? index : typeof first === "function" ? first() : first),
  });
  const market = await resolveDolomiteMarketState();
  const [two, one] = await buildDolomitePositionRows([TWO, ONE], market);
  const [view, single] = [viewFromSummary(two), viewFromSummary(one)];
  out[k] = {
    index: market.state.get(0)?.supplyIndexRaw ?? null,
    legs: [...two.supplies, ...two.borrows].map((l) => [l.currentRaw, l.indexUnread ?? false]),
    card: drawn(view),
    single: drawn(single),
    markdown: dolomitePositionToMarkdown({
      owner: A(5),
      accountNumber: "0",
      view,
      chain: null,
      events: [],
      generatedAt: new Date(0),
    }),
    share: dolomiteShareCardModel(one, "x").stats,
    shareTwo: dolomiteShareCardModel(two, "x").stats,
    unasked: await built("unasked"),
    storedWithout: await built("stored"),
    storedWith: await built("stored", { tokenRaw: `11${E18}`, rateBlock: 1 }),
    rate: computeDolomiteCardCaptions(view).borrowRate,
    live: dolomiteLiveView(single, live, 0).supplies.map((l) => [l.currentRaw, l.indexUnread ?? false]),
  };
}
process.stdout.write(`${JSON.stringify(out)}\n`, () => process.exit(0));
