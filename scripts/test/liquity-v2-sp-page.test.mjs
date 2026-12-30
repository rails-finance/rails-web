// The Stability Pool deposit page's chart and dates, from its saved pages
// (scripts/fixtures/liquity-v2-sp-page).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

// The modules read their neighbours by the app's alias and with no extension.
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(new URL("../../", import.meta.url).href)};
export const resolve = (specifier, context, next) => {
  if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return next(specifier, context);
  const at = specifier.startsWith("@/") ? new URL(specifier.slice(2), ROOT) : new URL(specifier, context.parentURL);
  const found = ["", ".ts", ".tsx", "/index.ts"].map((x) => at.href + x).find((h) => /\\.(tsx?|mjs|js)$/.test(h) && existsSync(fileURLToPath(h)));
  return next(found ?? specifier, context);
};
`;
register("data:text/javascript," + encodeURIComponent(hook));
const { spDepositFlows } = await import("../../lib/liquity-v2/sp-flow-timelines.ts");
const { placeStretches, stretchTotals, STRETCH_WHY } = await import("../../lib/liquity-v2/sp-stretches.ts");
const { depositLife } = await import("../../lib/liquity-v2/sp-life.ts");
const { depositLifetime, depositNow, units } = await import("../../lib/liquity-v2/sp-math.ts");
const { buildFlowModel } = await import("../../lib/shared/flows-timeline.ts");
const { flowsLife } = await import("../../lib/shared/flows-combined.ts");

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/liquity-v2-sp-page/${name}.json`, import.meta.url), "utf8"));
const page = (name) => {
  const f = load(name);
  const rows = [...f.timeline.rows].reverse();
  const open = f.timeline.position.status === "open";
  const now = open && f.chain ? depositNow(depositLifetime(f.timeline.position), f.chain) : null;
  const flows = spDepositFlows(f.collateralType, rows, {
    open,
    now,
    nowSec: f.capturedAt,
    liquidations: f.liquidations,
  });
  return { f, rows, open, now, flows };
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const DAY = 86400;
const BURNED = "v2-sp-burned";

test("each liquidation is on its own day, and the life's totals do not change", () => {
  const { f, rows, now, flows } = page("open");
  const t = flows.timeline;
  const liqs = [...f.liquidations.stretches, f.liquidations.since_last_touch].flatMap((s) => s.liquidations);
  assert.equal(liqs.length, 5);
  for (const l of liqs) {
    const day = t.days.find((d) => d.day === Math.floor(Number(l.block_timestamp) / DAY));
    assert.equal(day?.tick, "liquidation");
    const held = day.balances.find((b) => b.side === "collateral");
    near(held.amount, units(BigInt(l.deposit_before) - BigInt(l.bold_lost)));
  }
  const g = 10 ** t.sideUnits.collateral.scale;
  const last = t.days.at(-1);
  near(last.cum[BURNED] / g, units(BigInt(rows.at(-1).burned_to_here) + now.pendingLoss));
  assert.equal(t.totalEvents, rows.length);
  // What the pool's getters give is in the day rows, so today adds none of it again.
  assert.ok(!(t.live.pending ?? []).some((p) => p.bucket === BURNED));
});

test("a stretch that does not add up states no balance, and says why", () => {
  const { flows, rows } = page("unsettled");
  const [first, second] = rows.map((r) => Math.floor(Number(r.block_timestamp) / DAY));
  const inside = flows.timeline.days.filter((d) => d.day > first && d.day < second);
  assert.equal(inside.length, 1);
  assert.ok(inside[0].balances.every((b) => b.unread === STRETCH_WHY.unsettled));
  // The burn stays on the event that recorded it.
  const g = 10 ** flows.timeline.sideUnits.collateral.scale;
  near(flows.timeline.days.find((d) => d.day === second).cum[BURNED] / g, units(BigInt(rows[1].deposit_loss)));
  // The other closed stretch adds up.
  assert.ok(flows.timeline.days.some((d) => d.tick === "liquidation"));
});

test("with neither read, today has no figure", () => {
  const { flows } = page("unread");
  const assets = flows.timeline.live.assets;
  assert.equal(assets.length, 2);
  assert.ok(assets.every((a) => a.unread && a.amount == null && a.unreadWhy === STRETCH_WHY.openUnread));
  assert.ok(!flows.timeline.days.some((d) => d.tick === "liquidation"));
});

test("a deposit no collateral was paid to is drawn in its stablecoin alone", () => {
  const { flows } = page("sample");
  assert.equal(flows.timeline.sideUnits, undefined);
  assert.ok(flows.timeline.buckets.every((b) => b.side === "collateral"));
  assert.ok(flows.timeline.days.every((d) => d.balances.every((b) => b.side === "collateral")));
  assert.equal(page("open").flows.timeline.secondHeld, true);
});

test("a stretch with no burn and no pay needs no read", () => {
  const { rows } = page("sample");
  assert.deepEqual(placeStretches(rows, null, { open: false, now: null }), []);
  assert.deepEqual(stretchTotals(undefined), { burned: 0n, paid: 0n });
});

test("a deposit with one day of events has no chart of its flows", () => {
  const { f, rows, now } = page("open");
  const o = { open: true, now: { ...now, pendingLoss: 0n, pendingColl: 0n, collSinceTouch: 0n }, liquidations: null };
  const { timeline } = spDepositFlows("WETH", rows.slice(0, 1), { ...o, nowSec: f.capturedAt });
  assert.notEqual(flowsLife(buildFlowModel(timeline), Math.floor(f.capturedAt / DAY)), "full");
});

test("a deposit's life runs from its last opening to its emptying", () => {
  const ev = (before, after, ts) => ({
    deposit_before: String(before),
    deposit_after: String(after),
    block_timestamp: String(ts),
  });
  assert.deepEqual(depositLife([ev(0, 5, 10), ev(5, 0, 20)]), { from: 10, to: 20, again: false });
  assert.deepEqual(depositLife([ev(0, 5, 10), ev(5, 0, 20), ev(0, 7, 30)]), { from: 30, to: null, again: true });
  assert.equal(depositLife([ev(5, 8, 10)]), null);
});

test("the collateral waiting for the depositor is held, and never owed", async () => {
  const { stateAt, wordSide } = await import("../../lib/shared/flows-timeline.ts");
  const { flowSegmentProv, flowRemainderProv } = await import("../../lib/shared/flows-timeline-provenance.ts");
  const { spokenSide, sumBasis } = await import("../../lib/shared/flows-sum.ts");
  const m = buildFlowModel(page("open").flows.timeline, null);
  const st = stateAt(m, m.liveStop).debt;
  const side = wordSide(m, "debt");
  assert.equal(st.bar[0].label, "Held");
  const rest = st.sources.find((x) => x.fill === "estimate");
  const said = [
    flowSegmentProv(st.bar[0], side, "now", true, m.daily, m.sideUnits.debt).summary,
    flowRemainderProv(rest.label, side, "now", rest.note, undefined, undefined, m.sideUnits.debt, rest.moves).summary,
    spokenSide(st, side, m.labels.debt, "Held", m.sideUnits.debt),
    sumBasis(st, rest.label, "held", "now"),
  ];
  for (const x of said) assert.doesNotMatch(x, /owed|repaid|oracle|No token moved/, x);
  assert.match(said[1], /liquidations paid in since the last event/);
});
