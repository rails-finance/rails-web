// lib/balancer/position-events.ts and flow-timeline.ts: a wallet's history in a
// Balancer V3 pool as one list, what it held after each event, and nothing
// drawn for a stretch the events do not settle.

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

const { exportCut, balGrowth, balHistory, balTotals, historyPlaced, readingsOf } = await import(
  "../../lib/balancer/position-events.ts"
);
const { balFlows } = await import("../../lib/balancer/flow-timeline.ts");

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/balancer-position-page/${name}.json`, import.meta.url), "utf8"));
const near = (a, b, rel = 1e-6) => assert.ok(Math.abs(a / b - 1) < rel, `${a} is not ${b}`);
const bpt = (raw) => (raw == null ? null : Number(raw) / 1e18);
const held = (h) => h.events.map((e) => bpt(e.after.heldRaw));

test("an answer without the wallet's other moves keeps the page it had", () => {
  for (const n of ["sample", "many", "closed", "gaps"]) assert.equal(historyPlaced(load(n).position), true, n);
  assert.equal(historyPlaced(load("before").position), false);
  const { position: r } = load("sample");
  delete r.flows[0].sharesRaw;
  assert.equal(historyPlaced(r), false);
  for (const without of [(x) => delete x.staked, (x) => delete x.flows[0].liquidityKind]) {
    const { position: old } = load("sample");
    without(old);
    assert.equal(historyPlaced(old), false);
  }
});

test("the events are one list, and a stake changes nothing that is held", () => {
  const h = balHistory(load("sample").position);
  assert.deepEqual(
    h.events.map((e) => e.kind),
    ["add", "received", "add", "staked", "remove", "sent", "unstaked", "add", "staked"],
  );
  assert.deepEqual(
    held(h).map((x) => Math.round(x * 10) / 10),
    [18, 24.4, 36.4, 36.4, 26.4, 22.4, 22.4, 52.4, 52.4],
  );
  assert.equal(h.undrawn, null);
  assert.equal(new Set(h.events.map((e) => e.id)).size, h.events.length);
});

test("a gauge the wallet has left is known by the server's list, and is another address without it", () => {
  const { position: r } = load("closed");
  assert.deepEqual(
    balHistory(r).events.map((e) => e.kind),
    ["add", "staked", "unstaked", "remove"],
  );
  delete r.gauges;
  const h = balHistory(r);
  assert.deepEqual(
    h.events.map((e) => e.kind),
    ["add", "sent", "received", "remove"],
  );
  assert.equal(h.undrawn, null);
});

test("an event above the index's reach leaves what is held after it unknown", () => {
  const { position: r, values } = load("many");
  const h = balHistory(r);
  assert.deepEqual(held(h), [2400, 3600, null]);
  assert.equal(h.undrawn, null);
  const { timeline } = balFlows(r, h, readingsOf(h.events, values));
  assert.ok(timeline);
  assert.match(JSON.stringify(timeline.days.at(-1)), /not in Rails's record yet/);
});

test("a cut history, a total that is off, or a holding below zero draws nothing and says why", () => {
  const gaps = load("gaps").position;
  assert.match(balHistory(gaps).undrawn, /more times than one read returns/);
  assert.deepEqual(held(balHistory(gaps)), [null, null, null]);
  assert.equal(balFlows(gaps, balHistory(gaps), []).timeline, null);
  const off = load("sample").position;
  off.balance = "1";
  assert.match(balHistory(off).undrawn, /do not add up/);
  const below = load("sample").position;
  below.flows[0].sharesRaw = "1";
  assert.match(balHistory(below).undrawn, /do not add up/);
});

test("an unmatched add counts through the mints listed beside it, once", () => {
  const { position: r } = load("sample");
  const add = r.flows[0];
  r.transfers.rows.unshift({
    from: `0x${"0".repeat(40)}`,
    to: r.wallet,
    sharesRaw: add.sharesRaw,
    block: add.block,
    time: add.time,
    txHash: add.txHash,
    unmatched: true,
    order: 0.5,
    orderInTx: 0,
  });
  add.sharesRaw = null;
  add.sharesWhy = "unmatched";
  const h = balHistory(r);
  assert.deepEqual(
    h.events.slice(0, 2).map((e) => [e.kind, bpt(e.after.heldRaw)]),
    [
      ["add", 0],
      ["minted", 18],
    ],
  );
  assert.equal(h.undrawn, null);
});

test("the BPT rate's change is since the first event with a reading, else over 30 days", () => {
  const { position: r, values } = load("sample");
  const h = balHistory(r);
  const g = balGrowth(r, readingsOf(h.events, values), false);
  assert.equal(g.since, "event");
  near(g.change, 1.0412 / 1.0104 - 1);
  values.values.at(-1).bptRate = null;
  near(balGrowth(r, readingsOf(h.events, values), false).change, 1.0412 / 1.0131 - 1);
  const w = balGrowth(r, [], false);
  assert.equal(w.since, "window");
  near(w.change, 1.0412 / 1.0356 - 1);
  assert.equal(balGrowth({ ...r, past: null }, [], false), null);
});

test("a position left is measured to its last event, never to today", () => {
  const { position: r, values } = load("closed");
  const readings = readingsOf(balHistory(r).events, values);
  const g = balGrowth(r, readings, true);
  near(g.change, 1.0275 / 1.0119 - 1);
  assert.equal(balGrowth(r, [], true), null);
});

test("the chart is in BPT, with the rate as a share of its first reading", () => {
  const { position: r, values } = load("sample");
  const h = balHistory(r);
  const { timeline, scale } = balFlows(r, h, readingsOf(h.events, values));
  assert.equal(timeline.unit.symbol, "BPT");
  near(timeline.live.collateralUsd / 10 ** scale, 52.4);
  const points = timeline.shareLine.series.points;
  assert.equal(points[0][1], 1);
  near(points.at(-1)[1], 1.0412 / 1.0104);
  // With no reading at an event, the two of the page's answer are the line.
  assert.equal(balFlows(r, h, []).timeline.shareLine.series.points.length, 2);
  assert.equal(balFlows({ ...r, past: null }, h, []).timeline.shareLine, undefined);
});

test("the tokens put in and taken out are the adds' and the removes'", () => {
  const { position: r } = load("sample");
  const t = balTotals(balHistory(r).events, 2);
  near(t.added.amounts[0], 21.2);
  near(t.removed.amounts[1], 5.1);
});

test("BPT not placed is the events' sum less what is held: received counted, stakes in two gauges, sent taken off", () => {
  const { position: r } = load("sample");
  assert.equal(balHistory(r).unplaced, null);
  // 20 BPT of the 30 staked go to a second gauge.
  const second = `0x${"9b".repeat(20)}`;
  const last = r.transfers.rows.at(-1);
  r.gauges.push(second);
  last.sharesRaw = "10000000000000000000";
  r.transfers.rows.push({ ...last, to: second, sharesRaw: "20000000000000000000", order: 9, orderInTx: 1 });
  r.staked = [
    { ...r.staked[0], balance: "10000000000000000000" },
    { gauge: second, balance: "20000000000000000000" },
  ];
  assert.equal(balHistory(r).events.at(-1).kind, "staked");
  assert.equal(balHistory(r).unplaced, null);
  // The second gauge was read and holds none: its 20 left after the record.
  r.staked.pop();
  assert.deepEqual(balHistory(r).unplaced, { raw: "20000000000000000000", throughBlock: r.transfers.throughBlock });
  // The 6.4 received are in the sum.
  r.staked = [];
  r.balance = "0";
  assert.equal(balHistory(r).unplaced.raw, "52400000000000000000");
});

test("a donation above the index's reach mints no BPT, so none has left", () => {
  const { position: r } = load("sample");
  const add = r.flows.at(-1);
  r.flows.push({ ...add, block: r.head.block, order: 9, liquidityKind: 3, sharesRaw: null, sharesWhy: "above_reach" });
  assert.equal(balHistory(r).unplaced, null);
  r.flows.at(-1).liquidityKind = 1;
  assert.deepEqual(balHistory(r).unplaced, { raw: null, throughBlock: r.transfers.throughBlock });
});

test("a custom remove above the index's reach is where the BPT went, though its kind is a donation's number", () => {
  const { position: r } = load("sample");
  const remove = r.flows.find((f) => f.kind === "remove");
  r.flows.push({
    ...remove,
    block: r.head.block,
    order: 9,
    liquidityKind: 3,
    sharesRaw: null,
    sharesWhy: "above_reach",
  });
  r.balance = "0";
  r.staked = [];
  assert.equal(balHistory(r).unplaced, null);
});

test("the exports say what their list of events leaves out", () => {
  const cut = (complete, unread) =>
    exportCut({ transfers: { throughBlock: 26_700_000, complete, rows: [] }, tail: { from: 1, to: 2, unread } });
  assert.equal(cut(true), null);
  assert.equal(
    cut(true, "failed"),
    "This list ends at block 26,700,000. What this wallet added or removed after it was not read.",
  );
  assert.match(cut(false), /every add and remove, and the newest .* The older moves were not read\. The numbers/);
  assert.match(
    cut(false, "slow"),
    /every add and remove to block 26,700,000, .* neither were adds and removes after block 26,700,000\. The numbers/,
  );
});
