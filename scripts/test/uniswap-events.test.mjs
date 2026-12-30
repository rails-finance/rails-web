// lib/uniswap/position-events.ts and flow-timeline.ts: a Uniswap position's
// history as one list, its fees apart from its principal, and no event valued
// at a price that is not its own or within 7 days of it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

const ROOT = new URL("../../", import.meta.url).href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (!url) return next(spec, ctx);
  if (!/\\.[a-z]+$/.test(url))
    for (const ext of [".ts", ".tsx", "/index.ts"])
      if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
  return next(url, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));

const { formatDate } = await import("../../lib/date.ts");
const { eventsPlaced, exportCut, uniHistory, uniTotals } = await import("../../lib/uniswap/position-events.ts");
const { uniFlows } = await import("../../lib/uniswap/flow-timeline.ts");
const { uniEventLabel } = await import("../../lib/uniswap/event-label.ts");
const { poolPosition } = await import("../../lib/uniswap/position.ts");
const { rangeTrack, shown } = await import("../../lib/uniswap/words.ts");

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/uniswap-position-page/${name}.json`, import.meta.url), "utf8"));
const near = (a, b, rel = 1e-6) => assert.ok(Math.abs(a / b - 1) < rel, `${a} is not ${b}`);
const DAY = 86400;

test("an answer without its events' times, places or history keeps the page it had", () => {
  for (const n of ["sample", "out", "closed", "hook"]) assert.equal(eventsPlaced(load(n)), true, n);
  assert.equal(eventsPlaced(load("untimed")), false);
  const r = load("sample");
  assert.equal(eventsPlaced({ ...r, history: null }), false);
  assert.equal(eventsPlaced({ ...r, historyPending: 2 }), false);
  delete r.history.collect[0].orderInTx;
  assert.equal(eventsPlaced(r), false);
  // A V4 entry with its place and no receipt has no fees or price to read.
  const v4 = load("hook");
  const e = v4.history.increase[0];
  e.txHash = e.v4.txHash;
  delete e.v4;
  assert.equal(eventsPlaced(v4), false);
});

test("with the newest blocks not read, the index's events are drawn, and a chart that they fall short of is not", () => {
  const whole = load("sample");
  const tail = { from: whole.head.block - 9, to: whole.head.block, unread: "slow" };
  const r = { ...whole, history: null, archivedHistory: whole.history, tail };
  assert.equal(eventsPlaced(r), true);
  const got = uniHistory(r);
  assert.deepEqual(got.events, uniHistory(whole).events);
  assert.match(got.tail, new RegExp(`after block ${(tail.from - 1).toLocaleString("en-US")}\\.`));
  assert.equal(
    got.through,
    `Through ${formatDate(whole.head.time - 120)}, block ${(tail.from - 1).toLocaleString("en-US")}`,
  );
  // Within two minutes of midnight the block's day is not sure.
  const midnight = { ...r, head: { ...r.head, time: 1_790_035_200 + 130 } };
  assert.match(uniHistory(midnight).through, /^Through block [\d,]+$/);
  assert.equal(uniHistory(whole).through, null);
  assert.match(exportCut(r), /^This list ends at block [\d,]+\. The position's events after it were not read\.$/);
  assert.equal(exportCut(whole), null);
  assert.equal(got.undrawn, null, "they add up to the liquidity at the page's block");
  assert.equal(poolPosition(r).sinceDeposit, null, "no figure against deposits");
  const short = structuredClone(r);
  short.archivedHistory.increase.pop();
  assert.equal(uniHistory(short).undrawn, uniHistory(short).tail);
  // A whole history says neither, and an answer with the tail unread and no events keeps the page it had.
  assert.deepEqual([uniHistory(whole).tail, uniHistory(whole).undrawn], [null, null]);
  assert.equal(eventsPlaced({ ...r, archivedHistory: null }), false);
});

test("V3: a collection's fees are what it paid less what was withdrawn before it", () => {
  const { events } = uniHistory(load("sample"));
  assert.deepEqual(events.map(uniEventLabel), [
    "Add liquidity",
    "Collect fees",
    "Add liquidity",
    "Remove liquidity",
    "Collect",
    "Collect fees",
  ]);
  const [out, collect] = events.slice(3, 5);
  assert.equal(out.txHash, collect.txHash);
  assert.notEqual(out.id, collect.id);
  near(collect.fees.quote, 88.3);
  near(collect.fees.base, 0.0241);
  near(collect.paid.quote, out.moved.quote + 88.3);
});

test("a V3 collection in two parts pays the withdrawn tokens first, per token", () => {
  const r = load("closed");
  const last = r.history.collect.at(-1);
  const w = r.history.decrease[0];
  const half = BigInt(w.amount0) / 2n;
  last.amount0 = half.toString();
  r.history.collect.push({
    ...last,
    amount0: (BigInt(w.amount0) - half + 5000000n).toString(),
    amount1: "0",
    order: last.order + 1,
    orderInTx: 2,
  });
  const { events } = uniHistory(r);
  assert.equal(events.at(-2).fees.quote, 0);
  near(events.at(-1).fees.quote, 5);
  assert.equal(events.at(-1).fees.base, 0);
});

test("V4: a withdrawal and the collection in it are one event", () => {
  const r = load("hook");
  const { events } = uniHistory(r);
  assert.equal(events.length, 4);
  const out = events.at(-1);
  assert.equal(out.kind, "decrease");
  near(out.fees.quote, 33.1);
  near(out.paid.base, out.moved.base + 0.0093);
  // A block whose fees cannot be split says nothing of them.
  for (const k of ["decrease", "collect"]) r.history[k].at(-1).v4.fees0 = null;
  assert.equal(uniHistory(r).events.at(-1).fees, null);
});

test("the price a V3 event's amounts give is the pool's, and the last liquidity is the one read", () => {
  for (const n of ["sample", "out", "closed", "hook"]) {
    const r = load(n);
    const { events } = uniHistory(r);
    assert.equal(events.at(-1).after.liquidity, r.liquidity, n);
  }
  const { events } = uniHistory(load("sample"));
  near(events[0].price.value, 3080, 2e-4);
  near(events[2].price.value, 3390, 2e-4);
  assert.equal(events[0].price.at, "event");
});

test("an event with no price within 7 days has its amounts and no worth", () => {
  const { events } = uniHistory(load("sample"));
  assert.equal(events[1].price, null);
  assert.equal(events[1].after.worth, null);
  near(events[1].fees.quote, 41.2);
  // The one 27 days ago has a daily read near it.
  assert.equal(events.at(-1).price.at, "near");
  assert.ok(Math.abs(events.at(-1).price.time - events.at(-1).time) < DAY);
  const t = uniTotals(events);
  assert.equal(t.fees.value, null);
  near(t.fees.amounts.quote, 41.2 + 88.3 + 36.9);
  assert.ok(t.added.value > 0);
});

test("the chart leaves an unpriced event's token out of the day's dollars and names it", () => {
  const r = load("sample");
  const p = poolPosition(r);
  const h = uniHistory(r);
  const { timeline: t, focus } = uniFlows(r, p, h);
  const day = t.days.find((d) => d.day === Math.floor(h.events[1].time / DAY));
  assert.deepEqual(day.leftOut, [{ bucket: "fees", symbol: "WETH", events: 1 }]);
  assert.equal(focus[1].legs.find((l) => l.symbol === "WETH").usd, null);
  near(focus[1].legs.find((l) => l.symbol === "USDC").usd / 10 ** t.unit.scale, 41.2);
  // Every price drawn was read: none stands on a day without one but today.
  const days = new Set(h.reads.map((x) => x.day));
  for (const [d] of t.dailyPrices.base) assert.ok(days.has(d), `day ${d}`);
  near(t.live.collateralUsd / 10 ** t.unit.scale, p.valueNow);
});

test("a day long after the last price does not state how the liquidity was split", () => {
  const r = load("out");
  const { timeline: t } = uniFlows(r, poolPosition(r), uniHistory(r));
  const unread = t.days.filter((d) => d.balances.some((b) => b.unread));
  assert.ok(unread.length > 0);
  for (const d of unread) for (const b of d.balances) assert.match(b.unread, /was not read within 7 days before/);
});

test("a closed position has no row after its last event", () => {
  const r = load("closed");
  const h = uniHistory(r);
  const { timeline: t } = uniFlows(r, poolPosition(r), h);
  assert.equal(t.days.at(-1).day, Math.floor(h.events.at(-1).time / DAY));
  assert.equal(t.live.collateralUsd, 0);
  assert.deepEqual(t.live.assets, []);
});

test("the range on its track: the price between the ends in range, past one out of it", () => {
  const at = (n) => rangeTrack(shown(poolPosition(load(n))));
  const a = at("sample");
  assert.ok(0 < a.from && a.from < a.price && a.price < a.to && a.to < 1);
  const b = at("out");
  assert.ok(b.price > b.to && b.price < 1);
});

test("V4: an event whose fees are not known leaves the totals short, and says so", () => {
  const r = load("hook");
  const e = r.history.increase.at(-1);
  for (const x of Object.values(r.history).flat())
    if (x.order === e.order) Object.assign(x.v4, { feesSplit: "unknown", fees0: null, fees1: null });
  const h = uniHistory(r);
  const t = uniTotals(h.events);
  assert.deepEqual(
    [t.added, t.removed, t.fees, t.out].map((x) => x.feesUnknown),
    [0, 0, 1, 1],
  );
  const i = h.events.findIndex((x) => x.fees == null);
  const { timeline } = uniFlows(r, poolPosition(r), h);
  const day = timeline.days.find((d) => d.day === Math.floor(h.events[i].time / DAY));
  assert.match(day.unsure.map((u) => u.why).join(" "), /fees are not known/);
});

test("the exports take a fee's every digit", async () => {
  const { uniMoved } = await import("../../lib/uniswap/explorer.ts");
  const r = load("sample");
  const last = r.history.collect.at(-1);
  const weth = BigInt(last.amount0) > BigInt(last.amount1) ? "amount0" : "amount1";
  last[weth] = (BigInt(last[weth]) + 123456789012345678901n).toString();
  const e = uniHistory(r).events.at(-1);
  assert.equal(e.feesRaw.base, last[weth]);
  // Fees alone are what the event paid, said once.
  const paid = uniMoved(e, poolPosition(r));
  assert.equal(paid.length, 2);
  assert.equal(paid[0].exact.replace(".", ""), last[weth]);
  // Beside withdrawn tokens they are their own part.
  const both = uniMoved(uniHistory(r).events.at(-2), poolPosition(r));
  assert.deepEqual(
    both.slice(2).map((a) => a.exact),
    ["0.0241", "88.3"],
  );
});

test("the exports say which fees are not known, and which stand on a block's last event", async () => {
  const { uniMoved } = await import("../../lib/uniswap/explorer.ts");
  const r = load("hook");
  const each = (order, change) => {
    for (const x of Object.values(r.history).flat()) if (x.order === order) Object.assign(x.v4, change);
  };
  const p = poolPosition(r);
  const said = (e) => uniMoved(e, p).filter((a) => a.exact == null);
  assert.deepEqual(said(uniHistory(r).events.at(-1)), []);
  each(3, { feesSplit: "unknown", fees0: null, fees1: null });
  assert.deepEqual(said(uniHistory(r).events.at(-1)), [{ symbol: "Fees", exact: null, missing: "not known" }]);

  const b = load("hook");
  const block = b.history.decrease[0].block;
  for (const x of Object.values(b.history).flat())
    if (x.order >= 2) {
      x.block = block;
      Object.assign(x.v4, { feesSplit: "block" }, x.order === 2 ? { fees0: "0", fees1: "0" } : {});
    }
  const [first, last] = uniHistory(b).events.slice(-2);
  assert.deepEqual(said(first), [{ symbol: "Fees", exact: null, missing: "counted in event 4" }]);
  assert.match(uniMoved(last, p).at(-1).as, /^of fees, for 2 events in this block, to within 1 raw unit$/);
});

test("Uniswap V4 on Ethereum wears no history tag, as V3 does not", async () => {
  const { historyOf } = await import("../../lib/shared/protocols.ts");
  assert.deepEqual([historyOf("uniswap-v3"), historyOf("uniswap-v4")], [null, null]);
});

test("a burned position's receipts cite the block before its burn (ui-jobs 1230)", async () => {
  const { cardProv, lineProv } = await import("../../lib/uniswap/provenance.ts");
  const c = (name) => {
    const r = load(name);
    return { p: poolPosition(r), r };
  };
  const burned = c("burned");
  const range = cardProv("range", burned);
  assert.match(
    range.summary,
    /getPoolAndPositionInfo\(900005\) at block 26,084,199, the one before its NFT was burned/,
  );
  assert.match(range.summary, /the pool's tick -?\d+ at block 26,100,000/);
  assert.equal(range.inputs[0].label, "tickLower, tickUpper · block 26,084,199");
  assert.match(range.via, /blocks 26,084,199 and 26,100,000/);
  assert.match(cardProv("burned", burned).summary, /zero address for token id 900005.*block 26,084,200/);
  assert.ok(lineProv("burned", burned));
  const v3 = c("burned-v3");
  assert.match(
    cardProv("range", v3).summary,
    /positions\(900006\) at block 25,761,599, the one before its NFT was burned/,
  );
  assert.match(cardProv("burned", v3).summary, /zero address for token id 900006.*block 25,761,600/);
  const open = c("hook");
  assert.doesNotMatch(JSON.stringify(cardProv("range", open)), /burned|blocks/);
  assert.equal(cardProv("range", open).inputs[0].label, "tickLower, tickUpper");
  assert.equal(lineProv("burned", open), null);
  for (const x of [burned, v3, open])
    for (const key of ["days", "price"]) assert.doesNotMatch(lineProv(key, x).summary, / {2}/, key);
});

test("a burned position's tokens are nothing from its burn, with no read of it at the head (ui-jobs 1321)", async () => {
  const { lineProv, readContracts } = await import("../../lib/uniswap/provenance.ts");
  const c = (r) => ({ p: poolPosition(r), r });
  const cases = [
    ["burned-v3", 25761600, /burns an NFT only once its position has no liquidity and no tokens owed/],
    ["burned", 26084200, /burn takes out all of the position's liquidity and pays its fees/],
  ];
  for (const [name, burn, why] of cases) {
    const r = load(name);
    const head = r.head.block.toLocaleString("en-US");
    // It held tokens thirty days before the head, so the table draws both dates.
    const held = c({ ...r, past: { ...r.now, positionLiquidity: "1000000000000" } });
    for (const row of ["token:0", "token:1"]) {
      const info = lineProv(row, held);
      assert.match(info.summary, why);
      assert.ok(info.summary.includes(`burned at block ${burn.toLocaleString("en-US")}`), info.summary);
      assert.ok(!JSON.stringify([info.summary, info.via, info.inputs]).includes(head), `${name} ${row} at the head`);
      assert.equal(info.source.block, r.then.block);
    }
    assert.ok(readContracts(held)[0].reads.includes(`(id) at block ${(burn - 1).toLocaleString("en-US")}`), name);
  }
  // An open position's tokens are still read at the head.
  for (const name of ["sample", "hook"]) {
    const x = c(load(name));
    assert.ok(lineProv("token:0", x).summary.includes(`at block ${x.r.head.block.toLocaleString("en-US")}`), name);
    assert.doesNotMatch(readContracts(x)[0].reads, /at block/);
  }
});
