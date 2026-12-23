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
const { aaveV3Lives, aaveV3FlowMarks } = await import(ROOT + "lib/aave-v3/flows-timeline.ts");

const { sparkFlowMarks, sparkFlowEvents } = await import(ROOT + "lib/spark/flows-timeline.ts");
const { sparkLives } = await import(ROOT + "lib/spark/lives.ts");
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

test("a restart joins the life before it under 24 hours, and starts a new one from 24", () => {
  const HOUR = 3600;
  const lives = (hours) =>
    accountLives([
      { timestamp: 0, holds: true },
      { timestamp: 10 * DAY, holds: false },
      { timestamp: 10 * DAY + hours * HOUR, holds: true },
      { timestamp: 30 * DAY, holds: false },
    ]).length;
  assert.deepEqual([23, 24, 25].map(lives), [1, 2, 2]);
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

test("an account that still holds has a last life with no end", () => {
  assert.equal(aaveV3Lives(sample).at(-1).to, null);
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
  assert.deepEqual(aaveV3Lives([supply, out]), [{ from: supply.timestamp, to: out.timestamp }]);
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

test("SparkLend: the first of two lives closes; an account that holds again has an open one after it", () => {
  const events = spark.timeline.events;
  assert.equal(sparkLives(events).at(-1).to, null);
  const first = events.slice(0, 5);
  assert.deepEqual(sparkLives(first), [{ from: first[0].timestamp, to: first[4].timestamp }]);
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

// Each family's reads of one fixture, as its page makes them.
const { aaveFamilyLastLife, lastLifeLiquidated, lastLifeView, liquidationDates, statesChainBalances } = await import(
  ROOT + "lib/aave-family/last-life.ts"
);
test("lives are known from chain balances alone", () => {
  assert.ok(statesChainBalances(spark.timeline.events));
  const summed = structuredClone(spark.timeline.events);
  delete summed[3].context.data.balanceBasis;
  assert.equal(statesChainBalances(summed), false);
});

for (const [family, livesOf] of [
  ["aave-v3", aaveV3Lives],
  ["spark", sparkLives],
]) {
  const page = (name) => {
    const f = JSON.parse(
      fs.readFileSync(new URL(`../fixtures/${family}-position-page/${name}.json`, import.meta.url), "utf8"),
    );
    const { events } = f.timeline;
    const row = (f.positions.rows ?? f.positions.data)[0];
    const peak = (address, amount) => ({
      address,
      symbol: "x",
      decimals: 18,
      amount,
      amountRaw: `${amount}000000000000000000`,
    });
    const lives = livesOf(events);
    const life = aaveFamilyLastLife(lives, events);
    const served = {
      status: row.status,
      peakSupplies: [peak("0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", 10)],
      peakBorrows: [peak("0x6b175474e89094c44da98b954eedeac495271d0f", 18000)],
    };
    return { events, lives, life, served, view: lastLifeView(served, life, lastLifeLiquidated(lives, events)) };
  };

  test(`${family}: liquidated, opened again and closed by its owner reads closed, with that life's peaks`, () => {
    const p = page("reopened-closed");
    assert.equal(p.served.status, "liquidated");
    assert.equal(p.view.status, "closed");
    assert.equal(p.life.to, p.events.at(-1).timestamp);
    assert.deepEqual([p.life.opened, p.life.liquidatedAt, p.life.endedByLiquidation], [2, null, false]);
    assert.deepEqual([p.view.peakSupplies[0].amount, p.view.peakBorrows[0].amount], [5, 4000]);
    assert.equal(p.view.peakBorrows[0].amountRaw, "4000000000000000000000");
    assert.equal(p.view.peaksFrom, p.life.from);
    assert.equal(liquidationDates(p.events, null).length, 1);
  });

  test(`${family}: emptied by a liquidation, opened again within the day and closed by its owner reads liquidated`, () => {
    const { events, served } = page("reopened-closed");
    const seized = events.findIndex((e) => e.context.data.eventType === "liquidation");
    const again = events.findIndex((e, i) => i > seized && e.context.data.eventType === "supply");
    const after = (hours) => {
      const shift = events[again].timestamp - events[again - 1].timestamp - hours * 3600;
      const moved = events.map((e, i) => (i < again ? e : { ...e, timestamp: e.timestamp - shift }));
      return lastLifeView(served, null, lastLifeLiquidated(livesOf(moved), moved)).status;
    };
    assert.deepEqual([after(23), after(25)], ["liquidated", "closed"]);
  });

  test(`${family}: a peak under a millionth, which its event writes with an exponent, keeps its base units`, () => {
    const { events, served } = page("reopened-closed");
    const weth = served.peakSupplies[0].address;
    for (const raw of ["300000000001", undefined]) {
      const dust = events.map((e) => {
        const d = e.context.data;
        const held = d.supplyAfter != null && Number(d.supplyAfter) > 0;
        return held
          ? {
              ...e,
              context: { ...e.context, data: { ...d, supplyAfter: String(3e-7), raw: { ...d.raw, supplyAfter: raw } } },
            }
          : e;
      });
      const life = aaveFamilyLastLife(livesOf(events), dust);
      const peak = lastLifeView(served, life, false).peakSupplies.find((p) => p.address === weth);
      assert.deepEqual([peak.amount, peak.amountRaw], [3e-7, raw ?? "300000000000"]);
    }
  });

  test(`${family}: a last life a liquidation emptied reads liquidated on that date`, () => {
    const p = page("liquidated-last");
    assert.equal(p.view.status, "liquidated");
    assert.deepEqual([p.life.endedByLiquidation, p.life.liquidatedAt], [true, p.events.at(-1).timestamp]);
    assert.deepEqual([p.view.peakSupplies[0].amount, p.view.peakBorrows[0].amount], [5, 9000]);
  });

  test(`${family}: open again after a liquidation stays open; once the live read empties it, its life decides`, () => {
    const p = page("reopened-open");
    assert.equal(p.life, null);
    assert.equal(p.view, p.served);
    const emptied = { ...p.served, status: "liquidated" };
    assert.equal(lastLifeView(emptied, null, lastLifeLiquidated(p.lives, p.events)).status, "closed");
    // Lives the page does not know leave the served word.
    assert.equal(lastLifeView(emptied, null, null).status, "liquidated");
  });
}
