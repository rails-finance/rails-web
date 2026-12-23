// The position just after one event of a day that holds several
// (lib/shared/flows-timeline.ts `flowsAfter`).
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

const { buildFlowModel, daysFromEvents, flowsAfter, stateAt } = await import(ROOT + "lib/shared/flows-timeline.ts");

const DAY = 86_400;
const D = 20_000;
const buckets = [
  { key: "in", side: "collateral", dir: "in", label: "Deposited" },
  { key: "out", side: "collateral", dir: "out", label: "Withdrawn" },
  { key: "borrowed", side: "debt", dir: "in", label: "Borrowed" },
  { key: "repaid", side: "debt", dir: "out", label: "Repaid" },
];
const ev = (id, at, coll, debt, legs, price) => ({
  id,
  ts: at,
  block: at,
  tick: "both",
  legs,
  balances: [
    { asset: "c", symbol: "PT", side: "collateral", amount: coll },
    { asset: "d", symbol: "USDC", side: "debt", amount: debt },
  ],
  prices: [
    { asset: "c", usd: price },
    { asset: "d", usd: 1 },
  ],
});
const events = [
  ev("open", D * DAY + 60, 100, 0, [{ bucket: "in", usd: 90, symbol: "PT" }], 0.9),
  ev("add", (D + 5) * DAY + 100, 160, 0, [{ bucket: "in", usd: 54, symbol: "PT" }], 0.9),
  ev("borrow", (D + 5) * DAY + 500, 160, 80, [{ bucket: "borrowed", usd: 80, symbol: "USDC" }], 0.95),
];
const timeline = {
  buckets,
  days: daysFromEvents(
    buckets.map((b) => b.key),
    events,
  ),
  live: { collateralUsd: 200, debtUsd: 81 },
  today: D + 9,
  // The day's prices are its last event's, the debt's with the interest built by its close.
  dailyPrices: {
    c: [
      [D, 0.9],
      [D + 5, 1],
    ],
    d: [
      [D, 1],
      [D + 5, 1.01],
    ],
  },
};
const now = (t, day) => {
  const m = buildFlowModel(t);
  const s = stateAt(m, day - D);
  return [s.collateral.now, s.debt.now, s.count, s.isLive];
};

test("the day's close holds every event of the day, at the day's prices", () => {
  assert.deepEqual(now(timeline, D + 5), [160, 80.8, 3, false]);
});

test("an earlier event of the day leaves its balances, at its prices", () => {
  const at = flowsAfter(timeline, ["add"]);
  assert.deepEqual([at.day, at.ts, at.last], [D + 5, (D + 5) * DAY + 100, false]);
  assert.deepEqual(now(at.timeline, at.day), [144, 0, 2, false]);
  assert.equal(at.timeline.days.at(-1).legs.length, 0, "legs without parts are not kept");
});

test("the day's last event leaves the day's balances, at its prices", () => {
  const at = flowsAfter(timeline, ["borrow"]);
  assert.equal(at.last, true);
  assert.deepEqual(now(at.timeline, at.day), [152, 80, 3, false]);
});

test("a run stands at its newest event", () => {
  assert.equal(flowsAfter(timeline, ["open", "add"]).ts, (D + 5) * DAY + 100);
});

test("no event, or rows a server served, say nothing", () => {
  assert.equal(flowsAfter(timeline, []), null);
  assert.equal(flowsAfter(timeline, ["other"]), null);
  assert.equal(flowsAfter({ ...timeline, days: timeline.days.map(({ acts, ...d }) => d) }, ["add"]), null);
});

test("an event's day built again is the day a history ending there has", () => {
  const keys = buckets.map((b) => b.key);
  const many = Array.from({ length: 60 }, (_, i) => ({
    ...ev(
      `e${i}`,
      (D + Math.floor(i / 9)) * DAY + i * 60,
      100 + i,
      i,
      [{ bucket: keys[i % 4], usd: i + 0.1, symbol: i % 4 < 2 ? "PT" : "USDC", amount: i, price: 1 }],
      0.9 + i / 100,
    ),
    tx: `0x${Math.floor(i / 2)}`,
    countsTx: i % 7 !== 0,
  }));
  const whole = { ...timeline, days: daysFromEvents(keys, many) };
  for (let i = 0; i < many.length; i++)
    assert.deepEqual(flowsAfter(whole, [`e${i}`]).timeline.days, daysFromEvents(keys, many.slice(0, i + 1)), `e${i}`);
});
