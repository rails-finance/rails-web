// The chart's share price on a past day lists what it is worked from, or says
// which input the page lacks (lib/sky-savings/flows.ts skyShareLine).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "tsx";
import "../verify/lib/server-only-hook.mjs";

const load = async (p) => {
  const m = await import(p);
  return m.default ?? m;
};
const { skyShareLine, skyDaysFromEvents, skyFlowTimeline } = await load("../../lib/sky-savings/flows.ts");
const { jugRpow, RAY } = await load("../../lib/makerdao/drip.ts");
const { untracedInputs } = await load("../../lib/shared/prov-untraced.ts");

const SSR = "1000000001319814646461804288";
const CHI = "1118752132185543907710450541";
const DAY = 20_790;
const END = (DAY + 1) * 86_400;
const RHO = END - 5_000;
const result = ((jugRpow(BigInt(SSR), 5_000n, RAY) * BigInt(CHI)) / RAY).toString();
const ssr = [
  { blockNumber: 90, ssr: "1000000001000000000000000000", previousAnnualRate: "0.000000" },
  { blockNumber: 100, ssr: SSR, previousAnnualRate: "0.032000" },
  { blockNumber: 101, ssr: "1000000002000000000000000000", previousAnnualRate: "0.042500" },
];
const line = (chiAtDayEnd, events, changes = ssr, served = {}) =>
  skyShareLine(
    { chiDaily: [{ day: DAY, date: "", lastDripBlock: 100, chiAtDayEnd, ...served }], ssr: changes },
    DAY,
    { block: 200, chi: CHI },
    DAY + 1,
    events,
  );
const event = [{ blockNumber: 100, timestamp: RHO, context: { data: { chi: CHI } } }];
const row = (rows, label) => rows.find((r) => r.label.startsWith(label));

test("with an event in the last Drip's block, the rows give the printed price", () => {
  const s = line(result, event);
  const rows = s.inputs(DAY);
  assert.deepEqual(untracedInputs(s.here.formula, rows), []);
  const v = (label) => BigInt(row(rows, label).value);
  assert.equal(v("ssr"), BigInt(SSR), "the rate set in the Drip's block is in force");
  const worked = (v("chi") * jugRpow(v("ssr"), v("day end") - v("rho"), RAY)) / 10n ** 27n;
  assert.equal(worked.toString(), result);
  assert.equal(Number(worked) / 1e27, s.points[0][1]);
  assert.doesNotMatch(row(rows, "the result").note, /different|cannot/);
});

test("the Drip's chi and time from rails-server give the printed price with no event there", () => {
  const s = line(result, [], ssr, { chi: CHI, rho: RHO });
  const rows = s.inputs(DAY);
  assert.deepEqual(untracedInputs(s.here.formula, rows), []);
  assert.equal(row(rows, "chi").value, CHI);
  assert.equal(row(rows, "rho").value, String(RHO));
  assert.match(row(rows, "chi").note, /^the Drip log at block 100/);
  assert.doesNotMatch(row(rows, "the result").note, /different|cannot/);
});

test("before the first rate change, ssr is its starting value", () => {
  const later = ssr.map((r) => ({ ...r, blockNumber: r.blockNumber + 50 }));
  const rows = line(CHI, [], later, { chi: CHI, rho: RHO }).inputs(DAY);
  assert.equal(row(rows, "ssr").value, RAY.toString());
  assert.doesNotMatch(row(rows, "the result").note, /different|cannot/);
  // A list that starts part-way does not say what came before it.
  const cut = later.slice(1);
  assert.equal(row(line(CHI, [], cut, { chi: CHI, rho: RHO }).inputs(DAY), "ssr").value, "—");
});

test("rows that give another figure say so", () => {
  const rows = line((BigInt(result) + 1n).toString(), event).inputs(DAY);
  assert.match(row(rows, "the result").note, /the rows above give a different figure/);
});

test("without one, chi and rho are — with the reason, and ssr and the day end stand", () => {
  const s = line(result, []);
  const rows = s.inputs(DAY);
  assert.deepEqual(untracedInputs(s.here.formula, rows), ["chi", "rpow", "rho"]);
  assert.equal(row(rows, "ssr").value, SSR);
  assert.equal(row(rows, "day end").value, String(END));
  for (const l of ["chi", "rho"]) assert.match(row(rows, l).note, /block 100.*leaves it out/);
  assert.match(row(rows, "the result").note, /without chi and rho$/);
  assert.match(row(line(result, [], []).inputs(DAY), "ssr").note, /no Savings Rate change/);
});

test("today's point is the card's share price, whose receipt is there", () => {
  assert.equal(line(result, event).inputs(DAY + 1), null);
});

test("the sample page's days each rebuild their price from the rows", () => {
  const f = JSON.parse(
    readFileSync(new URL("../fixtures/sky-savings-position-page/sample.json", import.meta.url), "utf8"),
  );
  const { chiDaily } = f.rates.data;
  const s = skyShareLine(f.rates.data, chiDaily[0].day, f.position.asOf, chiDaily.at(-1).day + 1);
  assert.equal(s.points.length, chiDaily.length + 1);
  for (const [day, value] of s.points.slice(0, -1)) {
    const v = (label) => BigInt(row(s.inputs(day), label).value);
    const worked = (v("chi") * jugRpow(v("ssr"), v("day end") - v("rho"), RAY)) / RAY;
    assert.equal(Number(worked) / 1e27, value);
    assert.doesNotMatch(row(s.inputs(day), "the result").note, /different|cannot/);
  }
});

const { buildFlowModel, lineSpan } = await load("../../lib/shared/flows-timeline.ts");
const saved = JSON.parse(
  readFileSync(new URL("../fixtures/sky-savings-position-page/sample.json", import.meta.url), "utf8"),
);
const KIND = { deposited: "deposit", received: "received", withdrawn: "withdrawal", sent: "sent" };
/** Each line's span at the last day, from the day rows and the page's events. */
const spans = (days, events) => {
  const { block } = saved.position.asOf;
  const t = skyFlowTimeline(days, saved.rates.data, saved.position.data, { block, chi: null }, 20_900, events);
  const m = buildFlowModel(t);
  return Object.fromEntries(Object.keys(KIND).map((k) => [k, lineSpan(m, m.rows.length - 1, k)]));
};

test("each flow's receipt counts its events and dates them", () => {
  const { events } = saved.timeline.data;
  const served = saved.flowsDaily.data.days;
  for (const days of [served, skyDaysFromEvents(events, events.length)]) {
    const got = spans(days, events);
    for (const [k, eventType] of Object.entries(KIND)) {
      const times = events.filter((e) => e.context.data.eventType === eventType).map((e) => e.timestamp);
      assert.ok(times.length > 0, k);
      assert.deepEqual(got[k], { events: times.length, first: Math.min(...times), last: Math.max(...times) }, k);
    }
  }
});

test("a day whose events the page lacks leaves its kinds uncounted", () => {
  const [a, ...rest] = saved.flowsDaily.data.days;
  const got = spans([{ ...a, events: 2, received: "1" }, ...rest], []);
  assert.equal(got.deposited.events, null);
  assert.equal(got.received.events, null);
  assert.ok(got.sent.events > 0);
});
