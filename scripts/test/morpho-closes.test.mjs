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
  // \`server-only\` is the build's guard; under plain node it is a no-op.
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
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

const { readMorphoDayPrices, morphoPricesRead, morphoSeriesKey } = await import(
  ROOT + "lib/api/fetch-morpho-day-prices.ts"
);
const { morphoFlowEvents, morphoFlowReplay, morphoFlowTimeline, morphoFocusEvents, morphoUnpriced } = await import(
  ROOT + "lib/morpho/flows.ts"
);
const { buildFlowModel, partialAt, shownNow, stateAt } = await import(ROOT + "lib/shared/flows-timeline.ts");
const { flowAssetProv } = await import(ROOT + "lib/shared/flows-timeline-provenance.ts");
const { sideSumRows } = await import(ROOT + "lib/shared/flows-sum.ts");
const { binInputFromTimeline, binSeries, flowLinePoints } = await import(ROOT + "lib/shared/flows-series.ts");
const { flowPriceSeries, pricePieces, priceReadout } = await import(ROOT + "lib/shared/flows-price.ts");
const { morphoHealthSource, morphoLltvReads } = await import(ROOT + "lib/morpho/flows-health.ts");
const { healthView } = await import(ROOT + "lib/shared/flows-health.ts");
const { morphoDayPriceMap } = await import(ROOT + "lib/morpho/price-days.ts");
const { morphoMarketOracle } = await import(ROOT + "lib/morpho/market-oracle.ts");
const { MORPHO_MARKETS } = await import(ROOT + "lib/morpho/market-catalog.ts");

const DAY = 86_400;
const TODAY = Math.floor(Date.now() / 1000 / DAY);
const series = { oracle: "0xAA", collateral: "0xBB", loan: "0xCC" };
const KEY = "morpho:0xaa:0xbb:0xcc";
const row = (day, block, o = {}) => ({ ts: day * DAY + 60, block, price: null, collDelta: 1, ...o });

/** Runs the read with `store` answering the daily route, and counts the asks. */
async function read(bare, store, withSeries = series, had = undefined) {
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
      had,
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

test("a day that ends in a liquidation takes its close; with none stored, the price the liquidation ran on", async () => {
  const bare = [row(TODAY - 2, 10), row(TODAY - 2, 11, { price: 5 }), row(TODAY - 1, 20)];
  const { got, asked } = await read(bare, () => answer([[TODAY - 2, 1, 12], [TODAY - 1, 3, 21]])); // prettier-ignore
  assert.deepEqual(asked.blocks, []);
  assert.deepEqual([...got.map], [[10, 1], [11, 1], [20, 3]]); // prettier-ignore
  assert.equal(got.closes.unstored, 0);
  const without = await read(bare, () => answer([[TODAY - 1, 3, 21]]));
  assert.deepEqual(without.asked.blocks, []);
  assert.deepEqual([...without.got.map], [[10, 5], [11, 5], [20, 3]]); // prettier-ignore
  assert.equal(without.got.closes.unstored, 1);
});

test("the store is asked once a page: a new event asks the chain for its own day alone", async () => {
  const had = morphoPricesRead();
  const store = () => answer([[TODAY - 3, 1, 11]]);
  const bare = [row(TODAY - 3, 10), row(TODAY - 1, 20)];
  assert.deepEqual((await read(bare, store, series, had)).asked, { store: 1, blocks: [20] });
  const { got, asked } = await read([...bare, row(TODAY, 30)], store, series, had);
  assert.deepEqual(asked, { store: 0, blocks: [30] });
  assert.deepEqual([...got.map], [[10, 1], [20, 9], [30, 9]]); // prettier-ignore
  // A failure is not kept: the next ask goes to the store.
  const failed = morphoPricesRead();
  assert.equal((await read(bare, () => ({ status: 502 }), series, failed)).got, "failed");
  assert.equal((await read(bare, store, series, failed)).asked.store, 1);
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

test("the running day's row is no close: today is read at its last event", async () => {
  const bare = [row(TODAY - 1, 20), row(TODAY, 30)];
  const { got, asked } = await read(bare, () => answer([[TODAY - 1, 3, 21], [TODAY, 4, 31]])); // prettier-ignore
  assert.deepEqual(asked.blocks, [30]);
  assert.deepEqual([...got.map], [[20, 3], [30, 9]]); // prettier-ignore
  assert.deepEqual(got.closes.prices, [[TODAY - 1, 3, 21]]);
});

test("a block whose request failed is counted, and the next read asks for it again", async () => {
  const had = morphoPricesRead();
  const bare = [row(TODAY - 1, 20)];
  const real = globalThis.fetch;
  const ask = (fails) => {
    globalThis.fetch = async () =>
      fails ? new Response("", { status: 502 }) : new Response(JSON.stringify({ prices: [[20, 9]] }));
    return readMorphoDayPrices({
      bare,
      series: undefined,
      marketId: "0x1",
      chainId: 1,
      going: () => true,
      wait: 0,
      had,
    });
  };
  try {
    const failed = await ask(true);
    assert.deepEqual([failed.unread, failed.map.size, had.blocks.size], [1, 0, 0]);
    const read = await ask(false);
    assert.deepEqual([read.unread, read.map.get(20)], [0, 9]);
  } finally {
    globalThis.fetch = real;
  }
});

test("a request with no answer is a failed one, so the read ends", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (_, { signal }) =>
    new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
  // The signal's timer does not keep the process up.
  const alive = setInterval(() => {}, 50);
  try {
    const bare = [row(TODAY - 1, 20)];
    const got = await readMorphoDayPrices({
      bare,
      series: undefined,
      marketId: "0x1",
      chainId: 1,
      going: () => true,
      wait: 0,
      timeout: 20,
    });
    assert.deepEqual([got.unread, got.map.size], [1, 0]);
  } finally {
    clearInterval(alive);
    globalThis.fetch = real;
  }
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

// ── Days and flows with no price of their own ───────────────────────────────
// Rows by hand: day 100 is the first; each deposits one token.
const D0 = 20_000;
const at = (d, hour = 12) => (D0 + d) * DAY + hour * 3_600;
const deposit = (d, i, price, o = {}) => ({
  id: `e${i}`, ts: at(d), block: 1_000 + i, tx: `0x${i}`, kind: "supply_collateral",
  collAfter: i + 1, collDelta: 1, debtBefore: 1, debtAfter: 1, supplyBefore: null, supplyAfter: null,
  assetsDelta: 0, loanRepaid: 0, price, ...o,
}); // prettier-ignore
const flowsOf = (rows, days, closes, over = {}) => {
  const o = {
    loanSymbol: "USDC",
    collSymbol: "wstETH",
    lltv: 0.86,
    now: at(days),
    live: { price: 10, coll: rows.length, debt: 1 },
    closes: closes ? { prices: closes, unstored: 0 } : null,
    ...over,
  };
  const rp = morphoFlowReplay(rows, o);
  const t = morphoFlowTimeline(rows, o);
  return { o, rp, t, m: buildFlowModel(t), grain: 10 ** t.unit.scale, price: flowPriceSeries(t)[0] };
};
const closesOn = (days, price = (d) => 10 + d) => days.map((d) => [D0 + d, price(d), 5_000 + d]);
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

test("a liquidation, then a deposit on the same day: the chart and the LTV take the close, the liquidation its own price", () => {
  const rows = [
    deposit(0, 0, 10),
    deposit(3, 1, 7, { kind: "liquidation", ts: at(3, 6), collAfter: 0.5, collDelta: -0.5, debtAfter: 0.5 }),
    deposit(3, 2, 13, { ts: at(3, 18), collAfter: 1.5 }),
  ];
  const { rp, t, grain } = flowsOf(rows, 6, closesOn(range(0, 5)));
  const day3 = t.dailyPrices.coll.find(([d]) => d === D0 + 3);
  assert.deepEqual(day3, [D0 + 3, 13 * grain, 5_003]);
  assert.equal(rp.replayed[1].price, 7);
  const v = healthView(t, morphoLltvReads(rows, 0.86), { source: morphoHealthSource(1, "USDC", true) });
  const ltv = v.health.points.find(([d]) => d === D0 + 3)[1];
  assert.ok(
    Math.abs(ltv - (t.dailyPrices.debt.find(([d]) => d === D0 + 3)[1] * 0.5) / (1.5 * 13 * grain)) < 0.5,
    `${ltv}`,
  );
  // With no close, the day's last event prices it.
  const without = flowsOf(rows, 6, null);
  assert.equal(without.t.dailyPrices.coll.find(([d]) => d === D0 + 3)[1], 13 * without.grain);
});

test("a day the store lacks takes the nearest price within 7 days, on either side, and names its day", () => {
  const { t, m, grain, price } = flowsOf([deposit(0, 0, 10)], 12, closesOn([0, 1, 2, 7, 8, 9, 10, 11]));
  const obs = new Map(t.dailyPrices.coll.map(([d, p]) => [d - D0, p / grain]));
  // Days 3 and 4 are nearer to 2, days 5 and 6 to 7.
  assert.deepEqual([3, 4, 5, 6].map((d) => obs.get(d)), [12, 12, 17, 17]); // prettier-ignore
  assert.match(
    partialAt(m, 4, "collateral").join(" "),
    /its price of 6 Oct '24: no price is stored .* nearest within 7 days/,
  );
  assert.match(partialAt(m, 5, "collateral").join(" "), /its price of 11 Oct '24/);
  assert.deepEqual(partialAt(m, 7, "collateral"), []);
  const r = priceReadout(price, D0 + 5, m.gapDays);
  assert.deepEqual([r.point[0], r.point[1], r.carried, r.near], [D0 + 7, 17, true, true]);
  assert.deepEqual(
    pricePieces(price, D0, D0 + 11).carried,
    [3, 4, 5, 6].map((d) => D0 + d),
  );
  // The earlier of two as near.
  const tie = flowsOf([deposit(0, 0, 10)], 6, closesOn([0, 1, 3, 4, 5]));
  assert.equal(tie.t.dailyPrices.coll.find(([d]) => d === D0 + 2)[1], 11 * tie.grain);
});

test("further than 7 days from any price the line breaks and the side reads no figure", () => {
  const { t, m, price } = flowsOf([deposit(0, 0, 10)], 32, closesOn([0, 1, 2, 28, 29, 30, 31]));
  const figure = (d) => shownNow(stateAt(m, d).collateral);
  assert.ok(figure(9) > 0 && figure(21) > 0);
  assert.ok(Number.isNaN(figure(10)) && Number.isNaN(figure(20)));
  const sum = sideSumRows(stateAt(m, 15).collateral, m.unit);
  assert.equal(sum.total.amount, "—");
  assert.match(sum.total.none, /^No USDC figure: wstETH has no price within 7 days\.$/);
  const line = flowLinePoints(m, binSeries(binInputFromTimeline(t), "day"));
  assert.deepEqual(
    [9, 10, 20, 21].map((d) => line[d].collateral != null),
    [true, false, false, true],
  );
  assert.equal(priceReadout(price, D0 + 15, m.gapDays), null);
  const drawn = pricePieces(price, D0, D0 + 31);
  const days = [...drawn.observed, ...drawn.carried].map((d) => d - D0);
  assert.equal(
    days.some((d) => d >= 10 && d <= 20),
    false,
  );
  assert.equal(
    [...drawn.solid, ...drawn.dotted].some((p) => p.some(([d], i) => i > 0 && d - p[i - 1][0] > 1)),
    false,
  );
});

for (const closes of [closesOn([0, 1, 2, 30, 31]), null])
  test(`a flow with no price near it is "—", never a far price (${closes ? "with" : "without"} the store)`, () => {
    const rows = [deposit(0, 0, 10), deposit(5, 1, null), deposit(16, 2, null), deposit(31, 3, 41)];
    const { rp, m, t, grain } = flowsOf(rows, 33, closes);
    assert.deepEqual(rp.replayed.map((r) => r.price), [10, closes ? 12 : 10, null, 41]); // prettier-ignore
    assert.deepEqual(morphoUnpriced(rp), { near: 1, none: 1, notAsked: 0 });
    const why = t.days.flatMap((d) => d.unsure ?? []).map((u) => u.why);
    assert.match(
      why[0],
      closes ? /priced at the oracle's price of 6 Oct 2024/ : /priced at the oracle's price of 4 Oct 2024/,
    );
    assert.match(why[1], /has no figure: the oracle has no price within 7 days/);
    // The line that holds it has no figure from there on, nor the rest.
    const lines = (d) =>
      Object.fromEntries(sideSumRows(stateAt(m, d).collateral, m.unit).lines.map((l) => [l.key, l.amount]));
    assert.match(lines(5)["mo-coll-in"], /USDC$/);
    assert.equal(lines(32)["mo-coll-in"], "—");
    assert.equal(lines(32)["collateral-market"], "—");
    assert.ok(shownNow(stateAt(m, 32).collateral) > 0);
    assert.ok(Number.isNaN(shownNow(stateAt(m, 16).collateral)));
    const focus = morphoFocusEvents(rp, "USDC", "wstETH");
    assert.equal(focus[2].legs[0].usd, null);
    assert.equal(focus[2].legs[0].amount, 1);
    assert.ok(grain > 0);
  });

test("without the store, a day between events keeps the last event's price however old, as before", () => {
  const { m, t } = flowsOf([deposit(0, 0, 10), deposit(40, 1, 50)], 45, null);
  assert.ok(shownNow(stateAt(m, 39).collateral) > 0);
  assert.equal(t.priceStands, undefined);
});

test("with no live price today takes the nearest close and says so, or has no figure", () => {
  const rows = [deposit(0, 0, 10)];
  const o = { loanSymbol: "USDC", collSymbol: "wstETH", lltv: 0.86, now: at(20), live: null };
  const near = buildFlowModel(
    morphoFlowTimeline(rows, { ...o, closes: { prices: closesOn(range(0, 18)), unstored: 0 } }),
  );
  assert.ok(shownNow(stateAt(near, near.liveStop).collateral) > 0);
  assert.match(
    partialAt(near, near.liveStop, "collateral").join(" "),
    /price of 22 Oct 2024: its current price was not read/,
  );
  const far = buildFlowModel(
    morphoFlowTimeline(rows, { ...o, closes: { prices: closesOn(range(0, 5)), unstored: 0 } }),
  );
  assert.ok(Number.isNaN(shownNow(stateAt(far, far.liveStop).collateral)));
});

test("on Ethereum without the store or a live price, today has no figure and says its price was not read", () => {
  const live = { price: null, coll: 1, debt: 1 };
  const { t, m, price } = flowsOf([deposit(0, 0, 10)], 5, null, { nearOnly: true, live });
  const now = stateAt(m, m.liveStop).collateral;
  assert.ok(Number.isNaN(shownNow(now)));
  const sum = sideSumRows(now, m.unit);
  assert.deepEqual([sum.total.amount, sum.total.none], ["—", "No USDC figure: wstETH's current price was not read."]);
  assert.equal(flowAssetProv("wstETH", sum.total.seg, "collateral", "now", true, true, m.unit).summary, "wstETH now. No USDC figure: wstETH's current price was not read."); // prettier-ignore
  assert.equal(t.live.assets.find((a) => a.symbol === "wstETH").amount, 1);
  assert.ok(sum.lines.some((l) => l.key === "mo-coll-in" && /USDC$/.test(l.amount)));
  assert.equal(priceReadout(price, D0 + 5, m.gapDays), null);
  // The line goes on to the day before.
  assert.equal(priceReadout(price, D0 + 4, m.gapDays).point[0], D0);
  assert.ok(shownNow(stateAt(m, 4).collateral) > 0);
  // Elsewhere the last event's price stands, as before.
  const base = flowsOf([deposit(0, 0, 10)], 5, null, { live });
  assert.ok(shownNow(stateAt(base.m, base.m.liveStop).collateral) > 0);
});

test("on Ethereum a price carried between events is old from the 8th day; elsewhere after 30", () => {
  const rows = [deposit(0, 0, 10), deposit(40, 1, 50)];
  const old = (over) => {
    const { m, price } = flowsOf(rows, 45, null, over);
    return [7, 8, 30, 31].map((d) => [m.stale.has(d), priceReadout(price, D0 + d, m.gapDays).old]);
  };
  assert.deepEqual(old({ nearOnly: true }), [[false, false], [true, true], [true, true], [true, true]]); // prettier-ignore
  assert.deepEqual(old({}), [[false, false], [false, false], [false, false], [true, true]]); // prettier-ignore
});

test("the line takes the close the sums take: before the first day, and over a liquidation's own price", () => {
  const before = flowsOf([deposit(0, 0, null)], 3, closesOn([-2]));
  assert.equal(before.rp.replayed[0].price, 8);
  const r = priceReadout(before.price, D0 + 1, before.m.gapDays);
  assert.deepEqual([r.point[0], r.point[1], r.point[2], r.near], [D0 - 2, 8, 4_998, true]);
  assert.ok(shownNow(stateAt(before.m, 1).collateral) > 0);
  const liquidated = flowsOf(
    [deposit(0, 0, 10), deposit(5, 1, 7, { kind: "liquidation", ts: at(5, 1), collAfter: 0.5, collDelta: -0.5 })],
    7,
    closesOn([0, 5, 6]),
  );
  const day4 = liquidated.t.dailyPrices.coll.find(([d]) => d === D0 + 4)[1] / liquidated.grain;
  assert.deepEqual([day4, priceReadout(liquidated.price, D0 + 4, 7).point[1]], [15, 15]);
});

test("the debt at the last event is the debt before less the served interest, and unknown without it", async () => {
  const { debtFieldsOf } = await import(ROOT + "lib/sources/api/morpho-timeline.ts");
  const at = (interest_prev, debt_before = "12000000") =>
    debtFieldsOf({ debt_before, debt_after: "15000000", interest_prev }, 6);
  assert.equal(Number(at("500000").debtLast), 11.5);
  assert.equal(Number(at("0").debtLast), 12);
  assert.equal(at(null).debtLast, undefined);
  assert.equal(Number(at(null, "0").debtLast), 0);
});
