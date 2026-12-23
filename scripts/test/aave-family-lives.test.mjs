/* The lives of an Aave-family account, and what the position page's strip
 * marks under a filter (lib/aave-family/account-lives.ts,
 * lib/aave-v3/flows-timeline.ts). */
import fs from "node:fs";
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

const { accountLives } = await import(ROOT + "lib/aave-family/account-lives.ts");
const { aaveV3ClosedLives, aaveV3FlowMarks } = await import(ROOT + "lib/aave-v3/flows-timeline.ts");

const { sparkFlowMarks, sparkFlowEvents } = await import(ROOT + "lib/spark/flows-timeline.ts");
const { sparkClosedLives } = await import(ROOT + "lib/spark/lives.ts");
const { daysFromEvents } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { AAVE_V3_FLOW_BUCKETS } = await import(ROOT + "lib/aave-v3/flows-timeline.ts");

const DAY = 86_400;
const sample = JSON.parse(
  fs.readFileSync(new URL("../fixtures/aave-v3-position-page/sample.json", import.meta.url), "utf8"),
).timeline.events;

const spark = JSON.parse(
  fs.readFileSync(new URL("../fixtures/spark-position-page/sample.json", import.meta.url), "utf8"),
);

test("a life runs from the first holding to the row that empties the account", () => {
  const rows = [
    { timestamp: 0, holds: true },
    { timestamp: 5 * DAY, holds: false },
    { timestamp: 9 * DAY, holds: true },
  ];
  assert.deepEqual(accountLives(rows), [
    { from: 0, to: 5 * DAY },
    { from: 9 * DAY, to: null },
  ]);
});

test("an account that starts again within a day is in the same life", () => {
  const rows = [
    { timestamp: 0, holds: true },
    { timestamp: 100, holds: false },
    { timestamp: 200, holds: true },
    { timestamp: 3 * DAY, holds: false },
  ];
  assert.deepEqual(accountLives(rows), [{ from: 0, to: 3 * DAY }]);
});

test("a row that leaves an empty account empty starts no life", () => {
  const rows = [
    { timestamp: 0, holds: false },
    { timestamp: DAY, holds: true },
    { timestamp: 4 * DAY, holds: false },
    { timestamp: 9 * DAY, holds: false },
  ];
  assert.deepEqual(accountLives(rows), [{ from: DAY, to: 4 * DAY }]);
});

test("an account that still holds has no closed lives", () => {
  assert.equal(aaveV3ClosedLives(sample), null);
});

test("an account whose last row empties it closes there", () => {
  const supply = sample.find((e) => e.context.data.eventType === "supply");
  const out = structuredClone(supply);
  Object.assign(out, { id: "0xout-9", timestamp: supply.timestamp + 40 * DAY, blockNumber: supply.blockNumber + 1000 });
  Object.assign(out.context.data, {
    eventType: "withdraw",
    supplyBefore: supply.context.data.supplyAfter,
    supplyAfter: "0",
  });
  assert.deepEqual(aaveV3ClosedLives([supply, out]), [{ from: supply.timestamp, to: out.timestamp }]);
});

test("the strip marks only the days of the rows left", () => {
  assert.equal(aaveV3FlowMarks([]), null);
  const two = sample.filter((e) => e.context.data.reserveSymbol === "cbBTC");
  assert.deepEqual(
    aaveV3FlowMarks(two).days.map((d) => d.day),
    two.map((e) => Math.floor(e.timestamp / DAY)),
  );
});

test("SparkLend: the strip marks only the days of the rows left, priced or not", () => {
  assert.equal(sparkFlowMarks([]), null);
  const only = spark.timeline.events
    .filter((e) => e.context.data.reserveSymbol === "USDS")
    .map((e) => ({ ...e, context: { ...e.context, data: { ...e.context.data, price: undefined } } }));
  assert.ok(only.length >= 3);
  assert.deepEqual(
    sparkFlowMarks(only).days.map((d) => d.day),
    [...new Set(only.map((e) => Math.floor(e.timestamp / DAY)))],
  );
});

test("SparkLend: the first of two lives closes; an account that holds again has no closed lives", () => {
  const events = spark.timeline.events;
  assert.equal(sparkClosedLives(events), null);
  const first = events.slice(0, 5);
  assert.deepEqual(sparkClosedLives(first), [{ from: first[0].timestamp, to: first[4].timestamp }]);
});

test("the SparkLend page fixture's day rows are its events replayed", () => {
  const { events } = sparkFlowEvents(spark.timeline.events, {});
  const rows = daysFromEvents(
    AAVE_V3_FLOW_BUCKETS.map((b) => b.key),
    events,
  );
  assert.deepEqual(
    spark.flows.days.map(([day, n, , cum]) => [day, n, cum]),
    rows.map((d) => [d.day, d.events, spark.flows.buckets.map((k) => Math.round(d.cum[k] * 100) / 100)]),
  );
});
