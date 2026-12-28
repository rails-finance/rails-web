// lib/pendle/flow-timeline.ts: a token is drawn only where the router events
// alone give the balance that was read, and what is left out is said.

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

const { pendleFlows } = await import("../../lib/pendle/flow-timeline.ts");
const { PENDLE_FIXTURE_NAMES } = await import("../../lib/pendle/position-page-fixture.ts");
const { pendleActivities } = await import("../../lib/pendle/explorer.ts");
const { compareWithinBlock } = await import("../../lib/shared/event-order.ts");
const { eventLabel, eventId } = await import("../../lib/pendle/event-label.ts");

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/pendle-position-page/${name}.json`, import.meta.url), "utf8"));
const flowsOf = ({ market, data }, change = {}) => {
  const p = { ...data.positions.find((x) => x.tokens.market.address === market), ...change.position };
  const rows = data.timeline.filter((r) => r.market === market);
  return { p, rows, f: pendleFlows(p, rows, { ...data, ...change.data }) };
};

test("PT and LP are drawn, and a YT that moved outside the routers is not", () => {
  const { p, rows, f } = flowsOf(load("sample"));
  assert.deepEqual(
    f.drawn.map((d) => d.leg),
    ["pt", "lp"],
  );
  assert.deepEqual(
    f.undrawn.map((u) => u.leg),
    ["yt"],
  );
  assert.match(f.undrawn[0].why, /^YT is not on the chart: some of it moved outside Pendle's routers/);
  // The last balance the chart draws is the one the page read.
  const last = f.after.get(eventId(rows.at(-1)));
  assert.equal(last.pt, p.balances.pt);
  assert.equal(last.lp, p.balances.lp);
  assert.equal(last.yt, undefined);
});

test("no balance the holding contradicts is drawn, whatever the cause", () => {
  const sample = load("sample");
  const base = flowsOf(sample).p;
  const off = flowsOf(sample, { position: { balances: { ...base.balances, pt: "1" } } }).f;
  assert.deepEqual(
    off.drawn.map((d) => d.leg),
    ["lp"],
  );
  const unread = flowsOf(sample, { position: { balances: { ...base.balances, pt: null } } }).f;
  assert.match(unread.undrawn.find((u) => u.leg === "pt").why, /its balance was not read/);
  const cut = flowsOf(sample, { data: { truncated: true } }).f;
  assert.equal(cut.timeline, null);
  assert.ok(cut.undrawn.every((u) => /more router events than one read returns/.test(u.why)));
});

test("with nothing drawn there is a reason for every token held", () => {
  const { f } = flowsOf(load("sent"));
  assert.equal(f.timeline, null);
  assert.deepEqual(
    f.undrawn.map((u) => u.leg),
    ["pt", "lp"],
  );
  assert.ok(f.undrawn.every((u) => /not in the router record yet/.test(u.why)));
});

test("three tokens that could all be drawn leave the third out, with the reason", () => {
  const sample = load("sample");
  const base = flowsOf(sample).p;
  const yt = sample.data.timeline
    .filter((r) => r.market === sample.market)
    .flatMap((r) => r.legs.filter((l) => l.leg === "yt"))
    .reduce((s, l) => s + BigInt(l.amount), 0n);
  const { f } = flowsOf(sample, {
    position: { balances: { ...base.balances, yt: yt.toString() }, boundaries: [] },
  });
  assert.equal(f.drawn.length, 2);
  assert.match(f.undrawn[0].why, /room for two tokens/);
});

test("every sample's events have a name and an address of their own", () => {
  for (const name of PENDLE_FIXTURE_NAMES) {
    const { rows } = flowsOf(load(name));
    assert.ok(rows.length > 0, name);
    assert.equal(new Set(rows.map(eventId)).size, rows.length);
    for (const r of rows) assert.ok(eventLabel(r));
  }
});

test("two router events of one block keep the order they happened in", () => {
  const { rows } = flowsOf(load("sample"));
  const first = rows[0];
  // One transaction's two events, then another transaction of the block.
  const block = [
    { ...first, logIndex: 48 },
    { ...first, logIndex: 112 },
    { ...first, txHash: `0x${"ab".repeat(32)}`, logIndex: 7 },
  ];
  // As the timeline sorts what it is given (hooks/useTimelineEvents.ts).
  const sorted = [...pendleActivities(block, "0x1")].sort(
    (a, b) => a.timestamp - b.timestamp || compareWithinBlock(a, b),
  );
  assert.deepEqual(
    sorted.map((e) => e.id),
    block.map(eventId),
  );
});
