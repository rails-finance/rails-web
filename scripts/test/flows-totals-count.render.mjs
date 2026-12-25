// Run by scripts/test/flows-totals-count.test.mjs through tsx: the totals line's
// count of events, over a Trove-like life whose borrow carries three legs.
import "./market-loaders.mjs";

const { flowsTotals } = await import("@/components/shared/lifetime-flows-busy");
const { buildFlowModel, daysFromEvents } = await import("@/lib/shared/flows-timeline");

const DAY = 86_400;
const D0 = 19_000;
const leg = (bucket, amount) => ({ bucket, symbol: "BOLD", amount, price: 1, usd: amount, block: 1 });
const at = (id, day, legs, debt) => ({
  id,
  ts: (D0 + day) * DAY + 60,
  block: day,
  tx: `0x${id}`,
  tick: "debt",
  legs,
  balances: [{ asset: "bold", symbol: "BOLD", side: "debt", amount: debt }],
  prices: [{ asset: "bold", usd: 1 }],
});
const events = [
  at("a", 0, [leg("borrowed", 100), leg("fee", 1)], 101),
  at("b", 3, [leg("interest", 2), leg("borrowed", 50), leg("fee", 1)], 154),
];
const line = (key, label) => ({ key, side: "debt", dir: "in", label });
const buckets = [line("borrowed", "Borrowed"), line("interest", "Interest"), line("fee", "Fee")];
const model = buildFlowModel({
  buckets,
  days: daysFromEvents(
    buckets.map((b) => b.key),
    events,
  ),
  today: D0 + 10,
  live: { collateralUsd: 0, debtUsd: 154 },
  dailyPrices: {},
});
const { events: count, first, last } = flowsTotals(model, null).borrowedSpan;
process.stdout.write(`${JSON.stringify({ count, first, last })}\n`, () => process.exit(0));
