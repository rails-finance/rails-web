// A Morpho position's prices from the daily store (lib/api/
// fetch-morpho-day-prices.ts): the stored days are read once and the chain
// answers for the days left; an api with no such series leaves every day to
// the chain; a store that fails twice asks the chain for nothing. Then the
// flow history over the closes (lib/morpho/flows.ts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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

const { readMorphoDayPrices, morphoSeriesKey } = await import(ROOT + "lib/api/fetch-morpho-day-prices.ts");
const { morphoFlowEvents, morphoFlowTimeline } = await import(ROOT + "lib/morpho/flows.ts");
const { morphoDayPriceMap } = await import(ROOT + "lib/morpho/price-days.ts");
const { morphoMarketOracle } = await import(ROOT + "lib/morpho/market-oracle.ts");
const { MORPHO_MARKETS } = await import(ROOT + "lib/morpho/market-catalog.ts");

const DAY = 86_400;
const TODAY = Math.floor(Date.now() / 1000 / DAY);
const series = { oracle: "0xAA", collateral: "0xBB", loan: "0xCC" };
const KEY = "morpho:0xaa:0xbb:0xcc";
const row = (day, block, o = {}) => ({ ts: day * DAY + 60, block, price: null, collDelta: 1, ...o });

/** Runs the read with `store` answering the daily route, and counts the asks. */
async function read(bare, store, withSeries = series) {
  const asked = { store: 0, blocks: [] };
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url, "http://x");
    if (u.pathname === "/api/prices/daily") {
      asked.store++;
      assert.equal(u.searchParams.get("series"), KEY);
      const { status = 200, body = {} } = store();
      return new Response(JSON.stringify(body), { status });
    }
    const blocks = u.searchParams.get("blocks").split(",").map(Number);
    asked.blocks.push(...blocks);
    return new Response(JSON.stringify({ prices: blocks.map((b) => [b, 9]) }));
  };
  try {
    const got = await readMorphoDayPrices({
      bare,
      series: withSeries ?? undefined,
      marketId: "0x1",
      chainId: 1,
      going: () => true,
      wait: 0,
    });
    return { got, asked };
  } finally {
    globalThis.fetch = real;
  }
}
const answer = (days, unit = "token:0xcc") => ({
  body: { series: { [KEY]: { unit, scale: 2, obs: days.map(([d, p, b]) => [d, String(p * 100), String(b)]) } } },
});

test("the key is the oracle, the collateral and the loan token, in lower case", () => {
  assert.equal(morphoSeriesKey(series), KEY);
});

test("the stored days are read once; the chain answers for today alone", async () => {
  const bare = [row(TODAY - 3, 10), row(TODAY - 1, 20), row(TODAY, 30)];
  const { got, asked } = await read(bare, () =>
    answer([
      [TODAY - 3, 1, 11],
      [TODAY - 2, 2, 12],
      [TODAY - 1, 3, 21],
    ]),
  );
  assert.equal(asked.store, 1);
  assert.deepEqual(asked.blocks, [30]);
  assert.deepEqual([...got.map], [[10, 1], [20, 3], [30, 9]]); // prettier-ignore
  assert.equal(got.closes.unstored, 0);
  assert.deepEqual(got.closes.prices[1], [TODAY - 2, 2, 12]);
});

test("a day the store has none for is read at its last event, and counted", async () => {
  const bare = [row(TODAY - 3, 10), row(TODAY - 2, 15), row(TODAY - 1, 20)];
  const { got, asked } = await read(bare, () => answer([[TODAY - 3, 1, 11], [TODAY - 1, 3, 21]])); // prettier-ignore
  assert.deepEqual(asked.blocks, [15]);
  assert.equal(got.closes.unstored, 1);
});

test("a day that ends in a liquidation keeps the price it ran on", async () => {
  const bare = [row(TODAY - 2, 10), row(TODAY - 2, 11, { price: 5 }), row(TODAY - 1, 20)];
  const { got, asked } = await read(bare, () => answer([[TODAY - 2, 1, 12], [TODAY - 1, 3, 21]])); // prettier-ignore
  assert.deepEqual(asked.blocks, []);
  assert.deepEqual([...got.map], [[10, 5], [11, 5], [20, 3]]); // prettier-ignore
});

test("an api without the series, or that does not take its key, leaves every day to the chain", async () => {
  const bare = Array.from({ length: 300 }, (_, i) => row(TODAY - 300 + i, 1_000 + i));
  for (const store of [
    () => ({ body: { series: {} } }),
    () => ({ status: 400 }),
    () => answer([[TODAY - 1, 1, 1]], "usd"),
  ]) {
    const { got, asked } = await read(bare, store);
    assert.equal(asked.store, 1);
    assert.equal(asked.blocks.length, 250);
    assert.equal(got.closes, null);
  }
});

test("a store that fails is asked once more, and then the chain is asked for nothing", async () => {
  const bare = [row(TODAY - 3, 10), row(TODAY - 1, 20)];
  const failed = await read(bare, () => ({ status: 502 }));
  assert.equal(failed.got, "failed");
  assert.deepEqual(failed.asked, { store: 2, blocks: [] });
  let n = 0;
  const second = await read(bare, () => (n++ ? answer([[TODAY - 3, 1, 1], [TODAY - 1, 2, 2]]) : { status: 502 })); // prettier-ignore
  assert.equal(second.got.map.get(20), 2);
});

test("no series (Base, Arbitrum), or a life that began today: the store is not asked", async () => {
  assert.equal((await read([row(TODAY - 1, 20)], () => ({}), null)).asked.store, 0);
  assert.equal((await read([row(TODAY, 30)], () => ({}))).asked.store, 0);
});

test("the census gives a market's oracle, with or without its 0x", () => {
  const m = MORPHO_MARKETS[10];
  assert.equal(morphoMarketOracle(m.id), m.oracle);
  assert.equal(morphoMarketOracle(m.id.slice(2)), m.oracle);
  assert.equal(morphoMarketOracle("0x" + "0".repeat(64)), null);
});

const sample = JSON.parse(
  fs.readFileSync(path.join(REPO, "scripts/fixtures/morpho-position-page/sample.json"), "utf8"),
);
const bare = morphoFlowEvents(sample.timeline.events, 1);
const opts = {
  loanSymbol: "USDC",
  collSymbol: "wstETH",
  lltv: sample.position.lltv,
  now: sample.chain.timestamp,
  live: null,
};
const build = (closes, price) =>
  morphoFlowTimeline(
    morphoFlowEvents(
      sample.timeline.events,
      1,
      morphoDayPriceMap(bare, price, new Map((closes?.prices ?? []).map(([d, p]) => [d, p]))),
    ),
    { ...opts, closes },
  );

test("the history over the closes: a price every day at its block, and the words say so", () => {
  const first = Math.floor(bare[0].ts / DAY);
  const last = Math.floor(opts.now / DAY);
  const prices = Array.from({ length: last - first }, (_, i) => [first + i, 2_000 + i, 100 + i]);
  const t = build({ prices, unstored: 0 }, new Map());
  const scale = 10 ** t.unit.scale;
  const obs = t.dailyPrices.coll;
  assert.equal(obs.length >= prices.length - 1, true);
  assert.deepEqual(obs[1], [first + 1, 2_001 * scale, 101]);
  assert.match(t.priceSource, /each day's close/);
  assert.match(t.words.throughput, /its day's close \(today's at the block/);
  const gaps = build({ prices, unstored: 2 }, new Map());
  assert.match(gaps.words.throughput, /and one on a day with no stored price,/);
});

test("without closes the words and prices are the events'", () => {
  const t = build(null, new Map(sample.prices));
  assert.match(t.priceSource, /each day's last event/);
  assert.match(t.words.throughput, /the block of its day's last event/);
});
