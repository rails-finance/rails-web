// A Compound V2 account's charts from its life by day
// (lib/compound-v2/flow-values.ts) against the same charts from every event of
// rails-server's lives. The answer is made here from the replay, as the
// server's is, and its lines are held to the server's. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".")) {
    const url = new URL(specifier + ".ts", context.parentURL).href;
    if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
  }
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

const lives = JSON.parse(readFileSync(new URL("../verify/fixtures/compound-v2-values.json", import.meta.url)));
const { buildCompoundV2Timeline } = await import("../../lib/sources/api/compound-v2-timeline.ts");
const { compoundV2FlowRows } = await import("../../lib/compound-v2/flows.ts");
const { compoundV2UsdAtBlock, compoundV2EthFactor } = await import("../../lib/compound-v2/at-block-prices.ts");
const v = await import("../../lib/compound-v2/flow-values.ts");
const f = await import("../../lib/shared/ctoken-flows.ts");
const { addCents, buildFlowModel, stateAt } = await import("../../lib/shared/flows-timeline.ts");
const { sideSumRows } = await import("../../lib/shared/flows-sum.ts");
const { shownUsd } = await import("../../lib/shared/shown-usd.ts");
const { flowSegmentProv } = await import("../../lib/shared/flows-timeline-provenance.ts");

const now = 1_790_000_000;
const vocab = { brand: "Compound", receipt: "cToken" };

function life({ rows: raw }) {
  const wallet = "0x00000000000000000000000000000000000000aa";
  const events = buildCompoundV2Timeline(raw, wallet, raw.length).events;
  const prices = new Map();
  for (const r of raw) {
    if (r.price_raw == null) continue;
    const block = Number(r.block_number);
    const read = new Map([[r.market, BigInt(r.price_raw)]]);
    if (r.usdc_price_raw != null) read.set("usdc", BigInt(r.usdc_price_raw));
    for (const [m, usd] of compoundV2UsdAtBlock(block, [r.market], read)) prices.set(`${block}:${m}`, usd);
  }
  // A quiet market's daily price, newer than its last event's.
  const o = { vocab, now, live: null, dailyPrices: { eth: [[19109, 3100]], usdc: [[19109, 1.01]] } };
  const rows = compoundV2FlowRows(events, prices);
  return { events, prices, o, rows, replay: f.ctokenFlowReplay(rows, o) };
}

const parts = (prices, block, market) => {
  const x = compoundV2EthFactor(prices, block, market);
  return x ? [x.eth, x.usdcEth] : null;
};

/** A figure to nine digits: the days' tokens add in another order. */
const near = (v) =>
  typeof v === "number"
    ? Number(v.toPrecision(9))
    : v instanceof Set
      ? [...v].sort()
      : Array.isArray(v)
        ? v.map(near)
        : v && typeof v === "object"
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, near(x)]))
          : v;

/** The life by day, as `part=values` puts it, and its days as `part=strip` does. */
function valuesOf({ replay }) {
  const lines = new Map();
  const markets = new Map();
  const indexes = {};
  const days = [];
  const strip = [];
  let n = 0;
  for (const r of replay.replayed) {
    n += 1;
    const { market: m, ts, block, supplyAfter, debtAfter } = r.ev;
    const day = Math.floor(ts / 86_400);
    if (days.at(-1)?.[0] !== day) {
      days.push([day, 0, 0, 0, null, new Map(), new Map(), new Map(), []]);
      strip.push([day, 0, "collateral", n, 0, [0, 0, 0, 0], 0, 0]);
    }
    const d = days.at(-1);
    [d[1], d[2], d[3]] = [n, block, ts];
    if (!markets.has(m)) markets.set(m, { market: m, firstAt: ts, lastDebtBlock: null });
    if (debtAfter != null) markets.get(m).lastDebtBlock = block;
    const ix = (indexes[m] ??= { supply: [], debt: [] });
    for (const [side, key, after, held, index] of [
      [0, "supply", supplyAfter, r.supply, r.supplyIndex],
      [1, "debt", debtAfter, r.debt, r.debtIndex],
    ]) {
      if (after == null) continue;
      d[6].set(`${m}|${side}`, [m, side, held, index]);
      if (index != null) ix[key].push([ts, index]);
      if (!r.ownPrice && r.legs.length) d[8].push([m, side, block, r.priceBlock ?? 0]);
    }
    if (r.ownPrice) d[7].set(m, [m, r.price, block, ts]);
    for (const l of r.legs) {
      const k = `${l.bucket}|${m}`;
      const was = lines.get(k) ?? [l.bucket.slice(3), m, 0, 0, 0, 0];
      const priced = r.price > 0;
      const now = [
        was[0],
        m,
        priced ? addCents(was[2], shownUsd(l.amount, r.price)) : was[2],
        was[3] + l.amount,
        was[4] + 1,
        was[5] + (priced ? 0 : 1),
      ];
      lines.set(k, now);
      d[5].set(k, now);
    }
  }
  return {
    values: {
      totalEvents: n,
      indexes,
      days: days.map((d) => d.map((x) => (x instanceof Map ? [...x.values()] : x))),
    },
    strip: { totalEvents: n, days: strip, markets: [...markets.values()], endedInLiquidation: false },
  };
}

/** What the two builds share: a day's marks come from the strip, and its legs
 *  are totals. */
const shared = (t) => ({
  ...t,
  days: t.days.map(({ acts, legs, moves, tick, txs, byOther, collateralHigh, ...d }) => ({
    ...d,
    cumAsset: [...d.cumAsset].sort((a, b) => `${a.bucket}${a.symbol}`.localeCompare(`${b.bucket}${b.symbol}`)),
    balances: [...d.balances].sort((a, b) => `${a.asset}${a.side}`.localeCompare(`${b.asset}${b.side}`)),
    prices: [...d.prices].sort((a, b) => a.asset.localeCompare(b.asset)),
  })),
});

test("a life by day draws what the replay of its events draws", () => {
  for (const fixture of lives) {
    const l = life(fixture);
    const { values, strip } = valuesOf(l);
    for (const live of [null, { usdc: { supply: 2500, debt: 10, exchangeRate: 0.0225, price: 1, block: 1 } }]) {
      const o = { ...l.o, live };
      const whole = f.ctokenFlowTimeline(l.rows, o);
      assert.deepEqual(near(shared(v.compoundV2ValuesTimeline(values, strip, o))), near(shared(whole)), fixture.name);
    }
  }
});

test("each day's lines are rails-server's", () => {
  for (const fixture of lives) {
    const l = life(fixture);
    const { values } = valuesOf(l);
    const day = (d) => [d[0], d[1], d[2], d[3], d[5].map((x) => x.slice(0, 3)).sort()];
    assert.deepEqual(near(values.days.map(day)), near(fixture.page.days.map(day)), fixture.name);
  }
});

const barOf = (t, label) => {
  const model = buildFlowModel(t);
  const at = stateAt(model, model.lastDay);
  const all = [at.collateral, at.debt].flatMap((s) => [...s.sources, ...s.bar]);
  return all.find((x) => x.label === label || x.key === label);
};

test("a line's receipt states each day's total, and adds up to the line", () => {
  const l = life(lives[0]);
  const { values, strip } = valuesOf(l);
  const line = barOf(v.compoundV2ValuesTimeline(values, strip, l.o), "ct-supplied");
  assert.ok(line.legs.every((x) => x.sumOf && x.price === null));
  const prov = flowSegmentProv(line, "collateral", "the end of 23 Nov 2023", false);
  assert.match(prov.summary, /names how many events are in it/);
  const cents = line.legs.reduce((s, x) => addCents(s, x.usd), 0);
  assert.equal(cents, line.value);
  assert.ok(
    prov.inputs.some((r) => /^USDC on \d+ \w+ \d{4} amount$/.test(r.label)),
    JSON.stringify(prov.inputs),
  );
});

test("a line leaves out an event with no price and says so; with none priced it states no figure", () => {
  const l = life(lives[0]);
  const { values, strip } = valuesOf(l);
  const line = (d) => d[5].find((x) => x[0] === "supplied" && x[1] === "usdc");
  const read = () => barOf(v.compoundV2ValuesTimeline(values, strip, l.o), "ct-supplied");
  const { value } = read();
  // One more event that day, with no price.
  for (const d of values.days.filter(line)) [line(d)[4], line(d)[5]] = [2, 1];
  const some = read();
  assert.deepEqual([some.value, some.unpriced, some.leftOut], [value, undefined, true]);
  const model = buildFlowModel(v.compoundV2ValuesTimeline(values, strip, l.o));
  const { lines } = sideSumRows(stateAt(model, model.lastDay).collateral);
  const drawn = lines.find((x) => x.key === "ct-supplied");
  assert.match(drawn.leftOut, /^\d+ USDC events? with no price left out$/);
  // What is worked out from the lines is not stated.
  const move = lines.find((x) => x.kind === "rest");
  if (move) assert.equal(move.amount, "—");
  const { summary, inputs } = flowSegmentProv(some, "collateral", "now", true);
  assert.match(summary, /\d+ USDC events? with no price left out\./);
  assert.ok(inputs.some((r) => /those with no price are left out/.test(r.note)));
  for (const d of values.days) for (const x of d[5]) if (x[0] === "supplied") [x[2], x[5]] = [0, x[4]];
  const none = read();
  assert.deepEqual([...none.unpriced].sort(), ["USDC", "WBTC"]);
  assert.match(flowSegmentProv(none, "collateral", "now", true).summary, /no price/);
});
