// The flow model of an account of 12,000 events, each leaving a reason of its
// own unsure (lib/shared/flows-timeline.ts): the reasons are compared a few
// times each, and a page builds the model once. Counts of what was read, no
// timings.
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { buildFlowModel, daysFromEvents, flowModelOf } = await import("../../lib/shared/flows-timeline.ts");

const N = 12_000;
const DAY = 86_400;
const D0 = 19_000;
const PER_DAY = 8;
const ASSETS = ["eth", "wbtc", "uni", "dai", "usdc"];
const buckets = [
  { key: "in", side: "collateral", dir: "in", label: "Deposited" },
  { key: "out", side: "collateral", dir: "out", label: "Withdrawn" },
  { key: "borrowed", side: "debt", dir: "in", label: "Borrowed" },
  { key: "repaid", side: "debt", dir: "out", label: "Repaid" },
];

/** The timeline, with `count` of its reasons' words and of what it is asked. */
function long(count = {}) {
  const read = (k) => (count[k] = (count[k] ?? 0) + 1);
  const events = Array.from({ length: N }, (_, i) => {
    const n = i % ASSETS.length;
    const side = n < 3 ? "collateral" : "debt";
    const out = i % 7 === 3;
    const price = 100 + n + (i % 50) / 10;
    const why = `event ${i}'s rate was not read`;
    // Every fifth day is skipped, so a stop stands between event days.
    const day = D0 + Math.floor(((i / PER_DAY) | 0) * 1.25);
    return {
      id: `e${i}`,
      ts: day * DAY + (i % PER_DAY) * 60,
      block: i,
      tx: `0x${i}`,
      tick: side,
      legs: [
        {
          bucket: side === "debt" ? (out ? "repaid" : "borrowed") : out ? "out" : "in",
          symbol: ASSETS[n],
          amount: 1,
          price,
          block: i,
          usd: price,
        },
      ],
      balances: [{ asset: ASSETS[n], symbol: ASSETS[n], side, amount: 10 + ((i * 37) % 100) }],
      prices: [{ asset: ASSETS[n], usd: price }],
      unsure: [
        {
          side,
          symbol: ASSETS[n],
          get why() {
            read("why");
            return why;
          },
          ...(i % 3 === 0 ? { untilNext: true } : i % 3 === 1 ? { held: true } : {}),
        },
      ],
    };
  });
  const days = daysFromEvents(
    buckets.map((b) => b.key),
    events,
  );
  const last = days.at(-1).day;
  const span = Array.from({ length: last - D0 + 4 }, (_, i) => D0 + i);
  const t = {
    buckets,
    days,
    today: last + 5,
    live: { collateralUsd: 1000, debtUsd: 500 },
    // DAI's series stops half way, so its price goes stale and is repriced.
    dailyPrices: Object.fromEntries(
      ASSETS.map((a, n) => [a, span.filter((d) => a !== "dai" || d < D0 + 900).map((d) => [d, 90 + n + (d % 9)])]),
    ),
  };
  const counted = new Proxy(t, { get: (o, k) => (read(String(k)), o[k]) });
  for (const k of Object.keys(count)) delete count[k];
  return { t: counted, events, stops: last - D0 + 5 };
}

test("each reason is compared a few times, not against every one before it", () => {
  const count = {};
  const { t } = long(count);
  const m = buildFlowModel(t);
  assert.equal(m.unsureFlows.length, N);
  assert.ok(count.why <= N * 8, `${count.why} reads of ${N} reasons`);
});

test("a page's cards, panel and peaks share one build", () => {
  const count = {};
  const { t } = long(count);
  const m = flowModelOf(t);
  assert.ok(flowModelOf(t) === m && flowModelOf(t) === m);
  assert.equal(count.changesUnavailable, 1);
  assert.equal(flowModelOf({ ...t, days: [] }), null);
});
